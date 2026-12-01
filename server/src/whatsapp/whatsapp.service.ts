import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';

/** Mirrors `client/lib/messaging.ts#OrderStatusUpdate` server-side, plus the seller-portal's `SnackOrderStatus` enum members (`out_for_delivery`, underscored) — `sendStatus` accepts either spelling. */
export type WhatsAppStatusState =
  | 'received'
  | 'accepted'
  | 'out_for_delivery'
  | 'out-for-delivery'
  | 'delivered'
  | 'cancelled';

export interface WhatsAppRecipient {
  /** Any format — non-digits are stripped before calling MSG91, same as `buildWhatsAppLink`. */
  phone: string;
  name?: string;
}

export interface WhatsAppSendResult {
  /** `true` when this was a logged stub (placeholder creds), not a real Graph API call. */
  mock: boolean;
  messageId?: string;
}

const STATUS_COPY: Record<string, string> = {
  received: "we've received your order",
  accepted: 'your order has been accepted and is being prepared',
  out_for_delivery: 'your order is out for delivery',
  'out-for-delivery': 'your order is out for delivery',
  delivered: 'your order has been delivered — enjoy!',
  cancelled: 'your order has been cancelled',
};

/**
 * The approved templates on our WABA in MSG91 (2026-11-21). Each name is
 * coupled to the number and order of `{{n}}` parameters its body takes, so
 * they are constants, not env: renaming one is a code change either way.
 * Business-initiated WhatsApp is template-only — Meta drops free text to
 * anybody who has not messaged us in the last 24 hours.
 */
export const WA_TEMPLATES = {
  /** {{1}} name, {{2}} order ref, {{3}} status line. */
  orderUpdate: 'hk_order_update',
  /** {{1}} the whole SOS alert line. */
  sosAlert: 'hk_sos_alert',
  /** Authentication: {{1}} the code, repeated as the copy-code button's value. */
  otp: 'hk_otp',
  /** {{1}} title, {{2}} body — only `order` and `wallet` have one; Meta classed every generic "account update" wording as Marketing. */
  orderNotice: 'hk_order_notice',
  walletNotice: 'hk_wallet_notice',
} as const;

const MSG91_URL = 'https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/';
const PLACEHOLDER_AUTHKEY = 'placeholder_msg91_authkey';

/** Meta refuses a template parameter that is empty or carries newlines/tabs/runs of spaces. */
function param(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat || '-';
}

/**
 * Outbound WhatsApp through MSG91 (our BSP) — template sends only. With
 * `MSG91_AUTHKEY`/`MSG91_WHATSAPP_NUMBER` unset it degrades to a **clearly
 * marked logged stub** (same convention as `PaymentsService.isMockMode`), so
 * no pretend-success can be mistaken for a real send.
 *
 * Callers: `SellerSnackOrdersService.advance` + `WhatsAppInboundService`
 * (`sendStatus`), `SosNotifierService` (`sendSosAlert`),
 * `NotificationsDeliveryService` (`sendNotice`), `OtpService` (`sendOtp`).
 */
@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);

  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  isMockMode(): boolean {
    const authKey = this.config.get('whatsapp.msg91AuthKey', { infer: true });
    const number = this.config.get('whatsapp.integratedNumber', {
      infer: true,
    });
    return !authKey || !number || authKey === PLACEHOLDER_AUTHKEY;
  }

  /** A status update about `orderRef` to `recipient`. */
  async sendStatus(recipient: WhatsAppRecipient, orderRef: string, state: WhatsAppStatusState): Promise<WhatsAppSendResult> {
    const statusText = STATUS_COPY[state] ?? state;
    return this.sendTemplate(
      recipient.phone,
      WA_TEMPLATES.orderUpdate,
      { body: [recipient.name ?? 'there', orderRef, statusText] },
      { orderRef, state },
    );
  }

  /** A rider's SOS alert to an admin — one body parameter, the alert line. */
  async sendSosAlert(to: string, text: string, meta?: Record<string, unknown>): Promise<WhatsAppSendResult> {
    return this.sendTemplate(to, WA_TEMPLATES.sosAlert, { body: [text] }, meta);
  }

  /** A sign-in code. The code also fills the template's copy-code button. */
  async sendOtp(to: string, code: string): Promise<WhatsAppSendResult> {
    return this.sendTemplate(to, WA_TEMPLATES.otp, {
      body: [code],
      button: code,
    });
  }

  /**
   * A `deliver()` notification. Only `order` and `wallet` have a template;
   * every other category (account, meals, promo, …) returns `null` — not
   * sent on WhatsApp, email and in-app carry it. Owner decision 2026-11-21:
   * Meta classed the generic account template as Marketing (~6× the cost).
   */
  async sendNotice(to: string, category: string, title: string, body: string): Promise<WhatsAppSendResult | null> {
    const name = category === 'order' ? WA_TEMPLATES.orderNotice : category === 'wallet' ? WA_TEMPLATES.walletNotice : null;
    if (!name) return null;
    return this.sendTemplate(to, name, { body: [title, body] }, { category });
  }

  private async sendTemplate(
    to: string,
    templateName: string,
    params: { body: string[]; button?: string },
    meta?: Record<string, unknown>,
  ): Promise<WhatsAppSendResult> {
    const digits = to.replace(/\D/g, '');

    if (this.isMockMode()) {
      // The OTP code is never logged here; `OtpService` logs its own stub line in dev.
      const shown = templateName === WA_TEMPLATES.otp ? ['<code>'] : params.body;
      this.logger.warn(
        `[WHATSAPP STUB — not sent, MSG91_AUTHKEY/MSG91_WHATSAPP_NUMBER unset] to=${digits} template="${templateName}" params=${JSON.stringify(
          shown,
        )}${meta ? ` meta=${JSON.stringify(meta)}` : ''}`,
      );
      return { mock: true };
    }

    const components: Record<string, Record<string, string>> = {};
    params.body.forEach((value, i) => (components[`body_${i + 1}`] = { type: 'text', value: param(value) }));
    if (params.button !== undefined)
      components.button_1 = {
        subtype: 'url',
        type: 'text',
        value: params.button,
      };

    const res = await fetch(MSG91_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: this.config.get('whatsapp.msg91AuthKey', { infer: true }),
      },
      body: JSON.stringify({
        integrated_number: this.config.get('whatsapp.integratedNumber', { infer: true }).replace(/\D/g, ''),
        content_type: 'template',
        payload: {
          messaging_product: 'whatsapp',
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'en', policy: 'deterministic' },
            to_and_components: [{ to: [digits], components }],
          },
        },
      }),
    });

    // MSG91 can answer 200 with `{ status: "fail" }` / `hasError: true` — both are refusals.
    const json = (await res.json().catch(() => null)) as {
      status?: string;
      hasError?: boolean;
      request_id?: string;
    } | null;
    if (!res.ok || !json || json.status === 'fail' || json.hasError) {
      this.logger.error(`WhatsApp send to ${digits} (${templateName}) failed (${res.status}): ${JSON.stringify(json)}`);
      throw new Error(`WhatsApp send failed (${res.status})`);
    }
    return { mock: false, messageId: json.request_id };
  }
}
