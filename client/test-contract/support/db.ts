/**
 * The database side of the contract run: connecting, and — the part that
 * matters most — removing every row the run made and PROVING nothing was left
 * behind. (What the run seeds lives in `seed.ts`.)
 *
 * This file began as `rider/test/contract/support/db.ts`; the connection,
 * count-diff and foreign-key-walking cleanup are the same code. (Two harnesses
 * now carry a copy — see "Contract harnesses share code by copying" in
 * `test-contract/README.md`.)
 *
 * **Prisma is borrowed from `server/node_modules`.** The web client has no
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

const SERVER_DIR = path.resolve(__dirname, "../../../server");

/** Just enough of `PrismaClient` to seed and clean up; the model delegates are deliberately loose. */
export interface Db {
  $queryRawUnsafe<T = unknown>(sql: string): Promise<T>;
  $executeRawUnsafe(sql: string): Promise<number>;
  $disconnect(): Promise<void>;
  // Model delegates (`db.rider`, `db.order` …) are looked up by name, and typing them would mean importing the server's
  // generated client types into the web package, which is exactly what the note above says not to do.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
