# Deploying Homekrafted

Runs on a single VPS, serving the web app and the API behind one nginx.

- **Site:** https://homekrafted.in — `www` and all plain HTTP 301 to it
- **Box:** `ssh -i ~/.ssh/homekrafted_vps root@187.127.171.48` (Ubuntu 24.04)
- **App root:** `/var/www/homekrafted/HomeKrafted` — a git clone tracking `main`

## Domain & TLS

DNS is at Hostinger. `@` and `www` are **A records to `187.127.171.48`**;
everything else on the zone belongs to other systems and must stay put —
the two `MX`, the SPF `TXT`, `_dmarc`, the three `hostingermail-*._domainkey`
DKIM `CNAME`s, `autodiscover` and `autoconfig` are Hostinger email, and
`order`, `ordernew`, `admin` and `kitchen` point at a **different** box
(`62.72.28.224`) running the older ordering system. Changing the apex does
not affect any of them.

### One origin, and only one — `www` must 301 to the apex

**This is a login-breaking configuration, and it was live.** Until
2026-08-11 the TLS vhost answered for `homekrafted.in` *and*
`www.homekrafted.in`, and certbot's port-80 redirect used `$host`, so
`http://www` became `https://www` and stayed there. `www` served the whole
application on a second origin.

It failed in the worst available way — silently, and looking like the
user's fault:

- the browser bundle calls the API at `https://homekrafted.in/api/v1`
  (`NEXT_PUBLIC_API_URL`, baked at build time), and the API's CORS
  allowlist is `CLIENT_ORIGIN`, the apex;
- so a visitor on `www` got every page rendered correctly by SSR, then had
  **every** API call blocked by CORS. `fetch` rejects with a `TypeError`,
  which `client/lib/api/http.ts` maps to *"Can't reach Homekrafted right
  now. Check your connection and try again."*
- the page's own CSP (`default-src 'self'`) would have blocked the same
  call independently;
- nothing was logged anywhere, because the request never reached the
  server. It took a user sending a screenshot to find.

Two guards now exist, and both should stay:

1. A dedicated `www` vhost that does nothing but
   `return 301 https://homekrafted.in$request_uri;`, and the apex vhost no
   longer lists `www` in its `server_name`. **After any `certbot --nginx`
   run, re-check this** — certbot rewrites the file and will happily put
   `www` back on the main vhost.
2. `scripts/healthcheck.sh` asserts `www` 301s to the apex, so a
   regression is reported by the machine rather than by a customer.

If you ever genuinely need a second origin to serve the app, it must be
added to **both** `CLIENT_ORIGIN` (CORS) and the CSP — but prefer not to.

The cert is Let's Encrypt via `certbot --nginx`, covering `homekrafted.in`
and `www.homekrafted.in`, renewed automatically by `certbot.timer`:

```bash
certbot certificates                 # what's installed, and when it expires
systemctl list-timers certbot.timer  # next renewal check
certbot renew --dry-run              # rehearse a renewal
```

If a `--dry-run` reports "Another instance of Certbot is already running",
that is the timer holding the lock, not a failure — re-run it after the
timer's check finishes.

**One gotcha when repointing a name:** deleting a `CNAME` and adding an `A`
leaves a window where the name doesn't resolve, and resolvers cache that
NXDOMAIN for the zone's SOA negative TTL (600s here). The name will look
dead for up to ten minutes after the record is correct. Confirm with
`dig +short @ns1.dns-parking.com <name>` (authoritative, uncached) before
believing anything is actually broken.

## Updating the site

**Before pushing, move `LAST_RELEASED` in `client/lib/admin-whats-new.ts`
to today's date** (2026-12-13): the admin panel's What's new marks every
entry dated after it "Waiting for release". Add `client/lib/seller-whats-new.ts`
entries for anything HomeKrafters will now see.

Push to `main`, then on the box:

```bash
ssh -i ~/.ssh/homekrafted_vps root@187.127.171.48
/var/www/homekrafted/HomeKrafted/scripts/deploy.sh
```

Or as a one-liner from your laptop:

```bash
ssh -i ~/.ssh/homekrafted_vps root@187.127.171.48 \
  '/var/www/homekrafted/HomeKrafted/scripts/deploy.sh'
```

That pulls `main`, runs migrations, rebuilds both apps, restarts pm2 and
health-checks the result. It's safe to re-run, and it stops on the first
error rather than half-deploying.

**It installs only when the pull actually changed a `package.json` or
`package-lock.json`** (2026-09-04). `npm ci` deletes `node_modules` and
rebuilds it, sharp's native binary included, and this is a 1 vCPU box —
several minutes of every deploy for an app-code change that needs none of
it. A deploy that skips it prints "Dependencies unchanged". A box with no
`node_modules` installs regardless: "nothing changed" and "nothing is
there" are different states.

Variants:

```bash
scripts/deploy.sh --skip-install   # never install, whatever changed
scripts/deploy.sh --install        # always install (node_modules damaged)
scripts/deploy.sh --web-only       # frontend-only change
scripts/deploy.sh --api-only       # backend-only change
```

**Expect 4–8 minutes on a normal deploy even so** — the Next build is the
bulk of it, and it is capped at a 3 GB heap so it cannot OOM the box. Slow
is not the same as stuck: `pm2 list` shows both processes still serving
the old build until the very end.

## How it's wired

| Piece | Where |
|---|---|
| Web (Next.js) | pm2 `homekrafted-web`, `next start` on 127.0.0.1:3000 |
| API (NestJS) | pm2 `homekrafted-api`, `server/dist/main.js` on :4000 |
| Process config | `ecosystem.config.cjs` (in git) |
| nginx | `/etc/nginx/sites-available/homekrafted` — :443 TLS for `homekrafted.in` **only**, a second :443 vhost 301ing `www` to the apex, :80 `default_server` redirecting to https on the apex; `/api/` and `/health` → :4000, everything else → :3000. See "One origin, and only one" below — this was wrong for months |
| API compression | **gzip is applied by the Node process, not nginx** (M48) — `compression({ threshold: 1024 })` in `server/src/main.ts`. nginx gzips the web app but not the proxied API, and `/api/v1/products` was going out at 17 KB uncompressed. If you add `gzip_proxied` to the vhost the two do not fight; nginx passes an already-encoded body through. Check with `curl -sI -H 'Accept-Encoding: gzip' https://homekrafted.in/api/v1/products \| grep -i content-encoding` |
| Uploaded images | `/var/lib/homekrafted/uploads`, served by nginx at `/uploads/` — **outside the git clone on purpose** |
| Database | local Postgres 16, db and role both `homekrafted` |
| Boot | `pm2 startup systemd` + `pm2 save`, so both apps come back after a reboot |

The box has a 2 GB swapfile. It has 1 vCPU and ~4 GB RAM, and `next build`
needs the headroom.

## Uploaded images

**M16:** uploaded photos are served through `next/image` now, so nginx
serving `/uploads/` on the **same origin as the app** is what makes them
optimisable without an `images.remotePatterns` allowlist. If uploads ever
move to a CDN on another host, that config has to be widened
deliberately — see `client/next.config.ts`.

User-uploaded photos (`POST /uploads`, see `docs/API.md`) are written to
`UPLOAD_DIR` and served by nginx straight from disk at `/uploads/` — they
never touch Node on the read path.

**Every upload is re-encoded before it is written (M25).** `sharp` caps
the longest edge at 2000px, converts to WebP, and strips all metadata —
which is a privacy control, not a size optimisation: phone photos carry
EXIF GPS, so unstripped listing images published a home cook's address.
Consequences for this box:

- **`sharp` is a native dependency.** `npm ci` in `server/` fetches a
  prebuilt libvips binary for linux-x64. If a deploy ever fails resolving
  it, that is the cause; there is no pure-JS fallback and the upload
  endpoint will not start without it.
- Encoding runs **inline on the request thread**, ~100ms per image on this
  1 vCPU box. That is why the format is WebP and not AVIF, which would be
  seconds.
- `UPLOAD_MAX_BYTES` is **12MB** (was 5MB). It is an abuse ceiling, not a
  storage budget — what lands on disk is a few hundred KB whatever
  arrives. Raising it does not increase what is stored; it only widens
  what will be decoded, so keep it under the 15MB multipart hard limit.

**On a dev box, set `UPLOAD_DIR` to somewhere you can write**
(2026-09-04). The default is the box path above, which a developer's user
cannot `mkdir`, so every upload failed with `EACCES` — the failure looked
like a broken upload feature rather than a missing env var. `server/.env`
on a laptop wants something like `UPLOAD_DIR=<repo>/server/.uploads`
(gitignored). Reading them back is handled: when `STORAGE_DRIVER=local`
the API serves `UPLOAD_DIR` at `/uploads/`, which is what
`next.config.ts`'s dev rewrite has always assumed. In production nginx
matches `/uploads/` before anything reaches Node, so that route is never
used there.

**`UPLOAD_DIR` must stay outside `/var/www/homekrafted/HomeKrafted`.**
Deploys `git merge --ff-only` in that clone and the clone is disposable;
anything written inside it is one `git clean` away from gone. The default
is `/var/lib/homekrafted/uploads` for exactly that reason.

