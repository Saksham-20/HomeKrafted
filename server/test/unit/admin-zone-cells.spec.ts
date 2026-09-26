import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AdminRiderZonesService } from '../../src/admin/riders/zones.service';
import { heldByOthersSentence, quotedNames } from '../../src/admin/riders/zone-grid';
import { neighbourCells, zoneCellFor } from '../../src/rider/h3';

/**
 * R7 — `PUT /admin/riders/zones/:id/cells`, the parts a unit can pin without a database:
 * what is refused before anything is written, the shape of every refusal sentence (names
 * zones, never a cell id), and the unique-constraint race. The real transaction, the lock
 * and the 409 across two zones are in `rider-zones-h3.e2e-spec.ts`.
 */

const CENTRE = { lat: 30.7418, lng: 76.7822 }; // Sector 17
const cellA = zoneCellFor(CENTRE) as string;
const near = neighbourCells(cellA, 1);
const ZONE = { id: 'z1', name: 'Central', city: 'Chandigarh', centerLat: CENTRE.lat, centerLng: CENTRE.lng, radiusKm: 6, isActive: true, createdAt: new Date(0), updatedAt: new Date(0) };
const CELL_ID = /[0-9a-f]{15}/;

function harness(opts: { zone?: typeof ZONE | null; createMany?: () => Promise<unknown>; holdersAfterRace?: { zone: { name: string } }[] } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    deliveryZoneCell: {
      findMany: jest.fn().mockResolvedValue([]),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      createMany: jest.fn(opts.createMany ?? (() => Promise.resolve({ count: 0 }))),
    },
  };
  const prisma = {
    deliveryZone: { findUnique: jest.fn().mockResolvedValue(opts.zone === undefined ? ZONE : opts.zone) },
    deliveryZoneCell: { findMany: jest.fn().mockResolvedValue(opts.holdersAfterRace ?? []) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const audit = { log: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn().mockReturnValue(false) };
  const service = new AdminRiderZonesService(prisma as never, audit as never, config as never);
  return { service, prisma, tx, audit };
}

const put = (service: AdminRiderZonesService, cells: unknown[]) => service.setCells('admin1', 'z1', { cells });

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { getStatus(): number; message: string };
  }
  throw new Error('expected a refusal');
}

