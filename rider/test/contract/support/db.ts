/**
 * The database side of the contract run: connecting, seeding the few rows a
 * rider's story needs that no rider-facing or admin route can create (a
 * kitchen, a buyer, a paid order), reading the one thing the app is never
 * sent (the delivery OTP), and — the part that matters most — removing every
 * row the run made and PROVING nothing was left behind.
 *
 * **Prisma is borrowed from `server/node_modules`.** The rider app has no
 * database client and must not grow one; the schema under test is the
 * server's, so the client generated from it is the honest one to use.
 *
 * **Cleanup walks the foreign keys instead of naming tables.** A hand-kept
 * delete list silently stops covering a table the day somebody adds one,
 * and the run would leave rows behind while reporting success. So cleanup
 * starts from the few rows the run created on purpose (its users, kitchen,
 * orders, zone) and follows every foreign key that would otherwise stop
 * their deletion (`CASCADE`, `NO ACTION` and `RESTRICT` — a `SET NULL`
 * child is left alone, it is somebody else's row that merely pointed here),
 * then deletes children before parents. Afterwards `assertNoLeak` compares
 * every table's row count with the count taken before the run began, so a
 * row this module did not know about fails the run instead of accumulating.
 */
import path from "node:path";

const SERVER_DIR = path.resolve(__dirname, "../../../../server");

/** Just enough of `PrismaClient` to seed and clean up; the model delegates are deliberately loose. */
export interface Db {
  $queryRawUnsafe<T = unknown>(sql: string): Promise<T>;
  $executeRawUnsafe(sql: string): Promise<number>;
  $disconnect(): Promise<void>;
  [model: string]: any;
}

export function connect(databaseUrl: string): Db {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PrismaClient } = require(path.join(SERVER_DIR, "node_modules", "@prisma", "client"));
  const client = new PrismaClient({
    datasources: { db: { url: databaseUrl } },
    log: [{ emit: "event", level: "error" }],
  });
  // The cleanup walks the foreign keys by trying a delete and retrying after its children go, so a 23503
  // (foreign key violation) is EXPECTED there and would print as a scary red error four times a run.
  // Every other database error is still shown.
  client.$on("error", (event: { message: string }) => {
    if (/\b23503\b|violates foreign key constraint/.test(event.message)) return;
    process.stderr.write(`[contract] prisma error: ${event.message}\n`);
  });
  return client as Db;
}

const quote = (id: string): string => `'${id.replace(/'/g, "''")}'`;
const ident = (name: string): string => `"${name.replace(/"/g, '""')}"`;
const bare = (regclassText: string): string => regclassText.replace(/^public\./, "").replace(/^"|"$/g, "").replace(/""/g, '"');

// ---------------------------------------------------------------------
// Row counts, before and after
// ---------------------------------------------------------------------

export async function tableCounts(db: Db): Promise<Record<string, number>> {
  const tables = await db.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename`,
  );
  const counts: Record<string, number> = {};
  for (const { tablename } of tables) {
    const rows = await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${ident(tablename)}`);
    counts[tablename] = rows[0]?.n ?? 0;
  }
  return counts;
}

/** Human-readable differences between two snapshots; empty means identical. */
export function diffCounts(before: Record<string, number>, after: Record<string, number>): string[] {
  const out: string[] = [];
  for (const table of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const b = before[table] ?? 0;
    const a = after[table] ?? 0;
    if (a !== b) out.push(`${table}: ${b} before, ${a} after (${a > b ? "+" : ""}${a - b})`);
  }
  return out;
}

// ---------------------------------------------------------------------
// The registry of what the run created on purpose
// ---------------------------------------------------------------------

export class Scratch {
  private readonly rows = new Map<string, Set<string>>();

  track(table: string, id: string | undefined | null): void {
    if (!id) return;
    if (!this.rows.has(table)) this.rows.set(table, new Set());
    this.rows.get(table)!.add(id);
  }

  ids(table: string): string[] {
    return [...(this.rows.get(table) ?? [])];
  }

  roots(): Record<string, string[]> {
    return Object.fromEntries([...this.rows.entries()].map(([table, ids]) => [table, [...ids]]));
  }
}

// ---------------------------------------------------------------------
// Cleanup: follow the foreign keys, delete children first
// ---------------------------------------------------------------------

interface Fk {
  child: string;
  childColumn: string;
  parent: string;
  /** The parent column the key points at — the primary key, unless a foreign key targets a unique column. */
  parentColumn: string;
  /** `c` cascade, `n` set null, `a` no action, `r` restrict, `d` set default. */
  onDelete: string;
}