```bash
du -sh /var/lib/homekrafted/uploads          # how much has accumulated
find /var/lib/homekrafted/uploads -type f | wc -l
```

Nothing reclaims space yet: replacing a listing photo leaves the old file
on disk, because the row only ever held the new URL. That is fine at
current volume and is the first thing to revisit if the disk gets tight —
the endpoint returns a `key` specifically so a caller can delete later.

Storage is behind a driver (`server/src/uploads/storage/`). Moving to S3,
R2 or Cloudinary means implementing `StorageDriver`, registering it in
`UploadsModule` and setting `STORAGE_DRIVER` — existing rows keep working,
because what is persisted is the URL the driver returned, not a
driver-specific key. An unrecognised `STORAGE_DRIVER` fails at boot rather
than silently falling back to local disk.

## Reel footage (M52)

The home page's reels are real clips, committed under
`client/public/videos/reels/` and served by Next from `public/` — same
origin, byte-range requests answered (`206`), and a week of
`Cache-Control` added by `next.config.ts#headers`. The files are **not**
content-hashed, so a re-shot clip keeps its filename and is stale for at
most that week. ~33 MB in the clone for the first four; budget for it in
git, not in nginx.

**Two renditions per clip, plus a still.** `videoSrc` is what the viewer
plays with sound; `previewSrc` is the eight-second silent cut the rail
card plays under the pointer; `posterSrc` under
`client/public/images/reels/` is a frame of the clip itself, and it goes
through `next/image` on the card. The recipe, from the clone root:

```bash
# Full rendition. Re-encode ONLY when the source is not already H.264
# (an iPhone shoots HEVC, which Chrome and Firefox on most desktops
# cannot play). `-map_metadata -1` is the privacy control: a phone clip
# carries the GPS of the kitchen it was shot in, same as the M25 photo
# pipeline one directory over.
ffmpeg -i IN.MP4 -vf "scale=720:-2:flags=lanczos:out_range=tv,format=yuv420p" -r 30 \
  -c:v libx264 -profile:v high -level 4.0 -preset slow -crf 24 -maxrate 2000k -bufsize 4000k \
  -c:a aac -b:a 96k -ac 2 -movflags +faststart -map_metadata -1 -map_chapters -1 \
  client/public/videos/reels/<slug>.mp4

# A source that is already H.264 is REMUXED, never re-encoded: CRF on a
# 0.9 Mbps phone clip inflates it (measured 7.7 MB → 12.9 MB) and loses
# a generation for nothing.
ffmpeg -i IN.mp4 -c copy -movflags +faststart -map_metadata -1 -map_chapters -1 \
  client/public/videos/reels/<slug>.mp4

# Rail preview: first 8 s, 360 px wide, no audio track, ~300 KB.
ffmpeg -t 8 -i IN.mp4 -vf "scale=360:-2:flags=lanczos:out_range=tv,format=yuv420p" -r 30 -an \
  -c:v libx264 -profile:v main -level 3.1 -preset slow -crf 29 \
  -movflags +faststart -map_metadata -1 -map_chapters -1 \
  client/public/videos/reels/<slug>.preview.mp4

# Poster: one real frame, 720 wide.
ffmpeg -ss <seconds> -i IN.mp4 -frames:v 1 -vf "scale=720:-2" -q:v 3 \
  client/public/images/reels/<slug>.jpg
```

Then one entry in `client/lib/data/reels.ts`. Check the result with
`ffprobe -show_entries format_tags <file>` — nothing but the container
brand and the encoder should print.

**Optional, once traffic justifies it:** nginx can serve the clips
straight from disk instead of proxying them through Node, which on the
box's one vCPU is the cheaper read path for a 10 MB file:

```nginx
location /videos/ {
    alias /path/to/clone/client/public/videos/;
    add_header Cache-Control "public, max-age=604800, stale-while-revalidate=86400";
    sendfile on; tcp_nopush on;
}
```

The URL does not change, so nothing in the app notices either way.

## Env files — the one thing not in git

`.gitignore` excludes `.env*`, so these two live only on the box and survive
every deploy. **If you rebuild the box, recreate them before deploying** —
`scripts/deploy.sh` refuses to run without them.

`server/.env` — see `server/.env.example` for the full list. The values that
matter in production:

```
NODE_ENV=production
PORT=4000
CLIENT_ORIGIN=https://homekrafted.in
# `connection_limit` is not optional here (M31): without it Prisma sizes
# the pool as `num_cpus * 2 + 1`, which is **3** on this 1 vCPU box, and
# every screen that fans out wider than that (the seller dashboard runs
# ~10 queries in one Promise.all) silently executes three at a time.
DATABASE_URL="postgresql://homekrafted:<password>@localhost:5432/homekrafted?schema=public&connection_limit=10"
JWT_ACCESS_SECRET=<openssl rand -base64 48>
JWT_REFRESH_SECRET=<a different openssl rand -base64 48>

# M18 — the canonical public origin, used for links the server *sends*
# (the password-reset email, the "confirm and start packing" link a
# HomeKrafter gets). Distinct from CLIENT_ORIGIN, which is a CORS
# allowlist and may hold several entries; a link needs exactly one.
SITE_URL=https://homekrafted.in

# M18 — the fixed OTP code that verifies without an SMS, so the phone
# sign-in flow is testable while TWILIO_* is a placeholder.
#
# READ BEFORE CHANGING. Phone OTP *creates* an account for a number it
# does not recognise, so a fixed code accepted for any number would be a
# complete authentication bypass. It is therefore scoped: only the
# numbers in OTP_TEST_PHONES, never an admin account, and both variables
# must be set or the bypass does not exist at all. These are the seeded
# demo accounts and nothing else. Unset OTP_TEST_CODE the day real SMS
# starts working.
OTP_TEST_CODE=123456
# Empty on production since 2026-09-03: the seeded demo accounts were
# purged, so there is no number left for the fixed code to match. Add
# your own number here only for a deliberate, temporary test.
OTP_TEST_PHONES=
```

The API validates its own env at boot and refuses to start on a missing or
placeholder secret, so a bad `.env` shows up as a pm2 restart loop — check
`pm2 logs homekrafted-api`.

`client/.env.production`:

```
NEXT_PUBLIC_API_URL=https://homekrafted.in/api/v1
NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_placeholder
NEXT_PUBLIC_USE_MOCK=false
# M15 — the absolute origin canonicals, Open Graph images, the sitemap
# and every JSON-LD `url` are built from. Must match the real origin: a
# staging box left on the production value advertises production URLs to
# crawlers and social unfurlers. Defaults to https://homekrafted.in.
NEXT_PUBLIC_SITE_URL=https://homekrafted.in
# Rider fleet UI (admin Fleet section, /rider/* pages). Unset = hidden + 404.
# NEXT_PUBLIC_RIDER_ENABLED=true
```

`NEXT_PUBLIC_*` values are inlined **at build time**, so changing one means a
rebuild, not just a restart.

WhatsApp and Twilio keys are still placeholders. The server degrades
gracefully around each (logged-only sends), so the flows stay exercisable
without real accounts.

### Email — Resend (2026-09-04)

Email is the channel the whole supply side depends on: an approved
HomeKrafter's set-password invite goes out on it, and with no key that
invite reaches nobody (the standing blocker in `CLAUDE.md`).

Three env vars on the box, in `server/.env`:

```bash
RESEND_API_KEY=re_…                       # from resend.com → API Keys
EMAIL_FROM=Homekrafted <no-reply@homekrafted.in>
EMAIL_REPLY_TO=support@homekrafted.in      # where replies actually land
```

**Set `EMAIL_REPLY_TO` while the from address is `no-reply@`.** People
reply to an order update or an approval invite whatever the from line
says — a HomeKrafter who cannot sign in will reply to the invite — and
with it empty those replies land in a mailbox nobody opens.

**Resend refuses to send from an unverified domain**, so the DNS step is
not optional and is the thing that will actually bite:

1. Resend dashboard → **Domains** → add `homekrafted.in`.
2. It gives you a DKIM `TXT` (usually `resend._domainkey`) and an SPF
   `TXT`. Publish both at **Hostinger**, where the rest of this domain's
   DNS lives (see the DNS section above — the existing DKIM `CNAME`s and
   `autodiscover`/`autoconfig` records are Hostinger *email* and are
   unrelated; do not remove them).
3. Wait for Resend to show the domain **Verified**.
4. Restart the API (`pm2 restart homekrafted-api`) — the key is read at
   boot.

Then prove it, rather than approving a real kitchen to find out:

```bash
cd /var/www/homekrafted/HomeKrafted/server
node scripts/send-test-email.mjs you@example.com
```

It prints the provider's own answer. The two failures that matter read
completely differently — `403 ... domain is not verified` means step 2 or
3 is incomplete, `401` means the key is wrong or revoked.

`validateEnv` refuses to boot if a real key is set with an empty
`EMAIL_FROM`, or with the placeholder `@homekrafted.example` domain — both
of those otherwise fail silently, days later, as "the invite never
arrived".

`EMAIL_PROVIDER=sendgrid` still selects the old transport; with a
`RESEND_API_KEY` set, Resend is used.