describe('setCells — refused before anything is written', () => {
  it('a zone that does not exist is a 404', async () => {
    const { service, prisma } = harness({ zone: null });
    await expect(put(service, [cellA])).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['a number', [123]],
    ['an object', [{ cell: cellA }]],
    ['null', [null]],
    ['an empty string', ['']],
    ['a string that is not a cell', ['not-a-cell']],
    ['a res-9 id', ['893d1469997ffff']],
    ['fifteen hex digits that are not a cell', ['000000000000000']],
    ['one bad entry among good ones', [cellA, 'nonsense']],
  ])('%s is a 400, nothing is written, and the sentence echoes nothing that was sent', async (_label, cells) => {
    const { service, prisma } = harness();
    const error = await refusal(put(service, cells as unknown[]));
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).not.toMatch(CELL_ID);
    expect(error.message).not.toContain('nonsense');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('a cell more than 40 km from the zone’s own centre does not belong to it (Delhi’s tiles pasted into a Chandigarh zone)', async () => {
    const { service, prisma } = harness();
    const delhi = zoneCellFor({ lat: 28.6139, lng: 77.209 }) as string;
    const error = await refusal(put(service, [cellA, delhi]));
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toMatch(/too far/);
    expect(error.message).not.toMatch(CELL_ID);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('more than 250 distinct cells is a 400; 250 exactly is fine, and duplicates do not count toward the cap', async () => {
    const many = neighbourCells(cellA, 10); // 330 real, in-range cells
    const tooMany = await refusal(put(harness().service, many.slice(0, 251)));
    expect(tooMany).toBeInstanceOf(BadRequestException);
    expect(tooMany.message).toBe('A zone can hold at most 250 cells.');

    const { service, prisma } = harness();
    await put(service, many.slice(0, 250));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    const dup = harness();
    await put(dup.service, [...many.slice(0, 250), ...many.slice(0, 250)]);
    expect(dup.prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('setCells — a full replacement, all or nothing, audited with counts', () => {
  it('adds what is new, removes what is gone, and ignores duplicates in the request', async () => {
    const { service, tx, audit } = harness();
    tx.deliveryZoneCell.findMany
      .mockResolvedValueOnce([{ cell: cellA }, { cell: near[0] }]) // current set
      .mockResolvedValueOnce([]); // nobody else holds the requested ones
    const zone = await put(service, [cellA, near[1], near[1]]);

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1); // the zone row is locked first
    expect(tx.deliveryZoneCell.deleteMany).toHaveBeenCalledWith({ where: { zoneId: 'z1', cell: { in: [near[0]] } } });
    expect(tx.deliveryZoneCell.createMany).toHaveBeenCalledWith({ data: [{ zoneId: 'z1', cell: near[1] }] });
    expect(zone.cellCount).toBe(2);
    expect(audit.log).toHaveBeenCalledWith({
      actorId: 'admin1',
      action: 'rider_zone.cells_set',
      targetType: 'DeliveryZone',
      targetId: 'z1',
      metadata: { before: 2, after: 2, added: 1, removed: 1 },
    });
  });

  it('the audit row carries counts only — never a cell id', async () => {
    const { service, audit } = harness();
    await put(service, [cellA, near[0]]);
    const call = audit.log.mock.calls[0][0];
    expect(JSON.stringify(call.metadata)).not.toMatch(CELL_ID);
  });

  it('an empty list is a valid replacement — it empties the zone', async () => {
    const { service, tx } = harness();
    tx.deliveryZoneCell.findMany.mockResolvedValueOnce([{ cell: cellA }]);
    const zone = await put(service, []);
    expect(tx.deliveryZoneCell.deleteMany).toHaveBeenCalledWith({ where: { zoneId: 'z1', cell: { in: [cellA] } } });
    expect(tx.deliveryZoneCell.createMany).not.toHaveBeenCalled();
    expect(zone.cellCount).toBe(0);
  });

  it('a cell another zone holds is a 409 naming that zone, and nothing is written', async () => {
    const { service, tx, audit } = harness();
    tx.deliveryZoneCell.findMany
      .mockResolvedValueOnce([]) // current
      .mockResolvedValueOnce([{ zone: { name: 'Manimajra' } }, { zone: { name: 'Kharar' } }, { zone: { name: 'Kharar' } }]); // holders
    const error = await refusal(put(service, [cellA, near[0]]));
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe('Some of those cells already belong to "Kharar" and "Manimajra". Take them out of those zones first.');
    expect(error.message).not.toMatch(CELL_ID);
    expect(tx.deliveryZoneCell.createMany).not.toHaveBeenCalled();
    expect(tx.deliveryZoneCell.deleteMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('setCells — two admins racing for one free cell', () => {
  const uniqueViolation = () =>
    Promise.reject(new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }));

  it('the loser’s unique-constraint failure becomes the same 409 that names the winner, and no audit row is written', async () => {
    const { service, audit } = harness({ createMany: uniqueViolation, holdersAfterRace: [{ zone: { name: 'Manimajra' } }] });
    const error = await refusal(put(service, [cellA]));
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe('Some of those cells already belong to "Manimajra". Take them out of that zone first.');
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('if nobody holds them any more by the time we look, it says the map moved instead of naming nobody', async () => {
    const { service } = harness({ createMany: uniqueViolation, holdersAfterRace: [] });
    const error = await refusal(put(service, [cellA]));
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe('Those cells changed while you were saving. Reload the map and try again.');
  });

  it('any other database failure is rethrown, never swallowed into a success', async () => {
    const boom = new Error('connection lost');
    const { service, audit } = harness({ createMany: () => Promise.reject(boom) });
    await expect(put(service, [cellA])).rejects.toBe(boom);
    expect(audit.log).not.toHaveBeenCalled();
  });
});

describe('the sentences', () => {
  it('quote and order zone names, and never contain a cell id', () => {
    expect(quotedNames(['b', 'a'])).toBe('"a" and "b"');
    expect(quotedNames(['c', 'a', 'b', 'a'])).toBe('"a", "b" and "c"');
    expect(quotedNames(['solo'])).toBe('"solo"');
    expect(heldByOthersSentence(['Solo'])).toBe('Some of those cells already belong to "Solo". Take them out of that zone first.');
    expect(heldByOthersSentence(['B', 'A'])).toBe('Some of those cells already belong to "A" and "B". Take them out of those zones first.');
  });
});
