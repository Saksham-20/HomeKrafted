import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationCategory, Prisma } from '@prisma/client';
import { AppConfig } from '../config/configuration';
import { PrismaService } from '../prisma/prisma.service';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { SmsProviderService } from './providers/sms.provider';
import { EmailProviderService } from './providers/email.provider';
import { mapNotification } from './notifications.mapper';

export interface DeliverNotificationInput {
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  refType?: string;
  refId?: string;
  /** Used for SMS/WhatsApp only when the account itself has no phone — e.g. an email-only buyer's own delivery-address phone. */
  fallbackPhone?: string;
  /**
   * Only these channels (each still gated by the user's preference).
   * For a message whose external copy another path already sent — the
   * approval welcome went out as a second email beside the invite.
   */
  channels?: ChannelKey[];
}

export type ChannelKey = 'sms' | 'whatsapp' | 'email' | 'inapp';

/**
 * Turns a notification "event" into actual per-channel deliveries, gated
 * by the target user's `NotificationPreference` for that category — the
 * piece `NotificationsService`'s doc comment flagged as owed to M9
 * ("nothing here sends anything" until now). Callers across the app
 * (wallet ledger events, order/laundry/snack status changes, promos)
 * call `deliver()` instead of writing a bare `prisma.notification.create`
 * — that keeps "does this actually go out" a single, testable seam.
 *
 * One `Notification` row is persisted **per channel actually delivered**
 * — a wallet event with both `sms` and `email` toggled on for that user
 * produces two inbox rows, `channel: "sms"` and `channel: "email"`, so
 * the inbox reflects exactly what went out rather than one row standing
 * in for an ambiguous "all enabled channels." `inapp` never calls an
 * external provider — being "delivered" *is* the persisted row itself.
 * A channel with no contact info on file (no `phone` for sms/whatsapp,
 * no `email` for email) is skipped with a debug log, not an error — the
 * user simply hasn't given us a way to reach them that way yet.
 *
 * One channel's provider throwing (a real, mis-configured, or
 * rate-limited account) is caught and logged per-channel — it never
 * blocks the other enabled channels from still being attempted, and
 * never throws back to the caller (a failed SMS shouldn't roll back the
 * wallet credit / order status transition that triggered it).
 */