### The sender logo (BIMI) — what is done and what it still needs

`client/public/bimi/logo.svg` is the website wordmark rebuilt to BIMI's
rules: **SVG Tiny PS** (`version="1.2" baseProfile="tiny-ps"`), a
`<title>`, absolute `width="96" height="96"`, square, on a **solid white
background** (BIMI forbids transparency), 20 KB against a 32 KB ceiling.
It is served from the web app at `https://homekrafted.in/bimi/logo.svg`
after a deploy.

**It will not appear in Gmail yet, and that is not a code problem.**
Gmail needs all three:

1. **DMARC at enforcement.** Ours is `v=DMARC1; p=none` today, and BIMI
   ignores `p=none`. It needs `p=quarantine` (or `reject`) with
   `pct=100`. Do not jump straight there: the policy applies to *every*
   sender on this domain, Hostinger mailboxes included. Publish
   `v=DMARC1; p=none; rua=mailto:dmarc@homekrafted.in; pct=100` first,
   read a week of aggregate reports, confirm both Resend and Hostinger
   pass, then raise it.
2. **A certificate.** A **VMC** (needs a registered trademark, ~$1k/yr)
   gets the logo *and* Gmail's blue check; a **CMC** (needs 12 months of
   documented continuous use of the mark, cheaper) gets the logo alone.
   Google has accepted CMCs since September 2024. The PEM goes in the
   BIMI record's `a=`.
3. **The BIMI record**, once the two above hold:

   ```
   default._bimi.homekrafted.in  TXT  "v=BIMI1; l=https://homekrafted.in/bimi/logo.svg; a=https://homekrafted.in/bimi/cert.pem;"
   ```

   Without `a=` the record is still valid and **Yahoo, AOL and Fastmail
   will show the logo** — that half is free and worth publishing as soon
   as DMARC is enforced.

If the yarnball mark ever exists as vector art, prefer it over the
wordmark here: the avatar is rendered as a small circle, and a two-line
lockup is at its legibility limit by ~28px.

**Razorpay is on real test keys as of 2026-09-01** — the `rzp_test_…` pair in the owner-supplied CSV.
`cardPaymentsEnabled` is therefore `true` and checkout opens a real
Razorpay test-mode widget. Verified end to end: order creation, wallet
top-up capture, checkout capture, per-order de-duplication, webhook replay
idempotency and signature rejection.

### Switching Razorpay to live keys

**It is a server-side env change and nothing else.** Nothing in the tree
branches on `rzp_test_` versus `rzp_live_` — the only key-sensitive gate is
`isRazorpayMockMode` (`payments/razorpay.client.ts`, read by
`PaymentsService` and by `PaymentInFlightService`), which compares against
the literal `.env.example` placeholders. And the browser takes the key from the API
response (`rzpOrder.keyId || NEXT_PUBLIC_RAZORPAY_KEY_ID`), so the server's
key wins and **no client rebuild is required**. Steps:

1. Set `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` in `server/.env`.
2. Set `RAZORPAY_WEBHOOK_SECRET` to the secret you enter in the Razorpay
   dashboard's webhook form (Settings → Webhooks). It is chosen by you and
   must match on both sides. **Subscribe to `payment.captured`** — it is
   the only event handled; everything else is acknowledged as a no-op.
   Webhook URL: `https://homekrafted.in/api/v1/payments/razorpay/webhook`.
3. `pm2 restart homekrafted-api`. `GET /api/v1/payments/razorpay/config`
   should report `{"cardPaymentsEnabled":true}`.

Update `NEXT_PUBLIC_RAZORPAY_KEY_ID` too for tidiness, but it is only a
fallback — it is not what is used.

**One more thing reads the key since 2026-09-19:** "Return items to cart"
asks Razorpay (`GET /v1/orders/:id/payments`, server side) whether a payment
on the order is `authorized` or `captured` before it cancels anything, and
**fails closed** — a lookup that errors (a revoked or wrong key, an outage)
answers `409 PAYMENT_IN_FLIGHT`. So a bad key shows up as buyers being told
"a payment for this order may still be going through" whenever they try to
take an unpaid card order back, with a `Could not read payments for Razorpay
order …; treating as in flight` warning in `pm2 logs homekrafted-api`. It is
skipped entirely on the placeholder keys, so local dev is unaffected.

### Switching to the markup commission model (2026-09-16)