async function foreignKeys(db: Db): Promise<Fk[]> {
  const rows = await db.$queryRawUnsafe<{ child: string; child_col: string; parent: string; parent_col: string; deltype: string }[]>(
    `SELECT c.conrelid::regclass::text AS child, a.attname AS child_col, c.confrelid::regclass::text AS parent,
            pa.attname AS parent_col, c.confdeltype::text AS deltype
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
       JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
      WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1 AND c.connamespace = 'public'::regnamespace`,
  );
  return rows.map((r) => ({
    child: bare(r.child),
    childColumn: r.child_col,
    parent: bare(r.parent),
    parentColumn: r.parent_col,
    onDelete: r.deltype,
  }));
}

/** Tables whose primary key is one column, with that column's name. A join table (composite key) has none. */
async function singlePrimaryKeys(db: Db): Promise<Map<string, string>> {
  const rows = await db.$queryRawUnsafe<{ tbl: string; col: string; n: number }[]>(
    `SELECT i.indrelid::regclass::text AS tbl, min(a.attname) AS col, count(*)::int AS n
       FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indisprimary GROUP BY i.indrelid`,
  );
  return new Map(rows.filter((r) => r.n === 1).map((r) => [bare(r.tbl), r.col]));
}

export interface CleanupReport {
  /** Rows deleted per table. */
  deleted: Record<string, number>;
  passes: number;
}

/**
 * Delete `roots` and everything that depends on them.
 *
 * The delete loop is "try every table, keep what a foreign key refused,
 * repeat" rather than a topological sort: it needs no knowledge of the
 * schema's shape, and it terminates because each pass either deletes
 * something or stops. A row still refused after the last pass throws, with
 * the database's own sentence, rather than being skipped.
 */