@Injectable()
export class NotificationsDeliveryService {
  private readonly logger = new Logger(NotificationsDeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsProviderService,
    private readonly whatsapp: WhatsAppService,
    private readonly email: EmailProviderService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async deliver(input: DeliverNotificationInput) {
    const user = await this.prisma.user.findUnique({ where: { id: input.userId } });
    if (!user) {
      this.logger.warn(`deliver() called for unknown user ${input.userId} — skipped`);
      return [];
    }

    const preference = await this.getOrCreatePreference(input.userId, input.category);
    const channels: Array<{ key: ChannelKey; enabled: boolean }> = [
      { key: 'sms', enabled: preference.sms },
      { key: 'whatsapp', enabled: preference.whatsapp },
      { key: 'email', enabled: preference.email },
      { key: 'inapp', enabled: preference.inapp },
    ];

    const created = [];
    for (const channel of channels) {
      if (!channel.enabled) continue;
      if (input.channels && !input.channels.includes(channel.key)) continue;

      const sent = await this.sendOnChannel(channel.key, user, input);
      if (!sent) continue;

      // Persisting the inbox row is not exempt from the class doc's "never
      // throws back to the caller" — a transient DB error here must not
      // abort the loop and silently drop every channel after this one.
      try {
        const row = await this.prisma.notification.create({
          data: {
            userId: input.userId,
            channel: channel.key,
            category: input.category,
            title: input.title,
            body: input.body,
            refType: input.refType,
            refId: input.refId,
          },
        });
        created.push(mapNotification(row));
      } catch (err) {
        this.logger.error(
          `Failed to record ${channel.key} notification for user ${input.userId}: ${(err as Error).message}`,
        );
      }
    }

    return created;
  }

  /** Returns `false` when the channel should be skipped entirely (no contact info, or the provider call failed) — the caller then persists nothing for it. */
  private async sendOnChannel(
    channel: ChannelKey,
    user: { id: string; name: string; phone: string | null; email: string | null },
    input: DeliverNotificationInput,
  ): Promise<boolean> {
    const phone = user.phone ?? input.fallbackPhone ?? null;
    try {
      if (channel === 'inapp') return true;

      if (channel === 'sms') {
        if (!phone) return this.skipNoContact(channel, user.id);
        await this.sms.send(phone, `${input.title}: ${input.body}`);
        return true;
      }

      if (channel === 'whatsapp') {
        if (!phone) return this.skipNoContact(channel, user.id);
        // `null` = no WhatsApp template for this category (only order/wallet have one) — nothing sent, so no row.
        return (await this.whatsapp.sendNotice(phone, input.category, input.title, input.body)) !== null;
      }

      if (channel === 'email') {
        if (!user.email) return this.skipNoContact(channel, user.id);
        // Branded, and with a way back into the site (2026-09-04). The
        // same notification used to leave as `title` + one line of plain
        // text with no link in it, so the commonest reply to an order
        // email was somebody asking where to look.
        await this.email.sendTemplate(user.email, input.title, {
          heading: input.title,
          greeting: user.name ? `Hi ${user.name.split(' ')[0]},` : undefined,
          paragraphs: [input.body],
          button: this.linkFor(input),
          footnote:
            input.category === 'promo'
              ? 'You are getting this because you opted in to offers. Change what we send you at ' +
                `${this.siteUrl()}/account/notifications.`
              : 'You are getting this because it is about your account or an order. ' +
                `Choose how we reach you at ${this.siteUrl()}/account/notifications.`,
        });
        return true;
      }

      return false;
    } catch (err) {
      this.logger.error(`${channel} delivery failed for user ${user.id}: ${(err as Error).message}`);
      return false;
    }
  }

  private siteUrl(): string {
    return this.config.get('siteUrl', { infer: true });
  }

  /**
   * Where this message's button goes.
   *
   * Driven off `refType`, which every caller already sets, rather than a
   * per-caller URL field nobody would remember to fill in. An unknown
   * ref lands on the account page, which is never wrong — and never a
   * dead link, which a guessed deep URL would be.
   */
  private linkFor(input: DeliverNotificationInput): { label: string; url: string } {
    const site = this.siteUrl();
    if (input.refType === 'order' && input.refId) {
      return { label: 'Track your order', url: `${site}/account/orders/${input.refId}` };
    }
    // A HomeKrafter's copy of an order (new / cancelled / status) — it used
    // to say "Track your order" and open the *buyer's* order page.
    if (input.refType === 'sellerOrder' && input.refId) {
      return { label: 'Open the order', url: `${site}/seller/orders/${input.refId}` };
    }
    if (input.refType === 'mealSubscription' && input.refId) {
      return { label: 'View your meal plan', url: `${site}/account/subscriptions` };
    }
    if (input.refType === 'product' && input.refId) {
      return { label: 'See it', url: `${site}/product/${encodeURIComponent(input.refId)}` };
    }
    if (input.refType === 'sellerInvites') {
      return { label: 'Invite a maker', url: `${site}/seller/invite` };
    }
    if (input.refType === 'review') {
      return { label: 'Read the review', url: `${site}/seller/reviews` };
    }
    if (input.category === 'wallet') {
      return { label: 'Open your wallet', url: `${site}/wallet` };
    }
    if (input.category === 'order') {
      return { label: 'View your orders', url: `${site}/account/orders` };
    }
    return { label: 'Open Homekrafted', url: `${site}/account/notifications` };
  }

  private skipNoContact(channel: ChannelKey, userId: string): false {
    this.logger.debug(`Skipping ${channel} for user ${userId} — no ${channel === 'email' ? 'email' : 'phone'} on file`);
    return false;
  }

  /**
   * Read-then-create on a unique key, made safe for the concurrency this
   * service is actually called with.
   *
   * `deliver()` runs concurrently by design — `OrderNotificationsService`
   * fans out over `Promise.all`, and `OrdersService.create` fires two
   * `void` deliveries back to back. Two of those landing on the same
   * `(userId, category)` before either has written the row means both miss
   * the `findUnique` and both `create`; Postgres rejects the loser with
   * P2002.
   *
   * That threw out of `deliver()` and, because every caller `void`s it, the
   * failure was invisible and the **whole** notification was dropped — not
   * one channel of it. It was showing up as an e2e flake on a different
   * test each run, which is the same bug wearing a different hat: the
   * message a buyer or a kitchen was owed simply never arrived.
   *
   * Losing the race is the ordinary case, not an error: the row the other
   * caller just wrote is exactly the one this call wanted.
   */
  private async getOrCreatePreference(userId: string, category: NotificationCategory) {
    const where = { userId_category: { userId, category } };

    try {
      const existing = await this.prisma.notificationPreference.findUnique({ where });
      if (existing) return existing;

      try {
        return await this.prisma.notificationPreference.create({
          data: { userId, category, ...defaultChannelsFor(category) },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          return await this.prisma.notificationPreference.findUniqueOrThrow({ where });
        }
        throw err;
      }
    } catch (err) {
      // A genuine DB error here — not the ordinary create-race P2002
      // handled above — must not bubble out of `deliver()`: the class doc
      // promises the caller never has to guard against this. Fall back to
      // the category's documented defaults instead of rethrowing, so a
      // transient failure to read/persist a preference row degrades to
      // "deliver on the defaults" rather than aborting the whole
      // notification (and every channel after it).
      this.logger.error(
        `Failed to load or create notification preference for user ${userId}/${category}: ${(err as Error).message}`,
      );
      return { ...defaultChannelsFor(category) };
    }
  }
}

/**
 * What a category is switched on to before anyone touches the toggles
 * (M18).
 *
 * The schema's column defaults are a single set — `inapp` only — which was
 * right while nothing could actually send. It is wrong now: an order
 * confirmation nobody sees until they next open the site is not a
 * confirmation, and in India the message people actually read is WhatsApp.
 *
 * The split is **transactional versus marketing**, not "important versus
 * unimportant". Anything the person is waiting for — an order, a laundry
 * pickup, a snack list, money moving, a security event — reaches them
 * where they are. `promo` stays in-app only, because opting somebody into
 * marketing on a channel as personal as WhatsApp is how a brand gets
 * blocked, and blocking is per-sender rather than per-message: one promo
 * costs every future order update to that person.
 *
 * Every one of these is a *default*, changeable per category at
 * `/account/notifications`.
 */
export function defaultChannelsFor(category: NotificationCategory): {
  sms: boolean;
  whatsapp: boolean;
  email: boolean;
  inapp: boolean;
} {
  if (category === 'promo') {
    return { sms: false, whatsapp: false, email: false, inapp: true };
  }
  // SMS stays off: it duplicates WhatsApp at a per-message cost, and the
  // OTP path is the only place a text is genuinely the right channel.
  return { sms: false, whatsapp: true, email: true, inapp: true };
}
