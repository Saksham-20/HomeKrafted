# API contract

Through M0–M7 "the API" was `lib/api/` — typed, `async` functions that
resolve mock data from `lib/data/`. **M8.0 stands up the real backend**
(`server/`, NestJS + Prisma + Postgres) that this contract describes —
auth + users/addresses are real endpoints today. **M8.1 adds commerce**:
catalog browse (products/vendors/categories/occasions/collections),
reviews, wishlist, cart and orders are real endpoints as of this
milestone too — see "Commerce (M8.1)" below for the full contract. Wallet/
Razorpay payment capture (M8.2) is real — see "Wallet & Payments (M8.2)".
**M8.3a adds services**: laundry (services/availability + owner-scoped
bookings/subscriptions), snacks (public menu read), referrals/loyalty,
notifications, support tickets and corporate inquiries are real endpoints
as of this milestone — see "Services (M8.3a)" below. **M8.3b adds the
seller portal**: owner-scoped endpoints for all 3 seller types (maker
listings/orders/storefront/reviews, laundry-partner bookings, snack-seller
menu/orders) plus payouts, gated by `@Roles('seller')` and per-request
ownership re-derived from the JWT — see "Seller portal (M8.3b)" below.
**M8.3c adds the admin panel**: unscoped dashboard/analytics, user +
seller directory (suspend, onboarding approval queue), catalog/review
moderation, unified orders oversight + refunds, wallet oversight,
collections CMS, and an audit log every admin mutation writes to — gated
`@Roles('admin')` — see "Admin panel (M8.3c)" below. This completes the
full consumer/seller/admin backend API surface. WhatsApp/notification
delivery (M9) is still to come. The `client/lib/api` mock→real swap
itself (pointing `fetch()` calls at `server/`) is **M8.4** — no calling
component in `client/` changes shape, only what the function body does.

## Conventions

- Base path: **`/api/v1`** (set via `app.setGlobalPrefix('api/v1', ...)`
  in `server/src/main.ts`). `/health` and `/health/db` are the only
  unprefixed routes (liveness/readiness checks).
- Auth: **JWT** — a short-lived access token (`Authorization: Bearer
  <token>`) plus a longer-lived, rotating refresh token. See "Auth model"
  below. Unauthenticated requests to any non-`@Public()` endpoint return
  `401`; wrong-role requests to a `@Roles(...)`-guarded endpoint return
  `403`.