export async function cleanup(db: Db, roots: Record<string, string[]>): Promise<CleanupReport> {
  const [fks, pks] = await Promise.all([foreignKeys(db), singlePrimaryKeys(db)]);
  const blocking = fks.filter((fk) => fk.onDelete === "c" || fk.onDelete === "a" || fk.onDelete === "r");

  const found = new Map<string, Set<string>>();
  const frontier: string[] = [];
  const add = (table: string, ids: string[]): void => {
    if (!found.has(table)) found.set(table, new Set());
    const set = found.get(table)!;
    const fresh = ids.filter((id) => !set.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => set.add(id));
    frontier.push(table);
  };

  for (const [table, ids] of Object.entries(roots)) {
    if (!pks.has(table)) throw new Error(`cleanup: root table ${table} has no single-column primary key`);
    add(table, ids);
  }

  // Expand: every row whose foreign key points at a row we are deleting.
  const expandedUpTo = new Map<string, number>();
  while (frontier.length > 0) {
    const table = frontier.shift()!;
    const ids = [...(found.get(table) ?? [])];
    // Only the rows added since this table was last expanded need a look.
    const from = expandedUpTo.get(table) ?? 0;
    const fresh = ids.slice(from);
    expandedUpTo.set(table, ids.length);
    if (fresh.length === 0) continue;

    const pk = pks.get(table)!;
    for (const fk of blocking.filter((f) => f.parent === table)) {
      const values = fk.parentColumn === pk ? fresh : await columnValues(db, table, pk, fk.parentColumn, fresh);
      if (values.length === 0) continue;
      const childPk = pks.get(fk.child);
      if (!childPk) continue; // a join table: its own foreign keys cascade
      const rows = await db.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT ${ident(childPk)}::text AS id FROM ${ident(fk.child)} WHERE ${ident(fk.childColumn)}::text IN (${values.map(quote).join(",")})`,
      );
      add(fk.child, rows.map((r) => String(r.id)));
    }
  }

  // Delete: repeat until nothing more can be deleted.
  const deleted: Record<string, number> = {};
  let remaining = new Map([...found.entries()].map(([t, ids]) => [t, new Set(ids)]));
  let passes = 0;
  let lastError = "";
  for (;;) {
    passes += 1;
    let progress = false;
    const next = new Map<string, Set<string>>();
    for (const [table, ids] of remaining) {
      if (ids.size === 0) continue;
      const pk = pks.get(table)!;
      try {
        // A table the cascade already emptied deletes zero rows, which is fine.
        await db.$executeRawUnsafe(`DELETE FROM ${ident(table)} WHERE ${ident(pk)}::text IN (${[...ids].map(quote).join(",")})`);
        deleted[table] = (deleted[table] ?? 0) + ids.size;
        progress = true;
      } catch (error) {
        lastError = `${table}: ${String(error).split("\n").slice(-3).join(" ")}`;
        next.set(table, ids);
      }
    }
    remaining = next;
    if (remaining.size === 0) break;
    if (!progress || passes > 25) {
      throw new Error(`cleanup could not delete ${[...remaining.keys()].join(", ")} — the database refused: ${lastError}`);
    }
  }
  return { deleted, passes };
}

async function columnValues(db: Db, table: string, pk: string, column: string, pkValues: string[]): Promise<string[]> {
  const rows = await db.$queryRawUnsafe<{ v: string | null }[]>(
    `SELECT ${ident(column)}::text AS v FROM ${ident(table)} WHERE ${ident(pk)}::text IN (${pkValues.map(quote).join(",")})`,
  );
  return rows.map((r) => r.v).filter((v): v is string => v !== null);
}

// ---------------------------------------------------------------------
// Seeds: the rows no route creates
// ---------------------------------------------------------------------

let seq = 0;
const uniq = (): string => `${Date.now().toString(36)}${(seq += 1).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export interface Point {
  lat: number;
  lng: number;
}

export interface SeededKitchen {
  vendorId: string;
  productId: string;
  productName: string;
  sellerUserId: string;
}

/** A kitchen with a pickup address and one listed product, wired the way an approved application leaves them. */
export async function seedKitchen(db: Db, scratch: Scratch, at: Point, tag: string): Promise<SeededKitchen> {
  const vendor = await db.vendor.create({
    data: {
      slug: `contract-${tag}-${uniq()}`,
      name: `Contract Kitchen ${tag}`,
      type: "maker",
      bio: "Seeded by the rider contract run.",
      avatarPlaceholder: "avatar",
      bannerPlaceholder: "banner",
      location: "Sector 34, Chandigarh",
      area: "chd-sector-34",
      lat: at.lat,
      lng: at.lng,
    },
  });
  scratch.track("Vendor", vendor.id);

  const sellerUser = await db.user.create({
    data: {
      name: `Contract Kitchen ${tag}`,
      email: `contract-kitchen-${uniq()}@example.test`,
      role: "seller",
      referralCode: `REF${uniq().toUpperCase()}`,
    },
  });
  scratch.track("User", sellerUser.id);

  await db.seller.create({
    data: { userId: sellerUser.id, vendorId: vendor.id, displayName: `Contract Kitchen ${tag}`, status: "approved", specialties: ["pickles_preserves"] },
  });
  await db.vendorProfile.create({
    data: { vendorId: vendor.id, pickupAddressLine1: "H.No. 7, Sector 34", pickupPincode: "160034", pickupPhone: "9000000001" },
  });

  const category = await db.category.create({ data: { slug: `contract-cat-${uniq()}`, name: "Contract pickles", imagePlaceholder: "pickles" } });
  scratch.track("Category", category.id);

  const sku = `sku-${uniq()}`;
  const product = await db.product.create({
    data: {
      slug: `contract-product-${uniq()}`,
      vendorId: vendor.id,
      categoryId: category.id,
      name: "Contract mango pickle",
      kind: "food",
      defaultWeightSku: sku,
      description: "Seeded by the rider contract run.",
      moderationStatus: "active",
    },
  });
  scratch.track("Product", product.id);
  await db.weightOption.create({ data: { productId: product.id, sku, label: "250 g", price: 250, mrp: 250, stock: 100 } });

  return { vendorId: vendor.id, productId: product.id, productName: product.name, sellerUserId: sellerUser.id };
}

export interface SeededBuyer {
  userId: string;
  addressId: string;
}

/** A buyer with one pinned address — a delivery job refuses an address with no map pin. */
export async function seedBuyer(db: Db, scratch: Scratch, at: Point): Promise<SeededBuyer> {
  const user = await db.user.create({
    data: { name: "Contract Buyer", email: `contract-buyer-${uniq()}@example.test`, role: "consumer", referralCode: `REF${uniq().toUpperCase()}` },
  });
  scratch.track("User", user.id);
  const address = await db.address.create({
    data: {
      userId: user.id,
      label: "Home",
      recipientName: "Priya Sharma",
      phone: "9123456789",
      line1: "H.No. 42, Sector 35-B",
      city: "Chandigarh",
      state: "Chandigarh",
      pincode: "160035",
      lat: at.lat,
      lng: at.lng,
    },
  });
  scratch.track("Address", address.id);
  return { userId: user.id, addressId: address.id };
}

/** A placed order with one line from the kitchen. `cod` puts the whole total on the rider to collect. */
export async function seedOrder(
  db: Db,
  scratch: Scratch,
  args: { buyer: SeededBuyer; kitchen: SeededKitchen; total: number; method: "cod" | "wallet" },
): Promise<string> {
  const order = await db.order.create({
    data: {
      orderNumber: `HK-CONTRACT-${uniq().toUpperCase()}`,
      userId: args.buyer.userId,
      status: "placed",
      subtotal: args.total,
      total: args.total,
      paymentMethod: args.method,
      shippingAddressIds: [args.buyer.addressId],
      items: {
        create: [
          {
            productId: args.kitchen.productId,
            name: args.kitchen.productName,
            quantity: 1,
            price: args.total,
            addressId: args.buyer.addressId,
            sku: `sku-${uniq()}`,
          },
        ],
      },
    },
  });
  scratch.track("Order", order.id);
  return order.id;
}
