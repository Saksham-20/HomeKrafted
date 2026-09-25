import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { RiderSosController } from '../../src/rider/rider-sos.controller';
import { UserThrottle, UserThrottleGuard, userThrottleKey } from '../../src/rider/session-throttle';

/**
 * The per-rider limit on `POST /rider/sos`, `GET /rider/me/export` and the
 * deletion-request routes. It sits **on top of** the platform's per-IP
 * limit (`rider-throttle-ip-floor.spec.ts` drives that half), and it must
 * be keyed on the **verified** caller: it runs after `JwtAuthGuard`, so a
 * bearer string that was never checked cannot pick the bucket, and a
 * refreshed access token cannot reset it.
 */
describe('UserThrottleGuard', () => {
  const storage = new ThrottlerStorageService();
  const guard = new UserThrottleGuard(storage, new Reflector());

  afterAll(() => {
    storage.onApplicationShutdown();
  });

  // A route decorated the way the real ones are, so the metadata is read the way production reads it.
  class Routes {
    @UserThrottle({ name: 'unit-five', limit: 5, ttlMs: 60_000 })
    five() {
      return 'five';
    }

    @UserThrottle({ name: 'unit-shared', limit: 2, ttlMs: 60_000 })
    sharedA() {
      return 'a';
    }

    @UserThrottle({ name: 'unit-shared', limit: 2, ttlMs: 60_000 })
    sharedB() {
      return 'b';
    }

    unlimited() {
      return 'none';
    }
  }

  const context = (handler: keyof Routes, req: Record<string, unknown>) => {
    const header = jest.fn();
    return {
      context: {
        getHandler: () => Routes.prototype[handler],
        getClass: () => Routes,
        switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ header }) }),
      } as never,
      header,
    };
  };

  const asUser = (userId: string, authorization = 'Bearer whatever', ip = '203.0.113.7') => ({
    user: { userId, role: 'rider' },
    ip,
    headers: { authorization },
  });

  async function outcomes(handler: keyof Routes, requests: Array<Record<string, unknown>>) {
    const results: Array<'ok' | 'refused'> = [];
    for (const req of requests) {
      try {
        await guard.canActivate(context(handler, req).context);
        results.push('ok');
      } catch (err) {
        if (!(err instanceof ThrottlerException)) throw err;
        results.push('refused');
      }
    }
    return results;
  }

  it('lets a rider through up to the limit and refuses the next one — with a 429 and a Retry-After', async () => {
    const req = asUser('rider-a');
    expect(await outcomes('five', [req, req, req, req, req, req])).toEqual(['ok', 'ok', 'ok', 'ok', 'ok', 'refused']);

    const { context: ctx, header } = context('five', req);
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 429 });
    expect(header).toHaveBeenCalledWith('Retry-After', expect.any(Number));
  });

  it('gives another rider on the same IP a budget of their own — a carrier’s shared address does not lock one rider’s SOS out', async () => {
    await outcomes('five', Array.from({ length: 6 }, () => asUser('rider-b', 'Bearer b', '198.51.100.9')));
    expect(await outcomes('five', [asUser('rider-c', 'Bearer c', '198.51.100.9')])).toEqual(['ok']);
  });

  it('keeps the same budget across a token refresh — the bucket follows the verified rider, not the bearer string', async () => {
    const before = await outcomes('five', Array.from({ length: 5 }, (_, i) => asUser('rider-d', `Bearer access-${i}`)));
    expect(before).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
    // A brand new access token, as after a refresh: still the same rider, still out of budget.
    expect(await outcomes('five', [asUser('rider-d', 'Bearer a-completely-new-access-token')])).toEqual(['refused']);
  });

  it('two routes that share a bucket name share a budget (asking to close the account and taking the ask back)', async () => {
    const req = asUser('rider-e');
    expect(await outcomes('sharedA', [req])).toEqual(['ok']);
    expect(await outcomes('sharedB', [req])).toEqual(['ok']);
    expect(await outcomes('sharedA', [req])).toEqual(['refused']);
  });

  it('does not create a bucket per made-up bearer token: with no verified user it counts the IP, once', async () => {
    const before = storage.storage.size;
    const forged = Array.from({ length: 9 }, (_, i) => ({ ip: '192.0.2.44', headers: { authorization: `Bearer forged-${i}` } }));
    const results = await outcomes('five', forged);
    expect(results.filter((r) => r === 'refused')).toHaveLength(4);
    expect(storage.storage.size).toBe(before + 1);
  });

  it('does nothing on a handler that carries no limit', async () => {
    expect(await outcomes('unlimited', Array.from({ length: 50 }, () => asUser('rider-f')))).toEqual(Array(50).fill('ok'));
  });

  it('is what the SOS route carries, with the limit and window the route is documented to have', () => {
    const reflected = new Reflector().get<{ name: string; limit: number; ttlMs: number }>(
      'rider:user-throttle',
      RiderSosController.prototype.raise,
    );
    expect(reflected).toEqual({ name: 'rider-sos', limit: 5, ttlMs: 60_000 });
  });

  it('keys two different limits for one rider on two different counters, and never contains the raw id', () => {
    // 'xyz-rider' has no hex digits in it, so it cannot appear inside a hex digest by coincidence.
    expect(userThrottleKey('rider-sos', 'user:xyz-rider')).not.toBe(userThrottleKey('rider-export', 'user:xyz-rider'));
    expect(userThrottleKey('rider-sos', 'user:xyz-rider')).not.toContain('xyz-rider');
    expect(userThrottleKey('rider-sos', 'user:xyz-rider')).toHaveLength(64);
  });
});
