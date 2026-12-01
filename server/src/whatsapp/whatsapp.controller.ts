import { BadRequestException, Controller, ForbiddenException, Get, Headers, HttpCode, HttpStatus, Post, Query, RawBodyRequest, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { AppConfig } from '../config/configuration';
import { WhatsAppInboundService } from './whatsapp-inbound.service';
import { verifyMetaSignature } from './whatsapp-signature.util';

/**
 * Meta's WhatsApp Cloud API webhook — mirrors `PaymentsController`'s
 * Razorpay webhook pattern: `@Public()` (Meta's servers, not a signed-in
 * user) + `@SkipThrottle()` (legitimate delivery retries shouldn't trip
 * the per-IP limit), with everything about the request's authenticity
 * resting on `verifyMetaSignature` inside `POST`, not on Nest's own
 * guards.
 */
@Controller('whatsapp/webhook')
export class WhatsAppWebhookController {
  constructor(
    private readonly config: ConfigService<AppConfig, true>,
    private readonly inbound: WhatsAppInboundService,
  ) {}

  /**
   * Meta's one-time subscription verification handshake (run once when
   * the webhook URL is registered in the App Dashboard, and again any
   * time the subscription is re-verified): echoes back `hub.challenge`
   * only if `hub.verify_token` matches `WHATSAPP_VERIFY_TOKEN` exactly.
   */
  @Public()
  @SkipThrottle()
  @Get()
  verify(
    @Query('hub.mode') mode: string | undefined,
    @Query('hub.verify_token') verifyToken: string | undefined,
    @Query('hub.challenge') challenge: string | undefined,
    @Res() res: Response,
  ): void {
    const expected = this.config.get('whatsapp.verifyToken', { infer: true });
    if (mode === 'subscribe' && challenge && expected && verifyToken === expected) {
      res.status(HttpStatus.OK).send(challenge);
      return;
    }
    res.status(HttpStatus.FORBIDDEN).send('verification failed');
  }

  /**
   * Inbound messages + outbound delivery/read statuses. Needs the
   * **raw** body bytes (`req.rawBody`, wired globally in `main.ts`) to
   * verify `X-Hub-Signature-256` before trusting anything — an invalid
   * or missing signature is rejected `400` with nothing parsed or acted
   * on (no `SnackOrder` write, no state change of any kind).
   */
  @Public()
  @SkipThrottle()
  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature?: string,
  ): Promise<{ received: boolean }> {
    if (!req.rawBody) {
      throw new BadRequestException('Raw body unavailable — check main.ts rawBody wiring');
    }

    const appSecret = this.config.get('whatsapp.appSecret', { infer: true });
    if (!verifyMetaSignature(req.rawBody, signature, appSecret)) {
      throw new BadRequestException('Invalid webhook signature');
    }

    let payload: unknown;
    try {
      payload = JSON.parse(req.rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Malformed webhook payload');
    }

    await this.inbound.handle(payload);
    return { received: true };
  }

  /**
   * MSG91's inbound webhook ("Webhook (New)" → On Inbound Request
   * Received), `POST /whatsapp/webhook/msg91`. MSG91 signs nothing, so
   * the configured custom header `x-hk-webhook-token` must equal
   * `MSG91_WEBHOOK_TOKEN`; unset token = every call refused, never open.
   * A 4xx pauses the webhook on MSG91's side — only a misconfiguration
   * ever gets one.
   */
  @Public()
  @SkipThrottle()
  @Post('msg91')
  @HttpCode(HttpStatus.OK)
  async receiveMsg91(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hk-webhook-token') token?: string,
  ): Promise<{ received: boolean }> {
    const expected = this.config.get('whatsapp.msg91WebhookToken', { infer: true });
    if (!expected || !token || !sameSecret(token, expected)) {
      throw new ForbiddenException('Invalid webhook token');
    }

    let payload: unknown = req.body;
    if (req.rawBody?.length) {
      try {
        payload = JSON.parse(req.rawBody.toString('utf8'));
      } catch {
        throw new BadRequestException('Malformed webhook payload');
      }
    }

    await this.inbound.handleMsg91(payload, this.config.get('whatsapp.integratedNumber', { infer: true }));
    return { received: true };
  }
}

/** Constant-time compare of two secrets of any length (hashing equalises the lengths). */
function sameSecret(a: string, b: string): boolean {
  const digest = (v: string) => createHash('sha256').update(v).digest();
  return timingSafeEqual(digest(a), digest(b));
}
