import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { RiderDeviceController } from '../../src/rider/rider-device.controller';
import { RegisterDeviceDto } from '../../src/rider/dto/register-device.dto';
import { UnregisterDeviceDto } from '../../src/rider/dto/unregister-device.dto';
import { UserThrottleGuard } from '../../src/rider/session-throttle';

/**
 * `PUT /rider/me/device` and `POST /rider/me/device/unregister` — what the body
 * may be, and the per-rider limit. (What the routes *do* to rows — upsert-by-token,
 * the five-device cap, caller-scoped removal — is a query, so it is proved on a real
 * Postgres in `test/e2e/rider-push.e2e-spec.ts`; a stub Prisma here would only test the stub.)
 */

/** The same pipe `main.ts` builds, so what is refused here is what the API refuses. */
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  transformOptions: { enableImplicitConversion: true },
});
const body = (metatype: ArgumentMetadata['metatype']): ArgumentMetadata => ({ type: 'body', metatype });

const TOKEN = 'dQ3w-SECRET-TOKEN-0123456789:APA91bEabcdefghijklmnopqrstuvwxyz';

async function refusal(value: unknown, metatype: ArgumentMetadata['metatype'] = RegisterDeviceDto): Promise<string> {
  try {
    await pipe.transform(value, body(metatype));
  } catch (err) {
    expect(err).toBeInstanceOf(BadRequestException);
    return JSON.stringify((err as BadRequestException).getResponse());
  }
  throw new Error('expected the body to be refused');
}

