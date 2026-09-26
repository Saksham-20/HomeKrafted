/**
 * Typed config shape read via `@nestjs/config`'s `ConfigService`. Values
 * come from `process.env` (populated from `.env` in dev, real env vars in
 * prod) — see `.env.example` for every key + its purpose.
 */
export interface AppConfig {
  nodeEnv: string;
  port: number;
  clientOrigin: string[];
  /**
   * Public origin of the web app, for links the server *sends* (password
   * reset today). Distinct from `clientOrigin`, which is a CORS allowlist
   * and may hold several entries — a link needs exactly one, and it must
   * be the canonical one, so it gets its own key rather than
   * `clientOrigin[0]`.
   */
  siteUrl: string;
  database: {
    url: string;
  };
  jwt: {
    accessSecret: string;
    accessTtl: string;
    refreshSecret: string;
    refreshTtl: string;
  };
  otp: {
    ttlSeconds: number;
    /** Named `codeLength`, not `length` — a nested config key literally
     * named `length` breaks `@nestjs/config`'s typed dotted-path inference
     * (it collides with `Array`/`String`'s built-in `.length`). */
    codeLength: number;
    /**
     * A fixed code that verifies without a real SMS, for testing the OTP
     * flow while `TWILIO_*` is still a placeholder.
     *
     * **Only ever accepted for a number in `testPhones`.** A bypass that
     * worked for any number would be a total authentication bypass: phone
     * OTP creates the account if none exists, so one guessed code would
     * sign the guesser in as *anybody*, including a HomeKrafter whose
     * payouts they could then redirect. Both halves must be set or the
     * bypass stays off. `OtpService` additionally refuses to apply it to
     * an admin account.
     */
    testCode: string;
    /** E.164-ish phone numbers the `testCode` is accepted for. Empty = bypass disabled. */
    testPhones: string[];
  };
  social: {
    /**
     * Google OAuth client ids accepted as the `aud` of an id-token.
     *
     * A **list**, because `server/` is shared with the native apps and
     * Google issues one client id per platform. The first entry is the
     * web one and is what `GET /auth/social/config` hands the browser.
     * Empty = Google sign-in is off: the endpoint answers 503 and no
     * button renders.
     */
    google: { clientIds: string[] };
    /** Apple Services ids, same shape and same rules as Google's. */
    apple: { serviceIds: string[] };
    /**
     * Points JWKS fetching at a local key set so the e2e suite can mint
     * tokens it controls. **Refused in production by `validateEnv`** — a
     * knob that redirects where signing keys come from is a mint-your-own
     * -Google bypass, which is precisely the hole this whole feature
     * exists to close. It replaces only the URL; issuer and audience stay
     * real, so "a wrong-issuer token is refused" stays testable.
     */
    jwksUrlOverride: string;
  };
  razorpay: {
    keyId: string;
    keySecret: string;
    webhookSecret: string;
  };
  shadowfax: {
    apiToken: string;
    baseUrl: string;
    callbackToken: string;
    enabled: boolean;
    pollSeconds: number;
  };
  whatsapp: {
    token: string;
    phoneNumberId: string;
    verifyToken: string;
    appSecret: string;
    apiVersion: string;
    /** Optional approved template name for status sends — falls back to a plain-text message when unset (see `WhatsAppService`). */
    statusTemplate: string;
    /** Optional approved template name for the rider SOS alert to admins — plain-text session message when unset, which Meta only delivers inside the 24h window (see `WhatsAppService.sendSosAlert`). */
    sosTemplate: string;
  };
  sms: {
    /** Twilio-shaped (Account SID / Auth Token / from-number) — MSG91's REST shape is an equivalent swap behind the same `SmsProviderService.send`. */
    accountSid: string;
    authToken: string;
    fromNumber: string;
  };
  email: {
    /**
     * Which transport `EmailProviderService` uses. `resend` is the one
     * with a key in production; `sendgrid` is kept because it was here
     * first and switching provider should not need a code change.
     */
    provider: 'resend' | 'sendgrid';
    /** Bearer API key for whichever provider is selected. */
    apiKey: string;
    /** `Name <address@domain>` or a bare address. The domain must be verified with the provider. */
    fromAddress: string;
    /** Where a reply goes. Empty means the provider's default (the from address). */
    replyTo: string;
  };
  throttle: {
    ttlSeconds: number;
    limit: number;
    authTtlSeconds: number;
    authLimit: number;
  };
  uploads: {
    /** `local` today. Any other value must have a driver registered in `UploadsModule` or boot fails loudly. */
    driver: string;
    /** Absolute path for the `local` driver. Keep it OUTSIDE the git clone — deploys reset the clone. */
    dir: string;
    /** URL prefix nginx maps to `dir`. Also the prefix stored in the database. */
    publicPrefix: string;
    maxBytes: number;
    gcs: {
      bucket: string;
      /**
       * Public origin the bucket is served from, no trailing slash.
       * Defaults to `https://storage.googleapis.com/<bucket>`; set it to a
       * custom domain once Cloud CDN is in front, which is also where the
       * `nosniff`/CSP response headers nginx adds today get restored.
       */
      publicBaseUrl: string;
      /** Path to a service-account key file. Mutually exclusive with `credentialsJson`. */
      keyFile: string;
      /** The key itself, inline — friendlier under pm2 than shipping a file. */
      credentialsJson: string;
      projectId: string;
    };
  };
  rider: {
    /**
     * Where a rider's KYC photos land — a directory nginx never serves
     * (D11 in docs/RIDER-APP.md: Aadhaar/DL/PAN under public `/uploads`
     * is not acceptable, even UUID-obscured). Streamed to an admin only,
     * through `GET /admin/riders/:id/documents/:kind/file`.
     *
     * Dev default sits inside the repo clone (`./.private/rider-kyc`, git-
     * ignored) purely for convenience; the production default matches
     * `UPLOAD_DIR`'s reasoning and sits **outside** it, because a deploy
     * fast-forwards the clone and anything written inside it is
     * disposable.
     */
    kycDir: string;
    /**
     * R2's master switch for `DispatchService`. Off by default — booking
     * happens via the offer/accept loop only once the rider app is real
     * traffic; until then `POST /admin/deliveries` still works by hand
     * (it does not read this flag), same split `shadowfax.enabled` draws
     * between manual despatch and the automatic poll.
     */
    dispatchEnabled: boolean;
    /**
     * R7 (docs/RIDER-APP.md §3a) — which geometry DECIDES a zone. Off (the
     * default) = the D5 circles, exactly as before; on = the res-7 H3 cells an
     * admin has painted. It selects a code path, not a business number, so it
     * is an env flag and not a `rider.*` setting — the `SHADOWFAX_ENABLED` /
     * `RIDER_DISPATCH_ENABLED` shape. **Either way** the cell columns are
     * written (data has to accumulate before anybody flips it) and the shadow
     * comparison runs. Strict `'true'`; anything else is off.
     */
    zonesH3: boolean;
  };
  push: {
    /**
     * R6a — where the Firebase service-account JSON lives, for FCM HTTP v1.
     * A **path**, never the key itself: the private key must not sit in an env
     * var (it would show up in `pm2 env`, a crash dump or a support paste), and
     * the file belongs **outside the git clone** for the same reason
     * `RIDER_KYC_DIR` does — a deploy fast-forwards the clone.
     *
     * Empty = push is a logged stub (`FcmClient`): every send is one
     * `[PUSH STUB …]` line and the 5-second offer poll carries on as the whole
     * channel. Set but unreadable, not JSON, or missing a field = one loud
     * ERROR at boot and the same stub — a broken secret must be noticed, and
     * must never stop the API or the dispatcher from running.
     */
    fcmServiceAccountFile: string;
  };
}

