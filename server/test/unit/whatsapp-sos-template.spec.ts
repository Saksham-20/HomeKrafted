import { WhatsAppService } from '../../src/whatsapp/whatsapp.service';

/**
 * The rider SOS alert to an admin over WhatsApp.
 *
 * Meta refuses free-form text to a recipient who has not messaged the
 * business number in the last 24 hours, which is most admins — so with real
 * credentials and no template the alert's WhatsApp leg fails for them, and
 * only an approved template gets through. `WHATSAPP_SOS_TEMPLATE` is that
 * template's name; unset, the alert goes as a plain-text message exactly as
 * before (and email/SMS remain the channels that reliably reach an admin).
 */
describe('WhatsAppService.sendSosAlert', () => {
  const ALERT = 'Asha Verma pressed SOS on job HK-J-0042. Call +919876543210. Open the queue: https://homekrafted.in/admin/sos';

  function serviceWith(config: Record<string, string>) {
    const values: Record<string, string> = {
      'whatsapp.token': 'real-token',
      'whatsapp.phoneNumberId': '1234567890',
      'whatsapp.apiVersion': 'v20.0',
      'whatsapp.sosTemplate': '',
      ...config,
    };
    return new WhatsAppService({ get: (key: string) => values[key] } as never);
  }

  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: 'wamid.1' }] }) });
    global.fetch = fetchMock as never;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const sentBody = () => JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body);

  it('with no template configured, sends the alert as a plain text message — the behaviour before the template existed', async () => {
    const service = serviceWith({});
    await service.sendSosAlert('+91 98765 00099', ALERT, { sosId: 's1' });

    expect(sentBody()).toEqual({ messaging_product: 'whatsapp', to: '919876500099', type: 'text', text: { body: ALERT } });
  });

  it('with a template configured, sends that template with the whole alert line as its one body parameter, and no free text', async () => {
    const service = serviceWith({ 'whatsapp.sosTemplate': 'rider_sos_alert' });
    await service.sendSosAlert('+91 98765 00099', ALERT, { sosId: 's1' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody()).toEqual({
      messaging_product: 'whatsapp',
      to: '919876500099',
      type: 'template',
      template: {
        name: 'rider_sos_alert',
        language: { code: 'en_US' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: ALERT }] }],
      },
    });
  });

  it('is a logged stub, never a request, while the credentials are still placeholders — with or without a template', async () => {
    const stubbed = { 'whatsapp.token': 'placeholder_whatsapp_token', 'whatsapp.phoneNumberId': 'placeholder_phone_number_id' };
    expect(await serviceWith(stubbed).sendSosAlert('+919876500099', ALERT)).toEqual({ mock: true });
    expect(await serviceWith({ ...stubbed, 'whatsapp.sosTemplate': 'rider_sos_alert' }).sendSosAlert('+919876500099', ALERT)).toEqual({ mock: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still refuses loudly when Meta refuses the send — a rejected template is an error, not a quiet success', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, text: async () => '{"error":"template not found"}' });
    await expect(serviceWith({ 'whatsapp.sosTemplate': 'not_approved_yet' }).sendSosAlert('+919876500099', ALERT)).rejects.toThrow(
      /WhatsApp send failed \(400\)/,
    );
  });
});
