import { WhatsAppService, WA_TEMPLATES } from '../../src/whatsapp/whatsapp.service';

/**
 * Outbound WhatsApp through MSG91 — template sends only.
 *
 * Meta drops free text to anyone who has not messaged the business number in
 * the last 24 hours, so every business-initiated send is one of the approved
 * templates in `WA_TEMPLATES`, with its parameters in MSG91's `body_N` shape.
 */
describe('WhatsAppService (MSG91)', () => {
  const ALERT = 'Asha Verma pressed SOS on job HK-J-0042. Call +919876543210. Open the queue: https://homekrafted.in/admin/sos';

  function serviceWith(config: Record<string, string> = {}) {
    const values: Record<string, string> = {
      'whatsapp.msg91AuthKey': 'real-authkey',
      'whatsapp.integratedNumber': '+1 555 801 9062',
      ...config,
    };
    return new WhatsAppService({ get: (key: string) => values[key] } as never);
  }

  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: 'success', hasError: false, request_id: 'r1' }) });
    global.fetch = fetchMock as never;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const sent = () => {
    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string>; body: string }];
    return { url, headers: init.headers, body: JSON.parse(init.body) };
  };
  const template = () => sent().body.payload.template;

  it('sends the SOS alert as the hk_sos_alert template, the alert line its one parameter', async () => {
    const result = await serviceWith().sendSosAlert('+91 98765 00099', ALERT, { sosId: 's1' });

    expect(result).toEqual({ mock: false, messageId: 'r1' });
    const { url, headers, body } = sent();
    expect(url).toBe('https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/');
    expect(headers.authkey).toBe('real-authkey');
    expect(body.integrated_number).toBe('15558019062');
    expect(body.content_type).toBe('template');
    expect(template().name).toBe(WA_TEMPLATES.sosAlert);
    expect(template().to_and_components).toEqual([{ to: ['919876500099'], components: { body_1: { type: 'text', value: ALERT } } }]);
  });

  it('puts the OTP code in the body and in the copy-code button', async () => {
    await serviceWith().sendOtp('+919876500099', '482913');
    expect(template().name).toBe(WA_TEMPLATES.otp);
    expect(template().to_and_components[0].components).toEqual({
      body_1: { type: 'text', value: '482913' },
      button_1: { subtype: 'url', type: 'text', value: '482913' },
    });
  });

  it('routes a notification to the template for its category, and flattens newlines Meta would refuse', async () => {
    await serviceWith().sendNotice('+919876500099', 'wallet', 'Refund for order HK-1', 'Rs 649 credited.\n\nSee wallet.');
    expect(template().name).toBe(WA_TEMPLATES.walletNotice);
    expect(template().to_and_components[0].components).toEqual({
      body_1: { type: 'text', value: 'Refund for order HK-1' },
      body_2: { type: 'text', value: 'Rs 649 credited. See wallet.' },
    });

    fetchMock.mockClear();
    await serviceWith().sendNotice('+919876500099', 'order', 'New order HK-2', '2 x coaster set');
    expect(template().name).toBe(WA_TEMPLATES.orderNotice);
  });

  it('sends nothing for categories without a template — account and promo stay on email and in-app', async () => {
    for (const category of ['account', 'meals', 'promo']) {
      expect(await serviceWith().sendNotice('+919876500099', category, 'Title', 'Body')).toBeNull();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is a logged stub, never a request, while MSG91 is unconfigured', async () => {
    expect(await serviceWith({ 'whatsapp.msg91AuthKey': '' }).sendSosAlert('+919876500099', ALERT)).toEqual({ mock: true });
    expect(await serviceWith({ 'whatsapp.msg91AuthKey': 'placeholder_msg91_authkey' }).sendOtp('+919876500099', '1')).toEqual({ mock: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses loudly on an HTTP error and on a 200 that MSG91 marks as failed', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({ status: 'fail' }) });
    await expect(serviceWith().sendSosAlert('+919876500099', ALERT)).rejects.toThrow(/WhatsApp send failed \(401\)/);

    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ status: 'fail', hasError: true, errors: 'template not approved' }) });
    await expect(serviceWith().sendSosAlert('+919876500099', ALERT)).rejects.toThrow(/WhatsApp send failed \(200\)/);
  });
});
