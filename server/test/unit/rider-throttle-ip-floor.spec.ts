import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerGuard, ThrottlerStorageService } from '@nestjs/throttler';
import { RiderAccountController } from '../../src/rider/rider-account.controller';
import { RiderDeviceController } from '../../src/rider/rider-device.controller';
import { RiderSosController } from '../../src/rider/rider-sos.controller';

/**
 * `POST /rider/sos`, `GET /rider/me/export`, the two deletion-request routes
 * and (R6a) the two push-device routes carry a per-rider limit **on top of**
 * the platform's per-IP one.
 *
 * `ThrottlerGuard` is the first global guard, so it runs before
 * `JwtAuthGuard` has verified anything. These routes used to *replace* the
 * per-IP bucket with one keyed on a hash of whatever `Authorization`
 * header arrived, so an unauthenticated caller who put a different random
 * bearer string on every request got a fresh bucket every time and was
 * never limited — and every request wrote a new entry into the limiter's
 * in-memory storage. This drives the **real** guard against the **real**
 * controllers' route metadata, which is the only way to see what the two
 * decorators add up to.
 */
describe('the per-IP limit stays in force on the rider safety routes', () => {
  const IP_LIMIT = 10;
  const storage = new ThrottlerStorageService();
  const guard = new ThrottlerGuard({ throttlers: [{ ttl: 60_000, limit: IP_LIMIT }] } as never, storage, new Reflector());

  beforeAll(async () => {
    await guard.onModuleInit();
  });

  afterAll(() => {
    // One timer per counted hit — left running it holds the test process open.
    storage.onApplicationShutdown();
  });

  const context = (controller: new (...args: never[]) => object, handler: string, req: Record<string, unknown>) =>
    ({
      getHandler: () => (controller.prototype as Record<string, unknown>)[handler],
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ header: jest.fn() }) }),
    }) as never;

  /** How many of `count` unauthenticated requests — each with its own made-up bearer token, all from one IP — the guard refuses. */
  async function refusedOf(controller: new (...args: never[]) => object, handler: string, count: number, ip: string) {
    let refused = 0;
    for (let i = 0; i < count; i += 1) {
      const req = { ip, headers: { authorization: `Bearer forged-${ip}-${handler}-${i}` } };
      try {
        await guard.canActivate(context(controller, handler, req));
      } catch (err) {
        if (!(err instanceof ThrottlerException)) throw err;
        refused += 1;
      }
    }
    return refused;
  }

  it('refuses the eleventh unauthenticated SOS press from one IP even though every request carries a different fake bearer token', async () => {
    expect(await refusedOf(RiderSosController, 'raise', 30, '203.0.113.10')).toBe(30 - IP_LIMIT);
  });

  it('does the same for the data export', async () => {
    expect(await refusedOf(RiderAccountController, 'export', 30, '203.0.113.11')).toBe(30 - IP_LIMIT);
  });

  it('does the same for asking to close the account, and for taking the ask back', async () => {
    expect(await refusedOf(RiderAccountController, 'requestDeletion', 30, '203.0.113.12')).toBe(30 - IP_LIMIT);
    expect(await refusedOf(RiderAccountController, 'cancelDeletion', 30, '203.0.113.13')).toBe(30 - IP_LIMIT);
  });

  it('does the same for registering a push device and for removing one (R6a)', async () => {
    expect(await refusedOf(RiderDeviceController, 'register', 30, '203.0.113.14')).toBe(30 - IP_LIMIT);
    expect(await refusedOf(RiderDeviceController, 'unregister', 30, '203.0.113.15')).toBe(30 - IP_LIMIT);
  });

  it('keeps one counter per IP, not one per made-up token — the limiter’s storage cannot be grown by varying the Authorization header', async () => {
    // Six IPs above, each with one bucket per route it hit: SOS 1, export 1, requestDeletion 1, cancelDeletion 1, register 1, unregister 1.
    expect(storage.storage.size).toBe(6);
  });
});