**Not part of `deploy.sh`, and it has to happen in a specific order.**
The code reverses M37's deduction model — a buyer now pays the maker's
base price plus Homekrafted's fee, computed fresh on every read
(`docs/API.md`'s commission sections, `CLAUDE.md`) — but every price
already stored in `WeightOption`/`MealPlan` on production is still a
*buyer-facing* sticker under the old model. Deploying the new read path
against untouched rows marks every listing up by the live commission
factor the instant it ships, with no line of the diff touching a price.

Production has `commissionEnabled` on (20%, 18% GST) since 2026-09-05 —
so this is not a "flip a switch later" migration, it has to run *at* the
moment this code goes live:

1. `scripts/deploy.sh --skip-install` (or the normal flow) as usual —
   this applies the additive schema migration
   (`20260916140000_markup_commission`), which adds nullable columns and
   moves no money and no prices.
2. **Immediately after, before any real traffic reads a price**, run the
   data pass once:
   ```bash
   cd server && npx ts-node prisma/migrate-to-markup-prices.ts       # dry run first — read its report
   cd server && npx ts-node prisma/migrate-to-markup-prices.ts --apply
   ```
   It divides every stored price by the *current* markup factor, so a
   buyer sees the identical number on their very next request — only the
   meaning of the column changes. It refuses to run a second time (a
   `PlatformSetting` marker), so re-running the dry run afterwards is
   always safe to sanity-check.
3. Spot-check a real product page and a fresh cart against the numbers
   the dry-run report printed before you ran `--apply`.

Skipping step 2, or running it twice, are both real-money mistakes in
opposite directions — read the script's own header comment before running
it on production.

### Return-to-cart migration (`20260919180000_order_abandoned_at`) — NOT yet applied

**Not deployed.** This is on the working tree, uncommitted, and it carries a
production migration, so it needs the owner's go-ahead **in the turn it
happens** and a fresh backup first ("Database backups" below; the
featured-ranking section after this one is the shape to copy: backup, lineage
check against `information_schema`, `deploy.sh`, then confirm the column).

The migration is one additive statement:

```sql
ALTER TABLE "Order" ADD COLUMN "abandonedAt" TIMESTAMP(3);
```

Nullable, no default, **no backfill, no index** — nothing to rewrite, safe on
a live database with `prisma migrate deploy` (which `scripts/deploy.sh` runs).
Every existing order reads `NULL`, which is "not abandoned". **No new env
vars.**

**Order matters: migrate before the API restarts.** Prisma selects
`abandonedAt` on every `Order` read, so the new code running against the old
schema fails order reads (the column does not exist). `deploy.sh` already
runs `prisma migrate deploy` (line 99) before the API build and `pm2
restart` (line 105); do not restart the API by hand ahead of it, and do not
roll the code back without leaving the column (it is harmless to old code).
The web app needs the API first, as always ("Gotcha: the API must be up
before the client builds").

After deploy, a quick check: `\d "Order"` shows `abandonedAt`; place a card
order, close the Razorpay sheet, take it back from Account → Orders, and
confirm the order left the list while `GET /orders/:id` still answers it as
`cancelled`.

### Occasion slots + waitlists migration (`20261129120000_occasion_slots_and_interest`) — NOT yet applied

**Not deployed**, uncommitted; owner's go-ahead in the turn it ships and a
fresh backup first, same steps as above. Additive only: enum
`InterestTopic`, three `SellerSpecialty` values (`florist`, `event_decor`,
`home_services`), `Category.scheduledDelivery` and
`Order.expressDelivery` (both `BOOLEAN NOT NULL DEFAULT false`),
`OrderShipment.deliverySlot TEXT`, table `InterestSignup` + one index. No
backfill. **Migrate before the API restarts** — Prisma selects the new
columns on cart and order reads. `ALTER TYPE … ADD VALUE` cannot be undone
in a transaction; rolling the code back leaves harmless unused values.
**No new env vars.** New setting key `expressDeliveryFee` defaults to 0
(express off) until an admin sets it. New public route
`POST /interest-signups` is throttled 5/60s by its decorator. After deploy:
`\d "OrderShipment"` shows `deliverySlot`; a Notify me on `/app` lands in
Admin → Waitlists.

### Featured ranking migration (applied 2026-09-19)

**Applied to production on 2026-09-19** (`9cfc50c`): backup first
(`homekrafted-20260919-054129.dump`), lineage checked against
`information_schema`, then `deploy.sh`; afterwards the column and the index
were confirmed in the database and `GET /products` returned `featuredRank`.
Kept as the shape to copy for the next additive migration.

`20260919120000_product_featured_rank` is **additive**: one nullable column
(`Product.featuredRank`) and one index
(`Product_default_browse_featured_idx`). Nothing is backfilled — every
existing featured listing is simply unranked. **That is not the same as no
buyer-facing change:** the default browse now leads with `featured DESC`, and
nothing read `featured` before, so every listing already featured moves ahead
of every unfeatured one the moment this ships (production had six, all crochet).
Before shipping a migration like this, `SELECT id, name FROM "Product" WHERE
featured` and decide what should lead; an admin then orders them on
`/admin/catalog/featured`.
The index build takes a brief lock on `Product`; the table is small, so it
is a moment rather than an outage. **No env vars.** The name is set
explicitly because Prisma's generated one would be 84 characters and
Postgres truncates identifiers past 63.

Prisma selects `featuredRank` on every product read, so this code running
against the old schema fails those reads (the column does not exist) — it
ships with the migration or not at all.

### Order cashback was switched off (2026-09-19)

There is nothing to configure: `CASHBACK_RATE = 0` in
`server/src/common/pricing/pricing.util.ts` is the switch, and it ships
with the code. An order created after the deploy snapshots
`cashbackEarned = 0` and writes no `cashback` ledger row.

**An order that was already `pending-payment` at the deploy still carries
the non-zero figure it was quoted, and is honoured:** credited if it is
paid, reversed if it is cancelled or refunded, symmetrically — so it needs
no action. There is an *optional*, one-off tidy-up if you would rather it
not be:

```sql
UPDATE "Order" SET "cashbackEarned" = 0 WHERE status = 'pending-payment';
```

It needs the owner's go-ahead and a backup like any production data write,
and it is **not required for correctness** — do not run it in passing.
Don't delete the credit or reversal code either: both read the stored
snapshot, and removing one half while a non-zero-snapshot order exists pays
or claws back money the other half never moved.

### An admin says they keep getting signed out (2026-09-19)

Two defects fed this report and both are fixed in code
(`docs/ERROR-HANDLING.md`, `docs/API.md`'s `POST /auth/refresh`): a refresh
that merely *failed* (a 429, a 502 while pm2 restarts the API, a dropped
connection) was read as "the session is over", and a stale second tab
replaying a spent refresh token used to revoke **every** session the user had.
To confirm which one hit a given person, on the box:

```bash
pm2 logs homekrafted-api --lines 2000 --nostream | grep -E "reuse detected|same-tab race"
grep -E 'JWT_.*_TTL|THROTTLE' /var/www/homekrafted/HomeKrafted/server/.env
```

A line reading `Refresh token reuse detected for user X: revoked N …` at the
time of the logout is the smoking gun. **Before this deploy** it read
`revoked N active session(s)`; **after** it reads `revoked N descendant
token(s) in its chain; the user's other sessions were left alone`. The
`.env` values to expect are `JWT_ACCESS_TTL=15m`, `JWT_REFRESH_TTL=7d`,
`THROTTLE_LIMIT=120` and `THROTTLE_AUTH_LIMIT=20` — a `THROTTLE_AUTH_LIMIT`
set much lower makes refreshes 429, which the client now survives but which
is still worth knowing. Rows rotated before the deploy carry no
`replacedByTokenId`, so a replay of one of those revokes nothing beyond
itself; that stops mattering as they age out (seven days).

### Shadowfax courier despatch (M57)

**Off by default (`SHADOWFAX_ENABLED=false`).** Booking a real rider costs
real money and every kitchen that hands its own parcels over must keep
working untouched.

| Variable | Notes |
|---|---|
| `SHADOWFAX_ENABLED` | Master switch. `false` = the module is dormant. |
| `SHADOWFAX_API_TOKEN` | Issued per environment. **Staging and production tokens are different** — a staging token on the production host returns a bare 401. |
| `SHADOWFAX_BASE_URL` | Staging `https://dale.staging.shadowfax.in/api`, production `https://dale.shadowfax.in/api`. |
| `SHADOWFAX_CALLBACK_TOKEN` | A secret **you** choose and enter in their client portal. Empty = the callback endpoint refuses everything. |
| `SHADOWFAX_POLL_SECONDS` | `0` = no background poll. `900` is a sensible value. Floored at 60. |

**A courier carries gifts and never food (2026-09-06).** Only listings
with `Product.kind = 'craft'` — the `/gifts` catalogue — book a parcel.
Food is delivered by the kitchen exactly as it was before M57, so turning
this module on cannot change anything about the food half of the platform.

**Prove the account before trusting it:**

```bash
cd server
node scripts/verify-shadowfax.mjs          # host, token, tricity pickup coverage
node scripts/verify-shadowfax.mjs --book   # + one real create/track/cancel round trip
```

It reads `server/.env`, touches no database of ours, and is the cheap way
to find out that a staging token is pointed at the production host (a bare
401) rather than discovering it on a live order.

**Two things must be done in Shadowfax's client portal, not here:**

1. **Webhook tab** — set the callback URL to
   `https://homekrafted.in/api/v1/shipping/shadowfax/callback` and the
   `Authorization` header to `Token <SHADOWFAX_CALLBACK_TOKEN>`. Until this
   is done **no push callback arrives at all**, and `SHADOWFAX_POLL_SECONDS`
   is the entire auto-update.
2. **Pincode serviceability** — confirm the launch city is enabled for
   `seller_pickup`. Measured 2026-09-01, staging refuses pickup from
   Chandigarh `160022` ("Invalid Pickup Pincode … is not serviceable") and
   only serves the carrier's documented test pincodes `110009`, `560007`,
   `560077`. **Verify production coverage for the tricity before enabling
   the switch**, or every booking fails into the despatch queue.

Note also that Shadowfax refuses a booking with **HTTP 200** and
`{"message":"Failure","errors":"…"}`. The presence of an AWB is the check,
not `res.ok`; `errors` is surfaced verbatim onto `Consignment.failureReason`
because it is the only sentence saying what to fix.

**What that costs, concretely, as of M18.** Order events now fan out to
WhatsApp and email by default for both the buyer and the HomeKrafter
(`defaultChannelsFor`), and password reset emails a link. All of it is
wired and tested; none of it leaves the box until `MSG91_*` and
`SENDGRID_API_KEY` are real. Until then the messages land in
`pm2 logs homekrafted-api` as `[WHATSAPP STUB]` / `[EMAIL STUB]` lines —
which is also where to look to confirm the fan-out is firing.

### Rider fleet (R1–R4, `docs/RIDER-APP.md`)

Own-fleet delivery for the Chandigarh tricity — a separate thing from
Shadowfax above: this is Homekrafted's own riders, dispatched from
`DispatchService`'s offer loop, not a third-party courier booking. R4 added the
safety, support and compliance half: SOS, rider support tickets, the data copy and
the deletion request, the gig-worker registry file, the rider legal pages and the
admin screens for all of it.

| Variable | Notes |
|---|---|
| `RIDER_KYC_DIR` | Where a rider's Aadhaar/DL/PAN photos land — a directory nginx never serves. Production **must** point this outside the git clone (same reasoning as `UPLOAD_DIR`); the dev default `./.private/rider-kyc` sits inside the clone for convenience only. Default in production: `/var/lib/homekrafted/private/rider-kyc`. |
| `RIDER_DISPATCH_ENABLED` | Master switch for the 5s offer tick (D6). `false` (the default) = the dispatcher never runs and no rider is ever offered a job — `POST /admin/deliveries` (manual despatch) still works regardless, so a job can be created and hand-assigned (`POST /admin/deliveries/:id/reassign`) before this is ever turned on. |
| `RIDER_ZONES_H3` | R7. Which geometry **decides** a dispatch zone. Strict `true`; unset or anything else = the D5 circles, byte for byte as before. `true` = the res-7 cells painted on `/admin/zones`. The cell columns are written and the two answers compared **whichever way it is set**. Flip it in the order in "R7 ships with"; unsetting it is the way back. The `rider.spilloverRings` setting (a `PlatformSetting` row, default 1, clamped 0–3, 0 = the hard edge) is read only when this is on. |
| `FCM_SERVICE_ACCOUNT_FILE` | R6a. A **path** to a Firebase service-account JSON (`client_email`, `private_key`, `project_id`) — outside the git clone, `chmod 600`, never the JSON itself in an env var. Unset = the push sender is a logged stub (`[PUSH STUB …]`) — a supported state; riders still get offers by the 5-second poll. Set but unreadable/not JSON/missing a field = **one ERROR at boot, then the stub**; it never blocks boot or dispatch. |
| `THROTTLE_RIDER_DEVICE_LIMIT` | `PUT /rider/me/device` + `POST /rider/me/device/unregister`, per **hour**, per rider, one shared budget. Default `30`. |
| `THROTTLE_SOS_LIMIT` | `POST /rider/sos` presses per **minute**, per rider. Default `5`. |
| `THROTTLE_RIDER_EXPORT_LIMIT` | `GET /rider/me/export` per **hour**, per rider. Default `3`. |
| `THROTTLE_RIDER_DELETION_LIMIT` | `POST /rider/me/deletion-request` and `…/cancel` **share one budget**, per **hour**, per rider. Default `6`. Every ask that is not already standing tells every `riders` admin, so asking and cancelling in a loop would be a way to page the team. |
| `MSG91_WEBHOOK_TOKEN` | Inbound WhatsApp — **snack orders** (2026-12-01). A long random secret. In MSG91: WhatsApp → Webhook (New) → Create Webhook, event **On Inbound Request Received**, URL `https://homekrafted.in/api/v1/whatsapp/webhook/msg91`, JSON, custom header `x-hk-webhook-token: <the secret>`. Unset = the route refuses every call (403), so no snack order can arrive. Messages to any number other than `MSG91_WHATSAPP_NUMBER` are ignored. |
| `MSG91_AUTHKEY`, `MSG91_WHATSAPP_NUMBER` | Outbound WhatsApp (2026-11-21) — the MSG91 AuthKey and the WABA number as MSG91 lists it (digits, country code). Both set = order updates, notices, the SOS alert (`hk_sos_alert`) and phone sign-in codes (`hk_otp`, which then replaces SMS for OTP) go out as approved templates; either unset = `[WHATSAPP STUB]` log lines, a supported state. Restart with `--update-env`; no rebuild. **Top up the WhatsApp prepaid balance in MSG91** or every send is refused. Replaces `WHATSAPP_TOKEN`/`_PHONE_NUMBER_ID`/`_API_VERSION`/`_STATUS_TEMPLATE`/`_SOS_TEMPLATE`, which nothing reads any more. |

The three `THROTTLE_*` limits are read from `process.env` when the API boots
(`pm2 restart homekrafted-api --update-env`; no rebuild). Each is a bucket per
**verified user id**, *added to* the platform's per-IP limit and never replacing it —
riders sit on carrier-NAT addresses, so an IP bucket alone would let one rider's
presses lock another's SOS out (`rider/session-throttle.ts` says why it is not keyed on
the token). A 429 there is the generic `RATE_LIMITED`.

**Rider settings are `PlatformSetting` rows, not env vars** — no restart to change one,
and a missing row falls back to the code's default.

- **The eight dispatch and pay numbers** (`rider.basePay`, `perKm`, `freeKm`,
  `waitPerMin`, `freeWaitMin`, `arriveRadiusM`, `offerTimeoutSec`, `unassignedAlertMin`;
  defaults in `RIDER_SETTINGS_DEFAULTS`) have **no admin screen and no route**. An operator
  changes one with SQL, unaudited, and it applies on the next use (nothing caches them):

  ```sql
  INSERT INTO "PlatformSetting" (key, value, "updatedAt") VALUES ('rider.offerTimeoutSec', '60', now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now();
  ```

- **The three contact settings are edited on `/admin/settings` → "Rider fleet"** (R4):
  `rider.supportPhone` (what the app's Help and SOS screens call; unset **hides the call
  button**), `rider.emergencyPhone` (what SOS dials; unset = `112`) and `rider.companyUpiId`
  (where a rider sends a cash deposit — R3's setting, unset means `null`: the app hides the
  pay button and says "Ask support how to deposit", and there is deliberately no fallback
  address). Phones must be international (`+911800123456`; spaces, hyphens and brackets are
  stripped on save), the UPI id must look like `name@bank`, and blank removes one. A bad value
  is a 400 and nothing is stored; a JSON `null` is also a 400 and is never read as "clear it"
  (blanking the number a rider dials in an emergency is not something to do on a client's
  guess). `GET` and `PATCH /admin/settings` carry them under those literal dotted names; they
  are never in `GET /settings/public`; every write is audited with before and after
  (`platform_settings.update`), so a UPI id appears in the audit log.
- **Two of the three need a second section, and the route stays one.** The page is
  `settings`-gated, but *changing* `rider.companyUpiId` also needs **`finance`** (it is where
  every rider's cash goes — a settings-only sub-admin typing their own id there would redirect
  the deposits) and changing `rider.emergencyPhone` also needs **`riders`** (it is what SOS dials).
  `rider.supportPhone` needs `settings` alone. Resending a value unchanged is not a change, so a
  screen that sends all three does not lock a settings-only admin out of the commission rate.
  Scopes are read from the database, not the token, so a pulled scope bites at once. A refusal
  is a 403 whose sentence names the section and says to ask an admin who holds `users`, and it
  stores nothing (values are validated first, and one refused key refuses the whole PATCH). On
  the web those two fields render disabled, with the permission named, for an admin whose scopes
  are known and lack it.

**Location retention has its own timer.** `RiderLocationRetentionService` deletes
`RiderLocationPing` rows older than 30 days (`PING_RETENTION_DAYS` — the figure the rider
privacy policy prints; a spec ties the two), hourly, the first run ten minutes after the API
boots, **whatever `RIDER_DISPATCH_ENABLED` says**. It used to ride the dispatch tick, so on a box
with dispatch off (every box until riders are live) pings were kept for ever while the policy
promised 30 days. It logs `Purged N location ping(s) recorded before …` when it removes any. It is
the **only automatic deletion in the fleet**: the last-known position, SOS and proof coordinates,
`DeliveryProof` rows and photos, KYC files and every ledger row stay (`docs/DATA-MODEL.md`, "Rider
fleet" lists exactly what).

**Seed the launch zones before turning dispatch on** — an `unassigned`
job with no `DeliveryZone` covering it, or no rider whose `homeZoneId`
matches, will never be offered to anyone:

```bash
cd server
npx ts-node prisma/seed-rider-zones.ts   # or: npm run prisma:seed:rider-zones
```

Additive and idempotent by zone name — safe to re-run, and it never
touches a radius or centre an admin has since edited on
`/admin/zones` (the API behind it is `/admin/riders/zones`).

**Nothing here is safe to turn on until riders exist.** `RIDER_DISPATCH_ENABLED=true`
with zero `approved` riders online is harmless (the tick finds nothing to
offer) but also invisible — a real deployment sequence is: seed zones →
onboard and approve at least one rider → confirm they can go online
(`POST /rider/duty`) → only then flip the switch.

#### R4 ships with — the checklist

1. **The migration** — `20260925100000_rider_safety_support`. Additive and quick:
   `RiderSosEvent.lat`/`lng` lose `NOT NULL`, `RiderSosEvent` gains `acknowledgedById` /
   `acknowledgedAt` and one FK, `SupportTicket` gains a nullable `category`; no backfill, no
   index. It needs the owner's go-ahead **in the turn it ships** and a fresh backup first
   (`scripts/backup-db.sh`), then the lineage check from "Featured ranking migration": read
   `information_schema.columns` for the three columns (and `is_nullable` on
   `RiderSosEvent.lat`/`lng`) and the top of `_prisma_migrations`. **Also confirm which of the R1–R3
   migrations production already has** — `20260914140000_r1_rider_fleet_enums`,
   `20260914140100_r1_rider_fleet_tables`, `20260914150000_r2_delivery_jobs`. They sort *before*
   `20260919120000_product_featured_rank`, which production has. `prisma migrate deploy` applies any
   migration the database lacks whatever order its neighbours ran in, so a missing one *is* applied —
   but it creates the whole `Rider*` schema and adds `AdminScope.riders`, backfilled onto every
   existing admin, and that should be a decision made before the deploy, not a surprise in its log.
   If return-to-cart has not shipped yet, the same deploy also applies
   `20260919180000_order_abandoned_at`.
2. **Migrate before the API restarts.** The new code selects the new columns: `SupportTicket.category`
   on **every support-ticket read for every user** (Prisma selects every column), and
   `RiderSosEvent.acknowledgedAt` on the SOS queue. `scripts/deploy.sh` already runs `prisma migrate
   deploy` before it builds and restarts the API — don't restart by hand ahead of it. Rolling the code
   back leaves the columns behind, which old code ignores.
3. **`RIDER_KYC_DIR` set outside the clone** (`/var/lib/homekrafted/private/rider-kyc`), its parent
   present and writable by the API's user (the API creates the per-rider folders itself), and
   nothing in nginx serving it. **No script here backs it up**: `scripts/backup-db.sh` dumps the
   database and pushes `UPLOAD_DIR`, and does not mention this directory — decide how KYC photos
   are copied before the first rider uploads one.
4. **`RIDER_DISPATCH_ENABLED` stays off** until the sequence above is done.
5. **Set the three rider settings** on `/admin/settings` → "Rider fleet" before telling riders to
   use the app. The section reads "Needs details" and lists what the app will hide (the call
   button, the pay-by-UPI button) until the support phone and the UPI id are set; a blank emergency
   phone is fine (112). Changing the UPI id needs `finance` as well as `settings`; the emergency
   phone needs `riders`.
6. **Riders cannot sign in on production yet.** The rider app signs in by phone one-time code only
   (no password), and there is no SMS provider verified to send it: `TWILIO_*` is set on the box and
   has never sent a real message, and `OTP_TEST_PHONES` is empty. With no key the code is a logged
   `[SMS STUB …]`; with a revoked one it looks exactly like a working one from here. Prove a real SMS
   reaches a real number before anything else on this list matters. The Play developer account,
   Firebase/FCM, call masking and the live UPI deposit are R6, not this.
7. **An SOS reaches an admin only through what their account holds.** Each admin with the `riders`
   scope needs an email and/or a phone on their `User` row (with neither, they get the in-app inbox
   row only), the email/SMS/WhatsApp keys must be real (a missing key is a logged stub), and
   `SITE_URL` is the origin in the alert's "Open the queue" link. Drill it before launch: press SOS
   from a test rider on a staging box and confirm every `riders` admin got the inbox row, the email
   and the SMS.
8. **The rider legal pages are our drafts, and nothing on the page says so.** `/rider`,
   `/rider/terms` and `/rider/privacy` (`client/lib/rider-legal/`, kept out of `lib/policies`, the
   client's sixteen documents) are public, indexed and in the sitemap; the "Draft — requires legal
   review" marker is in the source of `agreement.ts` and `privacy.ts` and is **not rendered**, so a
   rider reads them as final. Get the review done before the app links to them. The consent versions
   (`2026-09-25.1`) are constants in
   `server/src/rider/legal-versions.ts`, mirrored by hand in `client/lib/rider-legal/versions.ts`
   (`rider-legal-parity.spec.ts` fails if they diverge); `POST /rider/me/consents` refuses a stale
   version with a 400, and the app reads the current ones only from `GET /rider/legal`. **Once any
   rider has consented, changing the wording means bumping both constants in one commit.** The R4
   wording changed without a bump because nothing had been released.

#### R7 ships with — the checklist (H3 zones)

1. **The migration** — `20260926120000_rider_zone_cells`. Additive: one table
   (`DeliveryZoneCell`), four nullable `CHAR(15)` columns (`Rider.lastCell`,
   `DeliveryJob.pickupCell`/`dropCell`, `RiderLocationPing.cell`), four indexes and one
   foreign key; nothing backfilled. It needs the owner's go-ahead **in the turn it ships** and
   a fresh backup first (`scripts/backup-db.sh`), then the lineage check from "Featured
   ranking migration" **and** the R4 checklist's question about which R1–R3 rider tables
   production already has — `DeliveryZoneCell` has a foreign key to `DeliveryZone`, so a box
   without the rider tables fails this migration, not only R1's. **Migrate before the API
   restarts:** the new code selects the new columns on every rider update and every delivery
   job read. Rolling the code back leaves them behind, which old code ignores. The two indexes
   on existing tables (`DeliveryJob.pickupCell`, `RiderLocationPing.cell`) are built without
   `CONCURRENTLY`, so they hold a write lock while they build: expect both tables to be empty
   or tiny on production (no rider has been able to sign in — item 6 of the R4 checklist), and
   confirm that with a row count in the lineage query before shipping.
2. **`RIDER_ZONES_H3` stays unset** on the deploy. Nothing changes for a rider until it is on.
3. **Derive, review, watch, then flip.**
   - `cd server && npx ts-node prisma/backfill-zone-cells.ts` — read-only. It prints the target
     database first, the cells each zone would get, every **contested** cell (its position, every
     zone that wanted it, the winner) and the kitchens left outside every open zone. The seeded
     launch circles overlap heavily (on the seven seeded zones, 45 of 83 cells are contested), so
     read this; do not just apply it.
   - `... backfill-zone-cells.ts --apply` writes. Additive and idempotent: it never touches a zone
     that already holds cells and never takes a cell another zone holds. `npm run
     prisma:backfill-zone-cells` is the same script.
   - Open `/admin/zones`, **Edit cells** on each zone, and tidy. The coverage panel lists the
     kitchens no open zone covers and the open deliveries with no zone.
   - With `RIDER_DISPATCH_ENABLED=true` and the flag still off, watch the API log for `Zone shadow
     disagreement on job …` until it is boring: each line is a pickup that would change zone if
     cells decided. One line per job per process; both zones are named, never a cell.
   - Set `RIDER_ZONES_H3=true` and restart. A pickup no zone holds still dispatches to everybody.
4. **`node scripts/verify-h3-grid.mjs`** (`npm run verify:h3-grid`) is the pentagon check — no
   pentagon within two rings of any tricity cell. Re-run it if a zone is ever created outside
   the tricity; H3's pentagons are far from India, but that is a claim, not a guarantee.
5. **No new third-party host, no new key.** The editor is an SVG plot; nothing loads a map tile.

#### R6a ships with — the checklist (push, and the Play pack)

1. **The migration** — `20260926180000_rider_devices`. Additive: one table (`RiderDevice`), a unique index on
   `token`, an index on `riderId`, one foreign key to `Rider` with `ON DELETE CASCADE`; nothing backfilled. It needs
   the owner's go-ahead **in the turn it ships** and a fresh backup first (`scripts/backup-db.sh`), then the lineage
   check from "Featured ranking migration" and the R4/R7 checklists' question about which rider tables production
   has (`RiderDevice` has a foreign key to `Rider`). **Migrate before the API restarts:** the new code reads and
   deletes from `RiderDevice` on sign-out, deactivate and every offer.
2. **Push is off until a Firebase project exists.** Create the project, enable the Firebase Cloud Messaging API,
   create a service account with the "Firebase Cloud Messaging API Admin" role (or the narrowest role that can send),
   download its key, put it **outside the clone** (`/var/lib/homekrafted/private/fcm-service-account.json`, mode 600,
   owned by the API's user), set `FCM_SERVICE_ACCOUNT_FILE`, restart, then run
   `node scripts/verify-fcm.mjs <a real device token>` — the first and only proof the sender works against Google
   (nothing here has ever spoken to it). Never print the file.
3. **The app needs `google-services.json`** for the same project, supplied to EAS as a **file secret** named
   `GOOGLE_SERVICES_JSON` (`rider/README.md`; which `eas` command creates it is UNVERIFIED — check `eas env:create
   --help`). Without it `getDevicePushTokenAsync` rejects, the app says nothing and polls as before.
4. **Bump nothing by hand for the legal drafts:** both versions are `2026-09-26.1` in `client/lib/rider-legal/versions.ts`
   and `server/src/rider/legal-versions.ts` (a parity spec holds them). Nobody has accepted either, so no re-consent is owed.
5. **The Play pack is a document, not a submission** — `docs/RIDER-PLAY-LISTING.md`. Its §10.1 lists what blocks a
   submission; the ones that are not code are the owner's: reviewer access without SMS, a real store icon, the
   developer account and name, the Firebase project, signing keys, the lawyer's review, and a working SMS provider.
6. **`/rider/delete-account` and `/rider/privacy` are 404 on production until the web deploys**, and the Data safety
   form's deletion URL must be a page that answers. Deploy the web before entering it.

#### Runbook — an SOS

Where it lands: `/admin/sos` (scope `riders`), open alerts first, then newest; the dashboard's
`sosOpen` count badges the sidebar for an admin who also holds `analytics` (the dashboard needs
it — a riders-only sub-admin can work the queue but sees no badge, so the email/SMS/inbox alert is
their signal).

1. **The alert.** Every admin who is not suspended and holds `riders` (the 25 oldest, if somehow
   more) gets an in-app inbox row, plus an email, an SMS and a WhatsApp message on each channel their
   account has an address or number for. It carries the rider's name, their phone (if on file), the
   job number (if they were on a delivery), a map link — or "No location was available — call the
   rider." — and a link to the queue. Preferences never apply. A
   repeat press within ten minutes of an `open` alert refreshes its position and re-pages nobody
   (except when the first press reached nobody, see `docs/NOTIFICATIONS.md`).
2. **Call the rider** on the number in the alert or the queue row (vehicle and zone are there too).
   Nothing in the platform contacts the rider, contacts anyone else, or calls emergency services:
   what happens next is a person's decision.
3. **Acknowledge** (`POST /admin/sos/:id/acknowledge`) so the rest of the team knows it is being
   handled. If another admin already did, the 409 names them. An acknowledged alert no longer
   absorbs a press: a new one from the same rider is a new emergency.
4. **Resolve with a note** (`POST /admin/sos/:id/resolve`; the note is required, 1–1000 characters,
   and is the record of what happened). It works from `open` or `acknowledged`. Both steps are
   audited (`sos.acknowledge`, `sos.resolve`).
5. **If nobody was told,** `pm2 logs homekrafted-api` shows `SOS <id> … reached NOBODY` — no admin
   holds `riders` — and the alert is still in the queue.

**SOS goes to `riders` admins, not `support` admins** (the R4 brief said `support`; the queue and
the scope are `riders`, pinned by `rider-safety.e2e-spec.ts`). A support-only admin is neither paged
nor able to open `/admin/sos` — an open owner decision.

#### Runbook — the gig-worker registry file

The Social Security (Central) Rules ask a platform to report the gig workers it onboards and the ones
who leave. There is no registry API: this is a hand-off.

1. `/admin/riders` → "Gig-worker registry": pick `from` and `to` (IST calendar days, both inclusive;
   the default is the 1st of this month to today) and download (the panel saves
   `gig-worker-registry_<from>_to_<to>.csv`; a direct API call gets
   `homekrafted-gig-registry-<from>-to-<to>.csv` from the server's `Content-Disposition`). One row per onboarding (`approvedAt` in range) and per
   exit (`exitedAt` in range) — a rider who joined and left inside the window appears twice. Indian phone
   numbers are written as ten digits (`+91` stripped), Aadhaar is the last 4 only, every cell is double-quoted, lines end CRLF,
   and there is **no byte-order mark** (a portal importer would read it as part of the first column name).
   A name that starts with `=`, `+`, `-` or `@` arrives with a leading apostrophe (the shared CSV guard).
2. **Check the columns against the portal's current upload template before the first upload.** The set
   (`GIG_REGISTRY_COLUMNS` in `server/src/admin/riders/gig-registry.ts`) is our best reading of what the
   portal asks for, arranged as an event log, and **nobody has held the real template**
   (`GIG_REGISTRY_COLUMNS_VERIFIED_AGAINST_PORTAL = false`). If it differs, the fix is one line there and
   in `gig-registry.spec.ts`.
3. **Upload it by hand** on the government portal. The file is names, dates of birth and phone numbers:
   it goes out `no-store` and the audit row (`riders.gig_registry_export`) records only the range and the
   row count — treat the download as personal data and delete it after the upload.
4. **Then mark each rider reported**: the rider's page → "Gig-worker portal" → "Mark reported to the
   gig-worker portal" (`POST /admin/riders/:id/gov-registered`, audited `rider.gov_registered`). It
   records the date and is the only thing that fills the file's `reported_on`. One stamp covers the rider,
   not the event, so an exit after an onboarding was reported carries the same `reported_on`, and the panel
   only offers the button while the rider is `approved` — a rider deactivated before being marked cannot be
   marked from the panel.

#### Runbook — a rider asks to close their account (DPDP)

**Deactivation deletes nothing.** Statutory retention (KYC for the engagement plus the legal period,
proofs) needs a lawyer's answer before any row is erased, and no handler decides that by default.

What happens when the rider asks (in the app): the server refuses until nothing is open — a delivery in
progress, a cash balance that is not ₹0.00 (owed, or in credit after an adjustment), a deposit awaiting
verification, a payout awaiting payment — and the sentence names each with its rupee amount. Once
accepted the rider is offline and stays out of work (see `docs/DATA-MODEL.md`), and every admin holding
`riders` gets one notice per rider per 24 hours, carrying the reason (stored nowhere else). The "Deletion
requested" view on `/admin/riders` lists every rider with a request on record, in any status, oldest ask
first.

**An admin can:**
- clear what stands in the way of the deactivation — reassign, cancel or override-deliver an in-flight job
  (a rider mid-delivery cannot be deactivated: 409 naming the job), and, with `finance`, verify or reject a
  deposit, pay or reject a payout, or post a cash adjustment;
- **deactivate** (`POST /admin/riders/:id/deactivate`, a reason is required and reaches the rider
  verbatim): status → `deactivated`, offline, unanswered offers withdrawn (their jobs go back to the
  queue), **every refresh token revoked**, `exitedAt` stamped if they were ever approved. It works from
  `approved` or `suspended` for any reason, and from `applied`, `under_review` or `rejected` only for a
  rider who asked. Audited `rider.deactivate`;
- then include the exit in the next gig-registry file.

**An admin cannot:**
- **delete or anonymise anything** — the `Rider` row, KYC photos and files, proofs, jobs, cash, deposit
  and payout rows, SOS events and tickets all stay. No erasure tool exists;
- decline a request with a reason or clear one on the rider's behalf — the request ends when the rider
  cancels it or an admin deactivates them;
- produce a rider's data copy for them. The copy is the rider's own `GET /rider/me/export` in the app (3
  an hour). The policy says the full location trail and the KYC photographs are "available on request";
  there is no route for that. An admin can view a KYC photo in the rider's page (an audited stream) and a
  delivery's last 200 location points on its detail screen, and nothing bulk — so that request is a manual
  job against the database and `RIDER_KYC_DIR`.

#### Not built, and owner decisions still open

- **SOS recipients** are `riders`-scope admins, not `support` (above).
- **Suspending a rider mid-delivery** leaves them with a working token, and `GET /rider/jobs/active`
  keeps returning the buyer's address and phone for a job in flight until an admin cancels or overrides
  it. (Deactivating is refused mid-delivery; suspending is not.) Options: refuse suspension while a job
  is in flight, hide the drop fields from a non-approved rider, or accept it.
- **Vehicle, bank/UPI and zone changes after approval** (plan §2.5) have no flow: onboarding edits close
  at approval, and a support ticket is the only route.
- **A failed, cancelled or returned delivery job can never get a second rider**: a parcel keeps one job
  for good (unique on order, kitchen and address), and `POST /admin/deliveries` answers 409 naming the
  ended one.
- **A rejected rider payout blocks regenerating that exact period** (unique key), while allowing a
  different overlapping one.
- **`POST /admin/rider-payouts/generate` is one transaction for every rider**, allowed 120 s and
  holding each rider's row lock until it ends, so a rider action on a locked rider waits. If a run
  ever fails on time, chunk the batch rather than raising the allowance.
- **Delivery proof photos are never purged** and go through the public upload pipeline; the rider
  privacy text names no period for them.
- **An idempotent replay still writes a second audit row and sends the message again** for deposit
  verify, payout pay and cash adjustment: the audit and the notice come after `IdempotencyService.run`,
  not inside it.

## Demo-content seeders — the four that are safe on production

`server/prisma/seed.ts` **clears every table it owns** before re-inserting.
That is right for a dev reset and catastrophic anywhere real. **Never run it
against production.**

These four are different, and are safe to run there:

```
cd server
npx ts-node prisma/seed-meal-plans.ts   # demo meal plans on existing kitchens
npx ts-node prisma/seed-crafts.ts       # 4 craft categories, 2 craft makers, 8 listings
npx ts-node prisma/seed-avatars.ts      # M56: chef characters on the demo storefronts (slug allowlist)
npx ts-node prisma/seed-catalogue.ts    # M56: craft photos + tiles, Sweets & Ladoos, 14 new listings, shipping scopes
```

Order matters only for the M56 pair: run them **after** the client deploy
that ships the images (they point at `/images/...` paths in the build) and
after `seed-crafts.ts` (the craft backfills match on its slugs).
`seed-avatars.ts` updates only rows whose avatar is NULL or the pre-M28
shared stock path; `seed-catalogue.ts` never overwrites an image somebody
set.

All only ever insert or fill blanks, match on slug, and never delete — so a
second run is a no-op and no existing row is touched. `seed-crafts.ts` also recomputes
`Category.productCount` from the rows rather than incrementing it, the same
rule M15 set for ratings.

`seed-crafts.ts` creates two HomeKrafter logins
(`studio@theslowstudio.example`, `hello@maatiandthread.example`) on the
documented demo password — same as the kitchens in `docs/TESTING.md`. If
that is not wanted on a production box, delete those two users after running
it; the vendors and listings survive without them, they just become
unmanageable from the portal.

## Gotcha: the API must be up before the client builds

`client`'s build prerenders pages that call the API — `/` fetches reels,
`/account/wishlist` fetches the wishlist. If the API isn't answering through
nginx, those fetches get an HTML error page instead of JSON and the build
fails with a JSON-parse or 404 error.

`scripts/deploy.sh` handles this: it builds and restarts the API first, waits
for `/health`, and only then builds the web app. If you ever build by hand,
keep that order.

## First-time box setup

Only needed on a fresh machine. Node 20+, nginx, Postgres 16, pm2 and git.

```bash
git clone https://github.com/Saksham-20/HomeKrafted.git /var/www/homekrafted/HomeKrafted
cd /var/www/homekrafted/HomeKrafted

# Upload directory — deliberately outside the clone (see "Uploaded images")
mkdir -p /var/lib/homekrafted/uploads

# Postgres role + database
sudo -u postgres psql -c "CREATE ROLE homekrafted LOGIN PASSWORD '<password>';"
sudo -u postgres psql -c "CREATE DATABASE homekrafted OWNER homekrafted;"

# Create server/.env and client/.env.production (see above), then:
cd server && npm ci && npx prisma migrate deploy && npx prisma db seed && npm run build && cd ..
pm2 start ecosystem.config.cjs --only homekrafted-api
cd client && npm ci && npm run build && cd ..
pm2 start ecosystem.config.cjs --only homekrafted-web
pm2 save && pm2 startup systemd

# nginx: one default_server on :80, /api/ + /health -> :4000, / -> :3000
ln -sf /etc/nginx/sites-available/homekrafted /etc/nginx/sites-enabled/homekrafted
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
ufw allow 'Nginx Full'          # 80 + 443

# TLS, once DNS points here (certbot rewrites the nginx file in place)
certbot --nginx -d homekrafted.in -d www.homekrafted.in \
  --agree-tos -m support@homekrafted.in --redirect
```

`npx prisma db seed` is first-time only — it creates the demo accounts in
`docs/TESTING.md`. Re-running it on a live database will duplicate records.
`scripts/deploy.sh` deliberately runs `migrate deploy` and never seeds.

**It now refuses to run with `NODE_ENV=production` unless
`SEED_ADMIN_PASSWORD` is set**, and refuses that too if it is the demo
password. The line above is exactly how `admin@homekrafted.example` came
to exist on production holding a credential that was readable in the
public JS bundle — see `docs/LAUNCH-READINESS.md` §0.1. So:

```bash
SEED_ADMIN_PASSWORD='<a real password>' npx prisma db seed
```

Only the admin account reads it; the demo shopper and HomeKrafter logins
in `docs/TESTING.md` are unchanged, and a development seed (`NODE_ENV`
unset) needs no new variable at all. To fix an **already-seeded** admin,
this is the wrong tool — use `scripts/rotate-admin.sh`.

## Backups, monitoring and log rotation

Three cron-installed pieces. Each is one command, and each replaces
something that was previously absent entirely.

### Database backups (do this first)

```bash
sudo bash /var/www/homekrafted/HomeKrafted/scripts/backup-db.sh --install
```

Nightly `pg_dump -Fc` at 03:15 into `/var/backups/homekrafted`, keeping
the last 14. Every dump is verified with `pg_restore -l` immediately after
writing and deleted if it doesn't read back — a backup nobody has read is
a guess. Logs to `/var/log/homekrafted-backup.log`.

**Prove it restores, then prove it again after any schema change:**

```bash
sudo bash scripts/backup-db.sh --restore-drill
```

That restores the newest dump into a throwaway database, prints row
counts for `User`/`Order`/`Product`, and drops it. The day you find out a
backup doesn't restore should never be the day you need it.

### Getting the copies off the box (M27)

A local backup covers a bad migration, a dropped table and a bad deploy.
It does not cover losing the VPS, and this is a single VPS.

```bash
# In the cron environment (/etc/cron.d/homekrafted-backup) or the shell
# you run the script from:
export BACKUP_REMOTE="gs://homekrafted-backups"   # or an rclone remote
```

Set, each verified dump is pushed there **and the upload archive is
mirrored**. Unset, nothing changes and the log says so once per run.

**The uploads half is the part people skip, and it is the unrecoverable
one.** `pg_dump` captures the *URLs* of every HomeKrafter's photographs
and none of the bytes. Restore the database onto a new box without
`/var/lib/homekrafted/uploads` and you have a catalogue of broken images
that no migration can rebuild — those files exist nowhere else, and the
people who took them are home cooks who photographed a jar of pickle
once.

**Harden the destination**, because a backup the box can delete is not a
backup:

- The service account gets **`roles/storage.objectCreator` only** — create,
  not delete or overwrite. Whoever owns the box then cannot destroy its
  own backups, which is the ransomware shape.
- Turn on **object versioning** and a **retention policy** on the bucket.
- Add a **lifecycle rule** to expire old versions, or it grows forever.
- Keep it a **separate, private bucket** from the public uploads one.

Watch for `OFF-BOX PUSH FAILED` in `/var/log/homekrafted-backup.log`. A
failed push is deliberately non-fatal — it must never discard the local
backup that was just taken and verified — so nothing else will tell you.

### Uptime checks

```bash
sudo bash /var/www/homekrafted/HomeKrafted/scripts/healthcheck.sh --install
```

Every five minutes: `/health`, `/health/db`, the web process, and the
public HTTPS URL. Three consecutive failures restarts the affected pm2
process — one failure is a blip, and restarting on it would turn a hiccup
into an outage and destroy the evidence. A failing `/health/db` is
reported but never triggers a restart: if Postgres is down, bouncing the
API changes nothing. Logs to `/var/log/homekrafted-health.log`.

> **It runs on the box it watches**, so if the box is off, nothing reports
> it. Point an external monitor (UptimeRobot, Better Stack — both free at
> this size) at `https://homekrafted.in/health`. That takes five minutes
> and is the half this cannot do.

### Log rotation

pm2's logs grow without bound and will eventually fill the disk, which
looks exactly like an application failure:

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 20M
pm2 set pm2-logrotate:retain 14
pm2 set pm2-logrotate:compress true
```

nginx's own logs are already rotated by Ubuntu's default logrotate config.
The two cron scripts above append to `/var/log/homekrafted-*.log`; add
them to logrotate if they ever get large (they are a few lines a day).

## Troubleshooting

| Symptom | Check |
|---|---|
| Site returns 502 | `pm2 list` — is `homekrafted-web` online? `pm2 logs homekrafted-web` |
| API 502 on `/api/*` | `pm2 logs homekrafted-api`; a boot loop usually means a bad `server/.env` |
| Deploy refuses to start | It'll say why: missing env file, or local changes on the box |
| Client build fails on prerender | The API wasn't up — see the gotcha above |
| Changes not showing | `NEXT_PUBLIC_*` changes need a rebuild, not a restart |
| "Too many requests" banners, or blank sections on an older build | Rate limiting. See below. |
| An admin "keeps getting signed out" | Reuse-detection log lines and the `.env` TTLs — see "An admin says they keep getting signed out" above. |

## Rate limits

`server/.env` controls two throttles, both keyed on **client IP** — so
everyone behind one office NAT shares a single budget:

```
THROTTLE_LIMIT=120          # all routes, per THROTTLE_TTL_SECONDS
THROTTLE_AUTH_LIMIT=20      # /auth/* only, per THROTTLE_AUTH_TTL_SECONDS
THROTTLE_REVIEWS_LIMIT=5    # POST /reviews only, per minute (M37)
```

Two more write endpoints carry their own fixed 5/min (`POST
/seller-applications`, `POST /corporate-inquiries`), and the Next app
throttles its own `/client-errors` beacon in-process (10 burst,
10/minute per IP — `client/lib/rate-limit.ts`), so a script cannot write
unbounded volume into the pm2 log.

The rider **safety routes carry a second bucket per rider** (R4) *on top of* the per-IP one:
`POST /rider/sos` (`THROTTLE_SOS_LIMIT`, 5 a minute), `GET /rider/me/export`
(`THROTTLE_RIDER_EXPORT_LIMIT`, 3 an hour) and the two deletion-request routes together
(`THROTTLE_RIDER_DELETION_LIMIT`, 6 an hour) — keyed on the verified user id, because riders share
carrier-NAT addresses and an IP bucket alone would let one rider's presses lock another's SOS out.
See "Rider fleet" below.

"Keyed on client IP" only became true in M23. nginx proxies to the API on
localhost, so without `app.set('trust proxy', 1)` — added in
`server/src/main.ts` — Express reported every request as `127.0.0.1` and
the *entire internet* shared one bucket: the first handful of visitors in
a window exhausted it and everybody else got a 429 they had done nothing
to earn, while an attacker's login attempts were indistinguishable from
everyone else's. It is `1` (one hop, the nginx in front of us) rather than
`true`, because `true` trusts the whole `X-Forwarded-For` chain and lets a
caller prepend a forged address to get a fresh bucket at will. **If a CDN
is ever put in front, this becomes 2** — otherwise the CDN's IP becomes
the client for every visitor and the bug returns in a new shape.

When exceeded the API returns `429 RATE_LIMITED`, and the frontend now
names it: `client/lib/api/http.ts` maps a 429 to a wait-and-retry message,
using `Retry-After` when the server sends one. Before that it surfaced as
blank modules or a "Missing bearer token" error, which looked like a
broken page. If a tester still reports empty sections, check
`pm2 logs homekrafted-api` for 429s before chasing a UI bug. **A 429 (or a
5xx, or a timeout) on `POST /auth/refresh` no longer signs anybody out**
(2026-09-19): the client keeps the session and fails that one request with
the same "we couldn't reach the server" error an unreachable API gives, and
tries the refresh again on the next one. Only a 401/403 on the refresh token
— with no newer token in storage — ends a session.

The **API being unreachable** is the neighbouring case and was fixed the
same way. A rejected `fetch` — the API stopped, nginx down, a tester on a
train — carries no status and no error envelope, so it never reached the
429 handling above and arrived on screen as the browser's own words:
"Failed to fetch" in Chrome, "Load failed" in Safari. Nineteen screens
render an error's `message` straight into the region a *refused* save
uses, so it read as the server rejecting what had been typed. `http.ts`
now turns it into an `ApiError` with status `0` and code `NETWORK_ERROR`
carrying "Can't reach Homekrafted right now." Status `0` deliberately is
not a plausible HTTP one, so nothing branching on `status >= 500`
mistakes an unreachable server for a failing one.

Both take effect on `pm2 restart homekrafted-api` — no rebuild needed,
they're read from `process.env` at boot. Don't lower `THROTTLE_AUTH_LIMIT`
to single digits: it's the brute-force guard on login, but set too tight it
also blocks ordinary sign-ins.

## Moving to another domain

Done once already for `homekrafted.in` (see "Domain & TLS" above); the
order matters if it happens again:

1. Point the name's `A` record at the box.
2. Add it to `server_name` in the nginx config and reload.
3. `certbot --nginx -d <name>` — this needs step 1 to have propagated,
   since Let's Encrypt validates over HTTP against the live record.
4. Update `CLIENT_ORIGIN` in `server/.env` **and** `NEXT_PUBLIC_API_URL` in
   `client/.env.production` to the `https://` host, then redeploy.

Steps 3 and 4 have to happen in that order, and 4's two values have to
change together: the API's CORS check and the browser's request origin
have to agree, and `NEXT_PUBLIC_API_URL` is inlined at build time, so a
stale `http://` value there makes every API call mixed content that the
browser blocks outright on an HTTPS page.
