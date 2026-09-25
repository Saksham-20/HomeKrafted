import { createHash } from 'node:crypto';
import { applyDecorators, CanActivate, ExecutionContext, Injectable, SetMetadata, UseGuards } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectThrottlerStorage, ThrottlerException, ThrottlerStorage } from '@nestjs/throttler';

/**
 * A per-rider limit for the few rider routes that must not be counted per
 * IP alone: `POST /rider/sos`, `GET /rider/me/export` and the two
 * deletion-request routes.
 *
 * **Why an IP bucket alone is wrong for these.** Riders are on mobile data,
 * and Indian carriers put thousands of handsets behind one address; an IP
 * bucket of five a minute on the *safety* route would let another rider's
 * presses lock this rider's SOS out. So they also need a bucket per caller.
 *
 * **Why it is a guard on the route and not a `@Throttle` tracker.** The
 * platform's `ThrottlerGuard` is the first global guard, so it runs
 * *before* `JwtAuthGuard` has verified anything. A `@Throttle` override on
 * the `default` throttler replaces the IP bucket outright, and its tracker
 * can only read what arrived on the request: keyed on the bearer string, any
 * caller who varied it on every request (it was never checked) got a fresh
 * bucket each time — no limit at all — and wrote a new entry into the
 * limiter's in-memory storage each time. Keyed on an unverified claim it is
 * worse: anybody could exhaust a real rider's SOS budget by typing their id
 * into a forged token.
 *
 * A route-level guard runs *after* every global guard, so `request.user` is
 * the verified caller. This one therefore:
 *  - **adds** a bucket per rider and **leaves the per-IP one in force** —
 *    the routes carry no `@Throttle` at all, so `ThrottlerGuard` still
 *    counts them at the platform's per-IP limit;
 *  - is keyed on the verified **user id**, so a refreshed access token does
 *    not hand out a fresh bucket (the "3 exports an hour" cap is real);
 *  - is only ever reached by a request that already passed authentication,
 *    so garbage credentials cannot create buckets in the storage.
 *
 * It uses the same `ThrottlerStorage` as the global guard, so counting,
 * blocking and expiry behave exactly the same.
 */
export interface UserThrottleOptions {
  /** Names the bucket. Two routes with the same name share one budget. */
  name: string;
  limit: number;
  ttlMs: number;
}

const USER_THROTTLE_KEY = 'rider:user-throttle';

/** The storage key: hashed like the platform guard's, and prefixed by the bucket name so two limits never share a counter. */
export function userThrottleKey(name: string, subject: string): string {
  return createHash('sha256').update(`user-throttle:${name}:${subject}`).digest('hex');
}

@Injectable()
export class UserThrottleGuard implements CanActivate {
  constructor(
    @InjectThrottlerStorage() private readonly storage: ThrottlerStorage,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.get<UserThrottleOptions | undefined>(USER_THROTTLE_KEY, context.getHandler());
    if (!options) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<{ user?: { userId?: string }; ip?: string }>();
    // A route with this guard is never public, so a verified user is always
    // there. If it ever is not, count the IP rather than let the request
    // through uncounted.
    const subject = req.user?.userId ? `user:${req.user.userId}` : `ip:${String(req.ip ?? 'unknown')}`;

    const record = await this.storage.increment(
      userThrottleKey(options.name, subject),
      options.ttlMs,
      options.limit,
      options.ttlMs,
      options.name,
    );
    if (record.isBlocked) {
      http.getResponse<{ header: (name: string, value: number) => void }>().header('Retry-After', record.timeToBlockExpire);
      throw new ThrottlerException();
    }
    return true;
  }
}

/** Puts a per-rider limit on a route, in addition to the platform's per-IP one. */
export function UserThrottle(options: UserThrottleOptions) {
  return applyDecorators(SetMetadata(USER_THROTTLE_KEY, options), UseGuards(UserThrottleGuard));
}
