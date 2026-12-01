import { ForbiddenException } from '@nestjs/common';
import { readMsg91Inbound, WhatsAppInboundService } from '../../src/whatsapp/whatsapp-inbound.service';
import { WhatsAppWebhookController } from '../../src/whatsapp/whatsapp.controller';

/** MSG91 inbound webhook (2026-12-01): flat payload, stringified `messages`, header-token auth. */
const INBOUND = {
  customerNumber: '919876500001',
  integratedNumber: '916284503193',
  customerName: 'Asha',
  contentType: 'text',
  text: '2x Masala Mathri',
  uuid: 'wamid.ABC',
  eventName: 'delivered',
  messages: JSON.stringify([{ from: '919876500001', id: 'wamid.ABC', type: 'text', text: { body: '2x Masala Mathri' } }]),
};

describe('readMsg91Inbound', () => {
  it('reads the customer text out of the stringified messages array', () => {
    expect(readMsg91Inbound(INBOUND)).toEqual({ from: '919876500001', name: 'Asha', text: '2x Masala Mathri', id: 'wamid.ABC', integratedNumber: '916284503193' });
  });

  it('falls back to the top-level text when messages is absent', () => {
    const flat: Record<string, unknown> = { ...INBOUND };
    delete flat.messages;
    expect(readMsg91Inbound(flat)?.text).toBe('2x Masala Mathri');
  });

  it('ignores outbound status reports and non-text messages', () => {
    expect(readMsg91Inbound({ customerNumber: '91987', direction: '1', eventName: 'read', content: '{}' })).toBeNull();
    expect(readMsg91Inbound({ customerNumber: '91987', contentType: 'image', url: 'x' })).toBeNull();
    expect(readMsg91Inbound('nonsense')).toBeNull();
  });
});

describe('WhatsAppInboundService.handleMsg91', () => {
  function service() {
    const findFirst = jest.fn().mockResolvedValue(null);
    const svc = new WhatsAppInboundService({ snack: { findFirst } } as never, {} as never);
    return { svc, findFirst };
  }

  it('parses a message sent to our number', async () => {
    const { svc, findFirst } = service();
    await svc.handleMsg91(INBOUND, '916284503193');
    expect(findFirst).toHaveBeenCalled();
  });

  it('drops a message sent to another number on the same MSG91 account', async () => {
    const { svc, findFirst } = service();
    await svc.handleMsg91({ ...INBOUND, integratedNumber: '15558019062' }, '916284503193');
    expect(findFirst).not.toHaveBeenCalled();
  });
});

describe('POST /whatsapp/webhook/msg91 token', () => {
  function controller(token: string) {
    const inbound = { handleMsg91: jest.fn().mockResolvedValue(undefined) };
    const config = { get: jest.fn((key: string) => (key === 'whatsapp.msg91WebhookToken' ? token : '916284503193')) };
    return { ctl: new WhatsAppWebhookController(config as never, inbound as never), inbound };
  }
  const req = { rawBody: Buffer.from(JSON.stringify(INBOUND)), body: {} } as never;

  it('accepts the right token and hands the parsed body on', async () => {
    const { ctl, inbound } = controller('s3cret');
    await expect(ctl.receiveMsg91(req, 's3cret')).resolves.toEqual({ received: true });
    expect(inbound.handleMsg91).toHaveBeenCalledWith(INBOUND, '916284503193');
  });

  it('refuses a wrong or missing token, and everything when none is configured', async () => {
    await expect(controller('s3cret').ctl.receiveMsg91(req, 'nope')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller('s3cret').ctl.receiveMsg91(req, undefined)).rejects.toBeInstanceOf(ForbiddenException);
    const { ctl, inbound } = controller('');
    await expect(ctl.receiveMsg91(req, '')).rejects.toBeInstanceOf(ForbiddenException);
    expect(inbound.handleMsg91).not.toHaveBeenCalled();
  });
});