- Errors: `{ error: { code: string, message: string } }` with a matching
  HTTP status (`400` validation, `401` auth, `403` forbidden, `404` not
  found, `409` conflict, `429` rate-limited, `500` server) — implemented
  by `server/src/common/filters/all-exceptions.filter.ts`, applied
  globally. `code` is a stable machine-readable string (e.g.
  `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `RATE_LIMITED`).
- **Boolean request fields accept only `true`, `false`, `"true"` and
  `"false"`** — anything else is a `400`. The global `ValidationPipe`
  runs with `enableImplicitConversion` (query DTOs need it, so `?days=30`
  arrives as a number), and for a `Boolean` field that conversion is
  `Boolean(value)` — under which `"false"` is `true`. Every non-empty
  string therefore used to set a flag to **true** and return `200`,
  including on the verification badge and wallet auto-top-up. Fixed in
  M17 by `@BooleanField()`
  (`server/src/common/decorators/boolean-field.decorator.ts`), which is
  now the only correct way to declare one. `"yes"` and `"1"` are rejected
  rather than guessed at.
- Mutations (top-up, place order, create booking, send snack list) are
  `POST`; the wallet ledger is server-authoritative — the client never
  computes or sends `balanceAfter`.
- Pagination (products, orders): `?page=&pageSize=` query params, response
  shape `{ items: T[], page, pageSize, total }` once real data volume
  needs it — M0's mock lists are small enough to return whole.
- Rate limiting: a global default limit (`THROTTLE_LIMIT`/
  `THROTTLE_TTL_SECONDS`, `.env.example`) via `@nestjs/throttler`, with a
  tighter override on every `/auth/*` route (`@Throttle`) — verified in
  M8.0 to actually return `429` after repeated `/auth/login` attempts.

## Auth model (M8.0 — real, implemented in `server/src/auth/`)

Four sign-in flows, all converging on the same JWT session shape:

- **One identifier + password (M25)** — `POST /auth/continue`, body
  `{ identifier, password, name?, referredByCode? }`. This is what the web
  form uses; `register`/`login` below are unchanged and still serve the
  native clients. `identifier` is a mobile number **or** an email address
  and is parsed server-side (`identifier.util.ts`, India-default region,
  so a bare `9845012345` works); a number is normalised to E.164 and an
  address is lowercased, so one person cannot become two accounts by
  typing it differently.

  It signs in or signs up, and **the status is how the caller tells the
  outcomes apart** — the error envelope derives `code` from the status
  alone, so message text is not a contract:

  | Status | Meaning | What the form does |
  |---|---|---|
  | `200` | Signed in, or signed up. Body adds `created: boolean` and `kind: "email" \| "phone"`. | Redirect, or show the confirm-code step when `created`. |
  | `400` starting `NAME_REQUIRED` | The identifier is new and no `name` was sent. | Reveal the name field, resubmit. |
  | `401` | Wrong password. | Say so. |
  | `409` | The account exists but **has no password at all**. | Offer the code route. |

  The `409` is the one that matters. An approved HomeKrafter's account is
  minted without a credential, so answering `401` would tell every real
  kitchen their password is wrong for a password that never existed —
  see `CLAUDE.md`'s "Auth & identity (M17)". It does confirm the account
  exists, which is accepted knowingly: the alternative is a supply-side
  lockout. Guarded by `test/e2e/auth-continue.e2e-spec.ts`.
- **Email + password** — `POST /auth/register`, `POST /auth/login`.
  Passwords hashed with **argon2**. `register` takes an optional
  `referredByCode`, and **as of the 2026-08-07 audit it actually does
  something with it**: a matching code creates a `Referral` row
  (`status: joined`) inside the signup transaction. Before that the code
  was stored on `User.referredByCode` and *never read by anything* — no
  path in the server created a `Referral`, so every row on
  `/account/referrals` came from the seed and a real invite could never
  appear. An unknown code is ignored silently rather than failing the
  signup or reporting a miss (that would make registration an oracle over
  the code space); referring yourself is refused, which is reachable
  because codes are derived from the first name and the lookup runs after
  the row is inserted.
- **One-time code, by SMS or email** — `POST /auth/otp/request`,
  `POST /auth/otp/verify` (creates the account on first verify if none
  exists for that identifier). Codes are argon2-hashed at rest, short-TTL
  (`OTP_TTL_SECONDS`), with a per-attempt counter.

  Both take `{ identifier }` as of M25 — a number **or** an address — and
  the server picks the channel: `SmsProviderService` (Twilio-shaped) or
  `EmailProviderService` (SendGrid-shaped). Real credentials send a real
  message; placeholders degrade to a logged `[SMS STUB]`/`[OTP STUB]`
  pair so dev login keeps working. The pre-M25 `{ phone }` field is
  **still accepted** — the native apps send it, and narrowing a shipped
  request value breaks a client that cannot be redeployed.

  A successful verify also stamps `User.emailVerified` /
  `User.phoneVerified`. Those are records, **not gates**: nothing checks
  them before letting an account act, because delivery needs provider
  keys that are not set (`docs/LAUNCH-READINESS.md`), and gating on an
  undeliverable code would block every real sign-up.

  This remains a **first-class way in**, not merely a verification step.
  It is the only door an approved HomeKrafter has until they set a
  password.

  **Test bypass (M18).** `OTP_TEST_CODE` verifies without an SMS, but
  *only* for a number listed in `OTP_TEST_PHONES`, and never for an admin
  account. Both env vars must be set or the bypass does not exist. The
  scoping is the whole safety property: `otp/verify` creates an account
  for an unrecognised number, so an unscoped fixed code would be a
  complete authentication bypass. Guarded by
  `test/e2e/otp-bypass.e2e-spec.ts`.
- **Password reset (M18)** — `POST /auth/password/forgot` (body
  `{ email }`) and `POST /auth/password/reset` (body `{ token, password }`).
  Forgot **always returns 200 with the same body**, hit or miss: a
  different answer would make it an account-existence oracle. The emailed
  token is 32 random bytes, stored SHA-256-hashed, single-use, and valid
  for 60 minutes; requesting a second link consumes the first. A
  successful reset adds `email` to `authProviders` (the path a
  password-less approved HomeKrafter uses to gain one) and **revokes every
  refresh token** for the account. Suspended accounts get neither a link
  nor a reset. `SITE_URL` builds the link. Guarded by
  `test/e2e/password-reset.e2e-spec.ts`.
- **Password change (M32)** — `POST /auth/password/change`, body
  `{ currentPassword, newPassword }`. **Authenticated**, unlike the two
  above: it proves identity with a session *plus* the current password.
  Refuses a new password equal to the old one (400), which would
  otherwise clear the forced-rotation flag while leaving the admin's copy
  working. Revokes **every** existing session and returns a fresh
  `AuthResult`, so the caller swaps tokens rather than being signed out.
  Clears `mustChangePassword` and stamps `credentialsClaimedAt` (M37:
  there is no stored plaintext left to clear — only the hash exists).
  Guarded by `test/e2e/temp-password.e2e-spec.ts`.
- **Forced password change (M32)** — when `User.mustChangePassword` is
  set, `JwtAuthGuard` answers **403 `PASSWORD_CHANGE_REQUIRED`** on every
  authenticated route except `POST /auth/password/change` and
  `GET /users/me`. `PublicUser` carries `mustChangePassword` so a client
  can route to `/set-password`, but the server does not rely on it doing
  so. Set only by `POST /admin/sellers/:id/temp-password`; cleared by a
  password change *or* by using the emailed reset link.
- **Social** — `POST /auth/social/:provider` (`provider` =
  `google`\|`apple`). Body is `{ idToken, nonce?, name? }`.

  **`providerAccountId` and `email` are no longer accepted, and sending
  them is a 400 (M27).** Until then this endpoint trusted a posted email
  and issued a session for whatever account matched — the admin included.
  Identity now comes only from the verified token payload
  (`SocialTokenVerifier`): signature checked against the provider's
  published JWKS, `iss`/`aud` enforced, `aud` matched against a list
  (Google issues one client id per platform and this API is shared with
  the native apps), `nonce` compared when supplied. The old fields were
  *deleted* from the DTO rather than ignored, so `forbidNonWhitelisted`
  refuses them structurally.

  Statuses: **401** for a token that is invalid, expired, wrong-audience,
  wrong-issuer, replayed, or Google-unverified-email; **403** for an admin
  account (same rule as the OTP test-code bypass) or a suspended one;
  **503** when the provider is unconfigured, its JWKS is unreachable, or
  the key id is unknown — that last one because a rotation and a forgery
  look identical, and the tie goes to the real user. Pinned by
  `test/e2e/social-login.e2e-spec.ts`.

  Linking rule (2026-11-21): a provider-verified email that matches an
  existing account **joins it — nothing is wiped and no session revoked**
  — when that account is `emailVerified` or is an approved HomeKrafter
  (`role: seller`). A self-signup whose email was never verified answers
  **409 `SOCIAL_LINK_NEEDS_PASSWORD`**: resend the same body plus
  `password` (that account's) — right joins and keeps it, wrong is 401 —
  because `register` never sets `emailVerified`, so the match may be
  somebody who pre-registered the victim's address. An unverified email
  with no password answers **409 `SOCIAL_LINK_SIGN_IN_FIRST`** (sign in by
  phone, then link from the profile). Replaced the old "seize" rule,
  which would have wiped the passwords of 78 production HomeKrafters.
- **`GET /auth/social/config`** — `{ google: { enabled, clientId },
  apple: { … } }`. Public, and deliberately *not* under the tighter auth
  throttle: the sign-in page reads it on every render and that budget is
  per-IP, so an office behind one NAT would exhaust it and the only
  symptom would be sign-in buttons that sometimes are not there. The
  client id is served here rather than duplicated into a `NEXT_PUBLIC_*`
  build inline, so server and browser cannot disagree. Read server-side
  by `app/login/page.tsx`.
- **Connect a provider to the signed-in account** (2026-11-21, the
  profile's "Sign-in methods" card). All three need a session.
  `GET /auth/social/links` → `{ providers: ("google"|"apple")[] }`.
  `POST /auth/social/:provider/link` takes the sign-in body (`idToken`,
  `nonce`) and answers the same shape — idempotent for the identity
  already linked; **409** if that identity belongs to another account
  (nothing moves) or a different one of the same provider is already
  connected; admins 401 as on sign-in. `DELETE /auth/social/:provider/link`
  answers the same shape, **400** when the account has no phone, email or
  password left to sign in with. Linking never changes `User.email` and
  never merges accounts. Pinned in `test/e2e/social-login.e2e-spec.ts`.

All three return the same shape:

```jsonc
// 200/201
{
  "accessToken": "<JWT, short TTL — JWT_ACCESS_TTL, default 15m>",
  "refreshToken": "<JWT, longer TTL — JWT_REFRESH_TTL, default 7d>",
  "user": { "id", "name", "email", "phone", "role", "referralCode", "createdAt", "suspended" }
}
```

- `POST /auth/refresh` — `{ refreshToken }` → new `{ accessToken,
  refreshToken }`. **Rotating**: the presented refresh token is revoked
  and replaced in the same operation, and (**2026-09-19**) the old row
  records its successor in `RefreshToken.replacedByTokenId`, written in
  that same transaction. Presenting an already-used (revoked) refresh
  token is rejected with `401` — the reuse-detection signal a
  stolen/replayed token trips — and what else happens depends on how late
  it is:
  - **Within 10 s of the rotation it lost** (`REFRESH_REUSE_GRACE_MS`):
    rejected `401` alone, logged as a same-tab race. That is what two tabs
    refreshing the same token look like, and revoking anything would punish
    the tab that won.
  - **Beyond 10 s:** rejected `401`, and **only that token's own descendant
    chain is revoked** — walked forward through `replacedByTokenId`, bounded
    to 1,000 hops (`REFRESH_CHAIN_MAX_HOPS`), so a thief who rotated first
    loses their working token. **The user's other sessions and devices are
    not revoked.** It used to revoke every active refresh token the user
    had (commit `3f1fc45`), which took an admin's phone and second browser
    down with one stale tab — the 2026-09-19 "admin keeps getting logged
    out" report. The log line moved from `revoked N active session(s)` to
    `revoked N descendant token(s) in its chain; the user's other sessions
    were left alone`.
  - **Rows rotated before this deploy have no `replacedByTokenId`**, so
    replaying one of those revokes nothing beyond itself. That is
    deliberate (guessing a chain from `userId` and `createdAt` cannot tell
    the replayed session from the user's other devices) and it stops
    mattering as those rows age out (7 days).

  Refresh tokens are stored server-side only as a SHA-256 hash
  (`RefreshToken.tokenHash`), never the raw token. `changePassword` and
  `resetPassword` still revoke every session — that is the user asking.
- `POST /auth/logout` — `{ refreshToken }` → `204`, revokes that refresh
  token.
- JWT payload: `{ sub: userId, role, sellerId? }` — `sellerId` only
  present for `role: "seller"` accounts (resolved server-side from the
  `Seller` table at token-issue time, never trusted from the client).

### RBAC

- `@Public()` — opts a route out of the global `JwtAuthGuard` (register,
  login, OTP request/verify, social login, refresh, logout, `/health*`).
  Every other route requires a valid, unexpired access token.
- `@Roles('admin')` / `@Roles('seller', 'admin')` — layered on top via
  `RolesGuard`; a route with no `@Roles(...)` allows any authenticated
  role through. Wrong role → `403 FORBIDDEN`.
- Ownership scoping (M8.1–M8.3 seam): `server/src/common/scoping/ownership.util.ts`
  exports `assertOwnUserScope`/`assertOwnSellerScope`/`assertAdmin` — every
  seller/consumer-scoped query in later milestones re-derives its scoping
  id from the verified `@CurrentUser()`, never from a client-submitted
  `vendorId`/`sellerId`/`userId`.

## Users & addresses (M8.0 — real, `server/src/users/`)

| Endpoint | Auth | Returns |
|---|---|---|
| `GET /users/me` | any authed role | `PublicUser` |
| `PATCH /users/me` | any authed role | updated `PublicUser`. Also takes `avatarSrc` (2026-09-04) — the URL `POST /uploads?purpose=profile` returned, or one of the committed chef-character paths; `""` clears it ("use no picture"), `undefined` leaves it alone. Returned on every `PublicUser`. |
| `DELETE /users/me` | consumer | **2026-12-13 — the shopper deletes their account** (App Store / Play requirement). `204`. Scrubs name (→ "Deleted account"), email, phone, password, photo, sign-in providers and links, every refresh token, the basket, wishlist, follows and notifications, and deletes every saved address no order/booking/plan/delivery points at (the rest are archived). Orders, wallet entries and reviews stay. Sets `User.deletedAt`; `JwtAuthGuard` then answers `401` for that account. **`409 ACCOUNT_DELETION_BLOCKED`** with a sentence while an order is unfinished (`pending-payment` not abandoned, through `shipped`), a meal plan is active/paused, the wallet holds money, or the account is a HomeKrafter/admin/rider (an admin closes those). See `server/src/users/account-deletion.service.ts`. |
| `GET /users/me/addresses` | any authed role | `Address[]`, own addresses only |
| `POST /users/me/addresses` | any authed role | created `Address` |
| `PATCH /users/me/addresses/:id` | any authed role, own address only (404 otherwise) | updated `Address` |
| `DELETE /users/me/addresses/:id` | any authed role, own address only | `204`. **Archives, does not delete** (2026-09-06): eight tables reference `Address` under `Restrict`, so a hard delete raised a foreign-key violation — surfaced as a bare 500 — for any address that had ever been in a cart or on an order. It now sets `archivedAt`, disappears from every list and picker, and 404s on any later edit/default/delete; the past order still renders the street it went to. If it was the default, the oldest survivor takes over. |
| `POST /users/me/addresses/:id/default` | any authed role, own address only | `Address` with `isDefault: true` |

**`phone` and `pincode` are validated as of the 2026-08-07 audit**, on
create and (via `PartialType`) on edit. Before that they were "a non-empty
string" and nothing more: `phone: "not-a-phone"` with `pincode: "ABCDEF"`
was accepted, stored, listed in the address book and shippable at
checkout. The cost of that lands on the HomeKrafter — a delivery is routed
by pincode and rescued by phone, so a malformed pair is a home cook who
has cooked the food, set out to deliver it, and cannot find or call the
buyer. `phone` uses `@IsPhoneNumber('IN')` rather than the region-less
form, which demands strict E.164 and would have rejected a plain
`9845012345`; `pincode` is `/^[1-9][0-9]{5}$/` — a format check, not a
lookup against codes we serve, since coverage is a delivery-radius
question decided elsewhere. See `addresses.e2e-spec.ts`.

`PATCH /users/me` validates `phone` the same way, for the same reason.
| `GET /users/:id` | **`admin` only** | any user's `PublicUser` — exists specifically to prove `RolesGuard` end to end against a real resource (see `UsersController`'s doc comment); a fuller admin user-management surface is M8.3/M11 scope |

## Uploads (M13 — real, `server/src/uploads/`)

| Endpoint | Auth | Returns |
|---|---|---|
| `POST /uploads?purpose=…` | any authed role | `{ url, key, bytes, mime }` |

`multipart/form-data` with the image in a `file` field. `purpose` is
required and must be one of `listing` \| `menu` \| `storefront` \|
`application` \| `laundry` \| `collection` \| `profile` — it picks the
folder, and a value outside that set is a `400` rather than a path.
`profile` (2026-09-04) is a person's own account picture: its own value
rather than reusing `storefront`, because the folder is
`sellerId ?? userId`, so a HomeKrafter's face would otherwise land in
their shop's artwork folder.

Deliberately **not** role-gated: buyers upload dry-clean photos as well as
HomeKrafters uploading product shots, so authorization is "a valid
session", and `purpose` plus the caller's own id (never a body param)
decide where the bytes land.

**Every accepted upload is re-encoded before it is stored (M25).** The
bytes that land on disk are never the bytes that arrived: they go through
`image-pipeline.ts` (sharp/libvips), which

1. **strips all metadata** — a phone photo taken in a home kitchen carries
   EXIF GPS, so before this a HomeKrafter's public listing photo published
   their home address to anyone who ran `exiftool` on the URL;
2. bakes the EXIF orientation into the pixels first, so portrait photos
   are not stored sideways once the tag is dropped;
3. caps the longest edge at **2000px** and re-encodes to **WebP q82** —
   typically a tenth of the bytes of a straight-from-phone JPEG;
4. refuses **decompression bombs** via `limitInputPixels` (~90MP). A byte
   limit never caught these; the whole trick is that the file is small.

So the stored object is always `image/webp` with a `.webp` extension
whatever was uploaded, and `bytes` in the response is the *compressed*
size. WebP rather than AVIF deliberately: AVIF encode costs seconds of CPU
per image and this runs inline on a 1 vCPU box.

**`url` is the value to persist**, not `key`. It's relative
(`/uploads/listing/<sellerId>/<uuid>.webp`) while storage is local disk,
and would be absolute behind a CDN driver — a stored `url` keeps resolving
either way, which is what makes swapping drivers a config change rather
than a data migration. `key` is only needed to delete an object later.

Rejections:

| Status | `code` | When |
|---|---|---|
| `400` | `BAD_REQUEST` | missing/unknown `purpose`, or no file |
| `401` | `UNAUTHORIZED` | no session |
| `413` | `FILE_TOO_LARGE` | over `UPLOAD_MAX_BYTES` (default **12MB** since M25 — nothing that size is stored, so the limit is an abuse ceiling, not a storage budget) |
| `415` | `UNSUPPORTED_IMAGE` | bytes aren't a JPEG, PNG, WebP or AVIF — **or** they pass the sniff but will not decode (truncated, corrupt, or a bomb) |
| `429` | `RATE_LIMITED` | over `THROTTLE_UPLOAD_LIMIT` (default 30/min) |

The accepted type is decided by **sniffing the leading bytes**, not the
multipart `Content-Type` or the filename — both are caller-supplied. SVG
is rejected on purpose: it is XML that can carry script, and it would be
served from our own origin. Stored filenames are UUIDs; the client's
filename is never used for anything.

Reads don't go through the API — nginx serves `/uploads/` straight from
disk with `X-Content-Type-Options: nosniff` and a sandboxing CSP. See
`docs/DEPLOY.md`.

## Commerce (M8.1 — real, `server/src/{catalog,reviews,wishlist,cart,orders}/`)

Catalog browse is public (`@Public()`, per `lib/channel.ts`'s Marketplace
row — "Browse web: yes"); reviews/wishlist/cart/orders are owner-scoped
(`@CurrentUser()` resolves `userId` from the verified JWT, never a route/
body param — same rule as "Ownership scoping" above). Every price is
computed server-side from `WeightOption.price`/`HamperBox.price` — no
endpoint here ever trusts a client-submitted amount; `ValidationPipe`'s
`forbidNonWhitelisted: true` rejects a request body carrying an extra
`price` field outright (`400 VALIDATION_ERROR`) rather than silently
dropping it.

### Products & catalog

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /products` | public | Query params: `q` (free-text, see below), `category`, `occasion`, `vendor` (comma-separated **slugs**, OR-matched within each param, AND across params — mirrors `ShopClient.tsx`'s filter semantics), `dietary` (comma-separated **frontend** tags, e.g. `vegetarian,gluten-free`; the set gained `non-vegetarian` and `contains-egg` on 2026-09-05 — a listing carrying neither veg member matches neither, because absence has never meant non-veg), `featured` (`true`/`false`), `isHamper` (`true`/`false`, **M18** — ready-made gift hampers; three states, since omitting it returns both and a hamper is an ordinary listing that still appears in `/shop`), `minPrice`/`maxPrice` (compared against the `defaultWeightSku`'s price — same basis `ShopClient`'s local `priceOf()` uses), `kind` (`food` \| `craft`, **M20** — omitted returns both, since the split is a browse convenience and a search for "candle" should find one either way), `sort` (`most-loved` default \| `price-asc` \| `price-desc` \| `nearest`, which needs `lat`/`lng`; **since 2026-09-19 `most-loved` orders `featured DESC, featuredRank ASC NULLS LAST, rating DESC, reviewCount DESC, id ASC`** — an admin's featured listings first, in the admin's order, then the ordinary ranking — on all three internal paths: the SQL fast path, the phase-one candidate read that decides which 500 rows survive the cap, and the in-memory comparator, all from `server/src/catalog/browse-order.ts`. `price-asc`, `price-desc` and `nearest`-with-coordinates are unchanged, and `nearest` with no coordinates falls through to the default order as before), `page`/`pageSize` (default 20, **max 500** — raised in 0250bfb; `/shop` and `/gifts` fetch one large page and filter client-side, so the cap is what decides which kitchens exist at all), `ids` (**2026-12-13** — comma-separated product ids, at most 24 used, 2000 characters max; returns only those that are publicly listed, in browse order — the shopper's "Recently viewed" shelf, `getProductsByIds` restores the requested order), `includeOutOfRange` (`true` keeps rows outside their kitchen's delivery radius instead of dropping them, each marked `deliverable: false` — a located buyer is shown the whole city and told plainly which half can reach them, rather than given a short list with no explanation; ignored without `lat`/`lng`). Returns `{ items: Product[], page, pageSize, total }`. **Every product payload — buyer, maker and admin — now carries `featuredRank: number \| null`** (`null` = unranked or not featured). Lists only `PUBLICLY_LISTED` statuses (**M22** — an allowlist, not `{ not: "hidden" }`; see `server/src/catalog/moderation.ts`). Ordering breaks ties on `id`, so paging cannot show a row twice or skip one. |
**2026-09-14 — `includeOutOfRange`.** With `lat`/`lng` alone, a kitchen
outside its own `deliveryRadiusKm` is **dropped from the response**, so a
short catalogue and a filtered one look identical to the buyer and to us.
On production that is not hypothetical: a Chandigarh buyer saw 5 of the 11
live food kitchens, and the two largest (35 and 27 listings, in Rupnagar
and Mohali) were simply absent. Pass `includeOutOfRange=true` alongside
coordinates and those rows come back carrying **`deliverable: false`** plus
their `distanceKm`, for a UI that lists the whole city and says which half
delivers. It is **opt-in**: every other caller (`/snacks`, meal plans, the
native app) is built on "a located request returns only what can reach
me", and flipping that by default would put undeliverable food in front of
buyers who never asked for it. `deliverable` is only ever `false` and only
on a request that asked — **absent means the question was not put**, so
read it as `deliverable === false`, never `!deliverable`. `/shop` sends the
flag; `pageSize` there is 500 (the DTO's own `@Max`), because that page
derives its kitchen list from the rows it receives, so the page size was
deciding which kitchens exist.

**M20 — `lat`/`lng` no longer filter every listing.** A `Product` now
carries `shippingScope`: `local` rows are gated on
`distanceKm <= Vendor.deliveryRadiusKm` exactly as before, and `national`
rows **skip the radius gate entirely** and are returned with or without
buyer coordinates. Distance still rides along for display where it means
something, but for a nationally-posted item it never excludes. A client
that assumed "coords supplied ⇒ everything returned is within the radius"
must stop assuming it. Every response also carries `kind`
(`food | craft`), which decides whether food-only fields like `shelfLife`
and `dietary` are meaningful at all.

| `GET /products/:slug` | public | No `hidden` filter — a direct-link/cart/order/wishlist resolve must still work, matching `lib/api/products.ts#getProduct`'s doc comment. `404` if no product has that slug. |
| `GET /vendors` | public | `Vendor[]`. Optional `?q=` searches the HomeKrafter's name, bio and area — same term semantics as `GET /products?q=`. **M36: `lat`/`lng` are rounded to 2dp (~1.1 km) on every public payload** — see the note below. |
| `GET /vendors/:slug` | public | `Vendor`; `404` if not found. `isFollowing` is always `undefined` here — this route is `@Public()`, so the global guard attaches no session and there is nobody to answer "am *I* following this" for. Use `GET /vendors/:slug/follow`. |
| `GET /vendors/:slug/products` | public | `Product[]`, excludes `hidden` — same rule `lib/api/products.ts#getProductsByVendor` applies |
| `GET /vendors/:slug/availability` | public | **M16 (M2).** `{ vendorId, prepTimeMins, workingDays[], blackouts[{date, reason?}], capacityPerDay? }` — what the pre-order picker needs to stop offering slots a kitchen can't cook. Public, because the picker runs before anyone signs in. Only blackouts **from today forward**; a past one is history and shipping it would grow the payload every year the kitchen stays open. `prepTimeMins` falls back to the platform's 90 when undeclared — never to zero, which would read as "instant". |
| `GET /vendors/:slug/profile` | public | **M16.** The rich HomeKrafter profile — story, kitchen photos, hours, prep time, policies, plus computed `trust`, `achievements` and `stats`. Split from `GET /vendors/:slug` because that route answers every product card and every follow check and none of them need a return policy. Returns a fully-shaped **empty** profile for a kitchen that has filled in nothing, so the storefront never branches on absence; `404` only when the vendor itself is gone. **Never includes `fssaiNumber`** — see below. |
| `GET /vendors/following` | any authed role | Storefronts the caller follows, newest follow first, each with `isFollowing: true`. **Declared above `:slug`** — Nest matches in declaration order, and the reverse would read `following` as a vendor slug. |

**M36 — public coordinates are rounded, and the raw column is not.**
`mapVendor` emits `lat`/`lng` at `PUBLIC_COORD_DP` (2 decimals, ~1.1 km)
unless the caller passes `{ preciseLocation: true }`. Only two do: the
admin approve response, which carries the `placement` warning telling the
operator to correct the pin, and `GET /seller/storefront`, where a
HomeKrafter is reading their own record.

The reason is the pickup-address promise. `/sell` asks a home cook for
their home address under an explicit on-form promise that buyers see only
their area, and four decimals of latitude is that address by another
route. It was moot while every vendor sat on one of 21 curated *area*
centroids; M36 seeds coordinates from a pincode and adds `PATCH
/admin/sellers/:id/coords` so an operator can set the exact spot — which
is when the payload would start carrying it. Rounding costs the buyer
nothing: radius filtering runs server-side against the unrounded column,
and no client code computes a distance from the response. Pinned by
`server/test/unit/vendor-privacy.spec.ts`.
| `GET /vendors/:slug/follow` | any authed role | `{ following, followerCount }` for this caller. |
| `POST /vendors/:slug/follow` | any authed role | Follows. Idempotent — a second press is the same state, not a `409`. Returns `{ following: true, followerCount }`. |
| `DELETE /vendors/:slug/follow` | any authed role | Unfollows. Returns `{ following: false, followerCount }`. |

**Follows (M15).** `VendorFollow` had sat in the schema since M8.1 with no
endpoint behind it — `FollowButton` was local `useState` and
`Vendor.followerCount` a seeded decoration. `followerCount` is now
**counted from the rows** after every follow/unfollow, for the same
reason review aggregates are: an incremented counter drifts and nothing
notices. The seed stopped writing invented follower numbers in the same
change, so a real follow doesn't collapse a fictional 612 to 1.

**HomeKrafter profiles (M16).** `VendorProfile` is a 1:1 optional table,
not columns on `Vendor`, because `Vendor` is read by every product card
and every distance filter. Three things it returns are **computed on
read, never stored** (`VendorProfileService`):

- `trust` — `{ score, tier, signals[] }`. Signals are the three admin
  verifications plus counted facts: review aggregate, delivered-order
  count, tenure, cancellation rate. Unearned signals are returned too,
  with their real detail line, because the seller portal renders the same
  list as a checklist.
- `achievements` — derived badges (`250+ orders`, `Top rated`, `2 years
  on Homekrafted`). Every one restates a fact visible elsewhere on the
  page; none is awarded, and none survives the behaviour that earned it.
- `stats` — `cancellationRate` is `null`, not `0`, until something has
  closed. An unknown rate is not a perfect one. **An abandoned order does
  not count** (2026-09-19): a buyer who took an unpaid order back into their
  basket leaves a `cancelled` row behind, and counting it would lower a
  kitchen's public rate for something the kitchen never did — every count
  here goes through `abandonedAt: null` (`common/orders/order-money.ts`).

A stored trust score is a number with no owner that stops being true the
first time a kitchen's behaviour changes — the same reasoning that made
M15 recompute rating aggregates instead of incrementing them.
| `GET /categories`, `GET /categories/:slug` | public | `Category[]` / `Category` |
| `GET /categories/id/:id` | public | `Category`, looked up **unfiltered** by id — resolves an archived or merged category too, same as `GET /categories/:slug` (both stay unfiltered on purpose, so an old shared link keeps resolving). Only `GET /categories` (the list) drops both. Use `id/:id` for a direct reference (a product's `categoryId`, e.g. the product-page breadcrumb), never for a browse/picker read. |
| `GET /catalog/departments?kind=craft` | public | **G1.** The department tiles for the browse page: each non-empty top-level shelf with `{ id, slug, name, description, icon, count, imageSrc, children[] }`. **A department with nothing live on it is not returned** (D2 — with 86 gifts, 18 of 26 tiles were dimmed and disabled, so the dead controls were most of the control); the admin and seller pickers still list every shelf. `imageSrc` is **a real listing's photograph** — the highest-ranked publicly listed one on that department — never stock or generated imagery; `null` when none of its listings carries a photo, and the client draws the labelled placeholder, which looks like a missing asset because it is one. Children are the non-empty subcategories, counted through `ProductCategory` so a parent matches its children (M58). |
| `GET /catalog/facets?…` | public | **G1.** Counts for the current selection: `{ total, facets: [{ key, label, kind, unit, answered, unanswered, options: [{ value, label, hex, count }] }] }`. **Takes the same query `GET /products` takes** and builds its `where` from the same function (`ProductsService.browseWhere`), deliberately: a facet count computed from a different filter than the grid is a number that disagrees with the page under it, and nobody can tell which is lying. A facet appears only once **at least half** the listings in view have answered it, and `unanswered` is what lets the sheet say "12 listings haven't said" — the absence-is-not-an-answer rule, since a buyer cannot otherwise tell "none match" from "nobody was asked". |
| `GET /occasions`, `GET /occasions/:slug` | public | `Occasion[]` / `Occasion`. **M16** adds `celebratedOn?`, `tagline?`, `imageSrc?` — see the occasion-hub note below. |
| `GET /collections`, `GET /collections/:slug` | public | `Collection[]` / `Collection` — `productIds` ordered by `CollectionProduct.sortOrder`. **M16** adds `imageSrc?`, `featured`, `sortOrder`; the list is ordered by `sortOrder` then `title` (title, not id, so two guides at the same position don't swap between requests). |

**Occasion hub + gift guides (M16, H8).** `Occasion` and `Collection`
both existed from M2, but the only way to reach either was to already
know an occasion's slug — the home page's "View all" pointed at `/shop`,
and a `Collection` with no occasion attached had no page at all. M16 adds
`/collections` (the hub) and `/guides/[slug]` (a guide's own page).

`Occasion.celebratedOn` is an **absolute date an admin sets, not a
recurrence rule**. Diwali, Raksha Bandhan and Karwa Chauth are lunisolar
and land on a different Gregorian date every year, so a stored `MM-DD` or
a "repeats yearly" flag would be wrong for exactly the occasions this
feature exists to sell into. Somebody rolls them forward annually via
`PATCH /admin/collections/occasions/:id`. `null` means **evergreen** — a
birthday has no season, and the hub lists those separately rather than
sorting them into a countdown they don't have.

The countdown itself is never computed by the API. `client/lib/occasions.ts`
takes `now` as an argument and never reads `new Date()` internally, so a
Server Component computes it once and ships text; nothing recomputes it
during hydration (CLAUDE.md's React #418 rule). `/` and `/collections`
carry `revalidate = 3600` so a static prerender can't freeze a countdown
at build time.

### Reviews

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /reviews?targetType=&targetId=` | public | `targetType`: `product`\|`vendor`\|`service` (`service` is the withdrawn laundry module's target — still readable/writable for delivered legacy bookings, no new surface offers it). Excludes `hidden: true` — same rule `lib/api/reviews.ts` applies. **M37:** `userId` is gone from every review payload — a stable account id on a public route let anybody cross-reference every review one buyer wrote; `userName` remains the public fact. |
| `POST /reviews` | any authed role | **Throttled 5/min per IP (M37, `THROTTLE_REVIEWS_LIMIT`)** — the delivered-order gate blocks strangers; this blocks a scripted burst from an account with real deliveries. Body: `{ targetType, targetId, rating (1–5), title?, body }`. Server sets `userId`/`userName` from the session. **Requires a delivered purchase (M15):** `403` unless the caller has a `delivered` `Order` containing that product (for a vendor review, any product from that vendor; for `targetType: "service"`, a `delivered` `LaundryBooking` for that `LaundryService`). `409` on a second review of the same target by the same user — `Review` is unique on `(userId, targetType, targetId)`. `404` if `targetId` doesn't resolve. On success the target's denormalised `rating`/`reviewCount` are **recomputed in the same transaction** (`ReviewAggregatesService`), for the product, its vendor and that vendor's `Seller` row. |
| `GET /reviews/mine` | any authed role | The caller's own reviews, newest first, **including `hidden: true` ones** — a moderated review has to stay visible to its author. |
| `GET /reviews/mine/pending` | any authed role | Delivered-but-unreviewed products: `{ targetType, targetId, name, slug, vendorName, imageSrc?, imagePlaceholder, kind }[]` — `kind` is the product's `food`/`craft` (2026-12-18), so the prompt asks about taste or about finish. Powers `/account/reviews`'s "waiting for your review" list. |

**Why delivered-only.** Before M15 the rule was "anyone signed in", with
`verifiedPurchase` recorded as a badge — but no submission UI existed, so
the endpoint had never been exercised. Opening a write endpoint on a
marketplace built on trusting a stranger's home kitchen, with no purchase
requirement, is a review-bombing surface aimed at the newest HomeKrafter.
`verifiedPurchase` stays on the model: seeded rows predate the rule, and
a moderator correction needs somewhere truthful to live.

**Ratings are recomputed, never incremented.** `PATCH
/admin/catalog/reviews/:id/moderate` calls the same recompute, because a
hide that leaves the average untouched is a moderator action silently not
taking effect. A vendor's rating spans direct storefront reviews *and*
every review of anything they make — both are "what people think of this
kitchen".

### Wishlist (owner-scoped)

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /wishlist` | any authed role | Lazily creates an empty `Wishlist` row on first read (mirrors the mock `WishlistContext` starting empty). Returns `{ id, userId, items: [{productId, addedAt}] }`. |
| `POST /wishlist/items` | any authed role | Body `{ productId }`. Idempotent (upsert on the `wishlistId`+`productId` unique constraint) — adding twice is a no-op, not a duplicate row. `404` if the product doesn't exist. |
| `DELETE /wishlist/items/:productId` | any authed role | `204`, idempotent (removing an absent item is not an error). |

### Cart (owner-scoped)

`Cart` is 1:1 per user (`userId @unique`) — there's no cart id to guess,
`GET /cart` always resolves the caller's own. Every item-level mutation
additionally re-checks the parent cart's `userId` before touching a row
(`CartService.assertOwnedItem`) — operating on another account's
`CartItem` id `404`s rather than `403`ing (never confirms the id exists).

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /cart` | any authed role | Lazily creates an empty cart. Returns `{ id, userId, updatedAt, items: CartLineDto[], count, subtotal, shippingFee, total, cashbackEstimate }` (**`cashbackEstimate` is always `0` since 2026-09-19** — order cashback was removed; the field stays because an installed native build reads it) — richer than the frontend `Cart` type, see "Response-shape notes for M8.4" below. Every `items[]` entry is resolved fresh via `resolveCartLine` (name/unitPrice/lineTotal/weightLabel/maxQuantity/isHamper, and since 2026-09-15 `kind` (`food`\|`craft`; a hamper line is `craft`), `dietary` (frontend spelling) and `maker: { name, slug, location }` — the coarse public area label, never a pickup address; checkout picks its food or gift layout from `kind`; since 2026-11-29 **`scheduledDelivery`** — the line's listing sits on a shelf, or under a parent shelf, an admin marked `Category.scheduledDelivery` (cakes, flowers, gift combos), which makes checkout ask for a delivery date and time slot; a hamper line is always `false`) — `CartItem` itself only stores `productId`+`sku`/`hamperId`+`quantity`, no price. |
| `POST /cart/items` | any authed role | Body `{ productId, sku, quantity?, personalisation? }` (default 1). Adds, or increments an existing `productId`+`sku` line — mirrors `CartContext.addItem`. `400` if the resulting quantity would exceed `WeightOption.stock`.  **2026-09-14: one basket, one maker.** Answers **409 `CART_OTHER_MAKER`** when the cart already holds a different `Vendor`'s product, with that maker's name in the message so the client can offer to empty the basket — see `server/src/cart/one-maker-cart.ts`. Checked before the stock arithmetic. `POST /cart/hamper-items` carries the same gate (its line stores `hamperId`, not `productId`, so it was the way round), and refuses a hamper spanning two makers. **2026-09-15:** a food listing answers **409 `FOOD_COMING_SOON`** while `foodOrdersOpen` is off (checked before the maker rule). | **2026-12-13 — G4 personalisation:** `personalisation` (≤200, trimmed; blank = none) is taken only on a listing with `isPersonalisable`, up to its `personalisationMaxChars` (`400` otherwise). A line's identity is product + size + personalisation, so two names are two lines; stock is shared across them. The maker's `personalisationFee` joins their base after any storefront discount and is marked up with it (D11); `GET /cart` lines carry `personalisation`, `unitGiftWrapFee` and `unitPersonalisationFee`. **`409 SHOP_ON_BREAK`** while the maker's `onBreakUntil` is ahead.
| `POST /cart/hamper-items` | any authed role | Body `{ boxId, items: [{productId, quantity}], giftNote?, wrap?, ribbon?, nameCard?, recipientAddressId?, hidePrice? }`. Creates a real `Hamper` row + one `CartItem{hamperId}` line — mirrors `CartContext.addHamperItem`. `400` if the summed item quantity exceeds the box's `maxItems`; `404` if `recipientAddressId` is set but isn't one of the caller's own addresses. |
| `PATCH /cart/items/:id` | any authed role, own item only (`404` otherwise) | Body `{ quantity }` (≥ 1). `400` if it would exceed stock (product lines only). |
| `DELETE /cart/items/:id` | any authed role, own item only | Removes the line. The linked `Hamper` row (if a hamper line) is left in place — a `Hamper` can still be referenced by a later `OrderItem` even after its `CartItem` is gone (see `schema.prisma`'s `Hamper` model comment). |
| `POST /cart/items/:id/address` | any authed role, own item only | Body `{ addressId? }` — assigns (or clears, if omitted) which saved address the line ships to. `addressId` must be one of the caller's own addresses (`404` otherwise). |
| `DELETE /cart` | any authed role | `204`, empties the cart. |

### Orders (owner-scoped)

| Endpoint | Auth | Notes |
|---|---|---|
| `POST /orders` | any authed role | Creates an order from the caller's **current `Cart`** — see "Server-authoritative pricing" below. Body: `{ defaultAddressId?, shipments?: [{addressId, deliveryDate?}], gift?: {recipientName?, recipientAddressId?, hidePrice?, message?}, paymentMethod: "wallet"\|"razorpay"\|"cod" }`. **M50 — both recipient fields are optional**: `recipientAddressId` is the switch that makes the parcel ship somewhere else, and without it `gift` records a **message card on an order the buyer keeps** and hands over themselves, which the product page's "Make it a gift" block can now ask for. When it *is* present it must be one of the caller's own saved addresses — "ship to someone else" means the recipient's address is in your address book, the same FK shape `Order.giftRecipientAddressId` requires; the mock checkout's synthetic `"gift-recipient"` id doesn't carry over (flagged for M8.4 below). `400` on an empty cart or a missing shipping address for some line; `404` if any resolved address isn't owned by the caller; `409` on a stock race lost inside the transaction. Clears the cart on success — so an order left unpaid is a saved order and an **empty basket**; the buyer's two ways out are to finish paying (`POST /orders/:id/pay`, or `POST /payments/razorpay/order`) or to take the items back (`POST /orders/:id/return-to-cart`, below). **Accepts `Idempotency-Key` (2026-08-07 audit).** Until then it did not, and nothing on the server stopped a repeated submit from creating a second order with its own stock decrement and its own payable total — the only guard was `CheckoutClient`'s `placing` React state, which is not a lock. Three clicks in one task produced three orders and three wallet debits. The key check runs **before** the cart validation, so a sequential replay (a refresh, a retried request) returns the original order instead of failing "Cart is empty" for an order that in fact succeeded. | **2026-09-17 — `deliveryMode?: "standard" | "isb-campus"`** (absent = `standard`, so every older client is unchanged). `isb-campus` is hand-delivery onto the ISB campus: `shippingFee` is forced to **0** whatever `deliveryFee` is set to, no `Consignment` is ever booked, and **the server writes the destination** from `ISB_CAMPUS_ADDRESS`, ignoring `defaultAddressId` and every per-item address (including a gift recipient's) — otherwise free hand-delivery is claimable for an address nobody is going to walk to. `campusDrop` (where on campus, 2–120 chars) is **optional** and no longer asked for at checkout (2026-09-17 — `Order.pickupSpot`, written by an admin once the parcel is packed, carries it); it is still accepted so a client already shipped is not refused, and stored on the address's `line2` when sent. `campusPhone` is optional and falls back to the account's phone, refused if there is neither. One `ISB campus` Address row per buyer, updated with each order's drop detail. See `server/src/common/delivery/isb-campus.ts`. **2026-11-29 — delivery slots and express** (`server/src/common/delivery/slots.ts#planDelivery`): `shipments[].deliverySlot?` is one of `morning`\|`afternoon`\|`evening`\|`night` (9–12, 12–3, 3–6, 6–9 PM; unknown values fail the DTO), and the date it rides with must be **tomorrow to 7 days ahead, IST** (`400` otherwise). `express?: boolean` asks for same-day delivery: the server writes today's IST date and the slot `express` on every shipment (anything sent for them is ignored), adds `PlatformSettings.expressDeliveryFee` **once per order** to `shippingFee`, and stamps `Order.expressDelivery`. Both are offered **only on a basket holding a scheduled-delivery line** (see `GET /cart`) and never on `isb-campus` — **`400`** with a sentence otherwise; express is also `400` while the fee is `0` (off, the default) and after **17:00 IST**. A scheduled basket sent with no slot is still accepted, so an installed native build keeps working. Responses carry `shipments[].deliverySlot` and `expressDelivery` (here, `GET /orders/:id`, the seller and admin order reads). **2026-12-13 — `giftWrap?: boolean`**: checkout's "Gift wrap this order" tick; sets `giftWrap` on every line of the order (a line already wrapped in the cart stays wrapped). **Charged** at `PlatformSettings.giftWrapFee` (₹40 default) **per unit**, inside each line's `price` *and* `sellerAmount` — the maker wraps it, so it is their money with no commission (`resolveCartLine`); `OrderItem.giftWrapFee` snapshots it. Fee 0 = wrap not offered. **2026-12-13 — refused `409 SHOP_ON_BREAK`** (with a sentence) when the basket's maker has `Vendor.onBreakUntil` in the future. Lines carry `personalisation?`, `giftWrapFee?` and `personalisationFee?` (per unit, already inside `price`) on this response, `GET /orders/:id` and the seller's order reads.
| `GET /orders` | any authed role | Own orders only, newest first. `?page=&pageSize=` (default 20, max 100). Returns `{ items, page, pageSize, total }`. Every order payload from `/orders*` (2026-12-18) carries `itemsKind` (`food` when every line is food, `craft` when every line is craft or a hamper, absent when mixed) and each item its product's `kind`. **Excludes an abandoned order** (`Order.abandonedAt` set — the buyer took it back into their basket before paying, 2026-09-19): it is not an order they have. |
| `GET /orders/history` | any authed role | `client/lib/api/history.ts#getOrderHistory`'s unified shape, **marketplace orders only** — laundry/snack bookings join this in M8.3 (see below). Order rows carry `itemsKind` (as on `GET /orders`) so a row can say gifts or food. **M37:** the marketplace stream is capped at the latest 100 — a cap, not a pager; the account screen is a scrolling list and 100 is past what anyone scrolls. **Excludes abandoned orders**, like `GET /orders`. A client that reads the list to find one order (`getOrderHistoryEntry`) must fall back to `GET /orders/:id` when the list omits it — an abandoned order, or anything past the newest 100 — or a kept link says "we couldn't find that order" about an order that exists. |
| `GET /orders/:id` | any authed role, own order only (`404` otherwise) | Full order incl. items/shipments/gift. **Still resolves an abandoned order**, as `status: "cancelled"` — a link somebody kept or shared must never 404. (`GET /seller/orders/:id` resolves it for the kitchen too, for the link in its "stop work" message.) |
| `POST /orders/:id/pay` | any authed role, own order only | **M8.2.** Completes the `pending-payment -> placed` seam for a `paymentMethod: "wallet"` order: debits the wallet for `order.total` (read fresh from the DB), transitions the order to `placed` — one atomic transaction — and credits `order.cashbackEarned` only if that stored snapshot is non-zero (**a pre-2026-09-19 order, or one still pending payment at the deploy; every newer order snapshots `0` and no credit row is written**). `402` (`INSUFFICIENT_BALANCE`) if the wallet can't cover it, order left untouched. `409` if the order isn't `pending-payment` (already paid/cancelled) or `400` if its `paymentMethod` isn't `"wallet"`. **2026-09-19:** the order row is **locked before it is read**, the status re-checked inside the lock, and the flip to `placed` is a compare-and-set — a cancel or a return-to-basket committing in between can no longer be overwritten by a paid `placed` order whose stock was already restored. It also **refuses `409 ORDER_ITEMS_UNAVAILABLE`** (naming the lines) when a listing on the order has since been paused or taken down, and **`409 FOOD_COMING_SOON`** for a food line while food orders are closed — an unpaid order holds stock but never held the listing's availability, so without this a buyer could pay days later for something the maker stopped making. Accepts an `Idempotency-Key` header (see "Idempotency" below) — safe to retry. |
| `POST /orders/:id/return-to-cart` | owner | **2026-09-19.** Takes an **unpaid** order back into the basket, no body, optional `Idempotency-Key`, **HTTP `200`** (nothing is created). Returns `{ orderId, orderNumber, restored: [{name, quantity}], skipped: [{name, reason}] }`. One transaction, the order row locked and its status re-checked inside the lock: restocks every line (same `restockOrderLines` as a cancel), marks the order's open Razorpay orders `failed`, sets `status: cancelled` + `cancelledAt` + **`abandonedAt`**, and rebuilds the cart from the order's own lines — **faithfully**, unlike `reorder`: gift wrap, hamper lines (the same `Hamper` row) and the line's address (only for a non-gift, non-campus order, and only if that address is still active). A line that can't come back is **reported in `skipped`, never thrown** — a maker's pause, food while food is closed, a different maker already in the basket, stock gone, a hamper somebody else's — and the order is cancelled regardless; callers **must render `skipped`**. The kitchen is sent the same "stop work" message a cancellation sends; the buyer, who just asked for this, is sent nothing. Errors: `404` (unknown, or not the caller's); **`409 ORDER_NOT_PENDING`** (paid, cancelled or returned — nothing touched); **`409 PAYMENT_IN_FLIGHT`** (Razorpay reports an `authorized`/`captured` payment on one of the order's open Razorpay orders **or the lookup itself failed** — fails closed, nothing touched; skipped when the keys are still the `.env.example` placeholders); **`400 RETURN_TO_CART_UNSUPPORTED`** (pay-on-delivery: a COD order sits at `pending-payment` by design, and abandoning it would cancel an order meant to be delivered). Branch on `code`, never the sentence. The `Idempotency-Key` is checked **before** any of these, so a retry replays the stored result rather than meeting `ORDER_NOT_PENDING` for a call that succeeded. **After a restore the client must mint a fresh `Idempotency-Key` for its next `POST /orders`** — the old key replays the first answer, which is now the stored, cancelled order. |
| `POST /orders/:id/reorder` | owner | Puts a past order back in the caller's cart, **line by line against today's catalogue**. Returns `{ added: [{name, quantity}], skipped: [{name, reason}] }`. Partial success is the normal outcome, not an error: an item may be sold out, paused (`isAvailable`), delisted, or missing the exact weight that was bought — a home kitchen's catalogue moves between one order and the next. Hamper lines are always skipped (a hamper is a composed thing; rebuilding one belongs to the builder). Callers **must render `skipped`** — a reorder that silently drops half an order is worse than one that names the half. **2026-09-19:** the per-line rules now live in `server/src/orders/order-lines.ts`, shared with `return-to-cart`; reorder still writes a bare product line with no gift wrap or address and still refuses a hamper, which is right for "buy this again next month" and wrong for "I have not paid yet, put my basket back". |
| `POST /orders/:id/cancel` | owner | Body: `{ reason? }`. Cancels while the order is `pending-payment`, `placed` or `confirmed`; `409` after that (the line is drawn at `packed` — once a home cook has cooked and boxed it, the cost of a cancellation lands on them). Restocks every line, and credits the wallet with the full total **only if money was actually taken** — a `pending-payment` order never captured any, and crediting there would mint money out of an abandoned checkout. Idempotent: cancelling twice returns the cancelled order. **It does not stamp `abandonedAt`** — cancelling an unpaid order this way is an ordinary cancellation and is counted as one; only `return-to-cart` makes an order "never happened". |
| `POST /orders/:id/return` | owner | Body: `{ reason }` (10–1000 chars, **required** — a return is a claim about food that already arrived, and "refund requested" with no words attached is unactionable). Requires `status: delivered`, `refundStatus: none`, and within **7 days of `deliveredAt`** (falling back to `placedAt` on pre-M15 rows). Sets `refundStatus: requested` + `refundReason` + `refundRequestedAt`. **Moves no money** — an admin resolves it with `POST /admin/orders/marketplace/:id/refund`. |
| `POST /orders/:id/refund` | `@Roles('admin')` | **M8.2.** Credits the order owner's wallet for `order.total` (`category: "refund"`) and sets `refundStatus: "refunded"`. `404` unknown order, `409` if the order was never paid (`pending-payment`) **or was abandoned** (`abandonedAt` set — taken back into the basket before paying, so there is nothing to give back; a payment that did land afterwards was credited to the wallet at capture and is `refunded` already). Idempotent: a second call (same `Idempotency-Key`, or none at all — the "already refunded" check alone catches it) returns the same result without a second credit. **Writes an `AdminAuditLog` row (`order.refund`) as of 2026-08-15** — it wrote none before, for the same module-cycle reason as `POST /wallet/adjust` above, while its twin `POST /admin/orders/:type/:id/refund` was always audited. Logged after commit, and only on the pass that actually refunds, so a replay logs nothing. **Still notifies nobody** — see `docs/SHOPIFY-PARITY.md` P0.3. |

**Why a return doesn't auto-refund.** Whether a homemade jar that "tasted
off" earns a refund is a judgement call. Auto-refunding would make the
platform's most abusable path also its most frictionless one, and the
loss lands on a home cook, not a warehouse. The request is recorded with
the buyer's own words and handed to a person.

**Refunds go to the wallet**, not the original payment method, matching
every other refund path in this codebase (`OrdersService.refundOrder`,
admin refunds). A card reversal through Razorpay is a separate
integration, not something to half-introduce.

**`Order.deliveredAt`** is stamped wherever an order actually reaches
`delivered` — the HomeKrafter's `POST /seller/orders/:id/advance` and an
admin's `PATCH /admin/orders/:type/:id/status`. The return window counts
from it rather than `placedAt`, which on a made-to-order item can be a
week earlier.

#### Server-authoritative pricing + price-snapshotting

`OrdersService.create` never reads a price from the request body — the
DTO has no price field, and an extra one is rejected outright by
`forbidNonWhitelisted`. Every line's price is recomputed fresh via the
same `resolveCartLine` helper `GET /cart` uses (product line: the current
`WeightOption.price` for the requested `sku`; hamper line:
`HamperBox.price` + the sum of each hamper item's product's
default-weight price × quantity), then **snapshotted onto
`OrderItem.price`** at creation time — an order's total never drifts if
the catalog price changes afterward. Stock is checked once up front
(fast-fail before opening a transaction) and then re-checked +
decremented atomically inside the same `$transaction` that creates the
order: `WeightOption.updateMany({ where: { sku, stock: { gte: qty } },
data: { stock: { decrement: qty } } })` — an affected-row count of `0`
means a concurrent request won the race, and the whole order creation
throws `409 CONFLICT` and rolls back (no partial order, no double-sold
stock). `subtotal`/`shippingFee`/`total` use the same `computeShipping`
rule as `client/lib/cart/pricing.ts` (since 2026-09-15 the delivery fee and free-delivery threshold come from `PlatformSettings.deliveryFee`/`freeDeliveryThreshold` — default ₹0 and ₹999 — rather than the former flat ₹49 under ₹999; free
at/above it) — ported to `server/src/common/pricing/pricing.util.ts`.
**`cashbackEarned` is `0` on every order created since 2026-09-19**: the
flat 5% order cashback was removed (owner: "remove cashback from
wallet"), and `CASHBACK_RATE` in that file is `0` rather than deleted
because the field is a *snapshot* taken at checkout — the credit
(`payWithWallet`, the Razorpay webhook) and the reversal (cancel, refund)
both read the snapshot, so an order that was quoted a cashback before the
removal is still credited if it is paid and reversed if it is cancelled,
symmetrically. The client and mobile shared `cart/pricing` no longer export
`CASHBACK_RATE`/`computeCashback`.

#### Seam for M8.2 (wallet/Razorpay) — closed

Every order created by `POST /orders` starts at `status:
"pending-payment"` — the `OrderStatus` enum value M8.1 added specifically
for this seam (Prisma member `pending_payment`, `@map`ped to the DB value
`"pending-payment"`, same reasoning as `DietaryTag`'s
underscored-identifier/hyphenated-DB-value split — see
`server/prisma/schema.prisma`'s doc comment on the enum). `walletApplied`
still records the shopper's chosen payment method's *intent* at order-
creation time (`total` if `paymentMethod: "wallet"`, else `0`); M8.2 adds
the two endpoints that actually move money and close out the status:
- **`paymentMethod: "wallet"`** → `POST /orders/:id/pay` (above): debits
  the wallet and transitions to `placed`, atomically (a legacy order's
  stored cashback is credited in the same transaction; a new order has none).
  Rejects (`402`, order untouched) if the balance can't cover it —
  M8.1's "accepted unconditionally" gap is now closed.
- **`paymentMethod: "razorpay"`** → `POST /payments/razorpay/order` (see
  "Payments — Razorpay (M8.2)" below) to open a Razorpay order for
  `order.total`, then the shopper completes checkout client-side and
  Razorpay's `payment.captured` webhook (verified server-side) transitions
  `pending_payment -> placed` (and credits a legacy order's stored cashback, if it has one).
- **`paymentMethod: "cod"`** has no M8.2 endpoint — it's placed already
  at `POST /orders` time in the sense that no online payment capture is
  needed; a real COD confirmation/failure flow (driver-side "collected"
  event) is a later milestone's concern, not modeled here.
- **The unpaid-order exits.** M8.2 built no path that restocks what
  `POST /orders` decremented, so an abandoned `pending-payment` order sat
  there with its stock held. There are two now, both buyer-driven: the
  ordinary cancel (`POST /orders/:id/cancel`, M15 — allowed at
  `pending-payment`, restocks, moves no money) and, since 2026-09-19,
  `POST /orders/:id/return-to-cart`, which cancels, restocks **and** puts
  the basket back (Orders table above). What is still **not** built is a
  server-side TTL sweep: a buyer who neither pays nor returns the order
  leaves it holding its stock until they do.

Not yet in the frontend mock's `OrderStatus` union
(`client/lib/types/marketplace.ts`) — M8.4 must add `"pending-payment"`
there before rendering a real order (see "Response-shape notes" below).

#### Seam for M8.3 (laundry/snacks in unified history)

`GET /orders/history` returns marketplace orders only, each shaped like
`client/lib/api/history.ts#OrderHistoryEntry` (`kind: "order"`). M8.3's
laundry/snack booking endpoints should produce `kind: "laundry"` (etc.)
entries in the same shape and merge + re-sort by `date` — the same way
the mock `getOrderHistory` already merges `Order`s and `LaundryBooking`s
today.

### Response-shape notes for M8.4 (client swap)

- `GET /cart`'s response is richer than the frontend `Cart` type
  (`{id, userId, items, updatedAt}`): each `items[]` entry already
  carries the resolved display/pricing fields `CartContext.lineInfo()`
  currently computes client-side (`name`, `unitPrice`, `lineTotal`,
  `imageSrc`, `weightLabel`, `maxQuantity`, `isHamper`), plus cart-level
  `count`/`subtotal`/`shippingFee`/`total`/`cashbackEstimate` (always `0` since 2026-09-19). M8.4 can
  keep computing `lineInfo()` from a separately-fetched catalog (as
  today, ignoring the extra fields) or — recommended — drop `lineInfo()`
  entirely and read the server's numbers directly, removing the one
  place a client-computed and server-computed price could disagree.
- `Order.status` can now be `"pending-payment"` — add it to
  `client/lib/types/marketplace.ts`'s `OrderStatus` union before M8.4
  renders a real order; an unmapped status falls through any
  `Record<OrderStatus, ...>` lookup (e.g. `ORDER_STATUS_LABEL`) with
  `undefined`.
- Gift orders now require a real `recipientAddressId` from the caller's
  own address book, not the mock checkout's synthetic `"gift-recipient"`
  string — M8.4's checkout flow needs a way to get the recipient's
  address into the account's address book first (either "Save this as a
  new address" inline in the gift form, or reusing the existing
  add-address flow before checkout).
- Enum values that contain a hyphen in the frontend contract
  (`DietaryTag`'s `"gluten-free"` etc., `OrderStatus`'s new
  `"pending-payment"`) are stored as underscored Prisma enum identifiers
  at the DB layer (`gluten_free`, `pending_payment`) — every JSON
  response already converts back to the hyphenated frontend form, so
  nothing changes in M8.4 beyond the `OrderStatus` union update above;
  documenting it here so the DB migration and the wire format not
  matching visually isn't a surprise.

**Gift facets on `GET /products` (G1, 2026-09-16).** Four parameters, all
optional, all AND-ed onto the query:

- **`attr[key]=a,b`** — attribute filters, e.g.
  `?attr[metal]=brass,copper&attr[scent_family]=floral`. **OR within one
  attribute, AND across attributes**, which is the facet model the browse
  layer already uses: ticking two metals widens, adding a scent narrows.
  One `some` clause per attribute is what makes it an intersection — a
  single `some` naming every option matches a listing that answered any one
  of them, which is the union bug this replaces (today's page returns every
  earring *plus* every for-her item). A key nothing knows about matches
  nothing rather than being refused, so a stale bookmark returns an honest
  empty page with its filters shown.
- **`recipient=her,kids`** — shorthand for `attr[recipient]`, because it is
  one of the three controls the gift-finder sentence *is* and a readable URL
  is worth one alias. Both spellings mean the same rows.
- **`fulfilment=ready_to_ship|made_to_order`** — a listing that never
  answered matches **neither**, so nothing is advertised as ready to post on
  a maker's behalf.
- **`personalisable=true`** — `Product.isPersonalisable`.

A department is not a separate parameter: `category` already matches a
parent through its children (M58), so `?category=jewellery-and-accessories`
is the department filter.

## Wallet & Payments (M8.2 — real, `server/src/{wallet,payments}/`)

The wallet ledger is **server-authoritative from day one** — the client
never computes or sends `balanceAfter`, and there is no endpoint that
credits/debits a wallet from a bare client-supplied amount+reason except
the admin-gated `adjust` op. Every real money movement instead derives its
amount from a DB row (`Order.total`, a `RazorpayOrder.amount` recorded at
order-creation time) or from a signature-verified Razorpay webhook — see
`docs/ARCHITECTURE.md`'s "Payment & ledger flow" section for the full
design rationale.

### Idempotency

Every money-mutating endpoint below (`POST /orders`, `POST /wallet/adjust`,
`POST /orders/:id/pay`, `POST /orders/:id/refund`, and since 2026-09-19
`POST /orders/:id/return-to-cart`) accepts an optional
**`Idempotency-Key`** request header (falls back to an `idempotencyKey`
body field if the header is absent). A repeat call with the same key
(scoped per-caller, per-endpoint) returns the exact first response without
re-running the mutation — safe for a client to retry on a timeout/network
error, or for a double-submitted click, without double-charging.
Implementation: `server/src/common/idempotency/idempotency.service.ts`,
backed by a DB-unique `IdempotencyKey` row inserted inside the same
transaction as the mutation itself (see `ARCHITECTURE.md` for the exact
mechanics — no polling, no separate lock). Omitting the header still runs
the op (no replay protection); every wallet-balance mutation is still
individually race-safe via the wallet row lock either way (see below).

**Supporting the header is only half of it — a client has to send one.**
The audit found the web client sent none anywhere, including on
`POST /orders/:id/pay`, which had accepted a key since M8. Checkout now
mints one key per attempt for `POST /orders` (stable across retries of the
same intended purchase, fresh for a new one) and keys the wallet payment
on the order id.

**A key outlives the order it created, and that is the trap.** The first
answer is replayed verbatim and the new payload is ignored, so after
`POST /orders/:id/return-to-cart` a `POST /orders` under the *old* key hands
back the stored, now-cancelled order. A client that returns an order to the
basket **must mint a fresh key for its next `POST /orders`** (web:
`CheckoutClient`'s `idempotencyKeyRef`; app: `checkout.tsx`'s
`idempotencyKey`). The clients key `return-to-cart` itself on the order
(`return-to-cart-<orderId>`): one order can be returned once, so a per-order
key cannot suppress a genuinely new attempt.

### Wallet (owner-scoped)

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /wallet` | any authed role | `{ id, userId, balance, pendingCashback, lifetimeSaved, payWithWalletDefault, updatedAt }` (**`pendingCashback` and `lifetimeSaved` are legacy since 2026-09-19** — the first was never written by anything, the second is a frozen running total of the order cashback that used to be credited, and no web screen renders either; they still return because an installed native build reads them) — lazily creates a zero-balance wallet if none exists yet (shouldn't happen for a real account; `auth.service.ts` creates one at registration). |
| `GET /wallet/transactions` | any authed role | One page of the ledger, newest first: `{ items: WalletTransaction[], nextCursor: string \| null }`. Query: `limit` (default 50, max 100), `cursor` (a previous response's `nextCursor`). Cursor rather than offset because the ledger grows at the end being read from. `items` matches `client/lib/types/wallet.ts` exactly. **M23: this used to return the entire ledger as a bare array, uncapped.** |
| `GET /wallet/auto-topup` | any authed role | Current `AutoTopupRule`, or an off/`below-threshold` default shape if never configured. **Always carries `active: false` + `unavailableReason`** — auto-top-up is paused platform-wide, so a stored rule may read `enabled: true` and still never fire. Clients must branch on `active`, never on `enabled`. |
| `PUT /wallet/auto-topup` | any authed role | Partial patch: `{ enabled?, trigger?, thresholdAmount?, topupAmount?, paymentMethodRef? }`. Upserts. **Rejects `enabled: true` with `400`** (M19) — the credit it used to perform had no captured payment behind it. `thresholdAmount`/`topupAmount` are capped at ₹25,000. Turning an existing rule *off* still works. |
| `POST /wallet/adjust` | `@Roles('admin')` | Manual credit/debit: `{ userId, direction: "credit"\|"debit", amount, reason }`. The one endpoint where a caller-supplied `amount` is intentional — gated to admins, `reason` required (becomes the ledger row's `title` for audit), `category: "adjustment"`. **Writes an `AdminAuditLog` row (`wallet.adjust`) as of 2026-08-15** — it wrote none before, because `WalletModule` could not import the audit writer without a module cycle with `AdminModule`. `AdminAuditModule` (`src/admin/audit.module.ts`) exists to break that cycle. The row is written after the transaction commits and only on the pass that actually posts the ledger entry, so an idempotent retry does not log a second adjustment. |

There is deliberately **no** `POST /wallet/topup`, `/wallet/pay`
or generic `/wallet/refund` endpoint — each would
mean trusting a client-submitted amount for a real credit/debit with no
independent verification. A wallet top-up only ever completes through the
Razorpay order + webhook flow below; a wallet *payment* only ever happens
via `POST /orders/:id/pay` (amount = the DB order's total); a refund only
ever happens via `POST /orders/:id/refund` (same). This is a deliberate
narrowing from the `docs/API.md`-M6-era placeholder note that once named
`POST /wallet/topup` as the eventual endpoint — superseded by this design.

### Payments — Razorpay (M8.2, `server/src/payments/`)

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /payments/razorpay/config` | **public** (`@Public()`) | `{ cardPaymentsEnabled: boolean }` — whether this deployment can actually capture a card/UPI payment, i.e. whether `RAZORPAY_KEY_ID`/`_SECRET` are real rather than the `.env.example` placeholders. **A client must check this before offering the option**, not after creating something it then cannot collect. Opening Razorpay Checkout against an unconfigured key does not fail loudly: Razorpay answers `401`, the widget hides its own container, and neither the success handler nor `modal.ondismiss` fires — so an awaited promise hangs forever and the SDK's `overflow: hidden` is left on `document.body`. Found by the 2026-08-07 audit sweep, where the wallet's "Top up" button did nothing at all and checkout stranded a real `Order` at `pending_payment`. Discloses only the boolean, never a key. |
| `POST /payments/razorpay/order` | any authed role | Opens a Razorpay order. Body: `{ purpose: "order"\|"topup", orderId?, amount? }` — `orderId` required (and its `Order.total` is what's actually charged, never `amount` even if sent) when `purpose: "order"`; `amount` required when `purpose: "topup"`. Returns `{ razorpayOrderId, amount, amountPaise, currency: "INR", keyId, mock }`. `mock: true` when `RAZORPAY_KEY_ID`/`_SECRET` are still the `.env.example` placeholders — a locally-minted `order_mock_<uuid>` id is returned instead of calling Razorpay's API, so the whole flow (including the webhook below) stays exercisable without a real Razorpay account. `404`/`409`/`400` if the referenced order doesn't exist, isn't owned by the caller, isn't `pending-payment`, or isn't `paymentMethod: "razorpay"`. **Idempotent for `purpose: "order"` (M21):** if that order already has a `RazorpayOrder` in `status: created` for the same amount, its existing `razorpayOrderId` is returned rather than a second one being minted — a reload or a second tab must not leave two payable Razorpay orders against one `Order`, since a buyer who paid both is charged twice and credited once. A changed `Order.total` opens a fresh one (the stale row is for the wrong money). **`purpose: "topup"` is deliberately *not* de-duplicated** — two ₹500 top-ups are two legitimate top-ups and both credit. **2026-09-19:** the order's status is **re-checked inside the row lock** as well as at the top — a cancel or a return-to-basket committing between the two used to still get a payable Razorpay order for an order that no longer existed (`409` now) — and, **only when about to open a *new* Razorpay order** (never when one is already open, whose buyer is mid-payment), it refuses **`409 ORDER_ITEMS_UNAVAILABLE`** for a listing the maker has since paused or an admin taken down, and **`409 FOOD_COMING_SOON`** for a food line while food orders are closed. |
| `POST /payments/razorpay/verify` | any authed role | Standard Checkout's "verify payment signature" step (2026-09-15), called by the browser from Checkout's success handler. Body: `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`, all required (`400` if missing). Checks, before anything is written: HMAC-SHA256 of `order_id\|payment_id` keyed with `RAZORPAY_KEY_SECRET`, constant-time (`400`, nothing marked paid, on mismatch); the `RazorpayOrder` belongs to the caller (`404` otherwise); then **`GET /v1/payments/:id` at Razorpay** must report this order, this amount and `status: captured` — a valid signature only proves the payment belongs to the order. Returns `{ verified: true, status: "captured", orderApplied }` once applied, or `{ verified: true, status: "pending", orderApplied }` for an `authorized`-not-yet-captured payment, which the webhook finishes. **`orderApplied` (2026-09-19)** is the truth about the *order*, not the payment: `false` means the order was already **cancelled** — taken back into the basket, or cancelled elsewhere — when the payment landed, so it stays cancelled and a captured payment is **credited to the buyer's wallet instead** (see the webhook row); `true` otherwise, and always for a top-up. A screen that says "order placed" on `verified` alone tells that buyer something that did not happen. A client must treat an absent flag (a server older than the field) as `true`. Applies the money through the **same** `settleCapture` — transaction and `WebhookEvent` dedup key (`payment.captured:<paymentId>`) — as the webhook, so the two racing apply it (or credit the wallet) exactly once, in either order or fired together. The webhook stays the backstop for a buyer who closes the tab first. `400` on a server with placeholder keys. |
| `POST /payments/razorpay/webhook` | **public** (`@Public()`) | Razorpay's server calls this, not a signed-in shopper. Verifies `X-Razorpay-Signature` (HMAC-SHA256 over the **raw** request body, keyed with `RAZORPAY_WEBHOOK_SECRET`) before touching any state — an invalid/missing signature is `400`, nothing evaluated further. Only acts on a `payment.captured` event; every other event type is acknowledged `200` as a no-op. On a valid `payment.captured`: looks up the `RazorpayOrder` row by `payload.payment.entity.order_id` (never trusts the payload's amount) and either credits the wallet top-up (+3% bonus above ₹2,000, mirroring `client/lib/wallet/WalletContext.tsx`'s `TOPUP_BONUS_THRESHOLD`/`RATE`) or transitions the linked `Order` `pending-payment -> placed` (crediting that order's stored cashback snapshot, which is `0` for every order created since 2026-09-19 — only a legacy order still gets a credit) — depending on that row's `purpose`. **The transition locks the order row and is a compare-and-set on `pending-payment` (2026-09-19)**, so it serialises with a cancel and a return-to-basket instead of overwriting them. **A capture that lands on an order already `cancelled` and never paid (`refundStatus: none`) is not dropped:** the captured amount (`RazorpayOrder.amount`) is credited to the buyer's wallet (`category: "refund"`, the same as a cancellation refund), `refundStatus` becomes `refunded`, a warn line names the order and amount, and the buyer is messaged once the transaction has committed. An order in any other state (already `placed`, say) gets a log line and nothing applied — crediting there would be a guess about which of two payments is the extra one. Never thrown: the webhook answers `200` or Razorpay retries it for days. Deduplicated by `(event, paymentId)` via a `WebhookEvent` unique-insert — a redelivered event is acknowledged `200` as a duplicate, never reapplied. |

Signature verification requires the **raw**, pre-JSON-parse request bytes
— wired via `NestFactory.create(AppModule, { rawBody: true })` in
`main.ts` (Nest/Express still parses `req.body` normally for every route;
this additionally stashes the raw `Buffer` on `req.rawBody`). Re-signing a
re-serialized `JSON.stringify(req.body)` would not reliably byte-match
what Razorpay actually signed.

### Seam for M8.3 (seller payouts)

`Seller`/`Payout` tables already exist in the schema (M8.0) but have no
service/endpoint yet — a seller's share of a captured payment crediting
their own payout ledger (as opposed to the consumer wallet flows above) is
explicitly **out of scope** for M8.2 and left for M8.3.

## Services (M8.3a — real, `server/src/{laundry,snacks,referrals,notifications,support,corporate}/`)

### Laundry (`server/src/laundry/`) — withdrawn (M19; browse removed M37)

The module is **withdrawn**. M19 turned both create routes into `410
Gone`; **M37 deleted the four `@Public()` browse routes**
(`GET /laundry/services`, `/services/:slug`, `/availability/days`,
`/availability/slots`) and the server-side create paths behind the 410
stubs — a withdrawn module was still publishing a browsable price list.
What remains is the obligation set: owner reads, subscription
change/cancel, and the 410 stubs themselves (a native client built
against this file deserves "retired", not "never existed").

Booking payloads are **self-describing since M37**: every line carries
`serviceName` + `unitLabel` and the booking carries `pickupSlotLabel` /
`deliverySlotLabel`, because with the browse routes gone the row is the
only place those names still reach a customer.

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /laundry/bookings` | any authed role | Mine, newest first. |
| `GET /laundry/bookings/:id` | any authed role | Owner-scoped — `404` (not `403`) if it exists but isn't mine. |
| `POST /laundry/bookings` | any authed role | **`410 Gone`** (M19). The service-side create path was deleted in M37. |
| `GET /laundry/subscriptions` | any authed role | Mine. |
| `GET /laundry/subscriptions/:id` | any authed role | Owner-scoped. |
| `POST /laundry/subscriptions` | any authed role | **`410 Gone`** (M19). |
| `PATCH /laundry/subscriptions/:id` | any authed role | Partial patch (`active`, `plan`, `slotDay`, `slotId`, `nextPickup`) — changing or pausing what you already signed up for must keep working. |
| `DELETE /laundry/subscriptions/:id` | any authed role | Soft-cancel (`active: false`, not a hard delete — bookings still reference it via `subscriptionId`). `204`. |

### Snacks (`server/src/snacks/`)

`@Public()` menu reads only — Snacks ordering is **WhatsApp-only**
(`lib/channel.ts`: "Cart web: no"), so there is deliberately no consumer
`POST /snacks/order` here; a `SnackList` never becomes a server-side
entity, it just formats a `wa.me` message client-side. `SnackOrder` (the
seller-side record of an inbound WhatsApp order) has seller-scoped read +
status-advance endpoints as of **M8.3b** — see "Seller portal (M8.3b)"
below (`GET/POST /seller/snack-orders/*`). **As of M9**, real inbound
WhatsApp messages actually create these rows — see "WhatsApp Cloud API
(M9)" below for the inbound webhook that parses them.

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /snacks` | `@Public()` | Available snacks, optional `?category=savoury\|sweet\|baked\|namkeen` and `?q=` (name + description, same term semantics as `GET /products?q=`). |
| `GET /snacks/:slug` | `@Public()` | Single snack. |

### Meal subscriptions (M19 — real, `server/src/meals/`)

The platform's first recurring product, and the replacement for
`LaundrySubscription`, which recorded intent and produced nothing before
laundry was withdrawn.

**A cycle is prepaid, in one wallet debit, and nothing charges anybody in
the background.** There is no saved card and no recurring mandate — the
milestone this shipped in opened by deleting a code path that credited
wallet balance with no payment behind it, and a daily auto-charge on that
footing would be the same mistake pointed the other way. A buyer pays for N
meals up front; the subscription spends that down. When UPI AutoPay is
wired, `amountPaid` + `mealsRemaining` is the seam to convert against.

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /meal-plans` | `@Public()` | Active, unmoderated plans. `?mealType=breakfast\|lunch\|dinner`, `?diet=veg\|non-veg`, `?q=`, and `?lat=&lng=` for radius filtering. No coordinates → the full list; browsing is never behind a location grant. |
| `GET /meal-plans/:slug` | `@Public()` | Single plan. A hidden or inactive plan is **404, not 403** — telling an anonymous caller that a plan exists but is hidden leaks a moderation decision. |
| `GET /meal-subscriptions` | consumer | The caller's own, newest first. |
| `GET /meal-subscriptions/:id` | consumer | With every delivery. Somebody else's id returns **404**, not 403. |
| `POST /meal-subscriptions` | consumer | **Money.** Debits `pricePerMeal × mealCount` in one go. Honours `Idempotency-Key`. `402` when the wallet cannot cover it, and the subscription *and* its deliveries roll back with it. |
| `PATCH /meal-subscriptions/:id/pause` | consumer | Cancels everything still scheduled **except locked dates (M37)** — a meal past `menuLockTime` the evening before is already being planned and still arrives; the pause confirmation says so. A paused subscription **keeps its seat** against the plan's capacity. |
| `PATCH /meal-subscriptions/:id/resume` | consumer | Rebuilds the remaining schedule from today forward — the old dates are in the past by then, and reinstating them would hand a kitchen meals that were due last week. |
| `PATCH /meal-subscriptions/:id/deliveries/:deliveryId/skip` | consumer | The meal is **owed, not lost**: the cycle grows a day at the far end. **M37:** a locked date (past `menuLockTime` the evening before) is a `409` — "this one will still be delivered". Delivery rows in every subscription payload now carry `dish?` (the set day menu, else a 7-line rotation's weekday line — resolved server-side) and `locked` (server-computed; never derive it from the browser clock). |
| `DELETE /meal-subscriptions/:id` | consumer | Terminal, and **moves no money**. A refund is an admin decision through `POST /wallet/adjust`, for the same reason M15 refuses to auto-refund a return: the loss lands on a home cook who already bought the ingredients. |

**M20 — a plan is no longer necessarily a meal.** `mealType` is optional;
when it is absent the plan is some other cadence (a monthly box, a weekly
loaf) and `slotLabel` names it. **Render `slotName`**, which the server
resolves from whichever applies — re-deriving it client-side is how the two
disagree. Delivery windows for a plan with no `mealType` come from the
kitchen's own hours rather than a mealtime.

### Seller — subscription plans (M20, `server/src/seller/meal-plans.controller.ts`)

`@Roles('seller')`, scoped to the caller's own `sellerId`. Until these
existed a kitchen could not create a plan at all, so "HomeKrafters decide
what they sell on subscription" was true of the intention and not of the
software.

| Endpoint | Notes |
|---|---|
| `GET /seller/meal-plans` | The kitchen's own plans. Carries one field the public payload does not: **`subscriberCount`**. `seatsLeft` is `null` on an uncapped plan, so putting the raw count on `mapMealPlan` would publish every kitchen's subscriber numbers to anyone who can read `GET /meal-plans`. |
| `POST /seller/meal-plans` | `mealType` optional; supply `slotLabel` for anything that is not breakfast/lunch/dinner. `productId` optionally backs the plan with one of their existing listings — a listing belonging to someone else is a **400**. |
| `PATCH /seller/meal-plans/:id` | A price change applies to **new** subscribers only; existing `MealSubscription` rows snapshotted their price and are never re-read. |
| `DELETE /seller/meal-plans/:id` | Closes to new subscribers. Does **not** touch people already on it — they paid for a run of meals and a kitchen changing its mind cannot cancel a prepaid commitment. |
| `GET /seller/meal-plans/deliveries?days=14` | The cook's work queue: every meal owed, soonest first, with the customer and address. |
| `PATCH /seller/meal-plans/deliveries/:id/delivered` | Marks one meal delivered. **The only path that decrements `mealsRemaining`** — a skipped meal is still owed, so only an actual delivery spends one. Hitting zero expires the subscription. |
| `GET /seller/meal-plans/:id/menus?days=14` | **M37.** The next `days` dates' menus for one plan: `{ lockTime, days: [{ date, lines, source: "day"\|"template"\|"none", locked, lockAt, scheduledCount }] }`. `source: "template"` means the weekday line of a **7-line** `weeklyMenu` (read Monday→Sunday; any other line count opts out of the fallback). `scheduledCount` is how many subscribers a change to that date reaches. Days capped at 30, default 14. |
| `PUT /seller/meal-plans/:id/menus/:date` | **M37.** Sets one date's menu (`{ lines: string[] }`, ≤10 lines of ≤120 chars); `lines: []` clears it back to the rotation. A **locked** date — past `menuLockTime` IST the evening before — is a `400` naming the lock time; the audited admin override is the only door past it. A *change* to a previously set date notifies every subscriber scheduled for it (`meals` category); a first-time set notifies nobody — planning is not a change. |

`moderationStatus` is absent from both seller DTOs, so `forbidNonWhitelisted`
turns an attempt to set it into a 400 — the same rule that stops a seller
awarding themselves a verification badge.

Response notes worth branching on:

- `MealPlan.brackets` carries the 30-minute windows the kitchen actually
  offers, so no client re-derives them and disagrees with the server.
  `bracketStart` is a label (`"12:30"` = 12:30–13:00), never an instant.
- `seatsLeft` is `null` when a plan is uncapped, which is **not** the same
  as zero.
- `moderationStatus` and `isActive` are both returned. They are separate
  switches — the admin's and the kitchen's — and a buyer needs both to pass.
  Collapsing them into one `available` boolean is how a moderator's action
  gets silently undone by a cook toggling their own availability.
- `pricePerMeal` on a subscription is the **snapshot** taken at subscribe
  time, not the plan's price today.

### Referrals & loyalty (`server/src/referrals/`)

Owner-scoped. Unlike the client mock's argument-less
`applyReferralCredit()` (auto-picks "the next eligible referral in this
browser session"), the real endpoint targets one `Referral` id
explicitly — a cleaner, individually-idempotent unit for "this referral
pays out at most once" over a real, persistent table. **Flagged for
Opus/M8.4**: the `/account/referrals` demo-button call site will need to
pass a specific referral id once this swaps in.

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /referrals/code` | any authed role | `{ code }` — the caller's own `User.referralCode`. |
| `GET /referrals` | any authed role | Mine (as referrer), newest first. |
| `POST /referrals/:id/apply-credit` | any authed role | Owner-scoped (`referral.referrerUserId` must be the caller). Credits `REFERRAL_REWARD_AMOUNT` (₹250, `client/lib/data/referrals.ts`) to the caller's wallet via `WalletService.postLedgerEntryTx` (`category: "referral"`) and marks the referral `rewarded`. **Once-only**: a referral already `status: "rewarded"` → `409`, re-read inside the same transaction as the ledger write (same read-then-mutate-atomically shape as `OrdersService.refundOrder`). **The referee must have a delivered order (2026-08-07 audit)** — `409` otherwise, naming which condition is unmet. Before that the reward was gated on nothing but the row existing, and `/account/referrals` shipped an "Apply referral credit (demo)" button that called it: a shopper granting themselves a ₹250 wallet credit, the same shape as the open review endpoint M15 closed. Delivered rather than placed, because a place-then-cancel round trip would otherwise pay ₹250 for nothing (the hole M22 closed on cashback). Supports `Idempotency-Key`. |
| `GET /loyalty` | any authed role | `LoyaltyAccount` — lazily creates a zero-point account if none exists yet. |

### Notifications (`server/src/notifications/`)

Owner-scoped read/preferences endpoints below. **As of M9**, real
delivery exists too — see "Notification delivery (M9)" further down for
`NotificationsDeliveryService`, the internal (not directly HTTP-exposed)
seam every event-producing module (currently `AdminWalletService.adjust`/
`issueRefund`) calls to actually fan a notification out.

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /notifications/preferences` | any authed role | `NotificationPreference[]`, one per `NotificationCategory` (6) — lazily backfills any missing category row. **M18**: the backfill uses `defaultChannelsFor(category)`, not the schema's column defaults. Transactional categories (order, laundry, snacks, wallet, account) default to **WhatsApp + email + in-app**; `promo` stays in-app only, because opting somebody into marketing on WhatsApp is how a sender gets blocked — and a block is per-sender, so one promo costs every future order update to that person. SMS stays off everywhere but OTP. |
| `PATCH /notifications/preferences/:category` | any authed role | Partial patch: `{ sms?, whatsapp?, email?, inapp? }`. Upserts. |
| `GET /notifications` | any authed role | Inbox, newest first, **latest 50** (M37 — capped, not paged; the client captions the cut). **One entry per event** (2026-12-18): the database still keeps a row per channel delivered (M9), but the inbox collapses an event's copies (`collapseDeliveries`) and shows the in-app one, unread if any copy is — an order emailed, WhatsApped and sent in-app used to be three unread entries. |
| `PATCH /notifications/:id/read` | any authed role | Body: `{ read?: boolean }` (defaults `true`). Owner-scoped — `404` if it exists but isn't mine. Marks every channel's copy of that event. |

### Support (`server/src/support/`)

Owner-scoped.

| Endpoint | Auth | Notes |
|---|---|---|
| `POST /support/tickets` | any authed role | Body: `{ subject, channel: "chat"\|"call"\|"email", message, orderRef?, category? }` — creates the ticket with one opening `sender: "user"` message. **`category` (R4)** is optional and one of `payout`, `cash_deposit`, `order_problem`, `app_problem`, `safety_accident`, `account_documents`, `other` — the rider app's help menu; a value outside the list is `400` for anybody. **It is stored only when the caller is a rider:** from any other role a well-formed one is accepted and ignored (their ticket carries `category: null`), so a shared client that always sends it does not start failing — a "payout" tag on a customer's ticket would send the desk looking for a rider payout that does not exist. `safety_accident` is a category, **not** a substitute for `POST /rider/sos`: a ticket is read on the desk's schedule. The list is checked at the DTO, not by a database enum (`SupportTicket.category` is a plain nullable `TEXT`), so adding one is a code change and no migration. See "Support tickets from a rider" in the R4 section. |
| `GET /support/tickets` | any authed role | Mine, newest first. Every ticket (here, on `/:id`, and on the admin queue) carries **`category`** — `null` on every ticket that is not a rider's and on every ticket raised before R4. |
| `GET /support/tickets/:id` | any authed role | Owner-scoped — `404` if it exists but isn't mine. |
| `POST /support/tickets/:id/messages` | any authed role | Body: `{ body }`. `sender` is derived from the caller's own role (`"agent"` for an admin, `"user"` otherwise), never client-supplied. Bumps the ticket's `updatedAt`. |

### Corporate inquiry (`server/src/corporate/`)

| Endpoint | Auth | Notes |
|---|---|---|
| `POST /corporate-inquiries` | `@Public()` | Body: `{ companyName, contactName, email, phone, occasion?, orderType?, estimatedQuantity, budgetRange?, message }`. `CorporateInquiry` has no `userId` FK (an inquiry may predate an account, same as `SellerApplication`). **Throttled 5/60s** (M20) — the same budget as `POST /seller-applications`, its sibling public intake; it had been on the app-wide 120/min while fanning out a notification per admin per channel. `orderType` is `corporate\|bulk`, defaulting to `corporate`. Every admin is notified on inbound, `void`-called outside the write and capped at 10 recipients. |

### Waitlists and franchise enquiries (2026-11-29, `server/src/interest/`)

One table, `InterestSignup`, for every "tell me when" on the site: the app,
The Salt Magic, Home Services (all coming soon) and franchise enquiries.

| Endpoint | Auth | Notes |
|---|---|---|
| `POST /interest-signups` | `@Public()` | Body `{ topic: "app"\|"salt_magic"\|"home_services"\|"franchise", name?, email?, phone?, city?, message? }`. **An email or a phone is required** (`400` with a sentence). Phone is stored without spaces or dashes. **Idempotent per person per topic**: a second sign-up with the same email or phone returns the first row rather than adding one — pressing Notify me twice is not two people. Returns `{ id, topic, createdAt }`, nothing about anyone else. **Throttled 5/60s**, like the other public intake routes. Notifies nobody (yet). |
| `GET /admin/interest-signups` | `@Roles('admin')` + scope `support` | `?topic=` narrows the list; **2026-12-04:** `?q=` matches name, email, phone or city (the list is capped at 500, so a search is how an older row is reached). Returns `{ items, counts }`: the newest 500 rows (a cap, not a pager) and a per-topic count over the whole table. |

### Corporate quotes (M20, `server/src/corporate/`, `server/src/admin/corporate.controller.ts`)

`CorporateInquiryStatus` had `quoted` in it since M7b with nothing being
quoted, and nothing anywhere read a row. These are the reader and the thing
being quoted.

**Admin** — `@Roles('admin')`, every mutation audited:

| Endpoint | Notes |
|---|---|
| `GET /admin/corporate-inquiries` | One page: `{ items, page, pageSize, total, summary: { unworked, contacted, quoted } }`. Query: `status` (`new\|contacted\|quoted\|closed`), **2026-12-04:** `type` (`corporate\|bulk`) and `q` (company, contact name, email, phone or occasion), `page`, `pageSize` (default 25, max 100). **`summary` counts the whole queue, never the filter** — narrowed to the loaded rows it read "0 unworked" the moment an admin filtered. |
| `GET /admin/corporate-inquiries/:id` | One enquiry plus its quotes. |
| `PATCH /admin/corporate-inquiries/:id/status` | `new\|contacted\|quoted\|closed`. |
| `PATCH /admin/corporate-inquiries/:id/notes` | `internalNotes` — never shown to the customer. |
| `POST /admin/corporate-inquiries/:id/quotes` | Builds a draft. **Every line carries a required `vendorId`, even a custom one** — seller order visibility, seller notifications and payouts all resolve a kitchen through the vendor, so a line naming none is work nobody can see and money nobody can be paid (**400**). A catalogue line whose `productId` belongs to a different kitchen is also a **400**. |
| `PATCH /admin/corporate-inquiries/quotes/:quoteId` | Drafts only. Repricing a **sent** quote is a **409** — somebody is looking at the old number; withdraw and re-raise. |
| `POST /admin/corporate-inquiries/quotes/:quoteId/send` | Mints the accept token, emails the link, sets the inquiry to `quoted`. **The raw token exists only in that email** — it is stored as a SHA-256 hash and never returned by any read. Re-sending rotates it, killing the previous link. |
| `DELETE /admin/corporate-inquiries/quotes/:quoteId/link` | Withdraws the link. The quote survives as the record of what was offered. **Only a `sent` quote drops back to `draft`** — that is what makes it re-pricable. An `accepted` or `declined` quote keeps its status, so withdrawing a forwarded link after the deal closed cannot rewrite what happened or reopen the 409 above. |

**Public** — `@Public()`, no account, because procurement will not make one:

| Endpoint | Notes |
|---|---|
| `GET /corporate/quotes/:token` | **200** for a resolvable token with the state in the body — `valid \| accepted \| expired \| declined`. `expired` is derived from the clock, never stored. Only not-found and revoked **404**, and they are byte-identical, so a token cannot be probed. "Already accepted" is a normal state, not an error. Carries no vendor names — which kitchen supplies which line is our commercial arrangement. |
| `POST /corporate/quotes/:token/accept` | Body `{ acceptedName }`. **A POST, never a GET** — a link prefetcher or email scanner must not accept a ₹50,000 order by following a link. Claimed with a conditional `updateMany`, so concurrent requests on a forwarded link accept exactly once and the losers get the receipt rather than a 409. **Creates no `Order`s** — see below. |
| `POST /corporate/quotes/:token/decline` | So a row does not sit at `sent` forever. |

**Acceptance deliberately creates no orders.** `Order.userId`,
`OrderItem.addressId` and `OrderShipment.addressId` are all required and a
`CorporateInquiry` has no user and no address — the schema cannot express a
corporate order. Writing one anyway would push an uncollected five-figure
amount into GMV, into the payouts queue as a real debt to a home cook, and
(while the flat order cashback existed, until 2026-09-19) through
`computeCashback` as ~5% credited to an account auto-created for a
stranger. An admin places the orders once an address and payment terms
exist.

### Unified order history — laundry joins the merge

`GET /orders/history` (M8.1) now merges marketplace `Order`s **and**
`LaundryBooking`s into the one normalized list, sorted newest-first —
`kind: "order"` or `"laundry"`, same shape
`client/lib/api/history.ts#getOrderHistory` already produces client-side.
`SnackOrder` is **not** merged in: it has no `userId` FK
(`schema.prisma`) — a WhatsApp-origin order is identified by
`customerName`/`customerPhone`, not a Homekrafted account, and is
seller-scoped only (see `client/lib/types/food.ts#SnackOrder`'s own doc
comment). There is no "my snack orders" to merge into a consumer's
history; exposing snack orders is a seller-side surface (M8.3b).

### Seam for M9 (delivery) — closed

Seller-scoped reads/writes (a HomeKrafter's pickup queue, `SnackOrder`
inbox, listings and `Payout`s) are **real as of
M8.3b** — see "Seller portal (M8.3b)" below. Admin-unscoped views (every
seller's data unscoped, orders oversight, wallet oversight, catalog/review
moderation) are **real as of M8.3c** — see "Admin panel (M8.3c)" below.
Support-ticket/corporate-inquiry *admin* review queues are still not
surfaced under `/admin/*` (only the owner/public endpoints in this
section) — a small remaining seam, not blocking anything. Actually
sending anything over SMS/WhatsApp/email, and WhatsApp Cloud API
ingestion of inbound snack orders, is **real as of M9** — see "WhatsApp
Cloud API (M9)" and "Notification delivery (M9)" below.

## WhatsApp (M9; outbound via MSG91 since 2026-11-21, `server/src/whatsapp/`)

Outbound sends (`WhatsAppService`) go through **MSG91's** template API
(`POST api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/`,
`authkey` header) and are **template-only** — Meta drops free text outside
the 24-hour window. The templates are the `WA_TEMPLATES` constants
(`hk_order_update`, `hk_sos_alert`, `hk_otp`, `hk_order_notice`,
`hk_wallet_notice`, language `en`), each approved on
the WABA in MSG91. With `MSG91_AUTHKEY`/`MSG91_WHATSAPP_NUMBER` unset it is
a logged stub (`[WHATSAPP STUB]`). `sendStatus(recipient, orderRef, state)`
is the seam the snack-seller status advance and the inbound order reply
call; `sendNotice` is `deliver()`'s (templates for `order` and `wallet`
only — every other category is never sent on WhatsApp); `sendOtp` carries phone sign-in codes.

**The inbound webhook below is still Meta's format.** With the number on
MSG91, Meta delivers inbound messages to MSG91, not to us — inbound snack
orders need MSG91's webhook (WhatsApp → Webhook) pointed at an adapter
that does not exist yet.

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /whatsapp/webhook` | `@Public()` | Meta's one-time subscription verification handshake: `?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...`. Echoes `hub.challenge` back verbatim (`200`) only if `hub.verify_token` exactly matches `WHATSAPP_VERIFY_TOKEN`; otherwise `403`, challenge never echoed. |
| `POST /whatsapp/webhook/msg91` | `@Public()` | **MSG91's inbound webhook (2026-12-01) — the live path for snack orders.** MSG91 signs nothing, so the header `x-hk-webhook-token` must equal `MSG91_WEBHOOK_TOKEN` (constant-time; unset token = every call `403`). The flat MSG91 payload is read by `readMsg91Inbound` (customer text from the stringified `messages` array, else top-level `text`; outbound status reports and non-text messages are logged and ignored); a message to an `integratedNumber` other than `MSG91_WHATSAPP_NUMBER` is ignored. Then exactly the Meta path below: same snack-list parser, same `WebhookEvent` dedupe on the wamid, same `received` confirmation. Always `200` once authenticated. |
| `POST /whatsapp/webhook` | `@Public()` | Inbound messages + outbound delivery/read statuses. **HMAC-verified**: `X-Hub-Signature-256` (`sha256=<hex>`) over the **raw** request body, keyed with `WHATSAPP_APP_SECRET`, constant-time compared (`whatsapp/whatsapp-signature.util.ts`, mirrors `payments/razorpay-signature.util.ts`'s pattern) — an invalid/missing signature is `400` with **zero state change** (nothing parsed, no `SnackOrder` written). A valid delivery is handed to `WhatsAppInboundService`, which: (1) logs any `statuses[]` entries (delivery/read receipts) for visibility; (2) for each inbound `messages[]` text entry, parses lines matching `client/lib/snacks/message.ts#buildSnackListMessage`'s exact shape (`"NNx Snack Name"` per line) — anything that doesn't match at least one such line is logged and ignored. Each matched line is looked up by `Snack.name` (case-insensitive); items are grouped by the matched `Snack.sellerId` and one `SnackOrder` (+ `SnackOrderItem`s) is created per seller referenced, `status: "received"`. After creation, `WhatsAppService.sendStatus(...)` sends the customer a "received" confirmation (real or stub). **Deduplicated by message id (M21):** the claim `WebhookEvent(provider: 'whatsapp', eventId: 'message:<wamid>')` is inserted inside the same transaction as the `SnackOrder`s, so Meta's delivery retries (it retries anything it doesn't get a timely `200` for) are acknowledged as duplicates instead of creating a second order for the same customer list. A message that matches no snack spends no claim, so a menu fixed a minute later can still accept the redelivery. Confirmations are sent *after* the commit, never inside it. Deliberately minimal per the M9 brief — a production integration would likely use an interactive WhatsApp list/flow instead of free-text parsing. |

## Notification delivery (M9 — real, `server/src/notifications/notifications-delivery.service.ts`)

`NotificationsDeliveryService.deliver({ userId, category, title, body, refType?, refId? })` —
not a directly HTTP-exposed endpoint; an internal seam any module with a
user-facing event calls into (currently `AdminWalletService.adjust`/
`issueRefund`, category `"wallet"` — see "Wallet oversight" below).
Reads the user's `NotificationPreference` for that category (lazily
creating a default row if none exists, same convention as
`NotificationsService.getPreferences`) and, **for each enabled channel**,
calls that channel's provider then persists one `Notification` row per
channel actually delivered (two rows for a category with both `sms` and
`email` on, zero for `whatsapp` if that one's off) — `GET /notifications`
shows those copies as one entry per event. `inapp` never calls an external
provider; being "delivered" *is* the persisted row. A channel with no
contact info on file (no `phone` for sms/whatsapp, no `email` for email)
is skipped; a provider throwing is caught and logged per-channel — never
blocks the other channels or rolls back the event that triggered it.

Providers (`server/src/notifications/providers/`), each env-gated to a
logged stub on placeholder credentials, same convention as `WhatsAppService`:

- **SMS** (`SmsProviderService`) — Twilio's REST API shape (`Account SID`
  + `Auth Token` Basic auth, form-encoded `POST .../Messages.json`).
  MSG91 or any other REST SMS provider is a drop-in swap behind the same
  `send()` signature. Also used by `OtpService` for real OTP delivery
  (see "Auth model" above).
- **Email** (`EmailProviderService`) — SendGrid's `POST /v3/mail/send`
  shape (Bearer API key, JSON body). An SMTP transport is a drop-in
  alternative behind the same `send()` signature.
- **WhatsApp** — reuses `WhatsAppService.sendText` from the section above.

## Seller applications (M9 — real, `server/src/seller-applications/`)

Closes the M8.4b-flagged gap: the `/sell` form now creates a real
`SellerApplication` that lands in the actual admin approval queue (`GET
/admin/sellers/applications`, "Sellers + the onboarding approval queue"
below) — no longer future-flagged.

| Endpoint | Auth | Notes |
|---|---|---|
| `POST /seller-applications` | `@Public()`, throttled `{ limit: 5, ttl: 60_000 }` | Body: `{ businessName, contactName, email, phone, category?, specialties, city, area, areaLabel?, deliveryRadiusKm?, description }`. **`category` is optional since M22** and the `/sell` form no longer sends it — it is derived from `specialties` (`specialty-taxonomy.ts#categoryForSpecialties`), as is the `Vendor.type` minted at approval. Still accepted (`"home_chef"\|"maker"\|"baker"\|"artist"\|"other"`) so a shipped native client keeps working. `specialties` gained the craft half of the marketplace in M22 — `beverages, candles, ceramics, textiles, jewellery, art_prints, bath_body, stationery, home_decor, personalised` alongside the existing food values; `crafts` remains valid and now means "other handmade". **M36 — `pincode` replaces `area`, and the supply side is national.** Body now carries `pincode` (six digits, any Indian pincode, validated against `server/src/common/pincodes.json`); `city` is **derived** from India Post's district and the value sent is only a fallback. One of `pincode`/`area` is required — `area` stays accepted, and optional, so a native client built before M36 keeps working. A pincode that is well-formed but unknown is `400 APPLICATION_INVALID` naming the pincode; **no pincode application is ever waitlisted.** *Legacy:* `area` is a `TRICITY_AREAS` id **or the literal `"other"`**; when it is `"other"`, `areaLabel` is required and the row is filed `"waitlisted"` rather than `"new"` — it cannot be approved until an admin assigns a real area (see `PATCH .../area` below). That waitlist was the reason for M36: it had no exit in the UI, so an applicant outside the tricity could never be approved by anyone. `deliveryRadiusKm` is genuinely optional: **omit it and it stays `null`**, which is what lets `PlatformSetting.defaultDeliveryRadiusKm` apply at approval. `SellerApplication` has no `userId` FK (an application may predate an account, same as `CorporateInquiry`). **M36b — the pickup address.** Also accepts `addressLine1` (**required in practice**; the service refuses without it, with a written message rather than a decorator's), `addressLine2`, `landmark` and `pickupPhone`. These carry onto `VendorProfile.pickup*` at approval and are **never returned on a public payload** — the `/sell` form promises buyers never see them, and `server/test/unit/vendor-privacy.spec.ts` fails the build if `src/catalog`'s public region reads those columns. Readable on exactly two surfaces: `GET /admin/sellers/:id/profile` and the HomeKrafter's own `GET /seller/profile`. **M32:** also accepts `instagramUrl`, `websiteUrl`, `fssaiNumber` (stored only when `specialties` include food), `yearsMaking`, `capacityPerDay` — all optional. `businessName`, `contactName` and `phone` are now checked for shape and normalised (phone → E.164, Instagram → profile URL, website → protocol filled in); a refusal is `400 APPLICATION_INVALID` with a `problems: [{ field, message }]` array whose messages are written to be shown to the applicant. Links, licence and capacity are carried onto `VendorProfile` at approval — the licence **unverified**, since the badge has one write path and it is admin-only. **2026-12-13:** optional `invitedBy` (letters and digits, ≤32) — the inviting HomeKrafter's referral code from `/sell?invite=`; stored upper-cased as `invitedByCode`, resolved at approval to `Seller.invitedBySellerId` (an approved HomeKrafter, never the applicant themselves; an unknown code links nobody). |

### Admin — resolving a waitlisted application (M19)

| Endpoint | Auth | Notes |
|---|---|---|
| `PATCH /admin/sellers/applications/:id/area` | `@Roles('admin')` | Body: `{ area, note? }` where `area` must be a real `TRICITY_AREAS` id (`"other"` is rejected — it is the value this endpoint exists to resolve). Moves the row to `"reviewing"` so it re-enters the approval queue, keeps the applicant's original `areaLabel`, and writes an audit entry. **Without this the `"other"` waitlist is a dead end** — the public form accepts the applicant and approval refuses them, forever. |
| `PATCH /seller/profile` | `@Roles('seller')` | **M36c** added the pickup address (`pickupAddressLine1`, `pickupAddressLine2`, `pickupLandmark`, `pickupPincode`, `pickupPhone`) to the fields a HomeKrafter may change themselves — people move, and an address they cannot correct is wrong from the day they do. **Changing any of them clears `addressVerified`**, the same rule `fssaiNumber` has followed since M16 and for the same reason: letting a verified badge survive an edit to the thing it verifies is the one way a seller could set their own badge through this endpoint. It clears *only* that flag — `verifiedAt`/`verificationNote` are shared with the identity and licence checks. An empty string clears a line to NULL. The verification booleans remain absent from the DTO and `forbidNonWhitelisted` turns an attempt into a 400. |
| `PATCH /admin/sellers/:id/coords` | `@Roles('admin')` | **M36.** Body: `{ lat, lng, location? }`. Moves a kitchen to where it actually is — the correction step for a pincode centroid that was not close enough. `Vendor.lat`/`lng` decides which buyers can see a storefront at all, and the bundled centroid is trustworthy for only 44% of Indian pincodes, so this endpoint is what makes approving nationally safe. Audited with before/after (`vendor.set_coords`). **A seller-facing sibling exists since 2026-08-18** (`PATCH /seller/profile/coords`, see the seller profile section) — plausibility-checked, badge-clearing and audited; this admin endpoint remains the unconstrained correction path, the only one that may move a pin outside the stated pincode. |
| `GET /pincodes/:pincode` | `@Public()` | **M36.** `{ pincode, district, state, serviced, spreadKm, approximate }`, or **404** when India Post has no such code. Serves `/sell` (echo back "Panchkula, Haryana" so an applicant can see they typed the right six digits — the only confirmation available on a form with no address lookup) and the buyer location picker. `serviced` reflects `PlatformSetting.servicedPincodePrefixes` and **selects copy, never visibility** — a buyer outside the serviced area still sees the whole catalogue, per the standing "location is never a gate" rule. It is ignored entirely on `/sell`: applying is national. `Cache-Control: public, max-age=3600`. |
| `POST /admin/sellers/applications/:id/approve` | `@Roles('admin')` | `409` if the application's placement does not resolve, naming the place so the admin knows what to fix — **reachable only for pre-M36 rows**, since every valid pincode resolves. **M36:** the response gains `placement: { lat, lng, spreadKm, pincode, label }`, present **only** when the storefront was planted on a pincode centroid wide enough to be worth checking (`spreadKm > 2`), so its presence means "go and correct this one" rather than "here are some coordinates". Nothing is created on refusal — no `User`, no `Vendor`, no `Seller`. **M21:** also mints a single-use 7-day set-password link and sends it by email + SMS (`SellerInviteService`), because the account is created with no credential and the in-app welcome it used to send alone sits behind the login they cannot pass. Response gains `invite: { email, sms, reached, fallbackLink? }`; `fallbackLink` is present **only** when nothing was delivered, so an admin can hand the link over. Returns `409` when the applicant's email already has a HomeKrafter account (previously a 500 from a unique violation). **M32:** also issues a temporary password in the same call and returns it as `signIn: { email, phone, displayName, temporaryPassword }`, because with no provider key configured the link above reaches nobody and an admin needs something short enough to read down a phone. This reverses M21's "approval mints no credential" rule; the substance of that rule is preserved by forced rotation at first sign-in. **M37:** this response is the **only** place the plaintext ever exists — nothing stores it, and no later read returns it. Lost means re-issued via `POST /admin/sellers/:id/temp-password`. **`signIn` is absent, not present-and-empty, when the applicant's email reuses an existing account that already has its own password** — that account's credential is not rotated or returned; see `AdminSellersService#approveApplication`. Two more named `409`s, both raised before anything is written: the applicant's email matches an existing account whose role is neither `consumer` nor `seller` (e.g. `admin`, `rider` — that account cannot be silently promoted or demoted); and, **only when no account matches by email** (the branch that mints a brand-new `User`), the application's phone already belongs to a different account — a reused account's own phone is never checked against the application's, since that branch never writes `User.phone`. |

## Compatibility

There is no `/api/v2` and no deprecation mechanism, and `server/` is shared
with the native apps. Two rules follow.

1. **Treat every enum as open.** Clients must ignore members they do not
   recognise rather than failing. `SellerApplicationCategory` gained
   `home_chef` in M19; more will follow.
2. **Removing an accepted request value is breaking**, and needs a note
   here. M19 removed the `laundry` and `cleaning` chips from the `/sell`
   form but **deliberately left the API accepting them**, precisely so a
   shipped client does not start getting a `400` for a value it was told
   was valid.

## Seller portal (M8.3b — real, `server/src/seller/`)

Every route under `/seller/*` is `@Roles('seller')` — a `consumer` or
`admin` token gets `403` (never even reaches a service method), and every
route requires an access token (`401` with none). Every method resolves
the acting seller from `req.user.sellerId` — a claim `AuthService`
mints into the JWT server-side at login/refresh from `Seller.userId ===
user.id` (see `docs/DATA-MODEL.md`), **never** a client-supplied
`sellerId`/`vendorId` in a route, query, or body param.
`SellerService.resolveSeller` re-reads the `Seller` row fresh from the DB
on every call (not just trusting the token's claim), and every `/seller/*`
controller goes through the single `resolveHomeKrafter`.

**There is no per-type gating any more (M12).** The old
`resolveMaker`/`resolveLaundryPartner`/`resolveSnackSeller` trio, and the
`403 "only available to <type> sellers"` they threw, are gone: one supply
role, every module open to every HomeKrafter. `Seller.specialties` is a
discovery tag and never an access decision. The only `403` left on these
routes is the cross-seller-ownership case below.

**Ownership on every read + write**: a resource that exists but belongs to
a *different* seller **404s** — never `403`, never a partial/redacted
response — so a seller can't distinguish "not mine" from "doesn't exist."
This was verified live (see `README.md`'s walkthrough) for every
mutating + single-resource route: a second maker account (own `vendorId`)
reading/editing/deleting seller A's product, reading/advancing seller A's
order, replying to a review on seller A's vendor/product; a second laundry
partner reading/advancing seller A's booking; a second snack seller
reading/editing/deleting seller A's menu item and reading/advancing seller
A's snack order — all `404`, and the underlying row was confirmed
unchanged afterward. List endpoints scope by a `WHERE` clause tied to the
resolved seller (never return another seller's rows at all, not even
filtered client-side).

### Dashboard + storefront (`server/src/seller/seller.controller.ts`)

| Endpoint | Seller type | Notes |
|---|---|---|
| `GET /seller/me` | **M17.** The caller's own `Seller` record (`+ vendorName`, `vendorSlug`), resolved from their session — there is no id parameter. Added because the web client had no way to read it and was resolving the signed-in kitchen from **mock data**, falling back to a demo record for every real HomeKrafter. carries `commission: { pct, enabled, gstPct }` — the platform rate the listing form's "you receive ₹N → customer pays ₹M" line computes with (`client/lib/commission.ts#markupBreakdown`, GST included), server-supplied so no screen hardcodes a percentage. |
| `GET /seller/dashboard` | any | Shape branches on `seller.type` — maker: `{ todayOrdersCount, todayRevenue, pendingPayoutAmount, lowStockCount, rating, reviewCount }` (mirrors `SellerDashboardSnapshot`); laundry: `{ todayPickupsCount, todayDeliveriesCount, weekEarnings, pendingPayoutAmount, rating, reviewCount }` (`PartnerDashboardSnapshot`); snack: `{ incomingOrdersCount, menuSize, earnings, pendingPayoutAmount }` (`SnackDashboardSnapshot`). `pendingPayoutAmount` is computed live (see Payouts below), not read off a stale field. |
| `GET /seller/storefront` | any | The caller's own `Vendor` (resolved via `seller.vendorId`, never a param). The "maker only" 403 this used to carry went in M12 — one supply role, every module. |
| `PATCH /seller/storefront` | any | Body: `{ name?, bio?, location?, avatarSrc?, bannerSrc? }`. No `vendorId` field on the DTO — always the resolved seller's own vendor. **`name` renames the storefront (M60)**: it writes `Vendor.name` and `Seller.displayName` in one transaction (same fact, two readers) and **never re-derives `slug`**, which is in every shared and indexed storefront URL. Two kitchens may hold the same name — accounts are told apart by phone and email, which are unique — but the shape is checked by the same `checkBusinessName` `/sell` applies, so an autofilled email address or a phone number is a `400` with the sentence saying which box and why. There are no branches: one HomeKrafter is one storefront with one pickup address (`VendorProfile.pickup*`), because a second location would be a second `Vendor` and split one kitchen's reviews, followers and payouts in two. |
| `PUT /seller/discount` | **M46.** Body: `{ pct, endsAt? }`. The HomeKrafter's own sale on their own listings. Its own route rather than a field on `PATCH /seller/storefront` — that one is bio, location and artwork; this changes the price of every listing at once. `pct: 0` turns it off (and clears the date with it). `pct > 50` is a 400; an `endsAt` in the past is a 400 with a sentence, because a stored past date reads on every screen as "10% off until last Tuesday". `endsAt` is **exclusive**. **The discount is the kitchen's money** — it comes off their own base price, *before* the markup commission fee is added on top (`mapProduct`: discount first, then the fee), so the discount's rupee cost reaches the payout 1:1 and Homekrafted's own fee on that line shrinks with it too, never charged against the pre-discount figure. |
| `PUT /seller/break` | **2026-12-13 — "taking a break" (Etsy's vacation mode).** Body `{ until? }` (ISO; exclusive — the moment the shop is back; the client sends midnight IST of the chosen day). `{}` ends the break now. `until` must be in the future and at most 90 days ahead (`400` otherwise). While `Vendor.onBreakUntil` is ahead, `POST /cart/items` and `POST /orders` answer `409 SHOP_ON_BREAK`; products carry `vendorBackOn` and the vendor read carries `backOn`, both only while it is ahead. Orders already placed are untouched. Returns the vendor. |
| `PATCH /seller/specialties` | any | **M33.** Body: `{ specialties: SellerSpecialty[] }` → `{ specialties }`. The only route that can change `Seller.specialties` after approval, so a HomeKrafter approved for food can take on gifting **under the same account** rather than filing a second application. Full replacement, not an append — dropping a category has to work too. `400` on an empty list, and on newly adding a withdrawn tag (`laundry`/`cleaning`); one already on the row is kept, so a legacy partner is not locked out of the screen. Re-derives `Vendor.type` in the same transaction. Grants nothing: access has never depended on `specialties` (M12), and every listing still enters the M22 review queue individually. |

### Analytics (M16 — `server/src/seller/analytics.controller.ts`)

| Endpoint | Notes |
|---|---|
| `GET /seller/analytics?days=30` | `{ days, from, to, totals, series[], topItems[], byWeekday[] }`. `days` is clamped to 1–365 and echoed back, so the client renders the window it got rather than the one it asked for. Scoped through `resolveHomeKrafter`; the window is the only thing a caller chooses. |

**Revenue is the seller's line-item share, not the order total — and,
since the markup commission model (2026-09-16), their earnings, not what
the buyer paid.** A marketplace order can span several kitchens, so
crediting each of them with the whole `Order.total` — which is what the
admin GMV figure does, deliberately, as a platform-wide proxy — would
overstate what a home cook earns and disagree with what they are
actually paid out. And `OrderItem.price` is now the buyer-facing figure
with Homekrafted's fee already added, so crediting it directly would
overstate earnings a second way. Every marketplace figure sums
`COALESCE(OrderItem.sellerAmount, OrderItem.price) * quantity` over that
vendor's own products — `sellerAmount` on markup-model rows, `price`
unmodified as its pre-migration fallback. Snack orders and laundry
bookings belong to one seller outright and were never migrated to markup
pricing, so those use their own totals.

Measured on the seed data: one 30-day window contained three orders
touching `vd1` with totals of ₹987, ₹518 and ₹899. One of them spans two
vendors, so `vd1`'s real share is ₹938 + ₹249 + ₹899 = **₹2,086** — not
the ₹2,404 an order-total sum would have reported.

Ratios are `null`, never `0`, when there is nothing to divide by:
`revenueChangePct`/`orderCountChangePct` when the previous window was
empty (a percentage change from zero is a division by zero wearing a
percent sign), `repeatRate` when there are no orders, `cancellationRate`
when nothing has closed. Repeat buyers are resolved against the buyer's
**whole** history with that kitchen, not just the window, so a customer
of two years doesn't read as new because their first order predates the
chart — keyed on `userId` for marketplace orders and on `customerPhone`
for snack orders, which is all a WhatsApp order has.
`SnackOrderStatus` has no `cancelled` member, so snack orders contribute
nothing to the cancellation ratio rather than being reported as a
flattering 0%. **An order the buyer took back into their basket before paying
(`abandonedAt`) is in none of it** — not the revenue and order series, not
the cancellation ratio, and not the repeat-buyer lookup, where it would make a
first real order read as a repeat.

### Profile (M16 — `server/src/seller/profile.controller.ts`)

The story, hours, policies and licence behind the storefront. Separate
from `/seller/storefront`, which stays the four catalogue-facing fields
that ride on every product card.

| Endpoint | Notes |
|---|---|
| `GET /seller/profile` | The caller's own profile — everything the public one has, plus `fssaiNumber`, `fssaiExpiry`, `verifiedAt`, `verificationNote`, `completion: { percent, missing[] }`, the private `pickup` address (M36b) and `pin: { lat, lng, pincode? }` — the exact coordinates behind delivery-distance filtering, own-view only (the public payload carries the ~1.1 km rounded point, M36). |
| `PATCH /seller/profile` | Body: any of `tagline`, `story`, `knownFor[]`, `languages[]`, `prepTimeMins`, `responseTimeMins`, `capacityPerDay`, `minOrderValue`, `workingDays[]` (0 = Sunday), `opensAt`/`closesAt` (`HH:MM`), `cancellationPolicy`, `returnPolicy`, `customOrderPolicy`, `acceptsCustomOrders`, `packagingNote`, `hygieneNote`, `fssaiNumber` (14 digits), the four social URLs. Upserts — approval mints a `Vendor`, not a `VendorProfile`, so the first save is a create. |
| `PATCH /seller/profile/coords` | **2026-08-18.** Body: `{ lat, lng }`. The kitchen pins its own exact spot — the person standing in it with a GPS fix knows where it is better than a pincode centroid trustworthy for 44% of pincodes. Three guardrails keep the M36 abuse case closed: the pin must land within the kitchen's own pincode (centroid + measured `spreadKm` + 10 km; pre-M36 kitchens: 25 km of their curated area — anchored to the *stated* place, never the current pin, so repeated moves cannot walk a storefront anywhere) or it is a 400 naming the distance; an accepted pin **clears `addressVerified`** in the same transaction (the M36c rule — an admin verified a place, not a claim); and it is audited (`vendor.set_coords_self`). Buyer exposure unchanged: `mapVendor` rounds every public payload to ~1.1 km whoever set the pin. No `location` override, unlike the admin endpoint — a pin move cannot also rewrite the storefront's area label. |
| `GET /seller/profile/photos` | Kitchen photos, `sortOrder` ascending. |
| `POST /seller/profile/photos` | `{ url, caption?, kind? }`. `url` is what `POST /uploads?purpose=storefront` returned — the URL, never the key (M14's rule). `409` past 12 photos. |
| `PUT /seller/profile/photos/order` | `{ ids: string[] }` in display order. Scoped by `vendorId` in the update filter, so another kitchen's id matches nothing rather than reordering their gallery. Declared **above** `:id`. |
| `PATCH /seller/profile/photos/:id` | `{ caption?, kind?, sortOrder? }`. `404` for a photo the caller doesn't own. |
| `GET /seller/profile/blackouts` | **M16 (M2).** Days this kitchen is closed, including past ones — the seller's own record. |
| `POST /seller/profile/blackouts` | `{ date: "YYYY-MM-DD", reason? }`. Idempotent — marking the same day off twice updates the reason rather than 409ing. |
| `DELETE /seller/profile/blackouts/:id` | Scoped by `vendorId` in the filter, so another kitchen's id matches nothing rather than reopening their day. |
| `DELETE /seller/profile/photos/:id` | Removes the row and returns the remaining list. The file stays on disk — nothing deletes uploads yet (M14, see `docs/DEPLOY.md`). |

**Availability is three separate things, deliberately not merged**
(M16, M2): the weekly pattern (`VendorProfile.workingDays`), the
exceptions to it (`VendorBlackoutDate`), and how much notice is needed
(`VendorProfile.prepTimeMins`). A recurring blackout rule would collide
with `workingDays` and make "am I open on the 14th" answerable two ways.

**`PATCH /seller/profile` cannot set a verification flag.**
`fssaiVerified` / `identityVerified` / `addressVerified` are absent from
`UpdateSellerProfileDto`, and the global `ValidationPipe`'s
`forbidNonWhitelisted` turns an attempt into a `400
VALIDATION_ERROR: property fssaiVerified should not exist` rather than
silently dropping it. `SellerProfileService.updateOwn` additionally
assembles its Prisma payload field-by-field instead of spreading the DTO,
so a field added to that DTO later cannot reach a column by accident.

**Submitting a new `fssaiNumber` clears an existing verification**
(`fssaiVerified: false`, `verifiedAt: null`). A changed licence has not
been checked, and letting a badge survive an edit to the thing it
verifies would be the one route by which a seller could set their own
badge.

### Listings — maker only (`server/src/seller/listings.controller.ts`)

CRUD over `Product` rows where `vendorId === seller.vendorId`. No
`vendorId`/`id`/`slug`/`rating`/`reviewCount` field on the create/update
DTO — server-generated/derived, never client-set. Every price/stock field
(`WeightOption.price/mrp/stock`) is still caller-supplied here (unlike the
consumer-facing catalog) because this *is* the seller setting their own
prices — the money-safety rule elsewhere ("never trust a client price")
is specifically about a *buyer's* request not being trusted to set what
they pay, which doesn't apply to a seller pricing their own listing.

| Endpoint | Notes |
|---|---|
| `GET /seller/listings` | Mine, newest first. |
| `GET /seller/listings/:id` | Owner-scoped — `404` if it exists but isn't mine. |
| `POST /seller/listings` | Body mirrors `client/lib/api/seller.ts`'s `SellerListingInput`: `{ name, categoryId, occasionIds?, dietary?, prepTimeMins?, description, isPackaged, isHamper?, kind?, shippingScope?, isSnack?, cashbackPct, tags?, imagePath?, imagePaths?, weightOptions: [{sku,label,price,mrp,stock}], defaultWeightSku }`. **2026-09-19 — `tags?` is accepted but IGNORED for a HomeKrafter** (Bestseller/New/Festive/Curated are merchandising, an admin's to give): a create stores `[]`, and a `PATCH` leaves the column untouched, so an admin-set badge survives the maker's next price edit even though every save posts the form's `tags` back. Only `POST`/`PATCH /admin/catalog/products` persist `tags`. The field is **kept on the DTO rather than removed** because `forbidNonWhitelisted` would turn a removed field into a `400` for every web bundle and native build already shipped (the M22 rule about narrowing a request value); the rule lives in `server/src/seller/listing-tags.ts`. `cashbackPct` is likewise an **inert field kept only so existing values round-trip** — order cashback was removed 2026-09-19 and nothing computes or renders from it. **2026-09-05:** `dietary` accepts `non-vegetarian` and `contains-egg` alongside the existing five; the listing form makes the veg/non-veg pair exclusive, but the server does not enforce that — `dietOf()` resolves a contradictory pair to non-veg client-side, the reading that cannot mislead. `prepTimeMins` (optional int, 0–43200) is how much notice **this listing** needs and drives the buyer's "Pre-order" badge; omit it for "not stated" — the server writes NULL and no badge is drawn. It never re-queues a listing for moderation (M22: a material change is name, description, category or photo, not a schedule). **M20 section flags:** `kind` (`food\|craft`, default `food`) decides which vertical the listing appears in — `/gifts` is the catalogue filtered on `craft`. `shippingScope` (`local\|national`, default `local`) is deliberately *not* derived from `kind`: a `national` listing skips the delivery-radius gate entirely, and a kitchen posting pickles across India is a real case. `isSnack` (default `false`) adds it to the WhatsApp snacks menu without removing it from the shop. All three are optional so a pre-M20 client that sends none of them behaves exactly as before. Validates `categoryId`/`occasionIds` exist before inserting. **2026-11-22 — a SKU clash is resolved, not refused:** `WeightOption.sku` is unique platform-wide and the client derives it from name + size, so a `weightOptions[].sku` already owned by another listing (or repeated within the request) is given a random suffix (≤80 chars) and `defaultWeightSku` follows it; the response carries the stored SKUs. Rows the listing being `PATCH`ed already owns keep theirs. Used to be `409 SKU "…" is already in use` (`server/test/unit/listing-sku-clash.spec.ts`). **2026-09-17 — photos are a list.** `imagePaths?: string[]` (max 6; index 0 is the primary: the product card, the OpenGraph image, the JSON-LD image) supersedes the single `imagePath?`, which is **still accepted** so a native client already in somebody's hands keeps working; a request carrying both is answered by the list. `server/src/seller/listing-photos.ts` owns the normalising (trim, drop blanks, drop duplicates keeping first position, truncate at 6) and the M22 question: changing the primary, or adding/removing a photo, re-queues a live listing; reordering the ones below the primary does not. An empty array means "remove the photos" and is distinct from omitting the field, which leaves the rows alone. `slug` is server-generated from `name` (+ a random suffix on collision). **2026-09-14:** `allergens?: string[]` is finally stored. It was on this DTO and on the client's `Product` type from the start, with no column behind it — a declared allergen was accepted and dropped. Values are the buyer-facing labels (`ALLERGEN_OPTIONS` in `client/lib/sell/listing-families.ts`) plus the sentinel **"None of these"**, which is stored like any other value because an empty array means both "no allergens" and "we never asked". `[]` is never a safety claim in either direction; `splitAllergens` is the one place the sentinel is taken back out, and it must never reach a "Contains ___" line. |
| `PATCH /seller/listings/:id` | Partial patch of the same shape. Supplying `weightOptions` replaces the full set (delete+recreate, inside a transaction) rather than merging. |
| `DELETE /seller/listings/:id` | `204`. `409` if the product is still referenced by an existing order/cart/wishlist/hamper line (FK-protected — mark unavailable instead of deleting a listing with order history). |

### Orders — maker only (`server/src/seller/orders.controller.ts`)

Orders containing at least one `OrderItem` whose `productId` belongs to
`seller.vendorId`.

| Endpoint | Notes |
|---|---|
| `GET /seller/orders` | Mine, newest first (any order with ≥1 of my items). **Excludes an abandoned order** (2026-09-19 — the buyer took it back into their basket before paying) **and any non-COD order still at `pending_payment`** (2026-11-22 — the maker hears of an order when it is paid, so it reaches the queue then; COD stays). `GET /seller/orders/:id` still resolves either by id. **M37:** the payload is the seller-scoped projection, not the buyer's order — own line items only, `itemsSubtotal` (the caller's share, which is also the payout basis), own shipments/addresses, gift block, `paymentMethod`, and a `multiVendor` flag. The buyer's `userId`, the whole-order `subtotal`/`total`/`walletApplied`/`cashbackEarned` and the refund fields are **absent**: a participant in a shared order never sees the other kitchens' business. **Paged (M37):** `?page&pageSize` (default 50, max 100) → `{ items, page, pageSize, total }`. |
| `GET /seller/orders/:id` | Owner-scoped — `404` if the order exists but has none of my items. Same M37 projection as the list. |
| `POST /seller/orders/:id/advance` | Advances `placed → confirmed → packed → shipped → delivered` (one step per call). `409` if already `delivered`/`cancelled`/`returned`, or still `pending-payment` (can't fulfil an unpaid order). **M37 — graded multi-vendor guard:** on an order that also contains another vendor's items, any participant may still record `confirmed`/`packed` (their own prep), but `shipped`/`delivered` answer `403` — those are whole-order claims (`delivered` stamps `deliveredAt`, starts the return clock, and is every vendor's payout basis), so on a shared order they belong to `PATCH /admin/orders/:type/:id/status`. |

### Reviews — maker only (`server/src/seller/reviews.controller.ts`)

| Endpoint | Notes |
|---|---|
| `GET /seller/reviews` | Reviews targeting my vendor (`targetType: "vendor"`) or any of my products (`targetType: "product"`), newest first. |
| `POST /seller/reviews/:id/reply` | Body: `{ body }`. Owner-scoped by the review's *target*, not a direct FK — `404` if the review targets a different vendor/product. Sets `sellerReplyBody`/`sellerReplyCreatedAt`. |

### Item availability (M12)

| Route | Who | Notes |
|---|---|---|
| `PATCH /seller/listings/:id/availability` | own HomeKrafter | Body `{ isAvailable }`. The HomeKrafter's own "am I making this today" switch. Separate from `PATCH /seller/listings/:id` so a toggle doesn't submit the whole item, and separate from admin `moderationStatus` — an item can be allowed and simply not being cooked. Buyers need both to pass. |
| `PATCH /seller/menu/:id/availability` | own HomeKrafter | Same, over a `Snack` (writes `Snack.available`). |

### Search (M15)

`GET /products`, `GET /vendors` and `GET /snacks` each accept an optional
`q` (trimmed, max 80 chars). The query is split on whitespace into at
most 6 terms; **every term has to match somewhere on the row (AND across
terms), in any of that entity's searchable fields (OR across fields)** —
so `mango pickle` narrows `mango` rather than widening it.

| Endpoint | Fields searched |
|---|---|
| `GET /products?q=` | `name`, `description`, its category's `name`, its vendor's `name` |
| `GET /vendors?q=` | `name`, `bio`, `area` |
| `GET /snacks?q=` | `name`, `description` |

`GET /products?q=` additionally floats rows whose **own name** matched
above rows that only matched on description/category/vendor, ahead of the
chosen `sort` — so `sort=price-asc` still orders by price within each of
those two tiers.

Matching is case-insensitive `contains` (`ILIKE`), not Postgres
full-text: FTS needs a `tsvector` column plus a refresh trigger, and
still loses on the partial words people type. Revisit at catalogue sizes
where a sequential scan hurts — see `docs/PRODUCTION-AUDIT.md` phase 4.

**There is no `GET /search`.** The client fans out to these three
endpoints in parallel (`client/lib/api/search.ts`), which reuses each
one's existing visibility rules — moderation status, HomeKrafter
availability, delivery radius — rather than keeping a fourth copy of "what
may a buyer see".

### Location filtering (M12)

`GET /products` and `GET /snacks` accept optional `lat` + `lng`. Supplied
together, results are limited to kitchens whose own `Vendor.deliveryRadiusKm`
reaches the buyer (haversine, `server/src/common/geo.ts`), and each item
carries `distanceKm` + `distanceLabel`. `GET /products` also takes
`sort=nearest` and `availableOnly=false` (portal/admin use, to include
paused items).

**Omitting them is a first-class case**, not an error: the visitor declined
the location prompt or hasn't picked an area, and the full catalogue is
returned rather than an empty page.

`POST /seller-applications` requires `specialties` and a placement — a
`pincode` since M36, or a legacy `area` — and accepts `deliveryRadiusKm`. The full current body is documented in the Seller
onboarding table above — **that table is the source of truth**; this
paragraph is a pointer, not a second spec.

**M19:** `area` also accepts `"other"` (with a required `areaLabel`) so
someone outside the tricity can register interest. Approval refuses any
area that does not resolve through `TRICITY_AREAS` — there is no longer a
`TRICITY_CENTRE` fallback, because it placed out-of-area kitchens at
Chandigarh's exact centre, ~0 km from every buyer and inside every
delivery radius.

### Bookings — any HomeKrafter (`server/src/seller/bookings.controller.ts`)

`LaundryBooking` rows where `partnerId === seller.id`.

| Endpoint | Notes |
|---|---|
| `GET /seller/bookings` | Mine, newest first. |
| `GET /seller/bookings/:id` | Owner-scoped. |
| `POST /seller/bookings/:id/advance` | Advances `scheduled → picked-up → in-progress → out-for-delivery → delivered`. `409` at a terminal status (`delivered`/`cancelled`). |

### Menu — any HomeKrafter (`server/src/seller/menu.controller.ts`)

CRUD over `Snack` rows where `sellerId === seller.id`. Same "seller sets
their own price" reasoning as Listings above.

| Endpoint | Notes |
|---|---|
| `GET /seller/menu` | Mine. |
| `GET /seller/menu/:id` | Owner-scoped. |
| `POST /seller/menu` | Body mirrors `SellerMenuInput`: `{ name, description, price, category, diet, imagePath?, available }`. |
| `PATCH /seller/menu/:id` | Partial patch. |
| `DELETE /seller/menu/:id` | `204`. `409` if still referenced by an existing snack-list/order line. |

### Snack orders — any HomeKrafter (`server/src/seller/snack-orders.controller.ts`)

`SnackOrder` rows where `sellerId === seller.id` — the WhatsApp-origin
inbound orders the M8.3a doc noted were seamed here.

| Endpoint | Notes |
|---|---|
| `GET /seller/snack-orders` | Mine, newest first. |
| `GET /seller/snack-orders/:id` | Owner-scoped. |
| `POST /seller/snack-orders/:id/advance` | Advances `received → accepted → out-for-delivery → delivered`. `409` once `delivered`. |

### Payouts — all 3 types (`server/src/seller/payouts.controller.ts`)

`Payout` is its own ledger row (not a `WalletTransaction`) per the
milestone brief — no money actually moves anywhere yet, this only
records the request; a real payout-provider integration (bank
transfer/Razorpay Payouts, and an admin "mark paid" action) is a later
seam. Earnings are computed **server-side** from the seller's own
*delivered* records, never a client-submitted amount.

**Two streams, two rules, since the markup commission model
(2026-09-16).** A marketplace `OrderItem.price` is now the buyer-charged
figure (the maker's base plus Homekrafted's fee plus GST on it), and the
line's own recorded split is what a payout pays: `Σ COALESCE(OrderItem.
sellerAmount, OrderItem.price) × quantity` for items on `vendorId ===
seller.vendorId` where `Order.status = "delivered"` — paid **in full**,
never deducted a second time, whether `sellerAmount` is populated (the
fee was already collected from the buyer) or NULL (a pre-migration row,
"fully payable" is the documented transition rule). Laundry and snacks
were never migrated to markup pricing — still typed at the maker's
sticker price with no fee embedded — so those two still go through the
old deduction: `Σ LaundryBooking.estimatedTotal` where `partnerId ===
seller.id` and `status = "delivered"`, `Σ SnackOrder.total` where
`sellerId === seller.id` and `status = "delivered"`, combined and split
by `computePayoutSplit` exactly as before this model existed. "Pending
balance" = marketplace's already-net total, computed fresh each time,
plus the legacy streams' computed total minus the sum of every `Payout`
(paid + pending) already recorded for this seller — see
`allocateClaimedGross` below for how that subtraction is kept honest
across the model change.

| Endpoint | Notes |
|---|---|
| `GET /seller/payouts` | `{ items: Payout[], summary: {totalPaid, totalPending, lifetimeEarned}, pendingBalance, commission }`. `items` = mine, newest `periodEnd` first, each carrying `grossAmount`/`commissionAmount`/`commissionPct` (absent on pre-M37 rows, where `amount` was always gross — and 0/0/0 on a marketplace-only payout, since nothing is deducted there any more). `commission` is `{ enabled, pct, gstPct, grossPending, commissionOnPending, gstOnPending, netPending, marketplaceCommissionCollected, marketplaceGstCollected }` — `commissionOnPending`/`gstOnPending` are the **legacy-stream deduction only** (0 with no laundry/snack earnings pending); `marketplaceCommissionCollected`/`marketplaceGstCollected` (2026-09-16) are informational — the fee already collected from buyers on pending marketplace lines, never subtracted from `netPending`. While `enabled` is false the legacy figures are an estimate at the configured rate. |
| `POST /seller/payouts/request` | Computes the pending balance and inserts a new `status: "pending"` `Payout` (`periodStart` = the day after the latest existing payout's `periodEnd`, or the seller's `createdAt` if none; `periodEnd` = now). `400` if the pending balance is `≤ 0`. `409` if a `pending` payout already exists for this seller (one in flight at a time) — enforced under a `FOR UPDATE` lock on the `Seller` row (M21), so two simultaneous requests produce one payout and one `409`, not two payouts. `Idempotency-Key` is supported but does **not** cover this: it de-duplicates a repeat of one request, and a double-click sends two. No `sellerId`/amount field on the request at all — the strongest form of isolation here is that there's no id parameter through which to even attempt targeting another seller's payout. `amount` = marketplace net (always, uncut) plus the legacy split's `amount` (net while `commissionEnabled` is on, gross otherwise); `grossAmount`/`commissionAmount`/`commissionPct`/`gstAmount`/`gstPct` record the **legacy-only** arithmetic — 0/0 on a payout with no legacy component. **Mixed-era tracking:** no pre-2026-09-16 `Payout` row recorded which share of its `grossAmount` was marketplace vs. legacy, so `allocateClaimedGross` (`server/src/seller/payout-split.ts`) attributes as much of a seller's total already-claimed gross to marketplace as could possibly be true, capped at their lifetime marketplace gross — an estimate that can only ever understate marketplace's claimed share, never overstate it, which is what stops a marketplace payout from ever being paid out twice across the model change. |

### Taxonomy suggestions (M50) — `server/src/seller/taxonomy.controller.ts`

Where a HomeKrafter says *"there is no shelf for what I make"*. Before
this the shelf and occasion pickers said "ask us to add it" and there was
nobody to ask.

**These routes create neither a `Category` nor an `Occasion`.** They file
a `TaxonomySuggestion`; an admin approving it is what mints the real row
(`POST /admin/taxonomy-suggestions/:id/approve`). That is not permissions
hygiene — those two tables are a shared vocabulary the whole catalogue
browses by, and one anybody can append to stops being one ("Pickles",
"Pickle" and "Achaar" as three half-empty shelves nothing can merge). The
`Occasion` invariant is unchanged and still pinned by
`server/test/unit/occasion-admin-only.spec.ts`.

| Endpoint | Notes |
|---|---|
| `GET /seller/taxonomy-suggestions` | Mine, newest first, capped at 50. Includes decided ones, so a rejection's `decisionNote` is readable. |
| `POST /seller/taxonomy-suggestions` | Body: `{ kind: "category" \| "occasion", name, group?: "food" \| "craft", note? }`. `name` is 2–48 chars and whitespace-collapsed; `group` is the form's own "something to eat / something to keep" answer and is **ignored for an occasion**, which has no side of the catalogue. Two deliberate **409**s, each carrying the sentence that says what to do instead: the name already exists as a real row (*"“Bakery” is already on the list — pick it rather than asking for it"*), or this person already has a pending ask under that name. `vendorId` is taken from the caller's own session, never the body. |

## Admin panel (M8.3c — real, `server/src/admin/`)

Every route under `/admin/*` is `@Roles('admin')` — a `consumer` or
`seller` token gets `403` (never even reaches a service method), verified
live for this milestone (see `README.md`'s walkthrough). Unlike
`SellerModule`, this surface is **deliberately unscoped**: every read
spans every user/seller/order/wallet, not filtered to the caller's own
resource (`assertAdmin`'s framing in `ownership.util.ts`). Because of
that, **every mutation writes an `AdminAuditLog` row** (actor, action,
target type/id, JSON metadata) after it succeeds — see "Audit log" below.
Money actions (order refund, wallet adjust/refund) funnel through
`WalletService`'s row-locked ledger primitives — `AdminOrdersService.refund`
calls `OrdersService.refundOrder` directly for marketplace orders (the
same admin-gated method `POST /orders/:id/refund` already exposes) rather
than re-implementing it; `AdminWalletService.adjust`/`issueRefund` call
`WalletService.adjust`/`postLedgerEntryTx` — **never a raw
`prisma.wallet.update({ data: { balance } })`**.

### Dashboard + analytics (`server/src/admin/dashboard.controller.ts`)

| Endpoint | Notes |
|---|---|
| `GET /admin/dashboard` | `{ gmvTotal, ordersTodayCount, ordersTotalCount, ordersByType: {marketplace,laundry,snack}, activeSellersByType: {maker,laundry,snack}, usersCount, pendingApplicationsCount, pendingPayoutsAmount, walletLiability }` — real server-side aggregates (`Seller.groupBy`, `Payout`/`Wallet` `aggregate`), not client-computed sums. Also **`attention`** — the needs-attention queue (M37), cheap counts each backing one row of the dashboard's action list, counted from rows and never stored: `{ pendingApplications, pendingListings, supportWaiting, payoutRequests, corporateNew, flaggedListings, ridersUnderReview, sosOpen, riderDepositsPending }`. The last three are R4's: rider applications in `under_review`, SOS alerts still `open`, and rider cash deposits still `pending` verification (`0`, not missing, on an empty fleet). Needs the `analytics` scope like the rest of the route. |
| `GET /admin/analytics` | `{ gmvSeries: [{date,gmv,orderCount}] (last 14 days), ordersByType, topSellers: [{key,name,type,orderCount,revenue}] (top 6), topProducts: [{productId,name,unitsOrdered,revenue}] (top 6), newUsersByMonth: [{month,count}], walletFlow: {creditsTotal,debitsTotal,netFlow,byCategory} }`. |

### Users (`server/src/admin/users.controller.ts`)

| Endpoint | Notes |
|---|---|
| `PATCH /admin/users/:id/admin-access` | **M47.** Body: `{ isAdmin, scopes }`. Makes somebody a sub-admin, changes which sections they cover, or removes it. One route rather than two, because they are one decision — an admin with no sections can reach nothing. Four guardrails, each a 400 with its own sentence: **you cannot change your own access** (no self-elevation, no self-lockout), **the last admin holding `users` cannot lose it** (that is the scope that grants scopes), **an admin with no sections is refused**, and **removing access clears the scopes** rather than leaving a demoted row that still lists sections. Audited with before/after. Scope: `users`. |
| `GET /admin/users` | One page of accounts, newest first: `{ items, page, pageSize, total }`. Query: `role` (`consumer\|seller\|admin`), `status` (`active\|suspended`), `q` (matches name, email or phone, case-insensitive), `page`, `pageSize` (default 25, max 100). **M23: this used to return every account on the platform** — the one query that grows with the whole customer base — and the screen filtered it in the browser. |
| `GET /admin/users/:id` | Single user detail. |
| `PATCH /admin/users/:id` | Body: `{ suspended: boolean }`. Sets `User.suspended` — the same flag `AuthService` already gates login/OTP/social/refresh on, so a suspended user's next auth attempt is rejected `401` immediately (an already-issued access token still expires naturally on its own short TTL). Audited (`user.suspend`/`user.reactivate`). |

**CSV exports neutralise spreadsheet formulas (M16).** A field beginning
`=`, `+`, `-`, `@`, tab or CR is executed as a formula by Excel, Sheets
and LibreOffice — so a HomeKrafter naming their shop `=cmd|'/c calc'!A1`
would get it run on the machine of whoever opens the export. Every value
goes through `csvCell`, which quotes it, doubles interior quotes and
prefixes a leading formula character with `'`. Applied at the single
point every export passes through, so it cannot be forgotten per-column.
(Visible on real data: a phone number exports as `'+919008033445`.)

**`admin/analytics`'s `modelledCommission` is a what-if, not a sum of
what was charged.** It answers "what would a 12% take rate have earned
over this window" so the business can decide a rate before setting one —
settlement itself happens by hand either way. Since the markup commission
model (2026-09-16) a real fee can already be embedded in `gmvTotal` while
`commissionEnabled` is on, so `getAnalytics` divides the window's GMV
back down to its base by the *current* markup factor before applying the
model — otherwise a real fee already inside the buyer-paid total would be
modelled a second time on top of itself. While disabled the factor is 1
and this is a no-op, exactly the pre-2026-09-16 figure.

### Sellers + the onboarding approval queue (`server/src/admin/sellers.controller.ts`)

Closes the `/sell` → admin → seller-access loop: a pending
`SellerApplication` becomes an active `Seller` (+ `Vendor` storefront)
once approved. Static `applications*` routes are declared before the
dynamic `:id` ones, same reasoning as `OrdersController`. The *create*
side of an application — `POST /seller-applications`, public, **M9** —
lives in its own top-level module (`server/src/seller-applications/`),
documented in "Seller applications (M9)" above; this controller only
ever reads/decides on rows it didn't create.

| Endpoint | Notes |
|---|---|
| `GET /admin/sellers` | One page: `{ items, page, pageSize, total }`. Query: `specialty` (a single `SellerSpecialty`, matched with `has` — a HomeKrafter with several appears under each), `q` (display name or storefront name; **2026-12-04:** also the account's email or phone), `onboarding` (**M32**: `no_credentials` = no password at all, so no way in exists yet — every HomeKrafter approved before M32; `awaiting` = issued sign-in details never used; `onboarded` = chose their own password), `page`, `pageSize` (default 25, max 100). Every seller (any type/status), newest first. **M32:** each item carries `signIn: { status, username, issuedAt, claimedAt }` with `status` one of the three above — `mustChangePassword` alone cannot tell "chose their own password" from "was never given one", and both read `false`. **M37:** `temporaryPassword` is gone from this payload (and from the column behind it): the plaintext exists only in the response of the issue/approve call itself, so the directory no longer ships every un-onboarded kitchen's live password in one body. Admin-only — it appears on no buyer-facing payload. |
| `GET /admin/sellers/:id/detail` | **M32.** Everything about one HomeKrafter on one screen — `{ seller, vendor, contact, signIn, activity, application }`. `contact` carries email and phone (admin-only: reaching a kitchen by phone is the whole onboarding path while no provider key is set). `activity.revenue` is their **line-item share, in earnings terms** — never the order total, and since the markup commission model (2026-09-16) never the buyer-charged `OrderItem.price` either; it sums `COALESCE(sellerAmount, price)`. `application` is the row they were approved on, matched by email, and is absent for a kitchen created by hand. |
| `GET /admin/sellers/:id` | Single seller detail. |
| `PATCH /admin/sellers/:id/status` | Body: `{ status: "approved" \| "suspended" }` — suspend an active seller or reactivate a suspended one. Audited (`seller.suspend`/`seller.reactivate`). |
| `GET /admin/settings` | **M16 (M5).** `{ commissionPct, commissionEnabled, commissionGstPct, defaultDeliveryRadiusKm, servicedPincodePrefixes, menuLockTime }`. **2026-09-02** added `commissionGstPct` (default 18): GST the platform charges on its own commission fee — rides on the fee, never on a HomeKrafter's earnings, so it deducts only while `commissionEnabled` is on. **M37** added `commissionEnabled` (default **false**, strict `'true'` parse — anything else reads as off, the direction that fails safe for money): whether the fee is charged at all. Since the markup commission model (2026-09-16) that means a buyer's price carries `commissionPct` (plus GST) on top of the catalogue's stored base — a marketplace payout is never deducted, whatever this flag says; laundry/snack payout requests (never migrated to markup pricing) are the ones that still deduct it. While off the rate drives estimates only, and a buyer pays exactly the stored base. **M36** added `servicedPincodePrefixes` — comma-separated pincode prefixes Homekrafted currently *delivers* to (`"160,1401,1403,1341,1346"` is the Chandigarh tricity). It is the launch gate and it is **buyer-facing only**: it must never gate an application, an approval, or a HomeKrafter's portal, or the pre-M36 waitlist is back under a new name. It **fails open** — an empty or missing value means no gate, because an empty catalogue cannot be told apart from a broken site by the visitor or by us. A malformed prefix is refused on write (where it can be reported) while the reader silently drops junk. Missing rows fall back to defaults, so a database that has never had a setting written behaves exactly like the constants it replaced. `hamperBuilderEnabled` was removed in M18 with the builder it gated; a stale row is ignored rather than surfaced. **2026-09-15** added `foodOrdersOpen` — **open unless the stored value is exactly `'false'`** (the reverse of `commissionEnabled`: an untouched database keeps selling food). Off = food is browsable but not buyable: `POST /cart/items` on a food listing, `POST /orders` from a basket holding food, `POST /meal-subscriptions` all answer **409 `FOOD_COMING_SOON`** with a sentence, and a reorder skips food lines with that reason (`server/src/common/food-orders.ts`). Gifts are unaffected; existing orders and running meal plans carry on. **2026-09-15** also added `deliveryFee` (₹, default **0** — owner: free delivery while live payments are tested; 0–1,000) and `freeDeliveryThreshold` (₹, default 999; 0 = no free-delivery offer; 0–1,00,000), replacing the hardcoded ₹49-under-₹999. `GET /cart` and `POST /orders` compute the fee from the same two values, so a basket and the order charged cannot disagree; an order already placed keeps the fee on its row. Both are public (`GET /settings/public`). **R4 (2026-09-25)** adds three string keys — `rider.supportPhone`, `rider.emergencyPhone`, `rider.companyUpiId` (blank = not set) — the numbers the rider app dials and the UPI id it pays. They are **not** on `GET /settings/public`. See "Rider contact settings" in the R4 section. **2026-11-29** adds `expressDeliveryFee` (₹, default **0 = express off**, 0–1,000): what same-day delivery costs on a scheduled-delivery basket, charged once per order on top of the delivery fee. Public. **2026-12-13** adds `giftWrapFee` (₹ per item, default **40**, 0–1,000; **0 = gift wrap not offered**): the maker's money, added to each wrapped line's price and `sellerAmount` with no commission. Public. **2026-12-13 (home page)** adds `homeContent` — the home page's words an admin overrides (`heroTitle`, `heroBody`, `launchTitle`, `launchBody`, `launchCtaLabel`, `bestsellersTitle`, `justAddedTitle`, `promos: [{eyebrow,title,body,ctaLabel,ctaHref}]` ×2 max). Sent **whole** on each save (a missing field returns to the code's default). Checked by `server/src/common/home-content.ts`: 80 chars short / 240 long, and **`ctaHref` must be a path on this site** (`/…`, never `//host`, a scheme or a backslash) — `400` with a sentence otherwise. Stored as cleaned JSON; a stored value that no longer passes is served as `{}`. Public. **2026-12-13 (Maker of the week)** adds `makerOfTheWeek` — `{ vendorId, blurb (≤280), weekOf: "YYYY-MM-DD" }` or `{}` to clear; read back as the pick or `null`. The vendor must exist (`400` otherwise); checked by `server/src/common/maker-of-week.ts`. Public. |
| `PATCH /admin/settings` | Partial. Commission 0–100%, GST-on-commission 0–100%, radius 1–100 km, `menuLockTime` a 24-hour `HH:MM` (M37 — when a delivery date's meal menu and its skip close, IST, the evening before; default `20:00`), validated in the DTO **and** the service — a take rate over 100% is a typo, not a setting, and that boundary shouldn't depend on which door the value came through. Audited (`platform_settings.update`) with before/after. **R4:** accepts the same three `rider.*` keys — E.164 phones, a UPI VPA, blank to unset, each `400` with a sentence saying what a good value looks like — and **changing `rider.companyUpiId` also needs the `finance` section and changing `rider.emergencyPhone` also needs `riders`** (`403` with a sentence naming it), on top of `settings`; `rider.supportPhone` needs `settings` alone. A value resent unchanged is not a change. See "Rider contact settings" in the R4 section. |
| `GET /settings/public` | **M17. Public — no auth.** The allowlisted subset, built by **picking** keys (`PUBLIC_SETTING_KEYS`), never by deleting them: a new setting is private until it is named there, which is the direction that fails safe. The commission rate is a commercial term and never appears here. **2026-09-15:** `{ foodOrdersOpen, deliveryFee, freeDeliveryThreshold }` — whether food can be bought, and the delivery rule a basket shows (homemade food "coming soon"); **2026-11-29** adds `expressDeliveryFee` (0 = checkout hides express). **2026-12-13** adds `giftWrapFee` (₹ per item, default 40; 0 = wrap not offered) and `homeContent` (the admin's home-page wording, `{}` = defaults), and `makerOfTheWeek` (the pick or `null`). Empty from M18 (when `hamperBuilderEnabled` left) until then. `Cache-Control: public, max-age=60`. |
| `GET /admin/exports/:kind` | **M16 (M5).** `orders` \| `sellers` \| `payouts`, optional `?days=`. Returns a real `text/csv` download with a UTF-8 BOM (so Excel on Windows reads a HomeKrafter's name rather than mangling it) — not JSON the client turns into a Blob, so an accountant can be sent a URL. **Any other `kind` is a `400` naming the valid ones** (audit 2026-08-06: the `switch` had no `default`, so it returned `undefined`, the caller destructured `{ filename }` off it, and a mistyped URL became a 500 that quoted the internal error). |
| `GET /admin/analytics?days=` | **M16 (M5)** adds the range (was pinned at 14 days), clamped 1–365 and echoed back, plus `commissionPct` and `modelledCommission`. |
| `GET /admin/sellers/:id/profile` | **M16.** The seller's own profile view plus `sellerId`/`vendorId`/`vendorSlug`/`displayName` — including the submitted `fssaiNumber`, which an admin has to read in order to check it and which the public storefront never publishes. |
| `PATCH /admin/sellers/:id/verification` | **M16.** Body: any of `{ identityVerified?, addressVerified?, fssaiVerified?, fssaiExpiry?, note? }`. **The only write path to the verification badge** — see the `/seller/profile` section for why. Every field optional, so identity can be verified today and the licence next week without clearing what was already checked. Stamps `verifiedAt` on any decision including a revocation ("when was this last looked at", not "when was it approved"), notifies the HomeKrafter with the granted/withdrawn list plus the note, and audits `seller.verification` with the full before/after flag state. |
| `GET /admin/sellers/applications` | Every `SellerApplication`, any status (`?status=pending` narrows to the queue — every status short of the two terminal ones). **M32:** each item carries `existingSeller: { id, displayName, status, since }` when that email already has a HomeKrafter account — `approveApplication` has refused those since M19, and the queue now says so before the click. |
| `POST /admin/sellers/applications/:id/approve` | `409` if already `approved`/`rejected`. Otherwise, **one atomic transaction**: (1) finds-or-creates the applicant's `User` account (reuses an existing account by email if one exists, upgrading `consumer` → `seller`; refuses with `409` if that account's role is neither `consumer` nor `seller` — an `admin`/`rider` account cannot be silently promoted or demoted; otherwise mints a fresh `role: "seller"` account with `authProviders: ["phone"]` and no password — phone-OTP is its login path — plus a `Wallet` + `LoyaltyAccount`, same recipe `AuthService.verifyOtp`'s first-time-phone signup uses); (2) creates a `Vendor` storefront from the application's business details (`SellerApplicationCategory` → `VendorType`, `"other"` → `"maker"`); (3) creates the `Seller` row (`type: "maker"`, `status: "approved"`) pointing at it; (4) marks the application `approved`. Unlike the M11a frontend mock (which pointed `Seller.userId` at a synthetic placeholder id), this is a real FK — a live `User` row must exist, so one is provisioned right here. Returns `{ application, seller, vendor, invite, signIn }`. Audited (`seller_application.approve`). **M32:** the account is now created *with* an issued password (`mustChangePassword: true`), not none — see `POST /admin/sellers/:id/temp-password`. **`signIn` is omitted, not returned empty, when step (1) reused an account that already had its own password** — that credential is never rotated and its sessions are never revoked. **The phone-collision guard runs only inside step (1)'s create-a-new-`User` branch** (i.e. only once no account has matched by email) and refuses with a named `409` when the application's phone already belongs to a different account; the reuse branch never writes `User.phone` and is never refused over it, even if the reused account's own stored phone differs from the one on this application and that number happens to belong to someone else entirely. |
| `POST /admin/sellers/applications/:id/reject` | `409` if already `approved`/`rejected`. Audited (`seller_application.reject`). |
| `POST /admin/sellers/:id/temp-password` | admin | **M32, show-once since M37.** Issues a temporary password for an approved HomeKrafter and returns `{ email, phone, displayName, temporaryPassword }` — **the only place the plaintext ever exists**. Only the argon2 hash is stored; a lost password is re-issued (which revokes the old one and every live session), never re-read. Sets `mustChangePassword`, so the value is force-rotated at first sign-in. Never written to the audit row. `409` if the seller is not approved or is suspended. Also called automatically by approve. |
| `POST /admin/sellers/:id/resend-invite` | admin | Re-sends an approved HomeKrafter's sign-in link and **burns the previous one**. The remedy for "the approval email never arrived", which is otherwise unfixable now that a duplicate application is refused. `409` if the seller isn't approved, or if the account is suspended — a re-send must not be a way back into an account an admin has closed. Returns the same `invite` report. |

### Catalog + review moderation (`server/src/admin/catalog.controller.ts`)

| Endpoint | Notes |
|---|---|
| `GET /admin/catalog/products` | One page of the queue: `{ items, page, pageSize, total, pendingCount }`. Query: `status` (`pending\|active\|rejected\|hidden\|flagged\|featured`), `vendorId`, `kind` (`food\|craft`), `q` (listing/kitchen/category name), `page`, `pageSize` (default 25, max 100). **`pendingCount` is platform-wide and never narrowed by the filter or the page** — a queue badge reading zero because the admin is looking at "hidden" is how a HomeKrafter waits a week. Every product, any vendor, including pending/rejected/hidden/flagged ones (unlike the public `GET /products`), each annotated with `vendorName`/`categoryName`. **The review queue (M22): `pending` first, oldest `submittedAt` first**, everything else newest-first behind it. |
| `GET /admin/catalog/products/:id` | Single product detail. |
| `POST /admin/catalog/products` | **M44.** Body: the seller `CreateListingDto` plus optional `vendorId`. Creates a listing; **`vendorId` omitted means the platform's own "Homekrafted" storefront** (resolved by slug, 404 with a fixable sentence if unseeded). Passing a HomeKrafter's `vendorId` is the assisted-onboarding path — an operator types a kitchen's products up for them, onto that kitchen's storefront. Goes **straight to `active`** with the admin in `moderatedById`/`moderatedAt` (`initialAdminSubmission`): the reviewer wrote it, so queueing it would queue a listing for its own author. **This route and the `PATCH` below are the only ones that persist `tags`** (Bestseller/New/Festive/Curated — 2026-09-19; the seller routes ignore the field). Audited (`product.create`). |
| `PATCH /admin/catalog/products/:id` | **M44.** Body: the seller `UpdateListingDto`. Full-record edit for any vendor's listing. **Does not re-queue** — an operator fixing a typo must not take a live listing off sale to do it, which is the same failure `requeueOnEdit` avoids on the seller side. The admin screen for this shipped in M11b against a client wrapper that wrote to an in-memory array and returned, so every admin edit since was silently discarded. `tags` is written only when the body carries it (an explicit `[]` removes the badges). Audited (`product.update`). |
| `PATCH /admin/catalog/products/:id/moderate` | Body: `{ action: "approve"\|"reject"\|"hide"\|"unhide"\|"flag"\|"unflag"\|"takedown"\|"feature"\|"unfeature", reason?: string }`. **M22:** `approve` resolves a `pending` listing *and* restores a hidden/flagged one (both write `active`); `reject` writes `rejected`. **`reason` is required (min 10 chars) on `reject`/`hide`/`takedown`/`flag`** — 400 without it — and is stored on `Product.moderationNote`, shown verbatim to the HomeKrafter and sent to them by every channel their `account` preferences allow. An allowing action clears the note. `feature`/`unfeature` toggle `Product.featured` only and deliberately leave the note and decision stamp alone. **2026-09-19:** `unfeature` also sets `featuredRank` to `NULL` (a listing that leaves the set must not carry a stale place back in the next time it is featured); `feature` leaves the rank as it is — `NULL` means "featured but unranked", which sorts after every ranked listing. Ordering is done on `PUT /admin/catalog/featured` below, not here. Every status change also stamps `moderatedById`/`moderatedAt`. Audited (`product.<action>`) with `{ from, to, reason }`. |
| `GET /admin/catalog/featured` | **2026-09-19.** `{ items: (Product + vendorName + categoryName)[], total }` — every listing with `featured = true`, ordered `featuredRank` ascending **NULLS LAST**, then `name`, then `id` (a stable order among the unranked). **Includes featured listings that are not live**: `moderationStatus` and `isAvailable` ride on each row, because a listing an admin later hid still occupies a place in the set and the screen has to show it to let the admin take it out. Buyer-side price mapping (`mapProduct`). Scope `catalog`. |
| `PUT /admin/catalog/featured` | **2026-09-19.** Body: `{ productIds: string[] }` — the **complete** featured list, in order. Max 100 ids (`MAX_FEATURED`; a longer list is a `400`, never truncated), each a non-empty string; duplicates collapse to their first position; an empty list means "feature nothing". **A full replacement in one transaction:** array index + 1 becomes `featuredRank`, and anything featured and not listed becomes `featured = false, featuredRank = null`. An id that matches no listing is a `400` naming up to 10 of them ("…and N more"), checked inside the transaction before anything is written. **Merchandising, not moderation:** it writes `featured` and `featuredRank` only and never touches `moderationStatus`, `moderationNote` or `moderatedAt` — featuring a flagged listing must not erase why it was flagged (M22). Featuring does not require the listing to be live; a buyer only sees it once it also passes `PUBLICLY_LISTED`. Audited as `catalog.featured_set` (`targetType: Product`, `metadata: { before, after }` — the two id lists). Returns the fresh list, same shape as the `GET`. Scope `catalog`. |
| `GET /admin/catalog/placements` | **2026-12-13.** Paid featured placements, newest first (latest 200): `{ items: { id, productId, productName, vendorId, vendorName, startsAt, endsAt, amount, reference, note, createdAt, status: "running"\|"ended"\|"removed" }[], totalAmount }`. `removed` = an admin took the listing out of the featured set before the period ended. **Admin-only — no seller endpoint exposes placements or `featuredUntil`.** Scope `catalog`. |
| `POST /admin/catalog/placements` | **2026-12-13.** Body: `{ productId, days (1–90), amount (₹, ≥ 0, 2 dp), reference?, note? }`. Records a sale paid off the site and features the listing (`featured = true`, rank left as is) with `featuredUntil = now + days` — the later of that and a running end; a listing already featured with **no** end keeps none. `400` for a listing that is not `active`, `404` for an unknown id. `FeaturedPlacementsService` unfeatures a listing every 5 minutes once `featuredUntil` passes; every unfeature (`PUT …/featured`, `moderate unfeature`) clears `featuredUntil`. `GET …/featured` rows carry `featuredUntil`. Audited as `catalog.placement_sold`. Scope `catalog`. |
| `GET /seller/invites` | **2026-12-13, "Bring a maker".** Role `seller`. `{ code, link, rewardDays, liveListingsForReward, communityMakerAt, communityMaker, friends: { name, joinedAt, liveListings, rewarded }[] }` — `link` is `/sell?invite=<User.referralCode>`. No cash anywhere: a friend whose shop reaches 5 live listings earns **both** shops 7 free featured days (`FeaturedPlacement`, `amount 0`, `createdById: "system"`, hourly `MakerInvitesService.sweep`); 3 such friends set `VendorProfile.communityMakerSince` ("Community maker" achievement). |
| `GET /admin/catalog/queue` | **M28.** Everything awaiting review across **all three** catalogue tables — `Product`, `Snack`, `MealPlan` — oldest submission first, with `{ kind, id, name, makerName, submittedAt, imageSrc?, editHref? }` per item plus `total` and `counts` per kind. Deliberately unpaginated and capped at 200: it is the actionable backlog, not an archive, and paginating a union of three differently-sorted tables buys correctness problems to solve a problem that does not exist yet. `total` is counted separately so a truncated response still reports the real depth. |
| `PATCH /admin/catalog/snacks/:id/moderate` | **M28.** Same body and same rules as the product route above, including the required `reason` on a refusal, stored on `Snack.moderationNote` and sent to the HomeKrafter verbatim. `feature`/`unfeature` 400 — a snack has no merchandising flag. Audited (`snack.<action>`). **Why this did not exist:** M22 applied the review gate to `Product`, `Snack` and `MealPlan` but built the admin half for `Product` alone, so a snack created after M22 sat `pending` forever with no endpoint able to approve it and no screen listing it. |
| `PATCH /admin/catalog/meal-plans/:id/moderate` | **M28.** As above, for `MealPlan`. Audited (`mealPlan.<action>`). |
| `PUT /admin/catalog/meal-plans/:id/menus/:date` | **M37.** The emergency door past the menu lock — same write as the seller route with `enforceLock` off. Audited (`meal_plan.menu_override`, before/after lines in metadata) and it **still notifies** the subscribers scheduled for the date: the lock exists to stop silent changes, not to stop people being told. |
| `GET /admin/catalog/reviews` | One page (`?page&pageSize`, default 50, max 100 — M37) of reviews, any target, newest first, each annotated with `targetName` (product/vendor/service name). Returns `{ items, page, pageSize, total, summary: { flagged, hidden } }`. **2026-12-04:** `status` (`flagged\|hidden`), `rating` (1–5) and `q` (reviewer name, title or body) filter in SQL — the screen used to filter the loaded page of 50, so a flagged review on page 3 was invisible under "Flagged". `summary` counts the whole table, never the filter or the page. |
| `PATCH /admin/catalog/reviews/:id/moderate` | Body: `{ hidden: boolean }`. Same `Review.hidden` flag `ReviewsService.list` already filters on. Doesn't clear `flagged` on unhide (an audit trail of why it was hidden). Audited (`review.hide`/`review.unhide`). |

### Orders oversight (`server/src/admin/orders.controller.ts`)

Unifies marketplace `Order`s, `LaundryBooking`s and `SnackOrder`s into
one list/detail surface, unscoped — `id` is `${type}:${the underlying
record's id}`.

| Endpoint | Notes |
|---|---|
| `GET /admin/orders` | One page of every order/booking/snack-order, newest first: `{ items, page, pageSize, total }`. Query: `type` (`marketplace\|laundry\|snack`), `live` (still owed a delivery), **2026-12-04:** `status` (one marketplace `OrderStatus`, in the list's spelling — `pending-payment` — or Prisma's; wins over `live`, and leaves snack and laundry rows out, since they have their own status words), `q` (matches reference, customer name or HomeKrafter name, case-insensitive), `page` (capped at 40), `pageSize` (default 25, max 100). **M23: this used to return all three tables in full, and the screen searched them in the browser** — which stops working the moment the response is a page, so `q` is now the server's job. **2026-09-19: an abandoned marketplace order (`Order.abandonedAt` — the buyer took it back into their basket before paying) is left out of the list, its `total` and the `orders` CSV export**, so the admin screens agree with the dashboard, the kitchen's queue and the buyer's own list about how many orders there are. **A `q` search is the exception**: support looking for the reference a buyer quoted must find it (it is the only record that can trace a late payment), and the row carries `abandoned: true`. |
| `GET /admin/orders/:type/:id` | Full record (line items included) — `400` for an invalid `:type`. |
| `GET /admin/orders/:type/:id/summary` | **M26.** The one unified *list row* for this order — the detail screen's header, which needs the customer and HomeKrafter names that the source table does not carry. Built by the same per-type row builders `GET /admin/orders` uses, so a summary can never disagree with the row it was reached from. `404` for an unknown id, `400` for an invalid `:type`. Exists because the client used to resolve this by fetching page 1 of the list and searching it in the browser: any order with 25 newer siblings rendered "Order not found." on a screen that also holds the refund control. **M27** adds `statusOptions: string[]` — the statuses this kind may be overridden to, server-derived, so the client keeps no copy of the status tables. Named `statusOptions` and not `allowedStatuses` on purpose: the maps carry no transition rules, so "allowed" would be a claim the server does not check. **2026-09-19:** a marketplace row adds `abandoned: true` (present only when true) for an order taken back into the basket, and `statusOptions` is `[]` for it. Resolving **by id** never applies the list's abandoned exclusion, so the detail screen still opens it. |
| `POST /admin/orders/:type/:id/refund` | `marketplace` delegates straight to `OrdersService.refundOrder` (idempotent via `refundStatus`). `laundry` credits the booking owner's wallet via `WalletService`'s ledger primitives directly (`category: "refund"`, `refType: "laundryBooking"`) — idempotent-by-content (a prior refund `WalletTransaction` for this exact booking short-circuits to a no-op), since `LaundryBooking` has no `refundStatus` field to flip. `snack` is `400` — a `SnackOrder` has no `userId`/wallet to credit (WhatsApp-origin, no registered account). Supports `Idempotency-Key`. Audited (`order.refund`). |
| `PATCH /admin/orders/:type/:id/status` | Body: `{ status }` (frontend-hyphenated form, e.g. `"out-for-delivery"`). A manual override distinct from a seller's one-step-at-a-time `advance` — jumps straight to any valid status for the type. `400` for a status not valid for that type. **`409` for an abandoned order (2026-09-19)** — moving it to a live status would leave `abandonedAt` on a `placed` order that every list and dashboard then leaves out, that stock is not re-decremented for, and that a later `delivered` would still pay out; there is no status to correct on an order that never happened (a payment that landed afterwards is already in the buyer's wallet). Audited (`order.status_override`). |
| `PATCH /admin/orders/marketplace/:id/pickup-spot` | Scope `orders`. Where to collect an ISB campus order, in the operator's own words (`{ message }`, 3–300 chars, trimmed before the length check). Writes `Order.pickupSpot`, audits `order.set_pickup_spot` with before/after, and **notifies the buyer — email included** (the ordinary `order` category, where email is on by default), because checkout promised exactly that message instead of asking them where on campus. **Campus orders only** — a standard order has a street address and nothing to collect from, so it is refused with that sentence rather than storing a spot nobody is sent. Re-sending replaces the spot and notifies again: a gate closes, a rider is rerouted, and a silent correction is worse than a second message. Returns the updated order. |

### Wallet oversight (`server/src/admin/wallet.controller.ts`)

| Endpoint | Notes |
|---|---|
| `GET /admin/wallet` | Platform-wide totals plus one page of per-user balances: `{ totalLiability, walletCount, totalLifetimeSaved, balances, page, pageSize, total }`. Query: `page`, `pageSize` (default 25, max 100), **2026-12-04:** `q` (account holder's name, email or phone — narrows `balances` and `total`). **The three totals are aggregates over every wallet and are never narrowed by the page or the search** — a liability figure that only totalled the rows on screen would quietly mean something else. `{ totalLiability, walletCount, totalLifetimeSaved, balances: [{userId,userName,walletId,balance,pendingCashback,lifetimeSaved,transactionCount}] }` — every wallet, balance descending. `totalLifetimeSaved`, `pendingCashback` and `lifetimeSaved` are **legacy since 2026-09-19** (order cashback was removed): a frozen running total of cashback already credited, and a column nothing has ever written. They still return for installed native builds. |
| `GET /admin/wallet/:userId` | The wallet plus one cursor page of its ledger: `{ wallet, transactions, nextCursor }`. Query: `limit` (default 50, max 100), `cursor`. Cursor rather than offset — a ledger grows at the end being read from. `{ wallet, transactions }` for one user. |
| `POST /admin/wallet/:userId/adjust` | Body: `{ direction: "credit"\|"debit", amount, reason }`. Forwards straight into `WalletService.adjust` (the same method `POST /wallet/adjust` already exposes) with `userId` from the route, not the body. Response: `{ wallet, balanceAfter, transactionId }` — **`transactionId` added in M9**, closing the M8.4b-flagged shape gap (`client/lib/api/admin.ts` no longer synthesizes a fake id). Supports `Idempotency-Key`. Audited (`wallet.adjust`). **M9**: also fires a `"wallet"`-category notification to the affected user via `NotificationsDeliveryService` (see "Notification delivery (M9)" above). |
| `POST /admin/wallet/:userId/refund` | Body: `{ amount, title, refType?, refId? }`. A standalone refund credit not necessarily tied to an `Order`. **Never use it to refund an order** — it sets no `refundStatus`, so nothing stops the same order being refunded again, and callers routinely omitted `Idempotency-Key`; `/admin/orders/[type]/[id]` did exactly this until M26 and would credit three times for three clicks. `POST /admin/orders/marketplace/:id/refund` is the order path: it reads the amount off the order, flips `refundStatus`, and refuses an unpaid one. Goes through `WalletService.postLedgerEntryTx` inside an idempotency-wrapped transaction — never a raw balance write. Response also includes `transactionId` (M9). Supports `Idempotency-Key`. Audited (`wallet.refund`). **M9**: also fires a `"wallet"`-category notification, same as `adjust` above. |

### Collections & CMS (`server/src/admin/collections.controller.ts`)

`Collection` CRUD — title/description/occasion + ordered product
membership (`CollectionProduct.sortOrder`, delete+recreate on every
save — reordering is just re-submitting `productIds` in the new order).

| Endpoint | Notes |
|---|---|
| `GET /admin/collections` | Every collection. |
| `GET /admin/collections/:id` | Single collection detail. |
| `POST /admin/collections` | Body: `{ title, description?, occasionId?, productIds }`. `404` if any `productId`/`occasionId` doesn't exist. Server-generates `slug`. Audited (`collection.create`). |
| `GET /admin/collections/occasions` | **M16.** Every `Occasion`. **Declared above `:id`** — the reverse would resolve it to a collection whose id is literally "occasions". |
| `POST /admin/collections/occasions` | **M43.** Body: `{ name, celebratedOn?, tagline?, imageSrc? }`. **The only route in the product that creates an `Occasion` directly** (M50 added a second admin path — approving a HomeKrafter's suggestion — which is also under `/api/v1/admin` and is the same rule), **and the only one there may be** — it sits under `/api/v1/admin`, where `RolesGuard` is fail-closed, and there is deliberately no `/seller/*` equivalent: a HomeKrafter tags a listing with an occasion, they do not mint one. A same-name occasion (case-insensitively) is **409**, not silently de-duplicated — handing back the existing row would make the admin believe the date and tagline they typed had been saved onto it. `slug` and `initial` are derived; an absent `celebratedOn` stores evergreen. Audited (`occasion.create`). Pinned by `server/test/unit/occasion-admin-only.spec.ts`. |
| `PATCH /admin/collections/occasions/:id` | **M16.** Body: `{ celebratedOn?, clearCelebratedOn?, tagline?, imageSrc? }`. `clearCelebratedOn: true` returns an occasion to evergreen — an omitted optional field means "leave it alone" everywhere else here, so a passed occasion needs an explicit way back rather than a sentinel date. Audited (`occasion.update`) with the previous date. |
| `PATCH /admin/collections/:id` | Same body shape — full replace, not a partial patch (mirrors `client/lib/api/admin.ts#upsertCollection`). Audited (`collection.update`). |
| `DELETE /admin/collections/:id` | `204`. Audited (`collection.delete`). |

### Taxonomy suggestions (M50) — `server/src/admin/taxonomy.controller.ts`

`@RequireAdminScope('catalog')`. Approving is what mints the real
`Category`/`Occasion` row — see the seller-side section above for why the
ask and the create are separate.

| Endpoint | Notes |
|---|---|
| `GET /admin/taxonomy-suggestions?status=` | `{ items, pendingCount }`. Ordered pending-first and **oldest-pending first inside it**: there is a HomeKrafter waiting behind every one, and newest-first is the order where the first ask waits longest. An unrecognised `status` reads as no filter (shows more, not fewer). `pendingCount` is the whole queue, deliberately not narrowed by the filter. |
| `POST /admin/taxonomy-suggestions/:id/approve` | Body: `{ name?, celebratedOn?, tagline? }`. `name` renames it on the way in — that is the point of a human step: the person who can see the whole list turns "achaar" into "Pickles & Preserves" rather than refusing somebody who used their own words. A category lands on the `group` the asker's own form recorded; an occasion takes an **absolute** `celebratedOn` or none (never a recurrence rule — CLAUDE.md, M16). The duplicate check re-runs **against the final name**, and a clash is a **409** naming the existing row rather than a silent de-duplication. `400` if it was already decided. Audited (`taxonomy.suggestion.approve`). Notifies the asker. |
| `POST /admin/taxonomy-suggestions/:id/reject` | Body: `{ reason }`, `@MinLength(10)`. The reason reaches the HomeKrafter **verbatim** on every channel their `account` preferences allow (the M22 rule) — it is the only thing telling them whether to pick an existing shelf or ask again differently. `400` if already decided. Audited (`taxonomy.suggestion.reject`). |



### Support / disputes (M15) — `server/src/admin/support.controller.ts`

`SupportTicket`/`SupportMessage` and the customer-facing
`/support/tickets` endpoints shipped in M7b/M8.3a, and
`SupportService.addMessage` carried a comment reserving `sender: "agent"`
for "the M11 support-queue surface, not built yet". It was never built:
tickets were written and **nothing on the platform could read them**.
Until M15 that was also the *only* remedy a buyer had, since there was no
cancel or return path either.

| Endpoint | Notes |
|---|---|
| `GET /admin/support/tickets` | One page of the queue: `{ items, page, pageSize, total, summary: { open, inProgress, awaitingReply } }`, newest activity first. Query: `status` (`open\|in-progress\|resolved\|closed`), **2026-12-04:** `q` (subject, order reference, or the customer's name, email or phone), `page`, `pageSize` (default 25, max 100). **`summary` counts the whole queue, never the filter, the search or the page** — derived from the loaded rows it reported nobody waiting the moment an admin clicked "Resolved". Each item adds the customer's name/email/phone, `lastMessageAt`, and `awaitingReply` (the newest message came from the customer). **R4:** each item also carries `category` — `null` except on a rider's ticket, so a present one is the marker that the ticket is a rider's. There is **no category filter**, and a rider ticket filed with no category is not distinguishable as a rider's (the admin ticket carries no author role). |
| `GET /admin/support/tickets/:id` | One ticket with its full thread. |
| `POST /admin/support/tickets/:id/messages` | Body: `{ body }`. Posts as `sender: "agent"` and moves an `open` ticket to `in-progress` in the same write — a ticket someone has answered is not still untouched, and making an agent set that by hand guarantees the queue lies. Audited (`support.reply`), notifies the customer. |
| `PATCH /admin/support/tickets/:id/status` | Body: `{ status }` (hyphenated frontend form). Audited (`support.status`). Resolving notifies the customer — "we consider this done" is a claim they may want to argue with. |

**`awaitingReply` is the number that matters** on this queue, not the
status counts: status labels drift, "the customer wrote last" doesn't. It
excludes `resolved`/`closed`, which is only safe because **a customer
writing back on a resolved ticket reopens it** (`SupportService.addMessage`,
M15) — otherwise "that didn't actually fix it" would land in a bucket the
queue treats as done.

### Payouts (M15) — `server/src/admin/payouts.controller.ts`

The other end of `POST /seller/payouts/request`. Between M8.3b and M15 a
HomeKrafter could request a payout and **nothing on the platform could
act on it** — no endpoint, no screen, no transition out of `pending`.
Earnings accrued from delivered orders and had no way to leave.

| Endpoint | Notes |
|---|---|
| `GET /admin/payouts` | One page: `{ items, page, pageSize, total, summary: { pendingCount, pendingTotal, paidTotal } }`. Query: `status`, **2026-12-04:** `q` (the HomeKrafter's display name, storefront name, email or phone, or the payout's bank `reference`), `page`, `pageSize` (default 25, max 100). **`summary` counts every payout, never the page, the filter or the search** — reduced over the loaded rows it reported nothing pending the moment an admin clicked "Paid". Optional `?status=pending\|paid\|rejected`. Returns `{ items, summary: { pendingCount, pendingTotal, paidTotal } }`. Pending sorts first regardless of the filter — this screen is a queue. Each item carries the HomeKrafter's display name, storefront name and contact — and (M37) the row's own `grossAmount`/`commissionAmount`/`commissionPct` when set, absent on pre-M37 rows whose `amount` was always gross. |
| `GET /admin/payouts/:id` | One payout. |
| `POST /admin/payouts/:id/pay` | Body: `{ reference?, note? }`. Sets `paid` + `paidAt` + `decidedById`/`decidedAt`. Audited (`payout.paid`) and notified to the HomeKrafter. Applied as a conditional update with `status: 'pending'` in the WHERE clause (M21), so of two admins deciding the same payout at once exactly one wins and the other gets a `409` naming the outcome that won — the loser must never overwrite `reference`, which is the only link to a transfer that happened outside this system. |
| `POST /admin/payouts/:id/reject` | Body: `{ note }` (5–500 chars, **required**). Sets `rejected`. Audited (`payout.rejected`) and notified. Same conditional update and same `409` as `/pay` — a rejection must not be able to overwrite a settlement that raced it. |

**Marking paid records a settlement; it does not perform one.** There is
no payout-provider integration (bank transfer / Razorpay Payouts). An
admin transfers out of band and stores the bank/UPI `reference`, which is
the only link between this row and a real transfer — and what a
HomeKrafter quotes when the money hasn't arrived. Implying a transfer the
system never made would be worse than the honest ledger.

**Both decisions are one-way** (`409` on a second call). Re-deciding a
settled payout would let an admin rewrite a row asserting that real money
moved; the fix for a mistake is a new payout, which leaves both facts on
record.

`PayoutStatus` gains `rejected`. Refusal needs to be expressible — wrong
bank details, an account under review — without deleting the request and
losing the record that it was made. The reason is shown to the
HomeKrafter on `/seller/payouts`: a refusal with no explanation is worse
than one that never happened.

### Audit log (`server/src/admin/audit.controller.ts`)

`AdminAuditLog` — one row per admin **mutation** across every controller
above (never a read), written *after* the mutation succeeds so a
rejected/rolled-back action never leaves a misleading row. Not FK-bound
to its target (`targetType`/`targetId` is a loose pointer, since one log
table spans many unrelated target tables) — a dangling reference should
never block writing the log itself.

| Endpoint | Notes |
|---|---|
| `GET /admin/audit` | `?targetType=&actorId=&page=&pageSize=` all optional. `{ items: [{id,actorId,actorName,actorEmail,action,targetType,targetId,metadata,createdAt}], page, pageSize, total, targetTypes }`, newest first. **M27** adds `targetTypes` — the distinct entity kinds actually present, unfiltered, so the UI filter's options come from the data instead of a hand-typed list of Prisma model names that goes stale the first time a new kind is logged. Read by `/admin/audit`, which shipped in M27; note the filters there are exactly these two plus pagination — action and date filters were **not** faked client-side over one page, which would lie on the one screen whose job is completeness. |

### Gift taxonomy + attributes (G1, `server/src/admin/`)

All on `AdminCollectionsController` — `@Roles('admin')` plus
`@RequireAdminScope('catalog')`, so they sit behind the fail-closed
`/api/v1/admin` path rule like every other admin route. Every one is
audited.

| Route | Notes |
|---|---|
| `PATCH /admin/collections/categories/:id` | **G1 adds `icon`, `description`, `synonyms`** to the existing rename/re-parent/re-order body. The slug is still never re-derived — it is in every shared and indexed URL (M58). **2026-11-29 adds `scheduledDelivery: boolean`** — the shelf (and every child under it) asks the buyer for a delivery date and time slot at checkout; `GET /categories` carries it. |
| `PATCH /admin/collections/categories/:id/archived` | `{ archived: boolean }`. Retires a shelf **without deleting it**: it leaves the pickers and the browse page while every link, breadcrumb and order pointing at it keeps resolving. This is how M58's recipient shelves stop being categories once recipient is a facet. Refuses while the shelf still has live children, naming how many. Reversible. |
| `POST /admin/collections/categories/:id/merge` | `{ intoId }`. Folds one shelf into another — production holds both "Home Décor" and "Home Decor" (§3.1). Moves every `ProductCategory` link across **skipping duplicates** (the pair is unique), re-points any listing whose *primary* category was the source, then archives the source with `mergedIntoId` so its old URL resolves and redirects. Refuses across `group` (merging would file food under gifts) and while the source has children. **Nothing is re-queued**: an admin tidying our own duplicate must not take a live catalogue off sale (M44). |
| `GET /admin/collections/attributes` | Every question with its options and the shelves that ask it. |
| `POST /admin/collections/attributes` | `{ key, label, kind, helpText?, unit?, filterable?, trustSensitive?, material? }`. `key` is normalised to `lower_snake` and is **never editable afterwards** — it is what a stored answer and a shared filter URL both point at, the same contract as a category slug. A duplicate key is a **409 naming the existing question**, never a silent hand-back (M43). |
| `PATCH /admin/collections/attributes/:id` | Label, help text, unit and the three flags. `key` is deliberately absent from the DTO. |
| `POST /admin/collections/attributes/:id/options` | `{ value, label, hex?, synonyms? }`. `value` is stable, `label` renameable. A clash on either — the label compared **case- and accent-folded** (`fold-name.ts`) — is a 409 naming the existing option. |
| `PATCH /admin/collections/categories/:id/questions` | `{ attributeId, requirement }` asks a question on a shelf; `requirement: null` stops asking it. A child inherits its parent's questions, so linking a department reaches every subcategory under it. **Unlinking leaves the listings' existing answers in place** — a shelf that stops asking has not made the answers wrong, and re-linking gets them back. |

The point of these is that **adding a question to a shelf needs no deploy**.
Until G1, "what the form asks" was a hardcoded slug map in the client
(`listing-families.ts`) that had already drifted from the database: five
live craft shelves appeared in no question set at all, so thirty bangle
listings were asked the generic one, and the server — which knew nothing of
families — could not refuse a wrong answer.

## Health

| Endpoint | Auth | Returns |
|---|---|---|
| `GET /health` | public, unprefixed | `{ status: "ok", timestamp }` — liveness only |
| `GET /health/db` | public, unprefixed | `{ status: "ok", database: "connected" }` — pings Postgres via Prisma |

## Products & catalog — `lib/api/products.ts`, `lib/api/catalog.ts`

**Real as of M8.1** — see "Commerce (M8.1)" above for the actual request/
response shape (filters, sort, pagination). This table is kept as the
`lib/api` function → endpoint mapping for M8.4's swap; note `category`/
`occasion` filter by **slug**, not id (`?category=pickles`, not
`?category=ct1`) — the "Future endpoint" column below predates that
decision and is superseded by the table above.

| Function | Returns | Real endpoint |
|---|---|---|
| `getProducts()` | `Product[]` | `GET /api/v1/products` |
| `getProduct(slug)` | `Product \| undefined` | `GET /api/v1/products/:slug` |
| `getFeatured()` | `Product[]` | `GET /api/v1/products`, filtered client-side on `featured`. **No page calls it today**: `featured` means "leads the default browse, in `featuredRank` order", and the buyer surfaces read it through `client/lib/featured-order.ts` — see the `GET /products` sort note and `PUT /admin/catalog/featured`. |
| `getProductsByCategory(categoryId)` | `Product[]` | `GET /api/v1/products?category=:slug` |
| `getProductsByOccasion(occasionId)` | `Product[]` | `GET /api/v1/products?occasion=:slug` |
| `getProductsByVendor(vendorId)` | `Product[]` | `GET /api/v1/vendors/:slug/products` |
| `getCategories()` | `Category[]` | `GET /api/v1/categories` |
| `getCategory(slug)` | `Category \| undefined` | `GET /api/v1/categories/:slug` |
| `getOccasions()` | `Occasion[]` | `GET /api/v1/occasions` |
| `getOccasion(slug)` | `Occasion \| undefined` | `GET /api/v1/occasions/:slug` |
| `getCollections()` | `Collection[]` | `GET /api/v1/collections` |
| `getCollection(slug)` | `Collection \| undefined` | `GET /api/v1/collections/:slug` |

## Vendors — `lib/api/vendors.ts`

**Real as of M8.1** — see "Commerce (M8.1)" above.

| Function | Returns | Real endpoint |
|---|---|---|
| `getVendors()` | `Vendor[]` | `GET /api/v1/vendors` |
| `getVendor(slug)` | `Vendor \| undefined` | `GET /api/v1/vendors/:slug` |

## Snacks — `lib/api/snacks.ts`

**Real as of M8.3a** (menu reads only) — see "Services (M8.3a)" above.

| Function | Returns | Real endpoint |
|---|---|---|
| `getSnacks()` | `Snack[]` | `GET /api/v1/snacks` |
| `getSnack(slug)` | `Snack \| undefined` | `GET /api/v1/snacks/:slug` |
| `getSnackList()` | `SnackList` | Still mock/no-endpoint — a `SnackList` never becomes a server-side entity, it formats a `wa.me` message client-side (`lib/channel.ts`). |

## Laundry — `lib/api/laundry.ts`

**Real as of M8.3a** — see "Services (M8.3a)" above for the full contract
(server-authoritative pricing, wallet-pay via the M8.2 ledger, subscription
CRUD).

| Function | Returns | Real endpoint |
|---|---|---|
| `getLaundryServices()` | `LaundryService[]` | `GET /api/v1/laundry/services` |
| `getLaundryService(slug)` | `LaundryService \| undefined` | `GET /api/v1/laundry/services/:slug` |
| `getLaundryDays()` | `LaundryDay[]` | `GET /api/v1/laundry/availability/days` |
| `getLaundrySlots()` | `LaundrySlot[]` | `GET /api/v1/laundry/availability/slots` |
| `getLaundryHowItWorks()` | `LaundryHowItWorksStep[]` | static copy — stays client-side content, not an endpoint |
| `getLaundrySubscriptionPlanOptions()` | `LaundrySubscriptionPlanOption[]` | static copy (weekly/biweekly/monthly labels+hints) — stays client-side content, not an endpoint |
| `createBooking(input)` | `LaundryBooking` | `POST /api/v1/laundry/bookings` — server-priced (see "Services (M8.3a)"), starts `status: "scheduled"` |
| `createSubscription(input)` | `LaundrySubscription` | `POST /api/v1/laundry/subscriptions` |

`LaundryBookingClient`'s call sites swap at **M8.4** without changing
shape — the DTO's field names were chosen to match the mock's
`CreateBookingInput`/`CreateSubscriptionInput` as closely as an
owner-scoped, server-priced endpoint allows (see "Services (M8.3a)" for
the one flattening: `slot: {day, slotId}` → `slotDay`/`slotId` on the
subscription DTOs).

## Seller portal — `lib/api/seller.ts`

**Real as of M8.3b** — see "Seller portal (M8.3b)" above for the full
contract. The mock's every function signature took the caller's own
`vendorId`/`sellerId` as an explicit argument (documented there as "M8
must re-derive this from the verified server session instead of trusting
a client-passed id" — now done: none of the real endpoints below accept
one at all, it's always resolved from the JWT).

| Function | Returns | Real endpoint |
|---|---|---|
| `getSeller(sellerId)` / `getSellerVendor(vendorId)` | `Seller \| undefined` / `Vendor \| undefined` | No longer separate lookups — `GET /seller/dashboard` resolves the caller's own seller+vendor server-side; `GET /seller/storefront` returns the vendor directly. |
| `getSellerListings(vendorId)` / `getSellerListing(vendorId, id)` | `Product[]` / `Product \| undefined` | `GET /seller/listings` / `GET /seller/listings/:id` |
| `getListingSchema(categoryId)` | `{ categoryId, questions[] }` | `GET /seller/listings/schema/:categoryId` |
| `createSellerListing(vendorId, input)` | `Product` | `POST /seller/listings` |
| `updateSellerListing(vendorId, id, input)` | `Product \| undefined` | `PATCH /seller/listings/:id` |
| `deleteSellerListing(vendorId, id)` | `void` | `DELETE /seller/listings/:id` |
| `getSellerOrders(vendorId)` / `getSellerOrder(vendorId, id)` | `Order[]` / `Order \| undefined` | `GET /seller/orders` / `GET /seller/orders/:id` |
| `advanceSellerOrderStatus(orderId)` | `Order \| undefined` | `POST /seller/orders/:id/advance` — **shape change**: the mock took a bare `orderId`; the real endpoint is owner-scoped by the caller's JWT, no vendor id needed on the call at all. |
| `getSellerDashboard(seller)` | `SellerDashboardSnapshot` | `GET /seller/dashboard` |
| `getSellerPayouts(sellerId)` / `getSellerEarningsSummary(sellerId)` | `Payout[]` / `SellerEarningsSummary` | Merged into one call: `GET /seller/payouts` → `{ items, summary, pendingBalance }`. |
| `requestSellerPayout(sellerId, amount)` | `Payout` | `POST /seller/payouts/request` — **shape change**: no `amount` param anymore, the real endpoint computes it server-side (never trust a client-submitted payout amount). |
| `getSellerReviews(vendorId)` | `Review[]` | `GET /seller/reviews` |
| `replySellerReview(reviewId, body)` | `Review \| undefined` | `POST /seller/reviews/:id/reply` |
| `updateSellerSpecialties(specialties)` | `SellerSpecialty[] \| undefined` | `PATCH /seller/specialties` — **M33.** What the signed-in HomeKrafter makes, rewritten from `/seller/profile`. |
| `updateSellerStorefront(vendorId, input)` | `Vendor \| undefined` | `PATCH /seller/storefront` — **fixes a flagged mock limitation**: the mock's doc comment noted a storefront edit never reached the server-rendered `/storefront/[vendor]` page because both sides mutated separate in-memory module instances; the real endpoint writes the DB row every render reads from, so this is now a real fix, not just documented as one. |
| `getPartnerBookings(partnerId)` / `getPartnerBooking(partnerId, id)` | `LaundryBooking[]` / `LaundryBooking \| undefined` | `GET /seller/bookings` / `GET /seller/bookings/:id` |
| `advancePartnerBookingStatus(bookingId)` | `LaundryBooking \| undefined` | `POST /seller/bookings/:id/advance` |
| `updatePartnerBookingSlots(bookingId, input)` | `LaundryBooking \| undefined` | Not built in M8.3b (not in the brief's scope) — still mock-only. |
| `getPartnerDashboard(seller)` | `PartnerDashboardSnapshot` | `GET /seller/dashboard` (laundry-type shape) |
| `getSellerMenu(sellerId)` / `getSellerMenuItem(sellerId, id)` | `Snack[]` / `Snack \| undefined` | `GET /seller/menu` / `GET /seller/menu/:id` |
| `createSellerMenuItem(sellerId, input)` | `Snack` | `POST /seller/menu` |
| `updateSellerMenuItem(sellerId, id, input)` | `Snack \| undefined` | `PATCH /seller/menu/:id` |
| `deleteSellerMenuItem(sellerId, id)` | `void` | `DELETE /seller/menu/:id` |
| `getSnackOrders(sellerId)` / `getSnackOrder(sellerId, id)` | `SnackOrder[]` / `SnackOrder \| undefined` | `GET /seller/snack-orders` / `GET /seller/snack-orders/:id` |
| `getAllSnackOrders()` | `SnackOrder[]` | Admin-only, unscoped — stays mock until **M8.3c**. |
| `advanceSnackOrderStatus(orderId)` | `SnackOrder \| undefined` | `POST /seller/snack-orders/:id/advance` |
| `getSnackDashboard(seller)` | `SnackDashboardSnapshot` | `GET /seller/dashboard` (snack-type shape) |

Every `SellerShell`/seller-screen call site in `client/app/seller/**` and
`client/components/seller/**` swaps its `lib/api/seller.ts` import target
at **M8.4** — the function names above are kept 1:1 so call sites mostly
just drop the now-unnecessary `vendorId`/`sellerId` first argument (it
comes from the authenticated session instead).

## Wallet — `lib/api/wallet.ts`

**Real as of M8.2** — see "Wallet & Payments (M8.2)" above for the actual
endpoint contract (auto-top-up, admin adjust, and — deliberately — no bare
top-up/pay/refund endpoint; those route through the Razorpay order+webhook
flow or `POST /orders/:id/pay`/`:id/refund` instead).

| Function | Returns | Real endpoint |
|---|---|---|
| `getWallet()` | `Wallet` | `GET /api/v1/wallet` |
| `getTransactions(cursor?)` | `{ items: WalletTransaction[], nextCursor: string \| null }` | `GET /api/v1/wallet/transactions` |
| `getTopupOptions()` | `number[]` | Still static client-side config (`client/lib/data/wallet.ts`'s `topupOptions`) — just amount-picker tiles for `POST /payments/razorpay/order`'s `amount` field, not itself a money-moving call, so it didn't need a real endpoint. |

`WalletContext`'s `topUp`/`pay`/`refund` client methods swap
at **M8.4** to: `topUp` → `POST /payments/razorpay/order` (`purpose:
"topup"`) + the Razorpay Checkout SDK; `pay` (at marketplace checkout) →
`POST /orders/:id/pay`; `refund` has no direct client
call anymore — it only ever happens server-side (admin
refund) and just shows up in the next `GET /wallet/transactions` poll.
(`earnCashback` was a fourth method until 2026-09-19, when order cashback
was removed and it went with it.)

## Site chrome & misc — `lib/api/site.ts`

| Function | Returns | Notes |
|---|---|---|
| `getHamperBoxes()` | `HamperBox[]` | `GET /api/v1/hamper/boxes` — **real as of M8.1** (`server/src/catalog/hamper-boxes.controller.ts`) |
| `getMealPromo()` | `MealPromo` | Static promo content; likely stays a config object, not an endpoint |
| `getPrimaryNav()` | `NavLink[]` | Site chrome config, not domain data — may just stay client-side content |
| `getFooterColumns()` | `FooterColumn[]` | Same as above |
| `getBrandBlurb()` | `string` | Same as above |
| `getHomePromoBands()` | `HomePromoBandContent[]` | Site chrome config, admin-editable via `/admin/collections` |
| `getCart()` | `Cart` | `GET /api/v1/cart` — **real as of M8.1**, see "Commerce (M8.1)" above for the actual (richer) response shape |
| `getCartCount()` | `number` | Derived client-side from `getCart()` once real; kept separate today only for the header badge |
| `getCurrentUser()` | `User` | `GET /api/v1/users/me` — **real as of M8.0**, see "Users & addresses" above; swaps at M8.4 |
| `getDefaultAddress()` | `Address` | `GET /api/v1/users/me/addresses` (filter `isDefault`) — **real as of M8.0** |

## Referrals, loyalty, notifications, support, corporate — `lib/api/{referrals,notifications,support,corporate}.ts`

**Real as of M8.3a** — see "Services (M8.3a)" above for the full contract.

| Function | Returns | Real endpoint |
|---|---|---|
| `getReferralCode()` | `string` | `GET /api/v1/referrals/code` |
| `getReferrals()` | `Referral[]` | `GET /api/v1/referrals` |
| `getLoyaltyAccount()` | `LoyaltyAccount` | `GET /api/v1/loyalty` |
| `applyReferralCredit()` | `ApplyReferralCreditResult \| null` | `POST /api/v1/referrals/:id/apply-credit` — **shape change**: the real endpoint targets one referral id (owner-scoped, once-only) rather than auto-picking; the call site needs updating at M8.4 (flagged above). |
| `getNotificationPreferences()` | `NotificationPreference[]` | `GET /api/v1/notifications/preferences` |
| `updateNotificationPreference(category, patch)` | `NotificationPreference` | `PATCH /api/v1/notifications/preferences/:category` |
| `getNotifications()` | `Notification[]` | `GET /api/v1/notifications` |
| `setNotificationRead(id, read)` | `Notification \| undefined` | `PATCH /api/v1/notifications/:id/read` |
| `createSupportTicket(input)` | `SupportTicket` | `POST /api/v1/support/tickets` |
| `getSupportTickets()` | `SupportTicket[]` | `GET /api/v1/support/tickets` |
| `createCorporateInquiry(input)` | `CorporateInquiry` | `POST /api/v1/corporate-inquiries` (`@Public()`) |
| `getCorporateInquiries()` | `CorporateInquiry[]` | Still mock-only — no list endpoint yet (seamed for M11 admin panel). |

## Client integration (M8.4a — `client/lib/api/*` swapped to real calls)

The consumer side of `client/` now points at this API for real
(`NEXT_PUBLIC_API_URL`, `client/.env.local`) — `NEXT_PUBLIC_USE_MOCK=true`
still falls back to the pre-M8.4a mock layer for frontend-only work.
Seller/admin (`lib/api/seller.ts`, `lib/api/admin.ts`) were mock through
M8.4a — **now real as of M8.4b**, see the next section. Notes for anyone
touching either side of this integration:

- **Token storage**: this API never sets a cookie (confirmed —
  `AuthController` always returns `{accessToken, refreshToken, ...}` in
  the JSON body). The client persists both tokens + the `PublicUser`
  snapshot to `localStorage` and mirrors the access token into a plain
  (non-httpOnly) `hk_access` cookie purely so a Next.js Server Component
  can attach a token during SSR — same not-a-security-boundary caveat
  the pre-existing `hk_role` cookie already carries. Every genuinely
  owner-scoped read (cart, wallet, wishlist, orders, addresses,
  referrals, notifications, support) is fetched from a Client Component
  on mount instead, specifically to always use the live, refreshable
  token rather than a possibly-stale SSR cookie snapshot.
- **Known server bug (found live during M8.4a, not fixed — out of
  scope)**: `POST /auth/refresh` (`server/src/auth/auth.service.ts`)
  hashes the newly-signed JWT itself as `RefreshToken.tokenHash`. Two
  refresh calls for the same user inside the same wall-clock second
  mint byte-identical tokens (same `sub`/`role`/`iat`/`exp` to the
  second) — the second `refreshToken.create()` throws a Prisma
  unique-constraint violation, surfaced as a `500 INTERNAL_ERROR`.
  Reproduced live via two back-to-back `curl` calls. A real fix
  belongs in `auth.service.ts#refresh` (e.g. add sub-second entropy to
  the token, or catch-and-retry the create on a `tokenHash` clash) —
  flagged for whichever milestone next touches `server/src/auth/`. The
  client mitigates by only calling refresh when the stored access token
  is actually stale (`lib/auth/session.ts#isAccessTokenStale`), which
  cuts real-world refresh frequency from "every page navigation" to
  "roughly once per `JWT_ACCESS_TTL`."
- **COD orders never leave `pending-payment`** — every order (including
  `paymentMethod: "cod"`) starts `pending-payment` per the M8.2 seam
  above, but there is still no endpoint that transitions a COD order
  forward (only `"wallet"` has `POST /orders/:id/pay`; `"razorpay"` has
  the webhook). A future milestone needs either a COD-specific
  confirmation endpoint or a driver-side "collected" event — flagged
  here again since M8.4a's real checkout surfaced it in practice, not
  just in theory. (This is also why `POST /orders/:id/return-to-cart`
  refuses a COD order, `400 RETURN_TO_CART_UNSUPPORTED`: it legitimately sits
  at `pending-payment`, and abandoning it would cancel an order meant to be
  delivered.)
- **Cart line resolution**: `client/lib/cart/CartContext.tsx` now reads
  `GET /cart`'s resolved `ServerCartLine` fields (`name`/`unitPrice`/
  `lineTotal`/etc.) directly instead of computing them from a
  separately-fetched product catalog — the "recommended" option this
  doc's response-shape notes called out above.
- **Verified live** (headless browser, seeded Postgres): sign-in (auto +
  demo + email), browse, add-to-cart, cart, checkout with a real
  wallet-paid order (`POST /orders` → `POST /orders/:id/pay`, wallet
  debited — and, at the time, cashback credited; order cashback was
  removed 2026-09-19), laundry booking (atomic wallet debit),
  referral apply-credit (wallet refreshed), unified order history — zero
  console errors across the loop, at 360/768/1180.

## Client integration (M8.4b — `lib/api/seller.ts`/`lib/api/admin.ts` swapped to real calls)

Completes the M8.4 client swap: every seller-portal and admin-panel
`lib/api` function now calls its real M8.3b/M8.3c endpoint (see those
sections above), following the exact same `if (isMockMode()) {...mock...}
return http.<method>(...)` pattern M8.4a established. `signInAsAdmin`
(`client/lib/auth/AuthContext.tsx`) also swapped to a real `POST
/auth/login` against the seeded admin account — admin sign-in, session
restore-on-reload, and sign-out now all go through the exact same real-auth
path consumer/seller sessions already used, no more special-cased local
flip.

- **Signature stability, not endpoint parity**: every seller/admin
  function kept its mock-era `vendorId`/`sellerId` first argument even
  though the real endpoints ignore it (owner-scoped server-side from the
  JWT) — every call site in `app/seller/**`/`app/admin/**`/
  `components/seller/**`/`components/admin/**` needed zero changes.
- **`describeSellerOrderItems` fix**: this pure helper used to resolve
  "which of a mixed-vendor order's lines are mine" via `lib/data`'s mock
  product table — real orders carry Postgres-generated `productId`s that
  never match a mock seed id, so every real-mode order would have shown
  "—" instead of its item list. Fixed with a small per-vendor id cache
  (`myProductIdsCache` in `lib/api/seller.ts`) warmed by
  `getSellerListings`/`getSellerOrders`, falling back to describing every
  line if the cache isn't warm yet on first render.
- **Two functions still have no real backend and stay mock-only** (each
  flagged with a doc comment at its definition, not silently half-working):
  `lib/api/seller.ts#updatePartnerBookingSlots` (not built in M8.3b), and
  `lib/api/admin.ts#updateProductAdmin` (no generic full-record admin edit
  endpoint exists — only the 7 moderate-action toggles;
  `PATCH /seller/listings/:id` is `@Roles('seller')` and owner-scoped, so an
  admin token can't reach it either), and `lib/api/admin.ts#updateHomePromoBand`/
  `getHomePromoBands` (no server table for the home page's promo bands).
  `lib/api/sell.ts#createSellerApplication` (the public `/sell` form) **is
  real as of M9** — `POST /seller-applications` — closing the gap this
  bullet used to flag; see "Seller applications (M9)" above.
- **Wallet mutation shape gap — closed in M9**: `POST /admin/wallet/:userId/refund`
  and `POST /admin/wallet/:userId/adjust` now both respond `{wallet,
  balanceAfter, transactionId}` — the created `WalletTransaction` row's
  real id is returned instead of discarded. `lib/api/admin.ts`'s
  `issueRefund`/`adjustWallet` use `result.transactionId` directly; only
  `createdAt` is still a client-side stand-in (cosmetic — the next
  `getUserWallet` fetch shows the row's exact timestamp).
- **`getAllSnackOrders`** (M11a's admin-only unscoped snack-order read,
  defined in `lib/api/seller.ts`) is superseded by `lib/api/admin.ts`'s own
  real `getAllOrdersUnified` (`GET /admin/orders`, unified server-side) and
  now stays mock-only — only `admin.ts`'s own mock branch still calls it.
- ~~**`GET /admin/audit` has no frontend screen**~~ — **fixed in M27.**
  `/admin/audit` exists, with a nav entry, entity/actor filters served by
  the endpoint itself, and pagination. It had been recording every admin
  mutation since M8 with no way to read one short of a psql prompt, while
  this document listed an audit log among the admin panel's features.
- **Verified live** (headless browser, seeded Postgres, all 3 roles in one
  session): seller sign-in as each demo type (maker/laundry/snack) — real
  `POST /auth/login`, no seller-portal network calls in mock mode when
  `NEXT_PUBLIC_USE_MOCK=true`; maker dashboard/listings CRUD (create +
  storefront-visible)/order-advance (placed→confirmed)/storefront edit
  (bio change visible on the server-rendered `/storefront/[vendor]` page —
  the mock-era cross-module-graph limitation is now actually fixed, not
  just documented as one)/payouts/review-reply; laundry-partner
  dashboard/pickup-advance (scheduled→picked-up); snack-seller
  dashboard/menu/order-advance (received→accepted); the shop⇄sell dual-mode
  switch (role-gated middleware correctly redirects an admin session away
  from `/seller/*`); admin sign-in, approve a seller application (seller
  immediately active in "All sellers", dashboard's "Active makers" count
  incremented), take down a product (instantly gone from public `/shop`,
  restored after "Approve"), issue a refund from both the wallet detail
  screen and an order's detail screen (wallet balance updated, survives a
  hard reload), analytics (real GMV/wallet-flow aggregates reflecting the
  session's own test refunds), audit log (verified via `curl`, see above).
  Zero console errors across the whole loop, at 360/768/1180.

## Not yet stubbed (arrives with their milestone)

Cart mutations, checkout/order placement, hamper creation, wishlist
mutations and reviews are **real as of M8.1**. Wallet ledger writes,
pay-with-wallet-at-checkout and Razorpay payment capture are **real as of
M8.2**. Laundry (services/availability/bookings/subscriptions), snacks
(menu read), referrals/loyalty, notifications (read/preferences), support
tickets and corporate inquiry submission are **real as of M8.3a**. The
seller portal — maker listings/orders/storefront/reviews, laundry-partner
bookings, snack-seller menu/orders, and payouts for all 3 types — is
**real as of M8.3b**; see "Seller portal (M8.3b)" above. Admin-unscoped
views (every seller/order/payout across all sellers, seller-application
approval, account suspend/reactivate) are **real as of M8.3c**. WhatsApp
Cloud API (outbound status sends + the verified inbound webhook), real
per-preference notification delivery (SMS/WhatsApp/email, real OTP SMS
delivery), and the public seller-application create endpoint are **real
as of M9** — see "WhatsApp Cloud API (M9)" / "Notification delivery
(M9)" / "Seller applications (M9)" above. **This closes every module
planned through M9** — remaining seams (support-ticket/corporate-inquiry
admin review queues; real Google/Apple OAuth token verification instead
of the trusted-payload stub) are explicitly out of scope for the planned
milestone list, not gaps in it. Add the real endpoint in the matching
future module, following the pattern above (DTO-validated, owner-scoped
where relevant, server-authoritative pricing/ledger math never trusted
from the client).

## Courier despatch — Shadowfax (M57)

A `Consignment` is **one kitchen's lines of one order going to one
address**: a rider collects from the HomeKrafter's own kitchen and delivers
to the buyer (Shadowfax calls this the *marketplace seller pickup* model).
A two-kitchen order to one address is two parcels and two AWBs — a shape
`OrderShipment` (keyed `orderId + addressId`) cannot hold, which is why
this is its own table.

**The whole module is dormant unless `SHADOWFAX_ENABLED=true`.** With it
off nothing books, no consignment row is created, and the manual
seller-driven pipeline behaves exactly as it did before M57.

### Public

| Method | Path | Notes |
|---|---|---|
| `GET` | `/shipping/serviceability?pincode=` | Does the carrier deliver there. **Advisory only** — a `false` must never gate a catalogue or a checkout (location is never a gate, M12). Throttled 20/min: it proxies to a carrier we pay per call. Existence is checked against our own `pincodes.json` first, because the carrier's staging endpoint answers `serviceable` for `999999`. |
| `POST` | `/shipping/shadowfax/callback` | Shadowfax's PUSH callback. See **Authentication** below. Throttled 600/min. Always `200` for anything accepted, **including an unknown AWB and an unmappable status** — a carrier that receives an error retries forever, and neither is fixed by a retry. `400` for a body that is not a JSON object or is over 64 KB. |

### Buyer

| Method | Path | Notes |
|---|---|---|
| `GET` | `/shipping/orders/:orderId` | This buyer's parcels. A foreign order **404s**, never 403s. Returns status, AWB, live location, and the rider's name and number once one is assigned. Never the pickup address. |

### HomeKrafter

| Method | Path | Notes |
|---|---|---|
| `GET` | `/seller/orders/:id/consignments` | This kitchen's own parcel only — a participant in a multi-kitchen order never sees the other kitchen's (M37). Carries the AWB, which goes on the box. |

### Admin (`@RequireAdminScope('orders')`, every mutation audited)

| Method | Path | Notes |
|---|---|---|
| `GET` | `/admin/shipping/consignments?status=&page=` | The despatch queue. |
| `GET` | `/admin/shipping/consignments/:id` | One parcel plus its last 100 carrier events. |
| `POST` | `/admin/shipping/consignments/:id/book` | Retry a booking whose cause has been fixed. `400` if already booked. |
| `POST` | `/admin/shipping/consignments/:id/cancel` | `{ reason }`, required and stored verbatim. A carrier `queued` outcome (its 304 — the parcel is already moving) deliberately does **not** mark the row cancelled; it is not cancelled until a callback says so. |
| `POST` | `/admin/shipping/reconcile` | Run the reconciliation poll now. |

### Authentication on the callback — read this before changing it

**Shadowfax does not sign callback bodies.** There is no HMAC, unlike the
Razorpay webhook where the signature *is* the authentication. All we get is
an `Authorization` header value we chose ourselves and entered in their
client portal. Consequently:

- it is compared in **constant time** (`timingSafeEqual`);
- an **unset** `SHADOWFAX_CALLBACK_TOKEN` refuses everything rather than
  accepting everything;
- and the endpoint may only ever move a parcel **forward**. A callback
  never cancels, returns or refunds anything — those move money and are an
  admin's decision. This is the single most important rule in the module.

### Auto-updating status: two channels, one path

Both the PUSH callback and the reconciliation poll feed the same
`ShippingService.ingest`, so they cannot disagree; whichever sees an event
first records it and the other loses the unique-insert.

- **Push** is faster but only fires once its URL is registered in
  Shadowfax's **client portal → Webhook tab** — a setting on their side
  that no code here can make. See `docs/DEPLOY.md`.
- **Poll** (`bulk_track`, ≤50 AWBs a call) reads each parcel's whole
  `tracking_details` history, so a parcel that moved
  `picked → ofd → delivered` between two runs records all three events
  rather than jumping to the last. Terminal parcels are never re-polled.
  Off by default; `SHADOWFAX_POLL_SECONDS` turns it on (floored at 60).

An order goes to `shipped` when **every** parcel has left its kitchen and
`delivered` when **every** parcel has arrived — never on the first one.
`delivered` stamps `deliveredAt`, which starts the buyer's seven-day return
window and is the payout basis for every kitchen on the order (M15/M37).

## Categories and subcategories (M58)

`Category.parentId` gives one level of nesting. A **parent is browsable
and matches its children**, so `?category=shop-by-meal` returns everything
filed under Breakfast, Desserts and the rest.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/categories` | Flat list; every row now carries `parentId` (`null` = top level). |
| `GET` | `/admin/collections/categories` | The tree — parents with `children` nested. Scope `catalog`. |
| `POST` | `/admin/collections/categories` | **The only route that creates a `Category`.** `{ name, group?, parentId? }`. `group` is ignored when `parentId` is set — a subcategory follows its parent. `409` naming the existing row on a duplicate (scoped to the same parent); `400` on a two-deep nest. Audited. |
| `PATCH` | `/admin/collections/categories/:id` | Rename, re-parent, re-order. The **slug is never re-derived** — it is in every shared browse URL. `400` if the category has children of its own and is being made a child, or is made its own parent. Audited. |

**G1 (2026-09-16) added to both listing bodies:** `attributes?: [{ key,
value?, values?, text?, number?, boolean? }]` — the shelf's own questions,
validated server-side against `CategoryAttribute` for the category on
**this** listing (`catalog/attribute-values.ts`). A missing `required`
answer or a value that is not one of the shelf's choices is a **400
`LISTING_ATTRIBUTES_INVALID`** carrying `problems: [{ field, message }]`,
one sentence per field, written to be shown on the form. An answer to a
question the shelf does **not** ask is **dropped, not refused** — moving a
listing from Candles to Home Décor must not meet a wall of errors about
burn time, and a client built before an admin edited the question set keeps
working. Editing an answer the shelf marks `material` re-queues a live
listing (M22); a colour swatch does not. Also accepted:
`fulfilment`, `isPersonalisable`, `personalisationPrompt`,
`personalisationMaxChars`, `personalisationFee`, `packedWeightGrams`,
`heatSafePacked` (D10 — the only thing that lets a courier carry an edible
gift), and the compliance fields `netQuantity`, `netQuantityUnit`,
`genericName`, `countryOfOrigin`. Every one is optional and omitting it
leaves the column alone, so a client that knows nothing of them cannot wipe
answers another screen collected.

`GET /seller/listings/schema/:categoryId` returns what that shelf asks —
`{ categoryId, questions: [{ key, label, helpText, kind, unit, requirement,
trustSensitive, material, options[] }] }` — which is **the same set the
server validates against**. `trustSensitive` rides along on purpose: the
form marks those as the maker's own declaration and a later suggestion is
forbidden from prefilling them (§8.2), and a flag the client cannot see is
a rule the client cannot honour.

`POST /seller/listings` and `PATCH /seller/listings/:id` accept
`categoryIds: string[]` — the *extra* shelves. `categoryId` stays the
required primary, and the server folds it into the join, so
`ProductCategory` always holds the complete set. `mapProduct` returns
`categoryIds` with the primary removed, which is what the editor's "also
show it under" box is seeded from.

**Changing the set re-queues the listing for moderation**, compared as
sets so a re-order does not. `POST /seller/taxonomy-suggestions` and the
admin approve body both take `parentCategoryId`.

## Rider fleet — onboarding (R1 — real, `server/src/rider/` + `server/src/admin/riders/`)

Own-fleet delivery for the Chandigarh tricity — see `docs/RIDER-APP.md`
for the full plan. **R1 is onboarding**: a shopper becomes a rider,
fills in the application, uploads KYC documents, and an admin reviews and
approves them. The delivery journey (R2), cash and payouts (R3) and safety,
support and compliance (R4) have a section each below. R1's migration
landed the whole table set at once so the model settled once; R4 added one
small, additive migration of its own, described in its section.

`UserRole.rider` is a new role, alongside `consumer|seller|admin`;
`AdminScope.riders` is a new sub-admin scope (M47). Every existing admin
was backfilled with it, same as every scope M47 added since.

### `POST /rider-enrolment` — the one door in

Not under `/rider/*`, and deliberately carries **no `@Roles(...)`** — see
its controller's own doc comment for why: the brief's shape for this
route is `@Roles('consumer', 'rider')`, but `RolesGuard` throws its own
403 for anyone outside that list before the handler runs, which would
make the seller/admin refusal below unreachable. The route is open to any
authenticated role and `RiderEnrolmentService` decides.

| Case | Result |
|---|---|
| `consumer` | Flips `role` to `rider`, creates the `Rider` row, mints a **fresh token pair** (role is a JWT claim — the old token still says `consumer`). |
| `rider` (already) | Idempotent — a fresh token pair, no second `Rider` row. |
| `seller` / `admin` | `409` — "This number already has a HomeKrafter/admin account — use a different number to ride." |

Response is a plain `AuthResult` — `{ accessToken, refreshToken, user }`
— the same shape `/auth/login`/`/auth/continue` return.

### `/rider/*` (`@Roles('rider')`) — a rider not yet `approved` may use every route below

| Method | Path | Notes |
|---|---|---|
| `GET` | `/rider/me` | Profile, status, document checklist (`documents` + `missingDocuments`, the latter derived from `vehicleType` via `requiredDocumentKinds`), cash summary `{ balance, limit, settlementMode }` (`balance` is the ledger sum — the figure `GET /rider/cash` shows), and, since R4, **`deletionRequestedAt`** and **`exitedAt`**: always present, `null` when unset, because a screen branches on them and a missing key would make it infer. Unmasked: this is the rider's own data. Answers for every status, `deactivated` included. |
| `PUT` | `/rider/me/application` | Partial save, one onboarding screen at a time. `400` on the *first* invalid field with a real sentence (`application-fields.ts`), never a decorator's stock message. `409` once the application is not `applied`\|`rejected`, with a sentence per status. **The form closes at approval and nothing reopens it:** a change of vehicle, bank/UPI or zone after approval has no route (see the R4 known gaps) — a support ticket is the only way today. |
| `POST` | `/rider/me/consents` | `{ agreementVersion?, privacyVersion?, location?, bgv? }` — four independent, timestamped consents; sending a version *is* accepting it. `201`. **Since R4 a version must be the current one** (`GET /rider/legal`): any other string is a `400` with one sentence naming the document ("The Rider Agreement has changed since this screen was loaded, so your acceptance was not recorded. Reopen the rider agreement and accept it again — your app may also be out of date, so update it if the problem continues.") and **nothing** is recorded — the valid half of the same request included. A version the request leaves out is not checked. See **Legal documents** in the R4 section. |
| `POST` | `/rider/me/submit` | `applied\|rejected -> under_review`. `400` when incomplete — see **The missing-items refusal** below. `409` once already submitted/decided. |
| `GET` | `/rider/zones` | Active `DeliveryZone`s only. |
| `PUT` | `/rider/me/device` | R6a. `{ token, platform: "android", appVersion? }` — `token` 20–512 printable characters, no whitespace; `appVersion` ≤ 32. `200 { registered: true }`, exactly that one key, **the token is never echoed**. An upsert by token: a token held by **another** rider moves to the caller (no `409` that would reveal whose it was); a rider holds at most **5** (the sixth evicts the oldest `lastSeenAt`); a repeat refreshes `lastSeenAt` and `appVersion`. `400` with one sentence per field on a bad body, never echoing the token. No `RiderStatus` check — sending is decided by dispatch eligibility. |
| `POST` | `/rider/me/device/unregister` | R6a. `{ token }` → `200 { removed: boolean }`. Removes only a row **the caller** holds; someone else's or an unknown token is `{ removed: false }`. A malformed token is a `400`. A `POST` because some clients drop a `DELETE` body. |
| `POST` | `/rider/documents/:kind` | Multipart, field `file`. `kind` is one of `RiderDocumentKind` minus `police_verification` (never self-uploaded). Re-encoded exactly like a public upload (`sniffImage` + `processImage` — EXIF strip, WebP), written to `RIDER_KYC_DIR` — **never** the public upload store. **The response is `{ kind, status, uploadedAt }` — no URL, ever.** A re-upload replaces the row and resets it to `pending`. |

### The missing-items refusal

The brief's shape for an incomplete `POST /rider/me/submit` was a
structured `{ message, missing: string[] }` 400 body. That is not
achievable under this API's actual, shared error envelope:
`AllExceptionsFilter` normalises **every** thrown error to `{ error: {
code, message } }` and drops any other field on the thrown body — so a
`missing` array would be silently stripped before it ever reached a
client. Both `RiderOnboardingService.submit` and (for the parallel
"approve before every document is approved" case)
`AdminRidersService.approve` instead throw `new
BadRequestException(items: string[])`, which Nest's own `createBody`
turns into `{ message: items, error: 'Bad Request' }` — the filter's
already-supported multi-item shape (the same one class-validator's field
errors use), joined with `'; '` into one sentence and marked
`VALIDATION_ERROR`. `describeMissing` (`src/rider/missing-item-labels.ts`)
turns each raw key (`fullName`, `homeZoneId`, `selfie`, `aadhaar_front`,
…) into a short clause before it's joined. A future milestone that needs
a machine-parseable list back (R5's app, sending a rider to the right
onboarding step) will need its own mechanism — this is not it.

### `/admin/riders/*` (`@Roles('admin')`, `@RequireAdminScope('riders')`)

| Method | Path | Notes |
|---|---|---|
| `GET` | `/admin/riders?status=&zoneId=&deletionRequested=&q=&page=&pageSize=` | `{ items, page, pageSize, total, summary }`, `pageSize` default 20 (max 100). **Default filter `under_review`** — the queue with work in it (the portal-kit rule) — **unless the question is about a person rather than a queue:** with `deletionRequested=true` (riders who asked to close their account, in any status) or a search `q`, an omitted `status` means *every* status, because a deletion request comes from somebody approved long ago and a support call about an approved rider must not answer "no such rider" through a filter nobody chose. `status` is any `RiderStatus` or **`all`**, spelled out (the whole fleet); an explicit `status` always wins, so `deletionRequested=true&status=approved` narrows. `q` is 2–80 characters after trimming (a blank one is none; a one-character one is `400`) and matches the rider's application name or the account's name (case-insensitive), any part of their phone (spaces and hyphens in what was typed are ignored) or the start of their id; `%`, `_` and `\` are literal characters, not wildcards. Oldest first (`submittedAt`, then `id`, so paging is stable); the deletion-request view goes by when they *asked*. **`summary` is `{ applied, under_review, approved, rejected, suspended, deactivated, deletionRequested }`, counted from the rows and never touched by the filters** — `deletionRequested` counts every rider with a request on record, exactly the rows the `deletionRequested=true` view lists, so a tab's badge and its list cannot disagree. Each row carries `deletionRequestedAt`, `exitedAt` and `govRegisteredAt` (always present, `null` when unset). `Cache-Control: no-store`. |
| `GET` | `/admin/riders/:id` | Full detail. `bankAccountNumber` masked to the last 4 digits unless `?reveal=bank`, which is **audited** (`rider.bank_reveal`) even when nothing else changes. Since R4 it also carries `cashBalance` (the ledger sum — what they owe), `pendingDepositsAmount` (what they say they paid and nobody has verified — **not** subtracted from `cashBalance`, since no ledger row exists until a verify), `pendingPayoutsCount`, and the three compliance dates `deletionRequestedAt`, `exitedAt`, `govRegisteredAt` (always present, `null` when unset). **`Cache-Control: no-store`**, on this and the list: they carry a rider's phone and email and, with `?reveal=bank`, the full bank account number, PAN, licence number, date of birth and home address, and an audited reveal is a formality if a shared machine's browser keeps the response on disk. |
| `GET` | `/admin/riders/:id/documents/:kind/file` | The bytes, not a URL — `Content-Type: image/webp`, `Cache-Control: no-store`. Audited `rider.document_view` on every call that returns the bytes. `404` when no such document was uploaded ("That document has not been uploaded."), and `404` — not a `500` — when the row exists but its file is gone from `RIDER_KYC_DIR` (a wiped directory, a restore that missed the private folder): "The photo for that document is missing from storage. Ask the rider to upload it again." Nothing is audited for a read that returned no bytes. |
| `PATCH` | `/admin/riders/:id/documents/:kind` | `{ status: 'approved'\|'rejected', note? }` — `note` required on a rejection (the M22 rule: a refusal needs a reason). A rejection notifies the rider (`account` category) with `note` verbatim. |
| `POST` | `/admin/riders/:id/approve` | `under_review -> approved`, guarded (`updateMany where status = 'under_review'`, `count === 1` or `409`). Refuses (`400`) until every required document (per `vehicleType`) is itself `approved`. |
| `POST` | `/admin/riders/:id/reject` | `{ reason }`, `under_review -> rejected`. Reopens the application form (`rejected` is an editable status). |
| `POST` | `/admin/riders/:id/suspend` | `{ reason }`, `approved -> suspended`. Forces the rider offline. It does **not** reassign a job in flight, withdraw an offer the rider has not answered (they are refused when they try to accept it, and it expires) or revoke their tokens — see "These routes do not re-read `Rider.status`" below and the R4 known gaps. |
| `POST` | `/admin/riders/:id/reinstate` | `suspended -> approved`. |
| `PATCH` | `/admin/riders/:id/cash-limit` | `{ amount }`, 0–20000. Stored on `Rider.cashLimit`; dispatch reads it (a rider over it is offered no COD jobs, prepaid ones still — D9). Audited `rider.cash_limit`; notifies nobody. |

Every mutation above writes an `AdminAuditLog` row (`AdminAuditLogService`,
same as the rest of the admin panel) and, for approve, reject, suspend,
reinstate, a rejected document (`note` verbatim) and — since R4 — a
deactivation and a cash adjustment, notifies the rider through
`NotificationsDeliveryService` (category `account`, so it defaults to
WhatsApp on — this is transactional, not marketing). A cash-limit change
notifies nobody.

**R4 added three routes to this controller family** — `POST
/admin/riders/:id/deactivate`, `POST /admin/riders/:id/gov-registered` and
`GET /admin/riders/export/gig-registry` — documented with the rest of the
compliance actions in the R4 section below.

### `/admin/riders/zones` (`@Roles('admin')`, `@RequireAdminScope('riders')`)

| Method | Path | Notes |
|---|---|---|
| `GET` | `/admin/riders/zones` | Every zone, active or not. Each carries **`cellCount`** (R7). |
| `POST` | `/admin/riders/zones` | `{ name, city, centerLat, centerLng, radiusKm? }` — D5: a circle. `radiusKm` 3–10 (default 6); `centerLat`/`centerLng` bounded 29–32°N / 75–78°E (a tricity sanity check, not a service-area fence). `409` naming the existing zone on a duplicate name. **R7: also writes a starter set of cells** — the res-7 cells whose centre is inside the circle and that no zone holds yet — in the same transaction; the answer's `cellCount` says how many. |
| `PATCH` | `/admin/riders/zones/:id` | Partial update, including `isActive: false` — a zone is **closed**, never deleted (real riders and jobs may already point at it). **Its cells are kept** and stop matching. |
| `GET` | `/admin/riders/zones/grid` | R7. `{ cells: [{ cell, center: {lat,lng}, boundary: {lat,lng}[], zoneId \| null }] }` — the tricity's candidate cells, every held cell and each zone's circle + 3 km, in a stable order. `cell` is an opaque 15-character hex key; `boundary` is the outline (the web never computes a hexagon); `zoneId` is whichever zone holds it, open or closed. ~150 tiles, ~45 KB. |
| `GET` | `/admin/riders/zones/coverage` | R7. `{ cellsDecide, activeZones, cellsHeld, kitchensOutside, kitchensOutsideTotal, unzonedOpenJobs }`. `cellsDecide` is the `RIDER_ZONES_H3` flag; `cellsHeld` counts cells of **open** zones; `kitchensOutside` is ≤ 50 `{ vendorId, name, location }` by name (a kitchen with a listed, available product whose pickup cell no open zone holds — **`location` is the coarse area label, never the pickup address or a coordinate**) and `kitchensOutsideTotal` the real count; `unzonedOpenJobs` counts jobs with no zone that are not delivered, failed, cancelled or returned. |
| `PUT` | `/admin/riders/zones/:id/cells` | R7. `{ cells: string[] }` — a **full replacement** (the array is the whole set; duplicates ignored; order irrelevant), all-or-nothing in one transaction under a row lock. `404` no such zone. `400` (a sentence, no ids echoed) for a cell that is not one of the map's, not res 7, more than 40 km from the zone's centre, or more than 250 cells. **`409` naming the zone(s) that hold a requested cell** — `Some of those cells already belong to "A" and "B". Take them out of those zones first.` — and nothing changes (a race on the unique constraint is the same 409). Audit `rider_zone.cells_set` `{ before, after, added, removed }` — counts only. Declared **before** the `:id` routes. |

### Push to a rider's phone (R6a) — FCM HTTP v1, direct, preferences do not apply

Not an HTTP route: what `RiderPushService` sends to each of a rider's registered devices after a commit. Off
without `FCM_SERVICE_ACCOUNT_FILE` (a logged `[PUSH STUB …]`; the 5-second poll carries on). All three are FCM
`notification` + `data` with `android.priority: HIGH`, `notification.channel_id: "offers"`, every `data` value a
string, and **nothing on the lock screen but a job number, an id or a time** (no address, name, phone, amount or
code — a structural spec fails the build otherwise).

| Type | Title | Body | `data` | `ttl` / tag |
|---|---|---|---|---|
| `offer` | `New delivery offer` | `Open Homekrafted Rider to accept — you have {N} seconds.` (`1 second` at N = 1) | `{ type, offerId, expiresAt }` (ISO-8601 UTC) | seconds left on the offer, at least 1 · tag = offer id |
| `job_assigned` | `A delivery was assigned to you` | `{jobNumber} — open the app for the pickup details.` | `{ type, jobId }` | `600s` · tag = job id |
| `job_cancelled` | `Delivery cancelled` | `{jobNumber} was cancelled. Open the app.` | `{ type, jobId }` | `600s` · tag = job id (a cancel replaces the "assigned" notice) |

Triggers: `DispatchService.offerNext` (after the offer commits); the admin `reassign` (to the new rider); the admin
`cancel` of a job a rider holds (`accepted`/`at_pickup`/`picked_up`/`at_drop` — none for an unheld one). **Not
pushed:** an admin reassigning a job *away* from a rider, and a ringing offer withdrawn by an admin action. A row is
deleted only on an FCM answer that names the token.

### Private KYC storage — not the public upload pipeline

`RIDER_KYC_DIR` (env, default `/var/lib/homekrafted/private/rider-kyc` in
prod, `./.private/rider-kyc` in dev — gitignored) is a directory nginx
never serves. `RiderDocumentsService` writes straight to disk there
(`<riderId>/<kind>-<uuid>.webp`) rather than going through
`UploadsService`/`StorageDriver` — those write under a *public* root by
design. No response anywhere ever returns a `storageKey` or a file path;
the only read is the streamed, audited, scope-gated admin route above.

## Rider fleet — deliveries move (R2 — real, `server/src/rider/` + `server/src/admin/riders/` + `server/src/seller/deliveries.*`)

The delivery journey (`docs/RIDER-APP.md` §2.3): a job is created (by hand,
today), offered to the nearest eligible online rider, accepted or declined,
walked through pickup and drop with photo proofs and a geofence, delivered
against a buyer-read OTP, and the order it belongs to moves with it. Cash
is *recorded* here (a `RiderCashEntry` row on delivery); spending it —
deposits, payouts, the settlement screens — is R3.

**Response envelope note.** A handler that returns `null` (`GET
/rider/offers/current` and `GET /rider/jobs/active` when there is nothing
to show) sends an **empty body**, not the JSON literal `null` — `200`,
`Content-Length: 0`, no `Content-Type`. A client must treat an empty
response the same as it would treat `null`, not attempt to `JSON.parse` it.

### `/rider/duty` + `/rider/location` (`@Roles('rider')`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `POST` | `/rider/duty` | `{ online: boolean, lat?: number, lng?: number }` | `200`. Going online requires an `approved` rider (`409` "Only an approved rider can go online." for any other status) and `lat`/`lng` (`400` "A location fix is needed to go online.") — **not** a clear cash balance (D9: the cash limit only filters which *offers* reach a rider, never whether they can go on duty) — and, since R4, **no open deletion request** (`409` "You have asked us to close your account, so you cannot go online. Cancel that request first if you want to keep riding."). The flip is one guarded update on the row (`status = approved AND deletionRequestedAt IS NULL`), so a suspension or a deletion request that commits between the read and the write is never undone by a rider going online. Going offline is `409` while any job is `accepted\|at_pickup\|picked_up\|at_drop`. Response: `{ isOnline: boolean, onlineSince?: string }`. |
| `POST` | `/rider/location` | `{ pings: Array<{ lat, lng, accuracyM?, speedMps?, recordedAt: ISOString, jobId? }> }` (1–50) | `200`, `{ accepted: number, total: number }` — `accepted` may be less than `pings.length`; it is never an error over content. **Since R4, location is kept only for a rider who is `approved`, online and has no open deletion request** (the privacy notice's promise: only while online or on a delivery, and it stops when they go offline). A batch from anybody else — suspended, never approved, offline, or asking to close their account — is **dropped whole, stores nothing (`Rider.lastLat/lastLng` included) and is answered `accepted: 0`** with a `200`, not refused: the app deletes a batch the server has answered and keeps retrying one it was refused, so a refusal would fill the phone's queue with pings nobody may keep. For everybody else, a ping older than 10 minutes (relative to the request) or with `accuracyM > 100` is dropped before it reaches `RiderLocationPing`, and `Rider.lastLat/lastLng` only ever moves forward (a delayed batch never regresses it). **A ping's `jobId` is kept only for the caller's own job:** an unknown id, or another rider's, is stored as no job — never refused, never a `500` (a stray id used to fail the foreign key and take the batch's real pings with it, and let a rider stamp positions onto another rider's job trail). Pings are deleted after 30 days (see **Retention** in the R4 section). |

### `/rider/offers/*` (`@Roles('rider')`) — D6's one-offer-at-a-time loop

| Method | Path | Notes |
|---|---|---|
| `GET` | `/rider/offers/current` | The one live offer for this rider, or an empty body. |
| `POST` | `/rider/offers/:id/accept` | `200` with the full active-job shape (below) on success. `404` if the offer isn't this rider's; `409` if it is no longer `offered` (expired, already accepted/declined by a genuine race — see below) or the job moved under it. **R4:** `409` for a rider who is not `approved` ("Only an approved rider can accept deliveries.") or has an open deletion request ("You have asked us to close your account, so you cannot accept deliveries. Cancel that request first if you want to keep riding."), checked *before* the offer is looked up — such a rider gets the `409` even for an offer id that is not theirs. An offer the dispatcher wrote a moment after a suspension, a deactivation or a deletion request therefore cannot be taken, and runs out (`rider.offerTimeoutSec`) back to the queue. |
| `POST` | `/rider/offers/:id/decline` | `200`, `{ declined: true }`. Job returns to `unassigned`; the next dispatch tick never re-offers it to this rider (`alreadyOffered`). |

`GET /rider/offers/current` response shape:

```json
{
  "id": "…", "jobId": "…", "status": "offered", "expiresAt": "2026-09-15T…Z",
  "pickupArea": "Chandigarh Central", "distanceToPickupKm": 0.4,
  "dropArea": "Sector 35", "routeDistanceKm": 1.7,
  "codAmount": 500, "pay": 2500
}
```

`distanceToPickupKm` is `undefined` when the rider has no location fix yet
(never a guess). `pickupArea`/`dropArea` are the zone name / `Vendor
.location` / `Address.area`-or-`city` — never a street line. `pay` here is
the estimate computed at job creation (distance only, wait unknown); it
is refined at `picked-up`.

**Two concurrent `accept` calls on the same offer: exactly one wins.**
The offer and the job transition inside one Prisma interactive
transaction — a guarded `updateMany` on the offer, then a guarded
`updateMany` on the job; if the job-side guard fails the whole
transaction (including the offer's own write) rolls back, so the two
rows can never disagree about which won.

### `/rider/jobs/*` (`@Roles('rider')`) — §2.3, one guarded transition per step

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/rider/jobs/active` | — | The job this rider currently holds (`accepted\|at_pickup\|picked_up\|at_drop`), or an empty body. Full active-job shape (below). |
| `GET` | `/rider/jobs?page&pageSize` | — | `{ items: [...], page, pageSize, total }`. History shape (below) — **area labels only, no address, no phone, no OTP.** |
| `POST` | `/rider/jobs/:id/arrived-pickup` | `{ lat, lng }` | `200`. `accepted → at_pickup`. `400` naming the distance if outside `rider.arriveRadiusM` (300m default): `"You are 1.2 km from the kitchen — tap Arrived when you are there."` Returns the active-job shape. |
| `POST` | `/rider/jobs/:id/pickup-photo` | multipart `file` | `201`, `{ stage: "pickup_rider", url }`. `409` unless `at_pickup`. |
| `POST` | `/rider/jobs/:id/picked-up` | — | `200`. `at_pickup → picked_up`, **`400` without a `pickup_rider` proof on file**. Computes and stores `basePay`/`distancePay`/`waitPay`/`totalPay` (wait = time since `arrivedPickupAt`). Advances the order to `shipped` once every job on it is at least `picked_up` (never on a mixed basket a fleet job doesn't fully cover). Returns the active-job shape — **`pickup` is gone from it now** (D13). |
| `POST` | `/rider/jobs/:id/arrived-drop` | `{ lat, lng }` | `200`. `picked_up → at_drop`, same geofence/refusal shape as arrived-pickup, against the drop point. |
| `POST` | `/rider/jobs/:id/drop-photo` | multipart `file` | `201`, `{ stage: "drop", url }`. `409` unless `at_drop`. |
| `POST` | `/rider/jobs/:id/failed-photo` | multipart `file` | `201`, `{ stage: "failed_attempt", url }`. **Not in the R2 brief's literal route list** — added because the same brief requires a `failed_attempt` proof before `POST .../fail` succeeds, and no other route could produce one. Same shape as the other two proof routes. |
| `POST` | `/rider/jobs/:id/deliver` | `{ otp: string (4 chars), cashCollected?: boolean }` | `200`. **`400` without a `drop` proof on file.** The flip and the `cod_collected` entry commit in one transaction. OTP compared in constant time; a wrong guess is `400` naming attempts left (`"That code doesn't match. 3 attempts left."`); the 5th wrong guess (and everything after) is `409` with a fixed sentence pointing at support — the job is **not** auto-failed, an admin's `override-deliver` is the way through. On success: `at_drop → delivered`, `deliveredAt` stamped, and — only when `cashCollected` is true and the job carries `codAmount` — one `RiderCashEntry(cod_collected)` row for the exact `codAmount`. Advances the order to `delivered` on the same weakest-job/mixed-basket rule as `picked-up`. The response is what `GET /rider/jobs/active` answers after the change — **an empty body** (`200`, no JSON `null`) unless the rider already holds another live job, which an admin's direct assignment can give them. `Rider.deliveredCount` is recomputed from the rows (`COUNT` of this rider's `delivered` jobs, never incremented). |
| `POST` | `/rider/jobs/:id/fail` | `{ reason: string }` | `200`. **`400` without a `failed_attempt` proof on file.** `at_drop → failed`, `failureReason = reason`. No further automatic action — an admin resolves it (`reassign`/`cancel`/`override-deliver`). Returns an empty body, like `deliver` (`failed` is not an "active" status). |

Every transition above is refused `409` with `"This delivery is
"<status>" — …"` when the job is not in the state the step expects, and
`404` when the job doesn't exist or isn't this rider's — never
distinguished from each other.

**These routes do not re-read `Rider.status`.** A rider suspended mid-
delivery keeps a valid token, `GET /rider/jobs/active` keeps returning the
buyer's address and phone for a `picked_up`/`at_drop` job, and they can
finish it until an admin cancels or overrides the job. Suspension forces
them offline and out of dispatch, but does not reassign, cancel or hide
anything, and does not revoke their tokens (they still need Earnings, Cash
and support). Whether a suspended rider may finish a parcel, has the
buyer's details hidden, or blocks the suspension is an owner decision, not
yet made (see the R4 known gaps).

**Proof photos are public files.** `pickup-photo`, `drop-photo`,
`failed-photo` and the kitchen's `handover-photo` go through the public
upload pipeline (`purpose: 'delivery'`) and answer a `/uploads/delivery/…`
URL that nginx serves without authentication — unlike a KYC document, which
never has a URL. Today only the uploader's own response and the admin
delivery detail return one; nothing purges the files or the `DeliveryProof`
rows (see the R4 known gaps).

**Active-job shape** (`GET /rider/jobs/active`, and the body every
transition above returns on success unless noted otherwise):

```json
{
  "id": "…", "jobNumber": "HKD-260915-A1B2C", "status": "at_pickup",
  "distanceKm": 1.7, "codAmount": 500, "pay": 2500,
  "offeredAt": "…", "acceptedAt": "…", "arrivedPickupAt": "…",
  "pickedUpAt": null, "arrivedDropAt": null,
  "pickup": {
    "vendorName": "Anjali's Kitchen",
    "addressLine1": "H.No. 7, Sector 34", "addressLine2": null,
    "landmark": null, "pincode": "160034", "phone": "9000000001",
    "lat": 30.7196, "lng": 76.7601
  },
  "drop": null
}
```

`pickup` is present **only** while `status` is `accepted`/`at_pickup`;
`drop` (`{ recipientFirstName, addressLine1, addressLine2?, city,
pincode, instructions?, phone, lat, lng }`) is present **only** while
`status` is `picked_up`/`at_drop`. Neither carries `deliveryOtp` — that
field never appears in any rider-facing response, ever.

**History shape** (`GET /rider/jobs`'s `items[]`):

```json
{
  "id": "…", "jobNumber": "…", "status": "delivered",
  "pickupArea": "Chandigarh Central", "dropArea": "Sector 35",
  "distanceKm": 1.7, "codAmount": 500, "pay": 4780,
  "offeredAt": "…", "acceptedAt": "…", "arrivedPickupAt": "…",
  "pickedUpAt": "…", "arrivedDropAt": "…", "deliveredAt": "…",
  "cancelReason": null, "failureReason": null, "createdAt": "…"
}
```

### Seller — `/seller/deliveries/*` and `/seller/orders/:id/delivery` (`@Roles('seller')`)

| Method | Path | Notes |
|---|---|---|
| `POST` | `/seller/deliveries/:jobId/handover-photo` | multipart `file`. `201`, `{ stage: "pickup_chef", url }`. `404` unless the job is this HomeKrafter's own vendor's; `409` unless the job is `accepted\|at_pickup`. |
| `GET` | `/seller/orders/:id/delivery` | The fleet job (if any) carrying this kitchen's own lines of this order. `200`, `{ status, riderFirstName?, vehicleType? }` or an empty body when no job exists yet. **No rider phone** (D14 — that line is the rider's to the buyer, not the kitchen's). |

### Buyer — `GET /orders/:id` gains `delivery`

Present only when a `DeliveryJob` exists for the order (absent entirely
otherwise — no `delivery: null`):

```json
"delivery": { "status": "picked_up", "riderFirstName": "Test", "otp": "4821" }
```

`otp` is present only before `status` is `delivered` — it has nothing
left to prove afterwards. On a multi-kitchen order the **least
advanced** job is surfaced (a still-in-progress or `failed` parcel, never
a sibling kitchen's already-`delivered` one).

### `/admin/deliveries/*`

`@Roles('admin')`, `@RequireAdminScope('riders')` at the controller —
**except `create`, overridden to `@RequireAdminScope('orders')`** on the
handler (dispatching a parcel for an existing order is an orders-desk
action; an operator working that queue shouldn't also need the
rider-fleet review section, and a `riders`-scoped reviewer has no reason
to mint delivery jobs for orders they've never looked at).

| Method | Path | Body | Scope | Notes |
|---|---|---|---|---|
| `POST` | `/admin/deliveries` | `{ orderNumber \| orderId, vendorId? }` | `orders` | Manual despatch of one kitchen's parcel of one order (`DeliveryJobsService.createForOrder`, R2 — not wired to a seller's "packed" yet, that's W1). **Name the order one way:** by `orderNumber` (what the operator has in front of them — `HK2042`, matched case-insensitively, `%`, `_` and `\` taken as literal characters so a typo cannot resolve to a different real order) or by `orderId`; neither, or both, is `400`, and an unknown one `404`. **`vendorId` may be left out when the order has exactly one kitchen;** with several it is `400` and the sentence names them ("Order HK2042 has items from 2 kitchens (A, B). Each is its own parcel: say which kitchen to send a rider to, and send the others separately."). **The order must be live** — `placed`, `confirmed`, `packed` or `shipped`; a `pending_payment`, `cancelled` (an abandoned order is one), `delivered` or `returned` order is `409` with a sentence saying which. `201`, an **array** of the detail shape (below) — one job per distinct address this vendor's lines on the order ship to, usually one. **Idempotent while the parcel's job is live:** re-posting the same parcel returns that job rather than duplicating it. **`409` naming the job when the parcel's job has already ended** (`delivered`, `failed`, `cancelled`, `returned`): a parcel keeps a single job for good (`@@unique(orderId, vendorId, addressId)`), so nothing can send a second rider for it from here — the old behaviour answered such a call `201` with the dead job as though it were new. The order row is locked (`FOR UPDATE`) while the jobs are written and its status re-read under the lock, so an order cancelled a moment earlier gets no job and two dispatchers make one. `400` if an address on the order has no map pin. Audited `delivery.create`, per job. |
| `GET` | `/admin/deliveries?group&status&page&pageSize` | — | `riders` | `{ items: [summary…], page, pageSize, total, summary: { needsHand, active, delivered, cancelled } }`, newest first, `pageSize` default 50 (max 100). `group` is the four-tab view and **wins over `status`** when both are sent (a tab is a set of statuses); `status` is any job status; an unknown `group` is `400`. **The four groups are a partition — every job is in exactly one:** `needs_hand` = `unassigned`, `failed`, or `at_drop` with the delivery code **locked** (5 wrong guesses — the rider cannot finish it and an admin's `override-deliver` is the only way through); `active` = `offered`, `accepted`, `at_pickup`, `picked_up`, and `at_drop` while the code is still open; `delivered`; `cancelled` = `cancelled` **and `returned`**, so no job is stranded outside a tab. `summary` is tallied from the rows and never touched by the filter, and a row's `needsHand` flag uses the same rule as its tab. |
| `GET` | `/admin/deliveries/:id` | — | `riders` | Full detail shape, including proofs, offer history and the job's location pings (≤ 200, newest first). **`Cache-Control: no-store`** — it carries the buyer's address and phone, the kitchen's pickup address and the delivery code. **Returning the code of a job that has not ended is an audited act** (`delivery.otp_view`, metadata `{ jobNumber, status, locked }`): a `riders`-scoped admin could otherwise read an in-flight job's code and pass it on, unrecorded, while a KYC view and a bank reveal both leave a row. Every response that carries this projection takes the admin's id for that reason — this route and each mutation below that answers with the fresh job. A finished job's code proves nothing any more, so reading one writes nothing. |
| `POST` | `/admin/deliveries/:id/reassign` | `{ riderId?: string }` | `riders` | **Nothing is written until the target has been vetted.** With `riderId`: the rider must be `approved` (`400` "That is not an approved rider.") and must not have an open deletion request (`409` "That rider has asked to close their account, so they cannot be given deliveries. Pick another rider, or answer the request first."), both re-checked under a `FOR UPDATE` lock on the rider row; the job is then direct-assigned (`→ accepted`), skipping the offer loop. Without: `→ unassigned` for the next dispatch tick. **The job's move and the withdrawal of any live offer are one transaction** — the offer used to be withdrawn first and the rider checked after, so naming a suspended rider left a job reading `offered` with no offer behind it, invisible to the dispatcher and the offer sweep alike. `409` unless the job is `unassigned`, `offered`, `accepted` or `at_pickup`. Audited `delivery.reassign`. |
| `POST` | `/admin/deliveries/:id/cancel` | `{ reason }` | `riders` | `→ cancelled`, `cancelReason = reason`. `409` if already `delivered`/`cancelled`. |
| `POST` | `/admin/deliveries/:id/override-deliver` | `{ reason, cashCollected?: boolean }` | `riders` | The one path that stamps `delivered` without a matching OTP — for a buyer who lost their phone. **Cash:** on a job with a COD amount **and a rider**, `cashCollected` is required (`400` "This delivery has ₹800.00 to collect in cash. Say whether the rider collected the cash…"); `true` writes a `cod_collected` `RiderCashEntry` for the COD amount (`jobId`, `createdById` = the admin, note "Collected on delivery of <jobNumber> (admin override)") **in the same transaction as the flip**, `false` writes none. `true` on a job with no COD amount, or with no rider, is a `400`; a prepaid job takes no answer. Audited with the reason (`delivery.override_deliver`, metadata `{ reason, cashCollected, codAmount? }` — `cashCollected` is `null` when the question did not apply); recomputes the rider's `deliveredCount` and runs the same order-reconcile as a normal `deliver`. `409` if already `delivered`/`cancelled`/`returned` (checked before the cash answer). |

Summary shape (`GET /admin/deliveries`'s `items[]`):

```json
{
  "id": "…", "jobNumber": "…", "orderNumber": "HK2042", "status": "offered",
  "needsHand": false,
  "vendorName": "Anjali's Kitchen", "dropCity": "Chandigarh",
  "zoneName": "Chandigarh Central", "riderId": null, "riderName": null,
  "codAmount": 500, "pay": undefined, "createdAt": "…"
}
```

`orderNumber` is the number the buyer and the kitchen both call the order —
what an operator recognises; `orderId` (a database id nobody has seen) is on
the detail only. `needsHand` is `true` for the rows the `needs_hand` tab
lists.

Detail shape (`GET /admin/deliveries/:id`, and every mutation's response):

```json
{
  "id": "…", "jobNumber": "…", "status": "at_drop", "orderId": "…", "orderNumber": "HK2042",
  "vendor": { "id": "…", "name": "Anjali's Kitchen" },
  "pickup": {
    "addressLine1": "H.No. 7, Sector 34", "addressLine2": null,
    "landmark": null, "pincode": "160034", "phone": "9000000001",
    "lat": 30.7196, "lng": 76.7601
  },
  "drop": {
    "recipientName": "Priya Sharma", "addressLine1": "H.No. 42, Sector 35-B",
    "addressLine2": null, "city": "Chandigarh", "pincode": "160035",
    "phone": "9123456789", "instructions": null,
    "lat": 30.7266, "lng": 76.7554
  },
  "zoneName": "Chandigarh Central", "distanceKm": 1.7,
  "codAmount": 500, "deliveryOtp": "4821", "otpAttempts": 1,
  "pay": { "basePay": 25, "distancePay": 0, "waitPay": 0, "incentivePay": null, "totalPay": 25 },
  "rider": { "id": "…", "name": "Test Rider", "vehicleType": "bicycle" },
  "offeredAt": "…", "acceptedAt": "…", "arrivedPickupAt": "…",
  "pickedUpAt": "…", "arrivedDropAt": "…", "deliveredAt": null,
  "cancelReason": null, "failureReason": null,
  "proofs": [ { "id": "…", "stage": "pickup_rider", "url": "/uploads/delivery/…", "lat": null, "lng": null, "takenAt": "…" } ],
  "offers": [ { "id": "…", "riderId": "…", "riderName": "Test Rider", "status": "accepted", "offeredAt": "…", "expiresAt": "…", "respondedAt": "…" } ],
  "pings": [ { "lat": 30.7196, "lng": 76.7601, "accuracyM": null, "recordedAt": "…" } ],
  "createdAt": "…", "updatedAt": "…"
}
```

Unlike every rider-facing shape above, the admin detail carries the
**exact** pickup/drop address and `deliveryOtp` unconditionally — an
admin is one of M36b's original two allowed surfaces for
`VendorProfile.pickup*`, and resolving a dispute needs the whole picture
regardless of which step the job stopped at. Reading the code of a live
job is audited (`delivery.otp_view`), and the detail is `no-store` — see
the table above.

### Pure modules worth knowing about (no HTTP surface of their own)

| Module | What it does |
|---|---|
| `src/rider/rider-pay.ts#payFor` | `{ distanceKm, waitMinutes, settings } → { basePay, distancePay, waitPay, totalPay }`, all in **paise**. |
| `src/rider/dispatch.ts#rankCandidates` | `{ job, candidates, now } →` eligible rider ids, nearest first. `ROAD_FACTOR` (1.3) also lives here — what `DeliveryJob.distanceKm` is haversine × . |
| `src/rider/geofence.ts#withinMetres` | The "Arrived" gate. |
| `src/rider/otp-lock.ts` | `isOtpLocked`, `otpMatches` (constant-time), `MAX_OTP_ATTEMPTS` (5). |
| `src/rider/cod-split.ts#allocateCodAmount` | Proportional COD split across (vendor, address) groups, remainder to the last. |
| `src/rider/delivery-order-reconcile.service.ts` | Shared by `RiderJobsService` and `AdminDeliveriesService` — the weakest-job/mixed-basket order-status rule. |
| `src/rider/cash-ledger.ts` | R3's ledger arithmetic: `balanceOf`, `isCodBlocked`, `depositableAmount` (owed less pending deposits), `deductionFor` (see the R3 intro). |
| `src/rider/earnings-range.ts` | Which instants a date range means: `earningsWindow` (a bare `YYYY-MM-DD` is a whole IST day), `payoutDeliveredAtWindow`, `isPayoutPeriodOver`, `storedPayoutWindow`, `payoutWindowsOverlap` — the one place the rider's Earnings screen and a payout agree on "this week". |
| `src/rider/sos.ts` | The pure rules of `POST /rider/sos`: `sanitizeCoords` (never `0,0`), `coordsForNewSos`/`coordsToRefresh`, `SOS_DUPLICATE_WINDOW_MS` (10 min), `SOS_RENOTIFY_AFTER_MS` (15 s), `SOS_PING_MAX_AGE_MS` (15 min), `buildSosMessage`. |
| `src/rider/deletion-request.ts#deletionRefusalSentence` | The four things still open on an account → the one `409` sentence a deletion request is refused with. |
| `src/rider/legal-versions.ts` | The consent versions, `staleConsentSentence` (the `400` for a stale acceptance) and `buildRiderLegal` (`GET /rider/legal`'s body). |
| `src/rider/rider-contact-settings.ts` | The three `rider.*` settings: `normaliseRiderPhone`, `normaliseUpiId`, the refusal sentences and `RIDER_SETTING_OWNING_SCOPE` (`finance` for the UPI id, `riders` for the emergency number). |
| `src/rider/notification-text.ts#plainLabel` | Cleans a rider's free text (their name, a deletion reason) to one plain line before it reaches an admin's SMS, WhatsApp or inbox. |
| `src/rider/dispatch-guards.ts` | `isDispatchableOrder`, `isEndedJob` and the two `409` sentences `POST /admin/deliveries` uses, shared with `DeliveryJobsService`. |
| `src/rider/rider-stats.ts#recomputeDeliveredCount` | `Rider.deliveredCount` counted from the rows, never incremented. |
| `src/admin/riders/delivery-groups.ts` | The four-tab partition of `/admin/deliveries`: `jobNeedsHand`, `deliveryGroupWhere`, `summariseDeliveries`. |
| `src/admin/riders/gig-registry.ts` | The registry export's rules: `parseRegistryRange`, `registryEvents`, `registryRow`, `buildGigRegistryCsv`, `nationalPhone`. |
| `src/common/like-escape.ts#escapeLike` | Makes `%`, `_` and `\` literal for Prisma's `contains` / `startsWith` / case-insensitive `equals`, which compile to `LIKE`/`ILIKE` with the value as the pattern. |

## Rider fleet — cash and payouts (R3 — real, `server/src/rider/rider-cash.*` + `server/src/admin/riders/{deposits,payouts}.*`)

§2.4: the cash a rider collects on delivery (R2's `cod_collected` ledger
row) settling out — a UPI deposit self-reported and admin-verified, or
taken out of a generated weekly payout. **This does not move money** —
`pay` records a settlement the same way `POST /admin/payouts/:id/pay`
always has (M15); the transfer itself happens out of band.

`src/rider/cash-ledger.ts` is the one pure module every reader goes
through: `balanceOf`, `isCodBlocked` (strict `>` — a rider exactly at
their limit is still fine, matching R2's own dispatch contract), and
`deductionFor({ mode, entries, earnings, now, pendingDeposits })` (the
payout arithmetic — `deduct_from_payout` takes the whole current balance;
`deposit` mode takes the balance less the cash *collected* inside the
`DEPOSIT_GRACE_DAYS` (7) window, not the balance's age; either way **less
the deposits still awaiting verification**, which are already paid, and
capped at the payout's own earnings and never below zero). Both
corrections exist because the first version charged a rider twice for the
same ₹500 — once by UPI, once out of their payout.

### `/rider/cash` and `/rider/earnings` (`@Roles('rider')`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/rider/cash?page&pageSize` | — | Balance, limit, `codBlocked`, settlement mode, pending deposits, a paged ledger, `companyUpiId`. |
| `POST` | `/rider/cash/deposits` | `{ amount, utr }` | `utr` — exactly 12 digits (a UPI RRN). `201`, `status: "pending"`, **no ledger entry yet**. `400` if `amount` exceeds what they can still deposit — the current balance **less deposits already awaiting verification** ("You can deposit up to ₹X — ₹Y you already sent is still being checked."; with none pending, "You can't deposit more than you currently owe (₹X)."), so two pending deposits can never add up to more than is owed. `409` on a UTR already submitted (DB-level unique). |
| `PUT` | `/rider/settlement-mode` | `{ mode: "deduct_from_payout" \| "deposit" }` | `200`, `{ settlementMode }`. |
| `GET` | `/rider/earnings?from&to` | — | Both optional; absent means unbounded on that side. **A bare `YYYY-MM-DD` is a whole calendar day in IST (UTC+5:30, no daylight saving), and the last day is included:** `from=2026-09-14&to=2026-09-20` is Monday 00:00 IST through Sunday 23:59:59.999 IST, which is how the app asks for "this week". Read as instants, `to=2026-09-20` would be midnight UTC at the *start* of that Sunday (leaving the whole Sunday out) and `from=2026-09-14` would begin at 05:30 IST on the Monday (pulling a 02:00 delivery into the week before). A full timestamp (`2026-09-20T09:30:00Z`) is still an instant, inclusive at both ends. Per delivered-job pay rows (on `deliveredAt`), totals, and this rider's payout history. |

`GET /rider/cash` response shape (verbatim, from
`test/e2e/rider-cash.e2e-spec.ts`):

```json
{
  "balance": 500,
  "limit": 1500,
  "codBlocked": false,
  "settlementMode": "deduct_from_payout",
  "pendingDeposits": [],
  "entries": {
    "items": [
      {
        "id": "cmu2j51d50030zn2jmfu2fxnm",
        "type": "cod_collected",
        "amount": 500,
        "note": "Collected on delivery of HKD-260915-UP0G0",
        "createdAt": "2026-09-15T10:29:20.297Z"
      }
    ],
    "page": 1,
    "pageSize": 20,
    "total": 1
  },
  "companyUpiId": null
}
```

`companyUpiId` is the `rider.companyUpiId` `PlatformSetting` — `null`
until an admin types one into `/admin/settings`; that is what tells the
app to hide the pay button and say "Ask support how to deposit" instead
of rendering a placeholder VPA nobody should actually pay.

`POST /rider/cash/deposits` response shape:

```json
{
  "id": "cmu2j51dr0036zn2j3bven9r2",
  "amount": 300,
  "utr": "123456789012",
  "status": "pending",
  "createdAt": "2026-09-15T10:29:20.320Z"
}
```

`GET /rider/earnings` response shape:

```json
{
  "jobs": [
    {
      "jobNumber": "HKD-260915-7PJFE",
      "pickupArea": "Test Zone",
      "dropArea": "Chandigarh",
      "basePay": 25,
      "distancePay": 0,
      "waitPay": 0,
      "incentivePay": 0,
      "totalPay": 25,
      "deliveredAt": "2026-09-15T10:29:21.158Z"
    }
  ],
  "totals": { "jobCount": 1, "totalEarnings": 25 },
  "payouts": [
    {
      "id": "cmu2j523800bozn2jce60dmpz",
      "periodStart": "2026-09-17",
      "periodEnd": "2026-09-19",
      "earnings": 50,
      "cashDeducted": 0,
      "adjustments": 0,
      "net": 50,
      "status": "paid",
      "reference": "UTR-TEST-2",
      "paidAt": "2026-09-15T10:29:21.238Z"
    }
  ]
}
```

`jobs[]` is **areas only** — `pickupArea`/`dropArea` (zone name / vendor
location / address area-or-city), never a street line — same rule as the
job-history mapper. A payout still `pending` carries no `reference`/
`paidAt`; a `rejected` one carries neither.

### `/admin/rider-deposits/*` (`@Roles('admin')`, `@RequireAdminScope('finance')`)

**`finance`, not `riders`** — this is money moving, the same section
every other money-mutating rider route sits under.

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/admin/rider-deposits?status&page&pageSize` | — | `{ items, page, pageSize, total, summary: { pending, verified, rejected } }`. `status` is `pending` (default — the queue), `verified`, `rejected` or **`all`**, a value of its own so that leaving the parameter out keeps meaning "the queue"; `pageSize` default 25, max 100. **Pending goes oldest first** (the deposit waiting longest is the one to check first); everything else newest first. Each row carries **`rider: { id, fullName, phone }`** — the application name, else the account's, else `null`; the account's phone, else `null` — and **`riderCashBalance`**, what that rider owes as of this read (the ledger sum, never a stored counter), because "verify ₹500" means one thing against a ₹500 balance and another against ₹80. `summary` counts every status from the rows and is never touched by the filter. `Cache-Control: no-store` (names and phones). |
| `POST` | `/admin/rider-deposits/:id/verify` | — | `Idempotency-Key`. `pending → verified` **and** the `deposit` ledger entry (negative) written in one transaction. `409` once not `pending`. Answers with the row as the list carries it (`rider`, and `riderCashBalance` read **after** this entry is written). |
| `POST` | `/admin/rider-deposits/:id/reject` | `{ reason }` | `pending → rejected`, no ledger entry. `reason` reaches the rider verbatim (`account` category, the M22 rule). `409` names the deposit's *current* status (`This deposit is already "verified".`), so the loser of a race with another admin is told what it became. |

`POST .../verify` response shape:

```json
{
  "id": "cmu2j51dr0036zn2j3bven9r2",
  "riderId": "cmu2j516i0012zn2j38i1raaf",
  "rider": { "id": "cmu2j516i0012zn2j38i1raaf", "fullName": "Asha Verma", "phone": "+919876500001" },
  "riderCashBalance": 200,
  "amount": 300,
  "utr": "123456789012",
  "status": "verified",
  "decidedAt": "2026-09-15T10:29:20.364Z",
  "createdAt": "2026-09-15T10:29:20.320Z"
}
```

### `/admin/rider-payouts/*` (`@Roles('admin')`, `@RequireAdminScope('finance')`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/admin/rider-payouts?status&page&pageSize` | — | `{ items, page, pageSize, total, summary: { pending, paid, rejected } }`. `status` is `pending` (default), `paid`, `rejected` or **`all`**; `pageSize` default 25, max 100; newest period end first. Each row carries the same **`rider: { id, fullName, phone }`** as a deposit, and `summary` counts every status from the rows, never touched by the filter. `periodStart`/`periodEnd` are the UTC date slice of the stored instants. `Cache-Control: no-store`. |
| `POST` | `/admin/rider-payouts/generate` | `{ periodStart, periodEnd }` (ISO 8601) | `Idempotency-Key`. `201`, **`{ items, skipped }`**: `items` the payouts newly created, `skipped` the riders left out **and why** — `[{ riderId, riderName, reason }]` with `reason` `already_generated` (this exact rider and period) or `overlaps_existing` (a *pending or paid* payout of theirs already covers any of these days). A rider who earned nothing in the window is in neither list (there was nothing to cut). The old answer, a bare list of what was created, made "nothing new" and "I already paid them" look the same. **The server owns what a period may be, whatever the panel does.** *Days:* when both ends are whole UTC days (a bare `YYYY-MM-DD`, a UTC midnight start, an end at `23:59:59.999Z`), their dates name **IST calendar days** and the window is those days in IST, the last one included — the same days the rider's own Earnings screen counts, so the rider sees one figure for the same week in both places; anything else is an exact instant, `to` inclusive. A one-day period sent as bare dates (`2026-09-20` to `2026-09-20`) is that whole IST day. `400` "periodEnd must be after periodStart." for an end before its start or an empty window; `400` for an invalid date. *It has to be over:* a period whose last IST day is today or later is `400` ("This period is not over yet: its last day is … and today is … (India time). A payout is cut only for days that have finished, because a delivery made later today would belong to no payout. Choose an end date before today."). *No day is paid twice:* the unique key alone only stops the identical period (14–20 September, then 14–21, is two different keys and would pay the first week again), so overlap is checked on IST days; a **rejected** payout claims nothing and does not block an overlapping *different* period — its exact period, though, stays taken by the key (`already_generated`). *Who is read:* riders who **have ridden — `approved`, `suspended` or `deactivated`** — because a payout is settled for the days worked, not for who the rider is today (a rider suspended on the 19th or deactivated the morning after the week closed still earned what their delivered jobs say and still owes what is on their ledger; after a deactivation nothing else can ever cut it). Applicants, riders under review and rejected ones never held a job and are not read. The row lands `pending`, so finance can still pay or reject it. *Serialised:* each rider's row is locked (`FOR UPDATE`, in `id` order) before the overlap check, so two admins cutting overlapping periods at once pay a rider once. The whole batch runs in one transaction allowed 120 s (Prisma's default is 5 s), holding each rider's row lock until it ends. The same `Idempotency-Key` replays the same answer, `skipped` included. Audited `rider_payout.generate` with the count and who was skipped and why. |
| `POST` | `/admin/rider-payouts/:id/pay` | `{ reference? }` | `Idempotency-Key`. `pending → paid`, `paidAt` stamped. **Records a settlement, does not perform one** (M15's own rule). `409` once not `pending`. |
| `POST` | `/admin/rider-payouts/:id/reject` | `{ reason }` | `pending → rejected`. If `cashDeducted > 0`, reverses it with an `adjustment` ledger entry (never deletes the `payout_deduction` row — both stay on record). `reason` reaches the rider verbatim. `409` once not `pending`. |

`POST .../generate` response shape (here, one rider earned something in the
window and another was already paid for those days):

```json
{
  "items": [
    {
      "id": "cmu2j522a00atzn2jwaimvgy3",
      "riderId": "cmu2j51we008ezn2jmysnke9q",
      "rider": { "id": "cmu2j51we008ezn2jmysnke9q", "fullName": "Test Rider", "phone": "+919876500002" },
      "periodStart": "2026-09-14",
      "periodEnd": "2026-09-16",
      "earnings": 25,
      "cashDeducted": 25,
      "adjustments": 0,
      "net": 0,
      "status": "pending",
      "createdAt": "2026-09-15T10:29:21.203Z"
    }
  ],
  "skipped": [
    { "riderId": "cmu2j51we008fzn2jq1abc123", "riderName": "Asha Verma", "reason": "overlaps_existing" }
  ]
}
```

`riderName` is the application name, else the account's, else the phone,
else "Rider".

`POST .../pay` response shape:

```json
{
  "id": "cmu2j523200bfzn2jo6yvf28r",
  "riderId": "cmu2j51we008ezn2jmysnke9q",
  "rider": { "id": "cmu2j51we008ezn2jmysnke9q", "fullName": "Test Rider", "phone": "+919876500002" },
  "periodStart": "2026-09-16",
  "periodEnd": "2026-09-17",
  "earnings": 100,
  "cashDeducted": 0,
  "adjustments": 0,
  "net": 100,
  "status": "paid",
  "reference": "UTR-TEST-1",
  "paidAt": "2026-09-15T10:29:21.233Z",
  "createdAt": "2026-09-15T10:29:21.231Z"
}
```

`POST .../reject` response shape (same as `.../pay` above, minus
`reference`/`paidAt`, `status: "rejected"`).

### `PUT /admin/riders/:id/cash-adjustment` (`@Roles('admin')`, handler-level `@RequireAdminScope('finance')` — see below)

The escape hatch for fixing a mistake in the ledger. Sits on
`AdminRidersController`, whose class is `riders`-scoped — a **handler-level
scope override** (`RequireAdminScope`'s own doc comment names exactly this
shape as its intended use) makes this one route `finance` instead, since
it is a direct write to the cash ledger, the same section every other
money-moving rider route sits under.

| Method | Path | Body | Notes |
|---|---|---|---|
| `PUT` | `/admin/riders/:id/cash-adjustment` | `{ amount, note }` | `Idempotency-Key`. `amount` is **signed** — positive adds to what the rider owes, negative reduces it — and cannot be `0`. `note` is required (1–500 chars). Writes one `RiderCashEntry(type: 'adjustment')`, audited (`rider.cash_adjustment`), notifies the rider (`account` category). `200`. |

Response shape:

```json
{
  "id": "cmu2j52av00dyzn2jwjiga9pa",
  "amount": 150,
  "note": "Manual correction after a support call",
  "createdAt": "2026-09-15T10:29:21.512Z"
}
```

## Rider fleet — safety, support and compliance (R4 — real, `server/src/rider/` + `server/src/admin/riders/` + `server/src/support/`)

<!-- r4-api-docs:2026-09-25 -->

`docs/RIDER-APP.md` §2.5, §7 and §10. What R4 adds: the rider's panic button
and the admin queue behind it, the rider's data rights (ask to close the
account, download a copy), the consent versions a rider accepts, the
compliance actions an admin takes on a rider (deactivate, record a
gig-worker registry report, export it), the three settings the rider app
dials or pays, and the category a rider's support ticket carries.

**One migration, `20260925100000_rider_safety_support` — additive, nothing
backfilled:** `RiderSosEvent.lat`/`lng` become nullable (an SOS with no
position is stored as no position, never `0,0`), `RiderSosEvent.acknowledgedById`
and `.acknowledgedAt` are added (the admin who saw an alert is not always the
one who closes it), and `SupportTicket.category` (nullable `TEXT`) is added. The rider-level columns R4 reads (`deletionRequestedAt`,
`govRegisteredAt`, `exitedAt`) came with R1's migration. R4 also changed
routes documented in the earlier rider sections — consent validation,
duty, location, offers, earnings, the admin queues and `POST
/admin/deliveries` — and three rows elsewhere in this file (support
tickets, `/admin/settings`, `/admin/dashboard`); each says so where it
lives.

### Legal documents and consent versions

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/rider/legal` | — | `@Roles('rider')`, **any status** — an applicant meets the consent screen first, and a rider in trouble needs the numbers. `200`: `{ agreementVersion, privacyVersion, effectiveDate, agreementUrl, privacyUrl, supportPhone, emergencyPhone }`. Both URLs are absolute (`<SITE_URL>/rider/terms`, `<SITE_URL>/rider/privacy`) because the app is not on the website's origin; `SITE_URL` is the server's own canonical origin, so a staging box never links production's pages. `supportPhone` is `null` until `rider.supportPhone` is set — the app then hides its call button rather than dial a placeholder. `emergencyPhone` is `rider.emergencyPhone`, or **`112`** when that is blank or unset. |

**The consent versions have exactly one source.**
`server/src/rider/legal-versions.ts` (`RIDER_AGREEMENT_VERSION`,
`RIDER_PRIVACY_VERSION`, `RIDER_LEGAL_EFFECTIVE_DATE` — currently
`2026-09-25.1`, `2026-09-25.1` and `2026-09-25`; the format is `<effective
date>.<revision that day>`) is what `POST /rider/me/consents` validates
against and what this route reports. `client/lib/rider-legal/versions.ts`
mirrors the three **by hand** — the public pages `/rider/terms` and
`/rider/privacy` print them — and `server/test/unit/rider-legal-parity.spec.ts`
fails the build if the two diverge. The rider app carries **no** version
literal of its own: it reads both from this route (it once posted a
`draft-2026-09-14` placeholder, which recorded agreement to a document
nobody had shown the rider). **Changing a document's wording means bumping
the version in both files in the same commit.** There is no re-consent flow
in R4: a rider who accepted an older string keeps it as recorded, and only a
*new* acceptance is held to the current one.

The two documents are **our own drafts pending legal review** (their source
files say "Draft — requires legal review before public launch"), and live in
`client/lib/rider-legal/`, kept apart from `client/lib/policies` — the
client's sixteen reviewed documents, whose sentences are never paraphrased.

### SOS — `POST /rider/sos` and `/admin/sos/*`

| Method | Path | Body | Notes |
|---|---|---|---|
| `POST` | `/rider/sos` | `{ lat?, lng?, jobId? }` — all optional, none validated | `201` (a repeat press is `201` too). `@Roles('rider')` at the class and **nothing narrower — any rider status**, an applicant, a rejected, suspended or deactivated rider included: a safety route never answers "you are not approved yet". **It is never refused over an optional field**; what can refuse it is the role guard (`403`) and the throttle (`429`, see **Rate limits**). Response: `{ id, status: "open", createdAt, emergencyContactPhone, supportPhone, duplicate }`. `emergencyContactPhone` is the rider's **own** emergency contact from onboarding when they gave one, else the platform's number (`rider.emergencyPhone`, default `112`); `supportPhone` is `rider.supportPhone` or `null`. |

- **The position is optional and never invented.** A usable position is
  *both* halves finite numbers inside the real ranges **and not exactly
  `0,0`** (what a client sends when it has no fix). Anything else — half a
  pair, out of range, not a number — is dropped and the alert goes out
  without it. With no usable position sent, the rider's newest own location
  ping from the last 15 minutes stands in; older than that, or none, and
  `lat`/`lng` are stored `null` and the alert says "No location was available — call the
  rider" rather than print a place.
- **`jobId` is kept only for the caller's own job.** Anything else (unknown,
  another rider's, over 64 characters, not a string) is dropped, never
  refused.
- **A repeat press within ten minutes is the same emergency.** While this
  rider has an `open` alert younger than 10 minutes (exclusive at the
  boundary), another press answers `201` with `duplicate: true` and the
  **same `id`**, refreshes the position if the repeat carries a usable one
  (a position sent now beats the stored one; a ping-derived one only fills a
  blank; a repeat never blanks it) and pages nobody. Presses are serialised
  per rider (`FOR UPDATE`), so two taps at once make one row. An alert an
  admin has **acknowledged or resolved never absorbs a press** — the next one
  is a new emergency. (The window was two minutes and paged every admin
  thirty times an hour for a press every two minutes.)
- **A repeat press tells the admins again only if the first press reached
  nobody.** The window is decided from the row, and a row proves nothing
  about whether anyone was told — no admin held `riders`, the lookup failed,
  a restart cut the send off — while the rider, seeing nothing happen,
  presses again and the app reads `duplicate: true` as "your alert landed".
  So a duplicate press at least 15 seconds after the first looks for the
  in-app inbox row the first press leaves (`refType: "riderSos"`, `refId`
  the alert's id) and re-runs the notification when there is none. Once one
  exists the window holds however often they press; a repeat inside 15
  seconds is never judged (it may have landed between the row's commit and
  the first press's own send).
- **Who is told:** every admin who is not suspended and holds the
  **`riders`** scope, at most 25 (see the known gaps — the plan said
  `support`). This is the **direct** notification path, not `deliver()`:
  preferences do not apply, since an admin who switched "account" WhatsApp
  off did not thereby ask not to hear that a rider is in danger. One in-app
  inbox row per admin (category `account`, written before the response
  returns), then email, SMS and WhatsApp to each who has the address or
  number, sent after the response is on its way, each best effort — one
  failing never stops another, and an unconfigured provider is a logged
  stub. **The row is the source of truth:** a failed message changes nothing
  about it, and an SOS that reaches nobody is logged at `error` and still
  answers `201`. Meta delivers free-form WhatsApp text only inside the
  24-hour customer-service window, which most admins are not in, so the
  WhatsApp leg is the `hk_sos_alert` template (one body parameter) — it
  reaches an admin only once MSG91 is configured and the template approved;
  until then **email and SMS are the channels an SOS reliably reaches an admin on.**
  The rider's own words (their name) go through as one plain line — no line
  break, link or control character, capped — so a name cannot pose as a
  message from the platform.

**`/admin/sos/*`** (`@Roles('admin')`, `@RequireAdminScope('riders')` — an
admin who can see the fleet can see an alert from it, and a `riders`-only
sub-admin can act on one while still unable to verify a deposit or pay out:
money stays under `finance`).

| Method | Path | Body | Notes |
|---|---|---|---|
| `GET` | `/admin/sos?status&page&pageSize` | — | `{ items, total, page, pageSize, summary: { open, acknowledged, resolved } }`. `status` is `open` (default — the queue opens on the filter with work in it), `acknowledged`, `resolved` or `all`; anything else is `400`, not an empty queue. `pageSize` default 25, max 100. **Order: open first, then newest** — a rank, not a sort on the status column, which would put `acknowledged` between them. `summary` counts every status from the rows and never moves with the filter. `Cache-Control: no-store` (a name, a phone and a position). |
| `POST` | `/admin/sos/:id/acknowledge` | — | `201`, the row. `open → acknowledged`, recording who (`acknowledgedById`) and when. A guarded `updateMany where status = 'open'`, so of two admins tapping at once exactly one wins; the loser gets `409` naming the first ("This alert was already acknowledged by <name>. It still needs resolving once it has been dealt with."). `404` "That SOS alert was not found." Audited `sos.acknowledge`. |
| `POST` | `/admin/sos/:id/resolve` | `{ note }` | `201`, the row. **`note` is required**, 1–1000 characters after trimming: what happened and what was done is the only record a safety event leaves, and "resolved" with nothing beside it is a queue being emptied, not an emergency being handled. `open` or `acknowledged → resolved` (an alert may be closed without being acknowledged first); `409` once resolved ("This alert was already resolved by <name>. Refresh the queue."). Stores `note`, `resolvedById`, `resolvedAt`; audited `sos.resolve`. Nothing here contacts the rider — the alert's job is to get a person to pick up a phone. |

The row (`items[]`, and what both mutations return):

```json
{
  "id": "…", "status": "open", "createdAt": "…",
  "lat": 30.7196, "lng": 76.7601,
  "note": null,
  "acknowledgedAt": null, "acknowledgedBy": null,
  "resolvedAt": null, "resolvedBy": null,
  "rider": { "id": "…", "name": "Asha Verma", "phone": "+919876500001", "vehicleType": "bicycle", "zoneName": "Chandigarh Central" },
  "job": { "id": "…", "orderRef": "HK2042", "status": "picked_up" }
}
```

`lat`/`lng` are `null` when the app had no position; `job` is `null` when
the alert was not raised on a delivery; `acknowledgedBy`/`resolvedBy` are
`{ id, name }` once someone has acted; `rider.name` is the application name,
else the account's; **`rider.phone` is `null` for an email-only rider** —
the first thing anyone does is call, so a screen must say "No phone number on
file" rather than render a blank.

### Data rights — close the account, download a copy

All three are `@Roles('rider')` at the class with **no status check** — a
rejected or deactivated rider keeps these rights — and each is throttled per
rider (see **Rate limits**).

| Method | Path | Body | Notes |
|---|---|---|---|
| `POST` | `/rider/me/deletion-request` | `{ reason? }` (≤ 500 characters, else `400`) | `200` (a state change, not a creation), `{ requestedAt, alreadyRequested }`. **Refused `409` while anything is open, with one sentence naming every open item at once** — a rider with two problems is not refused twice: "We can’t start closing your account yet. <clauses> Then ask again." A clause per item: a delivery in flight (`accepted`, `at_pickup`, `picked_up`, `at_drop` — "finish it, or ask support to reassign it"); cash owed ("You still owe Homekrafted ₹X in cash you collected — deposit it, or let it come out of your next payout, so your balance is ₹0.00."); a balance in credit after a deposit or deduction; a cash deposit still being checked; a payout still `pending`. It names the rupee amount and the delivery because "you cannot delete your account right now" gives a person nothing to do. **Idempotent:** asking again returns the first `requestedAt` with `alreadyRequested: true`, and the blockers are not re-checked — the first answer stands. |
| `POST` | `/rider/me/deletion-request/cancel` | — | `200`, `{ cancelled: true }`; clears `deletionRequestedAt`, which is how a rider rides again. `409` "You have not asked us to close your account, so there is nothing to cancel." when there is nothing to cancel, and `409` "An admin has already completed this request, so it cannot be cancelled." once the rider is `deactivated` — taking it back would clear the only record that it was ever asked for. |
| `GET` | `/rider/me/export` | — | `200`, **one JSON document** (not a file download — the app shares it as a single string). **`Cache-Control: no-store`**: it carries bank and identity details. Every query is scoped to the caller and `select`-narrowed to the fields the mapper copies, so a buyer's door or a kitchen was never loaded to be thrown away; it is **not row-capped**, because a truncated legal document silently omits things. Shape below. |

**What a standing deletion request does.**

- Stamps `Rider.deletionRequestedAt` (one guarded update — two taps stamp one
  instant), sets the rider offline and withdraws every offer they had not
  answered (each such job goes back to `unassigned`), all in **one
  transaction** that also looks once more for a delivery in flight and rolls
  the request back with a `409` if it finds one.
- **The server keeps them out of work; a button hidden in the app is not a
  closed door.** The blockers above are checked once, when the rider asks, so
  the state they describe (no cash owed, nothing in flight) has to *stay*
  true. While the request stands: going online is `409` (`POST
  /rider/duty`), dispatch does not offer them jobs, `POST
  /rider/offers/:id/accept` is `409`, `POST /rider/location` stores nothing
  (`accepted: 0`), and `POST /admin/deliveries/:id/reassign` naming them is
  `409` — a direct assignment would be the one door that put a job, and COD
  cash, back in their hands.
- **The reason is not stored** — nothing on the account reads it, and a
  column with no reader is how a sensitive free-text field ends up kept for
  years. It is passed to the admins who hold `riders`, in an
  `account`-category notice through `deliver()` (so notification
  preferences apply — this is a queue item, not a safety alert). An admin is
  told **at most once per rider per 24 hours**, however often the rider asks
  and takes the ask back; the request itself is recorded every time. The
  rider's name and reason are cleaned to plain text before they reach an
  admin's phone.
- **Nothing is deleted, and nothing is deleted automatically.** An admin
  answers the request with `POST /admin/riders/:id/deactivate`, which ends the
  engagement and deletes and anonymises nothing — statutory retention (KYC
  for the engagement plus the legal period) needs a lawyer's answer, and a
  request handler that erased on its own would decide that by default.
- Visible on both sides: `GET /rider/me` carries `deletionRequestedAt`, and
  the admin list filters on it (`deletionRequested=true`, oldest ask first).

**`GET /rider/me/export` — the shape.** Every money figure is rupees; every
timestamp is ISO; `dateOfBirth` and `dlExpiry` are `YYYY-MM-DD`. Unlike the
admin surfaces, nothing is masked — it is the rider's own data.

```text
{
  "generatedAt": "…",
  "profile": {
    "id", "status", "statusNote", "fullName", "dateOfBirth", "gender", "email",
    "mobile", "homeLine1", "homeLine2", "homeCity", "homePincode", "languages",
    "emergencyName", "emergencyRelation", "emergencyPhone", "vehicleType",
    "vehicleNumber", "dlNumber", "dlExpiry", "aadhaarLast4", "panNumber",
    "bankAccountName", "bankAccountNumber", "bankIfsc", "upiId", "tshirtSize",
    "zoneName", "cashLimit", "settlementMode", "deliveredCount", "rating",
    "submittedAt", "approvedAt", "deletionRequestedAt", "exitedAt", "createdAt"
  },
  "consents": { "agreementVersion", "agreementAcceptedAt", "privacyVersion",
                "privacyAcceptedAt", "locationConsentAt", "bgvConsentAt" },
  "documents": [ { "kind", "status", "uploadedAt" } ],
  "jobs": [ {
    "id", "jobNumber", "orderRef", "status", "pickupArea", "dropArea",
    "distanceKm", "codAmount", "basePay", "distancePay", "waitPay",
    "incentivePay", "totalPay", "offeredAt", "acceptedAt", "arrivedPickupAt",
    "pickedUpAt", "arrivedDropAt", "deliveredAt", "cancelReason",
    "failureReason", "deliveryCodeAttempts", "createdAt"
  } ],
  "proofs": [ { "jobId", "stage", "lat", "lng", "takenAt" } ],
  "location": {
    "lastKnown": { "lat", "lng", "recordedAt" },
    "retentionDays": 30, "pingsHeld", "oldestPingAt", "newestPingAt"
  },
  "cashEntries": [ { "id", "type", "amount", "note", "jobId", "createdAt" } ],
  "deposits": [ { "id", "amount", "utr", "status", "note", "decidedAt", "createdAt" } ],
  "payouts": [ { "id", "periodStart", "periodEnd", "earnings", "cashDeducted",
                 "adjustments", "net", "status", "reference", "paidAt", "createdAt" } ],
  "sosEvents": [ { "id", "status", "lat", "lng", "createdAt" } ],
  "supportTickets": [ { "id", "subject", "category", "status", "createdAt" } ],
  "devices": [ { "platform", "appVersion", "registeredAt", "lastSeenAt" } ],
  "notIncluded": [ "…five plain sentences…" ]
}
```

(The block above lists field names, not values. `location.lastKnown` is `null`
when the app never saw the rider, and a brand-new applicant gets empty lists
and `null` for whatever is unset — never a missing key.) `mobile` is the
rider's own sign-in number — named that, not `phone`, because a structural
spec bans the bare word from the mapper: every other phone number a rider
ever sees belongs to somebody else. `jobs[]` carries **area labels only**
(`pickupArea`/`dropArea`, the same ones the job history shows), and
`deliveryCodeAttempts` is a count, never the code.

**What the file deliberately leaves out, and says so inside itself**
(`notIncluded`, five plain sentences a regulator handed the file can read — the fifth is the **notification tokens** of the rider's phones, which work like a password; `devices` lists the phones without them):

- the **KYC photographs** (identity and licence) — held securely, not copied
  in; the `documents` section lists which are held and what became of each;
  available from support on request;
- the **pickup and door photographs** — they show a kitchen and a buyer's
  home, so they are those people's information as well as the rider's;
  `proofs` lists when each was taken, never the file or its URL (its `lat`/`lng` exist and are **always `null`** — the server records no position with a proof photo, and the privacy draft no longer says it does);
- the **location trail** itself — every position the app sent while online,
  kept for a limited time; `location` says how many points are held and from
  when to when, but they are not listed because they can run to tens of
  thousands and the app hands the whole document to the OS share sheet as one
  string (an Android intent carries about a megabyte); available from
  support on request;
- anything about **buyers, kitchens or other riders** — names, contact
  details, addresses.

Also never present: a storage key or path, a delivery OTP, a kitchen's pickup
address (M36b), the SOS closing note and which admin acknowledged or resolved
an alert (that is the admin's, and the row carries the fact of the alert
and where the rider was, not a colleague's name). The defence is
structural twice: the mapper takes explicit, already-narrow row types and
copies named fields, and `rider-export-privacy.spec.ts` fails the build if
any of those names appears in the mapper or the service's queries.

### Compliance actions on a rider (`@Roles('admin')`, `@RequireAdminScope('riders')`)

| Method | Path | Body | Notes |
|---|---|---|---|
| `POST` | `/admin/riders/:id/deactivate` | `{ reason }` (1–500 characters) | `201`, the rider detail. **Ends the engagement, and is the only thing that does** — a deletion request asks, this answers. `approved`\|`suspended → deactivated`; **an applicant (`applied`, `under_review`, `rejected`) can be deactivated only when they have asked to close their account** — a request is open to every status and this is the only way an admin can answer one, so without that door an applicant's request sat in the deletion queue for ever. Anyone else, and an already-`deactivated` rider, is `409`. **One transaction:** flip the status (re-checked against the row itself, so a rider who takes the request back a moment earlier is not closed on it); stamp `exitedAt` **only for a rider who was ever approved** — it is the gig-worker registry's exit date, and an applicant who never rode has nothing to report, so theirs stays `null` (the status says the account is closed); force offline; withdraw unanswered offers (their jobs return to `unassigned`); **revoke every refresh token** (an access token already issued lives out its own TTL, `JWT_ACCESS_TTL`, 15 minutes by default). **`409` naming the job** ("This rider is mid-delivery on job HKD-… — reassign or cancel it first, then deactivate.") **if a delivery is in flight, and then nothing at all has changed** — status, sessions and offers are all as they were. `reason` is kept as `statusNote` and sent to the rider verbatim ("Your Homekrafted rider account has been closed", `account` category). **It deletes and anonymises nothing** — the profile, documents and history all remain (see **Known gaps**). A deactivated rider can still raise an SOS and ask for their data, and cannot accept an offer. Audited `rider.deactivate` (`{ reason, from, deletionRequested }`). |
| `POST` | `/admin/riders/:id/gov-registered` | — | `201`, the rider detail. **Records that this rider has been reported to the gig-worker registry; it does not report** — there is no registry API here, an operator uploads the export below by hand and then presses this. Stamps `govRegisteredAt`, which the export's `reported_on` column then shows, so the next one is not chased twice. `409` when the rider was **never approved** (nothing to report about an applicant) and `409` when already stamped ("This rider was already marked as reported on <date>."), so a second press cannot move the date the first recorded. A deactivated rider who *was* approved is allowed — their exit is the event being reported. Audited `rider.gov_registered`. |
| `GET` | `/admin/riders/export/gig-registry?from&to` | — | The gig-worker registry hand-off file (the Social Security (Central) Rules ask a platform to report the gig workers it onboards and the ones who leave). `from` and `to` are **both required, `YYYY-MM-DD`, both inclusive, and are IST days**: `from` is 00:00 IST that day and `to` runs through 23:59:59.999 IST, so an onboarding at 01:00 IST is that day's, not the previous UTC day's. `400` with one sentence naming what to send when either is missing ("Send both from and to as dates, like from=2026-09-01&to=2026-09-30."), not a real calendar date (2026-02-31 is refused), or `from` is after `to` ("from must be on or before to."); nothing is audited on a refusal. Response `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="homekrafted-gig-registry-<from>-to-<to>.csv"`, `Cache-Control: no-store` (names, dates of birth, phones), **no byte-order mark** (a portal importer reads line one as column names and a BOM would arrive glued to the first) and `\r\n` line endings, header row first and nothing before it. Its own controller, listed before `GET /admin/riders/:id`, so an admin is never told that a rider called "export" does not exist. Audited `riders.gig_registry_export` with the range and the row count — **never the rows**: the audit log is read by more admins than may download this file. |

**The file.** One row per **onboarding** (`approvedAt` in range) and one per
**exit** (`exitedAt` in range) — a rider who joined and left inside the
window appears twice, which is what the registry's two notifications are —
ordered by date, then onboarding before exit on the same day, then rider id,
so the file is stable between two downloads. Columns, in order:

`event_type` (`onboard`\|`exit`), `event_date` (the IST date), `rider_id`,
`full_name`, `date_of_birth`, `gender`, `phone` (the ten-digit national
number: a `+91` plus ten digits is cut to the ten, because a leading `+` would
also be quote-prefixed as a spreadsheet formula — a wrong number in a
government upload; anything else is passed through minus its `+`),
`aadhaar_last4`, `vehicle_type`, `vehicle_number`, `zone`, `reported_on` (the
IST date of `govRegisteredAt`, or blank). No bank, no address, no documents.
Every cell goes through the shared `toCsv`, so a name that is
`=HYPERLINK(…)` is neutralised exactly as in every other export.

**The column set is unverified.** It is the fields the portal is known to
ask for (name, date of birth, gender, phone, Aadhaar, vehicle, place of work)
arranged as an event log; nobody has yet held the portal's own upload
template, which may name, order or format them differently
(`GIG_REGISTRY_COLUMNS_VERIFIED_AGAINST_PORTAL` is `false`). Check it before
the first upload; it is a one-line change in `gig-registry.ts`.

### Rider contact settings — `GET`/`PATCH /admin/settings`

The two numbers a rider's Help and SOS screens dial and the UPI id a cash
deposit is sent to. **The key is the request field**: each is a
`PlatformSetting` row under the `rider.` prefix, `PATCH /admin/settings`
writes it as given and `RiderSettingsService` reads the same row, so there
is one name all the way down and no mapping to get wrong. `GET
/admin/settings` returns all three (blank string when unset). Never on
`GET /settings/public`.

| Key | Read by | Format | Blank means | Also needs, to change it |
|---|---|---|---|---|
| `rider.supportPhone` | `GET /rider/legal`, `POST /rider/sos` (`supportPhone`) | E.164 | not set — the app hides its call button rather than dial a placeholder | — (`settings` alone; a wrong one costs a rider a phone call, not their money or their safety) |
| `rider.emergencyPhone` | `GET /rider/legal`, `POST /rider/sos` (fallback for a rider with no emergency contact of their own) | E.164 | **`112`**, India's single emergency number | **`riders`** |
| `rider.companyUpiId` | `GET /rider/cash` (`companyUpiId`) | `name@handle` | not set — the app hides the pay button and says to ask support how to deposit | **`finance`** |

- **Validation.** A phone must be E.164 — `+`, a country code that does not
  start with 0, 8–15 digits in all; spaces, hyphens and brackets are stripped
  before it is stored, so what an admin sees after saving is exactly what
  the app dials. A bare `9876543210` (no `+`) is refused: it dials differently
  from every country, and the rider's phone is the one that has to place the
  call. A UPI id is checked for shape only — whether the address exists is
  the bank's business. Caps: 40 characters for a phone, 320 for a UPI id.
  Each refusal is a `400` with one sentence saying what a good value looks
  like and that blank removes it. **A JSON `null` is refused with the same
  sentence** rather than read as "clear it": clearing the number a rider dials
  in an emergency is not something to do on a client's guess. An unknown
  `rider.*` key is still refused, not stored. One bad value refuses the
  whole request.
- **Two of the three need a section beyond `settings`, and only when the
  value actually changes.** `PATCH /admin/settings` is `settings`-scoped, and
  a `settings`-only sub-admin could otherwise type their own UPI id into
  `rider.companyUpiId` — the rider app builds `upi://pay?pa=<that id>`, so
  every cash deposit after it goes to them, the finance boundary crossed from
  a screen that is not finance's — or repoint the number the SOS button
  dials. Without the owning section, a change is `403` with a sentence naming
  it ("The company UPI id is where riders send their cash deposits, so
  changing it needs the finance section as well as settings. Ask an admin
  with the users scope to add it." / "The emergency number is what a rider’s
  SOS button dials, so changing it needs the riders section as well as
  settings. …"). Scopes are read from the database, like `AdminScopeGuard`,
  never the token. The check runs after every value has been validated (a
  bad value is `400` whoever sends it) and before anything is written, so a
  refusal stores **none** of the patch — a commission change sent beside a
  forbidden UPI change is not half-applied. A value **resent unchanged is not
  a change**, so a screen that resends all three on every save does not lock
  a `settings` admin out of the commission rate. It stays one route with one
  scope guard plus this check, rather than a split endpoint under a client
  that already calls it.
- Audited `platform_settings.update`, with the settings as they were and as
  they became.

### Support tickets from a rider

A rider's ticket is the ordinary `POST /support/tickets` with a `category`
(rows in the Support section above): one of `payout`, `cash_deposit`,
`order_problem`, `app_problem`, `safety_accident`, `account_documents`,
`other`, stored only when the caller is a rider. It works for an applicant
with no category (`null`), and a rider writes back on their own ticket and
only their own. On the admin queue (`GET /admin/support/tickets`) each item
carries `category`; there is no filter on it and no ordering that puts
`safety_accident` first, so the desk reads that category the way it reads any
other tag.

### Rate limits

`session-throttle.ts`'s `@UserThrottle` adds a bucket **per verified user
id**, on top of the platform's per-IP limit (`THROTTLE_LIMIT` per
`THROTTLE_TTL_SECONDS`) — it never replaces it. Riders are on mobile data
and Indian carriers put thousands of handsets behind one address, so a per-IP
bucket alone on the safety route would let one rider's presses lock
another's out; and it is a **route-level guard that runs after the global
ones**, because the platform's throttler runs before `JwtAuthGuard` has
verified anything, and a bucket keyed on the bearer string (or an unverified
claim) could be dodged by varying it or used to exhaust a real rider's
budget. Keyed on the user id, a refreshed access token does not hand out a
fresh bucket. Over the limit is `429` `RATE_LIMITED` with a `Retry-After`
header (seconds).

| Route | Budget | Env |
|---|---|---|
| `POST /rider/sos` | 5 per minute per rider | `THROTTLE_SOS_LIMIT` |
| `GET /rider/me/export` | 3 per hour per rider | `THROTTLE_RIDER_EXPORT_LIMIT` |
| `PUT /rider/me/device` and `POST /rider/me/device/unregister` | 30 per hour per rider, **one budget shared by both routes** | `THROTTLE_RIDER_DEVICE_LIMIT` |
| `POST /rider/me/deletion-request` and `.../cancel` | 6 per hour per rider, **one budget shared by both routes** (asking and cancelling in a loop was a way to page every admin — the once-a-day notice is the second lock; an idempotent repeat costs a call too) | `THROTTLE_RIDER_DELETION_LIMIT` |

The windows (one minute, one hour) are not env-tunable.

### Retention

- **Location pings are deleted after 30 days** (`PING_RETENTION_DAYS`) by
  `RiderLocationRetentionService`, on **its own timer** — hourly, the first
  run ten minutes after boot — and reading no dispatch flag. The purge used to
  ride on the dispatch tick, which only runs while `RIDER_DISPATCH_ENABLED` is
  on, so on any box with dispatch off pings were kept for ever, breaking a
  promise the privacy policy makes in writing. It deletes pings recorded
  strictly *before* now − 30 days: exactly 30 days old is still inside. The
  export's `location.retentionDays` reads the same constant, and
  `rider-legal.spec.ts` (client) reads it from the server file, so the policy
  cannot name a different number.
- **Nothing else is purged.** Not the delivery proof rows or files (the
  plan's 180 days is unbuilt, so the privacy text names no period for them),
  not a deactivated rider's profile, documents or history.

### Audit actions the rider fleet writes

| Action | Written by |
|---|---|
| `rider.approve`, `rider.reject`, `rider.suspend`, `rider.reinstate` | the review-queue transitions |
| `rider.deactivate`, `rider.gov_registered` | the compliance actions above |
| `rider.document_review`, `rider.document_view`, `rider.bank_reveal` | a document decision; every read of KYC bytes; `?reveal=bank` |
| `rider.cash_limit`, `rider.cash_adjustment` | `PATCH .../cash-limit`; `PUT .../cash-adjustment` |
| `riders.gig_registry_export` | the CSV download (range and row count only) |
| `sos.acknowledge`, `sos.resolve` | the SOS queue (the resolve note is in the row) |
| `delivery.create`, `delivery.reassign`, `delivery.cancel`, `delivery.override_deliver` | `/admin/deliveries` |
| `delivery.otp_view` | returning the code of a job that has not ended |
| `rider_deposit.verify`, `rider_deposit.reject` | `/admin/rider-deposits` |
| `rider_payout.generate`, `rider_payout.pay`, `rider_payout.reject` | `/admin/rider-payouts` |
| `rider_zone.create` (`starterCells` = how many cells it was given), `rider_zone.update`, `rider_zone.cells_set` | `/admin/riders/zones` |
| `platform_settings.update` | `PATCH /admin/settings`, the three `rider.*` keys included |

### Known gaps and owner decisions — recorded, not built

Each of these is the code's behaviour today. Some are decisions the owner has
not made; none should be "fixed" in passing.

- **SOS recipients are admins holding `riders`, not `support`.** The R4 brief
  said `support`. `SosNotifierService` (and the deletion-request notice) address
  admins who are not suspended and hold `riders`, and `/admin/sos` is
  `riders`-scoped, so a `support`-only admin gets no alert and cannot open the
  queue. Either amend the plan to `riders`, or notify the union and give
  `support` read access. *Owner decision.*
- **A suspended rider mid-delivery keeps the buyer's address and phone** until
  an admin cancels or overrides the job (see the jobs section): suspension
  does not reassign, hide or block. Options are refusing a suspend while a job
  is in flight (awkward: a `picked_up` job cannot be reassigned), hiding the
  drop fields from a non-approved rider, or accepting it and listing the
  in-flight jobs on the suspend response. *Owner decision.*
- **No change-after-approval flow (plan §2.5).** The application form closes
  at approval; there is no route, no re-verification state and no payout hold
  for a change of vehicle, bank/UPI or zone. A support ticket is the only way
  today, and the rider app's "request a change" copy implies a flow that
  does not exist.
- **A parcel whose job ended `failed`, `cancelled` or `returned` can never get
  a second rider.** `DeliveryJob` is unique on `(orderId, vendorId,
  addressId)`, so `POST /admin/deliveries` answers such a parcel `409`
  naming the job instead of handing the dead one back. Redoing a failed drop
  needs a product decision and a schema or flow change.
- **Rejecting a payout blocks regenerating its exact period** (the unique key
  on `(riderId, periodStart, periodEnd)`); only an overlapping *different*
  period is free. Reversing the deduction is what a rejection is for, not
  re-cutting the same window.
- **Delivery proof photos are public files, and nothing purges them** (see the
  jobs section). The plan's 180-day retention is not enforced, and the
  privacy text names no period for them; whether the buyer and the kitchen
  should see them is counsel's call, since the schema comment says they are
  shown to both but no buyer or kitchen route returns one today.
- **No erasure tooling.** `deactivate` deletes and anonymises nothing, and the
  export is a read. Statutory retention for KYC needs a lawyer's answer
  before any row is erased.
- **Aadhaar photographs are not masked server-side.** `RiderDocumentsService`
  sniffs, strips metadata and re-encodes; nothing redacts. The application
  screen tells riders to cover the first 8 digits before photographing the
  card, the privacy text asks the same and says we do not mask it, and the
  admin's pending Aadhaar row tells the reviewer to reject a card that shows
  more; only the last 4 digits of the *typed* number are stored. Whether the
  image should be collected at all is counsel's call.
- **An idempotent replay still writes its audit row and re-notifies.**
  `Idempotency-Key` returns the stored answer, but `verify`
  (`rider_deposit.verify` + the rider's notice), `pay` (`rider_payout.pay` +
  notice), `cash-adjustment` (`rider.cash_adjustment` + notice) and `generate`
  (`rider_payout.generate`) write their audit row — and send their notice —
  outside the keyed transaction, so a replay repeats both. The money is written
  once; the trail and the message are not.
- **The gig-registry column set is unverified** against the government
  portal's template (above).
- **Riders cannot sign in on production until an SMS provider is wired** to
  the OTP — `TWILIO_*` is set on the box and has never sent a message. That is
  config, not code (`docs/LAUNCH-READINESS.md`). Firebase/FCM, call masking,
  live UPI deposit and the Play Store listing are R6.

### How the R4 surface is checked

`server/test/e2e/rider-safety.e2e-spec.ts` (SOS, legal/consents, deletion,
export, deactivate, gov-registered, the registry, retention, the location
guard, going online) and `rider-admin-console.e2e-spec.ts` (the finance and
delivery queues, the settings scope rules, the `no-store` headers) run
against a real Nest app on a real Postgres. Two contract harnesses run the
**clients** against a built server on a scratch database, so a shape here that
drifts fails there: `npm run contract` in `rider/` (the rider app's own API
client) and `npm run contract:admin` in `client/` (the admin panel's
`lib/api`). Structural specs pin what a comment could not: the export's
privacy scan (`rider-export-privacy.spec.ts`), the address-privacy scan
(`rider-address-privacy.spec.ts`), the legal-version parity spec and the
per-IP floor under the per-rider throttle (`rider-throttle-ip-floor.spec.ts`).

## Changed 2026-09-16 (not rider-specific)

- `GET /pincodes/:pincode` also returns **`lat`/`lng`** — the pincode's
  centroid, so a buyer can place themselves by typing six digits instead
  of choosing from a hardcoded area list. It is for positioning a
  **buyer** only; M36 forbids writing it onto `Vendor.lat`/`lng`.
- `GET /categories` and `GET /categories/:slug` now carry **`icon`** and
  **`description`**. Both were columns with no reader, so every browse
  chip and department tile drew the fallback mark.
- `GET /vendors/:slug/products` now filters on **`isAvailable`** as well
  as `PUBLICLY_LISTED`. A listing the HomeKrafter has paused is no longer
  reachable from their public storefront.
- `GET /products` carries **`fulfilment`** and **`isPersonalisable`**, so
  a card can state a dispatch fact instead of a claim.
