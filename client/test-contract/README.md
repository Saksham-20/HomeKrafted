# Admin contract test: the panel's rider-fleet API layer against the real server

`npm run contract:admin` (from `client/`) proves that the client modules the
admin panel's rider screens call —

    lib/api/admin-riders.ts   admin-sos.ts   admin-zones.ts
    lib/api/admin-deliveries.ts   admin-rider-money.ts

— talk to the real server: the routes exist, the queries mean what the client
thinks they mean, the answers have the shape `lib/types/rider-{admin,fleet,money}.ts`
promise (down to `null` versus missing), and the refusals are sentences a screen
can show. It is the web twin of the app's `rider/test/contract` harness
(`rider/README.md`, "Contract test"), built the same way.

A unit test hands a module a fixture its own author typed. The failures this
looks for are the ones that survive that: a field the server names or nests
differently, `null` where the type says "absent", an empty 200 where an object
was promised, a route nobody ever called. It has already found one
(`AdminSosRider.phone` was typed `string`; the server sends `null` for a rider
who signed up by email).

## Run it

```
cd client
npm run contract:admin                       # boots everything; a few seconds once server/dist is built
npm run contract:admin -- --fresh-db         # the same on a brand-new database, dropped afterwards
npm run contract:admin -- --skip-build       # trust the existing server/dist
npm run contract:admin -- -t "payouts"       # anything after -- goes to jest
npm run contract:admin -- --help
```

Managed mode does, in order: create the scratch database if it is missing
(default `hk_r4_c2`, override with `CONTRACT_DB_NAME`; Postgres at
`CONTRACT_PG_BASE`, default `postgresql://<you>@localhost:5432`), apply **every**
migration with `prisma migrate deploy` (so a migration that does not apply is
found here), rebuild `server/dist` only if it is older than `server/src`, start
`dist/main.js` as a child process on a free port with a **minimal environment**
(no `...process.env`, a temp working directory so no `.env` is read, no
provider keys: every SMS, WhatsApp and email is the logged stub), run the story,
stop the server, and remove the temp directory. `--fresh-db` uses a uniquely
named database and drops it; **a database this run did not create is never
dropped**, and the default one is left in place (the run removes every row it
made and fails if any is left).

### Pointing it at a server you already run (external mode)

```
CONTRACT_API_URL=http://127.0.0.1:4000/api/v1 \
CONTRACT_DATABASE_URL=postgresql://me@localhost:5432/some_scratch_db \
npm run contract:admin
```

`CONTRACT_DATABASE_URL` must be the database **that server** uses, and must be
a scratch one: the run seeds riders, a kitchen, a buyer, orders, deposits and
deliveries into it and deletes them again. The server needs `THROTTLE_LIMIT`,
`THROTTLE_AUTH_LIMIT` and `THROTTLE_REVIEWS_LIMIT` raised (the run makes a few
hundred calls from one address) and no provider keys. It does **not** need
`RIDER_DISPATCH_ENABLED` (the run expects a dispatched job to stay `unassigned`
until an admin acts; a running dispatch loop would race the story) and does not
need the scoped OTP bypass (the admin signs in with an email and password).
Files uploaded to that server's `RIDER_KYC_DIR` are named by rider id and are
not removed by the run.

## What it does