describe('RegisterDeviceDto', () => {
  it('accepts the minimum, and the full body, and hands back exactly what was sent (trimmed version)', async () => {
    await expect(pipe.transform({ token: TOKEN, platform: 'android' }, body(RegisterDeviceDto))).resolves.toMatchObject({ token: TOKEN, platform: 'android' });
    await expect(pipe.transform({ token: TOKEN, platform: 'android', appVersion: '  1.4.2 ' }, body(RegisterDeviceDto))).resolves.toMatchObject({ appVersion: '1.4.2' });
  });

  it.each([
    ['exactly 20 characters', 'a'.repeat(20), true],
    ['19 characters', 'a'.repeat(19), false],
    ['exactly 512 characters', 'a'.repeat(512), true],
    ['513 characters', 'a'.repeat(513), false],
    ['a space inside', `${'a'.repeat(15)} ${'b'.repeat(15)}`, false],
    ['a newline inside', `${'a'.repeat(15)}\n${'b'.repeat(15)}`, false],
    ['a tab inside', `${'a'.repeat(15)}\t${'b'.repeat(15)}`, false],
    ['a non-ASCII character', `${'a'.repeat(25)}é`, false],
    ['a control character', `${'a'.repeat(25)}\u0007`, false],
    ['the punctuation a real token carries', 'fA-b_c:APA91b.x~y!z#0123456789', true],
    ['an empty string', '', false],
  ])('token: %s', async (_name, token, ok) => {
    if (ok) await expect(pipe.transform({ token, platform: 'android' }, body(RegisterDeviceDto))).resolves.toBeDefined();
    else await expect(pipe.transform({ token, platform: 'android' }, body(RegisterDeviceDto))).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    // String(1.23456789012345e29) is '1.23456789012345e+29' — exactly 20 characters, which would pass the pattern if the pipe were allowed to coerce it.
    ['a number', { token: 1.23456789012345e29, platform: 'android' }],
    ['an array', { token: [TOKEN], platform: 'android' }],
    ['an object', { token: { value: TOKEN }, platform: 'android' }],
    ['missing', { platform: 'android' }],
    ['null', { token: null, platform: 'android' }],
  ])('token is not a string: %s', async (_name, value) => {
    await expect(pipe.transform(value, body(RegisterDeviceDto))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('platform is a closed set: only android', async () => {
    for (const platform of ['ios', 'web', 'ANDROID', '', undefined, 1]) {
      await expect(pipe.transform({ token: TOKEN, platform }, body(RegisterDeviceDto))).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(await refusal({ token: TOKEN, platform: 'ios' })).toContain('platform must be one of: android.');
  });

  it('appVersion is optional, at most 32 characters', async () => {
    await expect(pipe.transform({ token: TOKEN, platform: 'android', appVersion: 'v'.repeat(32) }, body(RegisterDeviceDto))).resolves.toBeDefined();
    expect(await refusal({ token: TOKEN, platform: 'android', appVersion: 'v'.repeat(33) })).toContain('appVersion must be 32 characters or fewer.');
    await expect(pipe.transform({ token: TOKEN, platform: 'android', appVersion: 42 }, body(RegisterDeviceDto))).resolves.toBeDefined(); // implicit conversion makes it the string "42", as it does everywhere
  });

  it('refuses a field the app invented (forbidNonWhitelisted), so a client cannot smuggle in a rider id', async () => {
    expect(await refusal({ token: TOKEN, platform: 'android', riderId: 'someone-else' })).toContain('property riderId should not exist');
    expect(await refusal({ token: TOKEN, platform: 'android', lastSeenAt: '2030-01-01' })).toContain('property lastSeenAt should not exist');
  });

  it('never echoes the token in a refusal, whichever field is wrong', async () => {
    // A 400 is copied into logs, error reports and the client's own screen; the token is a credential-shaped identifier.
    const spaced = `${TOKEN} and a space`;
    for (const value of [
      { token: spaced, platform: 'android' },
      { token: TOKEN, platform: 'ios' },
      { token: TOKEN, platform: 'android', riderId: 'x' },
      { token: TOKEN, platform: 'android', appVersion: 'v'.repeat(40) },
      { token: TOKEN.slice(0, 10), platform: 'android' },
    ]) {
      const text = await refusal(value);
      expect(text).not.toContain('SECRET-TOKEN');
      expect(text).not.toContain(TOKEN.slice(0, 10));
    }
    expect(await refusal({ token: spaced, platform: 'android' })).toContain('token must be 20 to 512 printable characters with no spaces');
  });
});

describe('UnregisterDeviceDto', () => {
  it('takes the same token rule, and nothing else', async () => {
    await expect(pipe.transform({ token: TOKEN }, body(UnregisterDeviceDto))).resolves.toMatchObject({ token: TOKEN });
    expect(await refusal({ token: 'short' }, UnregisterDeviceDto)).toContain('token must be 20 to 512 printable characters with no spaces');
    expect(await refusal({ token: TOKEN, platform: 'android' }, UnregisterDeviceDto)).toContain('property platform should not exist');
    expect(await refusal({}, UnregisterDeviceDto)).toContain('token must be');
  });

  it('never echoes the token either', async () => {
    const text = await refusal({ token: `${TOKEN} ${TOKEN}`, extra: 1 }, UnregisterDeviceDto);
    expect(text).not.toContain('SECRET-TOKEN');
  });
});

/**
 * The per-rider limit. `@UserThrottle` is a route-level guard that runs *after* the
 * platform's per-IP one (`session-throttle.ts`), keyed on the verified user id —
 * driven here through the real guard and the real controller's route metadata, which is
 * the only way to see what the decorator adds up to.
 */
describe('the per-rider device limit', () => {
  const storage = new ThrottlerStorageService();
  const guard = new UserThrottleGuard(storage, new Reflector());

  afterAll(() => {
    storage.onApplicationShutdown();
  });

  const context = (handler: 'register' | 'unregister', userId: string) =>
    ({
      getHandler: () => RiderDeviceController.prototype[handler],
      getClass: () => RiderDeviceController,
      switchToHttp: () => ({ getRequest: () => ({ user: { userId }, ip: '203.0.113.7' }), getResponse: () => ({ header: jest.fn() }) }),
    }) as never;

  it('allows thirty a rider an hour across both routes, and refuses the thirty-first — one budget, not one per route', async () => {
    let refused = 0;
    for (let i = 0; i < 40; i += 1) {
      try {
        await guard.canActivate(context(i % 2 === 0 ? 'register' : 'unregister', 'user-a'));
      } catch (err) {
        if (!(err instanceof ThrottlerException)) throw err;
        refused += 1;
      }
    }
    expect(refused).toBe(40 - 30);
  });

  it('is keyed on the rider: another rider is untouched by the first one’s exhausted budget', async () => {
    await expect(guard.canActivate(context('register', 'user-b'))).resolves.toBe(true);
    // ...and user-a is still refused.
    await expect(guard.canActivate(context('register', 'user-a'))).rejects.toBeInstanceOf(ThrottlerException);
  });

  it('is on both handlers (a route added without it would be unlimited)', () => {
    const reflector = new Reflector();
    for (const handler of ['register', 'unregister'] as const) {
      const options = reflector.get<{ name: string; limit: number; ttlMs: number } | undefined>('rider:user-throttle', RiderDeviceController.prototype[handler]);
      expect(options).toEqual({ name: 'rider-device', limit: 30, ttlMs: 3_600_000 });
    }
  });
});
