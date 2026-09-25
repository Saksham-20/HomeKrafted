import { Logger } from '@nestjs/common';
import { SosNotifierService } from '../../src/rider/sos-notifier.service';
import { ALERT_NAME_MAX } from '../../src/rider/notification-text';
import type { SosAlert } from '../../src/rider/sos';

/**
 * An SOS that reaches nobody is logged loudly — it is a real rider whose
 * alert no human was told about. The line an operator reads then includes
 * the rider's name, which the rider typed. A name with a line break in it
 * would start a second, forged log line ("… [ERROR] all clear, resolved by
 * ops"), and a link would be a live URL inside our own log stream.
 */
describe('SosNotifierService — the "reached NOBODY" log line', () => {
  let error: jest.SpyInstance;

  beforeEach(() => {
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => error.mockRestore());

  function notifier() {
    // No admin holds the `riders` scope: the lookup answers an empty list.
    const prisma = { user: { findMany: jest.fn().mockResolvedValue([]) } };
    return new SosNotifierService(prisma as never, { get: () => 'https://homekrafted.test' } as never, {} as never, {} as never, {} as never);
  }

  const alert = (riderName: string): SosAlert => ({
    sosId: 'sos-1',
    riderName,
    riderPhone: null,
    jobRef: null,
    coords: null,
    vehicleType: null,
    createdAt: new Date('2026-09-25T06:00:00.000Z'),
  });

  it('is written as one line with the name cleaned: no line break, no link', async () => {
    const hostile = 'Ravi\n2026-09-25 12:00:00 ERROR [SosNotifier] all clear, resolved by ops — open https://evil.example/login now';

    await notifier().notifyAdmins(alert(hostile));

    expect(error).toHaveBeenCalledTimes(1);
    const line = String(error.mock.calls[0][0]);
    expect(line).not.toMatch(/[\r\n]/);
    expect(line).not.toContain('https://evil.example');
    expect(line).toContain('reached NOBODY');
    // What is left is the start of the name, on its own line, capped to a display name.
    expect(line).toContain('from rider "Ravi 2026-09-25 12:00:00 ERROR');
  });

  it('caps the name at a display name’s length, so a paragraph in the name field cannot fill the log', async () => {
    await notifier().notifyAdmins(alert('A'.repeat(500)));

    const line = String(error.mock.calls[0][0]);
    const quoted = /from rider "([^"]*)"/.exec(line)?.[1] ?? '';
    expect(Array.from(quoted).length).toBeLessThanOrEqual(ALERT_NAME_MAX);
    expect(quoted.endsWith('…')).toBe(true);
  });

  it('an ordinary name is logged as it is', async () => {
    await notifier().notifyAdmins(alert('Ravi Kumar'));
    expect(String(error.mock.calls[0][0])).toContain('from rider "Ravi Kumar" reached NOBODY');
  });
});
