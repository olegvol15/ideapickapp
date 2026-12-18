import { createClient } from './server';
import { AppError } from '../errors/app-error';
import { guestBudgetLimiter, type LimitProfile } from '../rate-limit';
import type { Caller } from '../api/caller';
import type { User } from '@supabase/supabase-js';
import type { Ratelimit } from '@upstash/ratelimit';

export async function requireAuth(): Promise<User> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw AppError.authRequired();
  }

  return user;
}

export async function checkRateLimit(
  limiter: Ratelimit,
  userId: string
): Promise<void> {
  const { success, reset } = await limiter.limit(userId);
  if (!success) {
    throw AppError.rateLimit(reset - Date.now());
  }
}

interface LimitCheck {
  limiter: Ratelimit;
  key: string;
  message?: string;
}

const GUEST_LIMIT_MESSAGE =
  'Demo limit reached for today. Sign in for more runs.';
const GUEST_BUDGET_MESSAGE =
  'The demo has reached its daily capacity. Sign in or try again tomorrow.';

function checksFor(caller: Caller, profile: LimitProfile): LimitCheck[] {
  if (!caller.isGuest) {
    return profile.user.map((limiter) => ({ limiter, key: caller.key }));
  }
  return [
    ...profile.guest.map((limiter) => ({
      limiter,
      key: caller.key,
      message: GUEST_LIMIT_MESSAGE,
    })),
    { limiter: guestBudgetLimiter, key: 'global', message: GUEST_BUDGET_MESSAGE },
  ];
}

// Checks every window before consuming any, so a request rejected by one
// limiter does not use up quota in the others.
export async function checkCallerLimits(
  caller: Caller,
  profile: LimitProfile
): Promise<void> {
  const checks = checksFor(caller, profile);

  const remaining = await Promise.all(
    checks.map(({ limiter, key }) => limiter.getRemaining(key))
  );
  const exhausted = remaining.findIndex((r) => r.remaining <= 0);
  if (exhausted !== -1) {
    throw AppError.rateLimit(
      remaining[exhausted].reset - Date.now(),
      checks[exhausted].message
    );
  }

  const results = await Promise.all(
    checks.map(({ limiter, key }) => limiter.limit(key))
  );
  const failed = results.findIndex((r) => !r.success);
  if (failed !== -1) {
    throw AppError.rateLimit(
      results[failed].reset - Date.now(),
      checks[failed].message
    );
  }
}