One story, in order (`admin-fleet.contract.ts`, 90 steps): an operator works the
rider queue, reads a rider and a KYC photo, decides on documents and on riders,
adjusts a rider's cash, verifies and rejects deposits, generates and pays and
rejects payouts, works the SOS queue, edits zones, dispatches and reassigns and
cancels and overrides deliveries (a cash-on-delivery override has to say whether the rider collected the cash, and the answer is read back off the rider's ledger), deactivates a rider who asked to leave,
downloads the gig-worker registry, edits the three rider settings, and then does
the parts of it a sub-admin may not. Steps share state, so a step after a failed
one reports "not run: an earlier step failed" and only the first carries the real
error.

Every call goes through the client's **real** `lib/api/*.ts`, the real
`lib/api/http.ts` (single-flight refresh, `Idempotency-Key`, error mapping) and the
real `lib/auth/session.ts` over a `localStorage` shim. `http.ts`, `session.ts` and
`unreachable.ts` are not modified or replaced. Only what Node lacks is stubbed
(`support/browser.ts`): `window`, `localStorage`, `navigator.locks` (a real
named-lock queue), `document.cookie`, and `window.location.href`, recorded so a
test can say "the browser would have been sent to `/login`".

Each response is checked three ways:

1. **Shape** (`support/shapes.ts`): a checker per response, each typed as
   `Check<TheClientType>`, so a type that moves makes the checker fail to compile
   and a payload that moves makes it fail at run time. `t.optional` means the key
   may be *missing* and `null` is a disagreement; `t.nullable` means present and
   possibly `null`. `support/shape.ts` is the checker; `shape.spec.ts` tests it.
2. **Effect**, read independently: the database (an SQL count, never the server's
   own summary code), or the raw HTTP response the wrapper hides (a header, a status).
   The run never asks the module under test whether it worked.
3. **Refusal**: status and the sentence, for every guard the screens branch on.

Expected figures are worked out by hand from the numbers in `support/seed.ts` and
the steps above them, and written next to the assertion (a number recorded from a
run would lock in a bug).

### Nothing is missed

- **Routes.** `support/routes.ts` reads the five modules' source (comments stripped
  with the repo's own `lib/testing/strip-comments`) and derives every route they can
  call: 36 today. The last steps fail if any was not answered with a **2xx** (a
  refusal proves an error path, not the payload a screen renders), matching each
  request to the most specific template so `GET /admin/riders/zones` is not credited
  to `GET /admin/riders/:id`. A path written a way the scanner does not understand
  **throws** instead of being skipped. `routes.spec.ts` tests the scanner.
- **Functions.** The modules are wrapped in a `Proxy` (`support/coverage.ts`); every
  exported function (40) must have been called.
- **No 5xx** at all, and the browser was never redirected except by the one step
  that provokes it.

### Left as it was found

Cleanup (`support/db.ts`) starts from the few rows the run created on purpose
(users, kitchens, orders, a zone) and **walks the foreign keys** to find what else
must go, then compares every table's row count with the count taken before the run.
A row it did not know about fails the run. The three `rider.*` settings the story
edits, the idempotency keys and the uploaded photos are restored or removed.

### Known defects are pinned, not hidden

`pinnedDefect(what, actual, today, correct)` (`support/story.ts`) passes while the
server does the wrong thing it does today, and **throws the moment it does the right
thing**, asking for the pin to be deleted and the assertion made strict. Each one is
also listed in the run report. Today: a replayed `Idempotency-Key` returns the stored
result but still writes its audit row and still notifies (deposit verify, payout
pay, cash adjustment).

## Files

```
test-contract/
  admin-fleet.contract.ts   the story
  shape.spec.ts             the shape checker's own tests      (no server needed)
  routes.spec.ts            the route scanner's own tests      (no server needed)
  setup.ts                  runs before the client is imported: URL, mock switch off, recorder, browser shim
  support/
    env.ts        where the run points (CONTRACT_API_URL, CONTRACT_DATABASE_URL)
    browser.ts    the browser globals http.ts / session.ts need
    http-log.ts   records the client's own requests (method, path, query, status, Idempotency-Key)
    shape.ts      the checker         shapes.ts   one checker per response
    routes.ts     routes and functions read from source, and the coverage check
    coverage.ts   which functions were called
    admin.ts      raw HTTP as an operator, and admin accounts with chosen scopes
    seed.ts       riders, kitchen, buyer, orders, deposits, jobs, SOS rows
    db.ts         Prisma (borrowed from server/node_modules), row counts, FK-walking cleanup
    story.ts      step(), refusal(), expectEcho(), pinnedDefect()
    csv.ts images.ts
jest.contract.config.js     the separate jest project (one worker, sequential)
scripts/contract-admin.mjs  the runner
../server/scripts/contract-server.mjs   boots the built API on a scratch database
```

`shape.spec.ts` and `routes.spec.ts` are also matched by the client's ordinary
`npx jest` (`jest.config.js` lists this directory in `roots`); they read source
files and need no server, no database and no browser shim, so they add well under
a second. The story is `*.contract.ts`, which the ordinary glob does not match.

## Rules

- **Never edit `http.ts`, `session.ts` or `unreachable.ts` to make this pass.** The
  point is that they are the real ones. Stub a browser global in `support/browser.ts`.
- **Add a route or a function to a module and this fails** until a step reaches it.
  Teach `routes.ts` (and add a case to `routes.spec.ts`) a new way of writing a path
  rather than skipping it.
- **Fix a one-sided mismatch on the smaller side.** A wrong client type or a mapper
  that disagrees with the type is fixed where it is; a defect in shared server
  behaviour is pinned with `pinnedDefect` and written up.
- **Contract harnesses share code by copying.** `rider/test/contract` (the app) and
  this directory (the panel) each carry their own `db.ts`, `story.ts`, `shape.ts`
  and cleanup. `rider/` compiles no `client/lib` and `client/` must not import from
  `rider/`, so there is no honest place to share them from. `server/scripts/
  contract-server.mjs` is the boot logic factored out for the next harness;
  `rider/scripts/contract-run.mjs` still carries the copy it was written with. A fix
  to one belongs in the other.
- **Time.** Payout periods are whole IST days counted back from today (a period must
  end before today, so the story cuts periods that ended 7 to 30 days ago). A run that
  straddles IST midnight could see "today" move; it is a negligible window and a
  rerun clears it.

## What this does not prove

It proves the client's API layer and the server agree. It does not render a screen,
open a browser or run on a device; the components that call these modules are
covered by their own specs and by `e2e/`.
