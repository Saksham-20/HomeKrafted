import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';
import { PrismaService } from '../prisma/prisma.service';
import { EmailProviderService } from '../notifications/providers/email.provider';
import { SmsProviderService } from '../notifications/providers/sms.provider';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { buildSosMessage, SosAlert, SosMessage } from './sos';
import { ALERT_NAME_MAX, plainLabel } from './notification-text';

/** More admins than this holding `riders` is a mis-grant, not a rota — and each is up to three provider calls. */
const MAX_ADMINS_NOTIFIED = 25;

interface Recipient {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
}

/**
 * Wakes every admin who holds the `riders` scope when a rider presses SOS
 * (R4). The **direct** path in `docs/NOTIFICATIONS.md` §1, not `deliver()`:
 * it deliberately ignores `NotificationPreference`.
 *
 * **Why preferences do not apply.** They exist so a person can quiet
 * marketing and order chatter. An admin who switched off "account"
 * WhatsApp last month did not thereby ask not to hear that a rider is in
 * danger — the same reasoning that keeps a password reset and a
 * HomeKrafter's invite off the preference machinery. Nothing here reads
 * that table.
 *
 * **Two tiers, and only one of them is awaited.**
 *  1. **The in-app inbox row** — a database write, done before the rider's
 *     request returns, one per admin. It is what an admin sees on their
 *     next look at the panel, and what a test can assert on without
 *     waiting for a network.
 *  2. **Email, SMS and WhatsApp**, each to every recipient who has an
 *     address/number, "on every channel configured": a provider with no
 *     key is a logged stub, so an unconfigured channel is simply a no-op,
 *     never an error. These run **after** the response is on its way —
 *     three provider round-trips per admin is seconds, and the rider's app
 *     needs the reply to know the alert landed. One channel failing never
 *     stops another, and none of it ever throws: **the `RiderSosEvent` row
 *     is the source of truth**, and a failed message changes nothing about
 *     it.
 *
 * An SOS that reaches nobody — no admin holds `riders`, or the lookup
 * fails — is logged at `error`, loudly, because that is a real rider with
 * an alert that no human was told about.
 */
@Injectable()
export class SosNotifierService {
  private readonly logger = new Logger(SosNotifierService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppConfig, true>,
    private readonly email: EmailProviderService,
    private readonly sms: SmsProviderService,
    private readonly whatsapp: WhatsAppService,
  ) {}

  /** Returns how many admins the alert was addressed to. Never throws. */
  async notifyAdmins(alert: SosAlert): Promise<{ recipients: number }> {
    let recipients: Recipient[];
    try {
      recipients = await this.prisma.user.findMany({
        where: { role: 'admin', suspended: false, adminScopes: { has: 'riders' } },
        select: { id: true, name: true, email: true, phone: true },
        orderBy: { createdAt: 'asc' },
        take: MAX_ADMINS_NOTIFIED,
      });
    } catch (err) {
      this.logger.error(`SOS ${alert.sosId}: could not look up admins to notify — nobody was told. ${String(err)}`);
      return { recipients: 0 };
    }

    if (recipients.length === 0) {
      this.logger.error(
        // A rider's name is text the rider typed, going into a log line an
        // operator reads as the server's own words — so it is cleaned the
        // way it is before it reaches an admin's phone (`plainLabel`): no
        // line break to start a fake log line, no link, no control character.
        `SOS ${alert.sosId} from rider "${plainLabel(alert.riderName, ALERT_NAME_MAX)}" reached NOBODY: no admin holds the riders scope. ` +
          `The alert is in the queue at /admin/sos.`,
      );
      return { recipients: 0 };
    }

    const message = buildSosMessage(alert, this.siteUrl());
    await this.writeInbox(alert, message, recipients);

    // Deliberately not awaited: see the class comment. `catch` because an
    // unhandled rejection from a floating promise takes the process down.
    void this.sendExternal(alert, message, recipients).catch((err) =>
      this.logger.error(`SOS ${alert.sosId}: external notification run failed: ${String(err)}`),
    );

    return { recipients: recipients.length };
  }

  private async writeInbox(alert: SosAlert, message: SosMessage, recipients: Recipient[]): Promise<void> {
    try {
      await this.prisma.notification.createMany({
        data: recipients.map((admin) => ({
          userId: admin.id,
          channel: 'inapp' as const,
          // `account`, the same category the other admin alerts use. It is
          // only a label here — nothing reads the preference for it.
          category: 'account' as const,
          title: message.title,
          body: message.short,
          refType: 'riderSos',
          refId: alert.sosId,
        })),
      });
    } catch (err) {
      this.logger.error(`SOS ${alert.sosId}: could not write the in-app alert: ${String(err)}`);
    }
  }

  private async sendExternal(alert: SosAlert, message: SosMessage, recipients: Recipient[]): Promise<void> {
    await Promise.allSettled(
      recipients.flatMap((admin) => [
        this.sendEmail(alert, message, admin),
        this.sendSms(alert, message, admin),
        this.sendWhatsApp(alert, message, admin),
      ]),
    );
  }

  private async sendEmail(alert: SosAlert, message: SosMessage, admin: Recipient): Promise<void> {
    if (!admin.email) return;
    try {
      // Through the shared shell (`email-template.ts`), so it goes as HTML
      // and text both, like every other message we send.
      await this.email.sendTemplate(admin.email, message.title, {
        heading: message.title,
        greeting: admin.name ? `Hi ${admin.name.split(' ')[0]},` : undefined,
        paragraphs: message.paragraphs,
        facts: message.facts,
        button: { label: 'Open the SOS queue', url: message.queueUrl },
        footnote:
          'You are getting this because you hold the riders section of the Homekrafted admin panel. ' +
          'Safety alerts are always sent and cannot be turned off in notification settings.',
      });
    } catch (err) {
      this.logger.error(`SOS ${alert.sosId}: email to admin ${admin.id} failed: ${String(err)}`);
    }
  }

  private async sendSms(alert: SosAlert, message: SosMessage, admin: Recipient): Promise<void> {
    if (!admin.phone) return;
    try {
      await this.sms.send(admin.phone, message.short);
    } catch (err) {
      this.logger.error(`SOS ${alert.sosId}: SMS to admin ${admin.id} failed: ${String(err)}`);
    }
  }

  /**
   * Best-effort until `WHATSAPP_SOS_TEMPLATE` is set: Meta only delivers
   * free-form text to somebody who messaged the business number in the last
   * 24 hours, which most admins have not, so email and SMS are the channels
   * an SOS reliably reaches an admin on (`WhatsAppService.sendSosAlert`).
   */
  private async sendWhatsApp(alert: SosAlert, message: SosMessage, admin: Recipient): Promise<void> {
    if (!admin.phone) return;
    try {
      await this.whatsapp.sendSosAlert(admin.phone, message.short, { sosId: alert.sosId });
    } catch (err) {
      this.logger.error(`SOS ${alert.sosId}: WhatsApp to admin ${admin.id} failed: ${String(err)}`);
    }
  }

  private siteUrl(): string {
    return this.config.get('siteUrl', { infer: true });
  }
}