/** Comma-separated env value → trimmed, non-empty entries. */
function csv(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '4000', 10),
  clientOrigin: (process.env.CLIENT_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  siteUrl: (process.env.SITE_URL ?? process.env.CLIENT_ORIGIN?.split(',')[0] ?? 'http://localhost:3000')
    .trim()
    .replace(/\/$/, ''),
  database: {
    url: process.env.DATABASE_URL ?? '',
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
    refreshTtl: process.env.JWT_REFRESH_TTL ?? '7d',
  },
  otp: {
    ttlSeconds: parseInt(process.env.OTP_TTL_SECONDS ?? '300', 10),
    codeLength: parseInt(process.env.OTP_LENGTH ?? '6', 10),
    testCode: process.env.OTP_TEST_CODE ?? '',
    testPhones: (process.env.OTP_TEST_PHONES ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },
  social: {
    google: { clientIds: csv(process.env.GOOGLE_CLIENT_IDS) },
    apple: { serviceIds: csv(process.env.APPLE_SERVICE_IDS) },
    jwksUrlOverride: (process.env.SOCIAL_JWKS_URL_OVERRIDE ?? '').trim(),
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID ?? '',
    keySecret: process.env.RAZORPAY_KEY_SECRET ?? '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? '',
  },
  shadowfax: {
    apiToken: (process.env.SHADOWFAX_API_TOKEN ?? '').trim(),
    // Staging by default. Production is `https://dale.shadowfax.in/api`,
    // and the two issue **different tokens** — a staging token on the
    // production host 401s, which is the failure this default makes loud
    // rather than silent.
    baseUrl: (process.env.SHADOWFAX_BASE_URL ?? 'https://dale.staging.shadowfax.in/api').trim(),
    // The shared secret we hand Shadowfax to put in its callback
    // `Authorization` header. Chosen by us, entered in their client
    // portal. Shadowfax does **not** sign callback bodies (no HMAC, unlike
    // Razorpay), so this string is the whole of the authentication —
    // compared in constant time, and never the reason anything moves money.
    callbackToken: (process.env.SHADOWFAX_CALLBACK_TOKEN ?? '').trim(),
    // Whether a parcel is despatched to a courier **at all**. Off by
    // default: booking a real rider is a commercial decision with a bill
    // attached, and every kitchen that hands its own parcels over must
    // keep working exactly as before. `false` leaves the whole M57 module
    // dormant — no consignment rows, no calls, nothing on any screen.
    enabled: (process.env.SHADOWFAX_ENABLED ?? '').trim() === 'true',
    // How often to poll the carrier for parcels whose callbacks we may
    // have missed. `0` (the default) means no background poll at all —
    // the admin can still run one by hand from the despatch screen.
    // Floored at 60s below so a typo cannot hammer the carrier.
    pollSeconds: Math.max(0, parseInt(process.env.SHADOWFAX_POLL_SECONDS ?? '0', 10) || 0),
  },
  whatsapp: {
    token: process.env.WHATSAPP_TOKEN ?? '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? '',
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN ?? '',
    appSecret: process.env.WHATSAPP_APP_SECRET ?? '',
    apiVersion: process.env.WHATSAPP_API_VERSION ?? 'v20.0',
    statusTemplate: process.env.WHATSAPP_STATUS_TEMPLATE ?? '',
    sosTemplate: process.env.WHATSAPP_SOS_TEMPLATE ?? '',
  },
  sms: {
    accountSid: process.env.TWILIO_ACCOUNT_SID ?? '',
    authToken: process.env.TWILIO_AUTH_TOKEN ?? '',
    fromNumber: process.env.TWILIO_FROM_NUMBER ?? '',
  },
  email: (() => {
    // Resend when it has a key, whatever else is set — a box carrying
    // both keys is a box mid-migration, and the new one is the one
    // somebody just configured. `EMAIL_PROVIDER` overrides explicitly.
    const explicit = (process.env.EMAIL_PROVIDER ?? '').trim().toLowerCase();
    const resendKey = (process.env.RESEND_API_KEY ?? '').trim();
    const sendgridKey = (process.env.SENDGRID_API_KEY ?? '').trim();
    const provider: 'resend' | 'sendgrid' =
      explicit === 'sendgrid' || (explicit !== 'resend' && !resendKey && !!sendgridKey)
        ? 'sendgrid'
        : 'resend';
    return {
      provider,
      apiKey: provider === 'resend' ? resendKey : sendgridKey,
      fromAddress: process.env.EMAIL_FROM ?? 'notifications@homekrafted.example',
      replyTo: (process.env.EMAIL_REPLY_TO ?? '').trim(),
    };
  })(),
  throttle: {
    ttlSeconds: parseInt(process.env.THROTTLE_TTL_SECONDS ?? '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? '120', 10),
    authTtlSeconds: parseInt(process.env.THROTTLE_AUTH_TTL_SECONDS ?? '60', 10),
    authLimit: parseInt(process.env.THROTTLE_AUTH_LIMIT ?? '20', 10),
  },
  uploads: {
    driver: process.env.STORAGE_DRIVER ?? 'local',
    dir: process.env.UPLOAD_DIR ?? '/var/lib/homekrafted/uploads',
    publicPrefix: (process.env.UPLOAD_PUBLIC_PREFIX ?? '/uploads').replace(/\/$/, ''),
    // 12MB. Deliberately generous, because nothing this size is ever
    // stored: `image-pipeline.ts` re-encodes every accepted upload down to
    // a capped WebP first. The limit is an abuse ceiling, not a storage
    // budget, and 5MB used to reject an ordinary photo off a phone.
    maxBytes: parseInt(process.env.UPLOAD_MAX_BYTES ?? '12582912', 10),
    gcs: {
      bucket: (process.env.GCS_BUCKET ?? '').trim(),
      publicBaseUrl: (
        process.env.GCS_PUBLIC_BASE_URL ??
        (process.env.GCS_BUCKET ? `https://storage.googleapis.com/${process.env.GCS_BUCKET.trim()}` : '')
      )
        .trim()
        .replace(/\/$/, ''),
      keyFile: (process.env.GCS_KEY_FILE ?? '').trim(),
      credentialsJson: (process.env.GCS_CREDENTIALS_JSON ?? '').trim(),
      projectId: (process.env.GCS_PROJECT_ID ?? '').trim(),
    },
  },
  rider: {
    kycDir: process.env.RIDER_KYC_DIR ?? './.private/rider-kyc',
    // R2's master switch, same shape as `shadowfax.enabled`: off by
    // default, so `DispatchService`'s `onModuleInit` never starts its
    // `setInterval` and no offer is ever created — a deployment with the
    // rider app not yet live must not start pinging anyone.
    dispatchEnabled: (process.env.RIDER_DISPATCH_ENABLED ?? '').trim() === 'true',
    // R7: off by default — circles decide until the cells have been derived,
    // reviewed and watched in the shadow log (`.env.example`, docs/DEPLOY.md).
    zonesH3: (process.env.RIDER_ZONES_H3 ?? '').trim() === 'true',
  },
  push: {
    fcmServiceAccountFile: (process.env.FCM_SERVICE_ACCOUNT_FILE ?? '').trim(),
  },
});
