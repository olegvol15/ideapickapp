import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();

type Window = Parameters<typeof Ratelimit.slidingWindow>[1];

function limiter(prefix: string, tokens: number, window: Window): Ratelimit {
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(tokens, window),
    prefix,
  });
}

export interface LimitProfile {
  user: Ratelimit[];
  guest: Ratelimit[];
}

// Signed-in limits are per user; guest limits are per IP.
export const LIMITS = {
  generate: {
    user: [limiter('rl:generate', 15, '1 h'), limiter('rl:generate:daily', 50, '24 h')],
    guest: [limiter('rl:guest:generate', 1, '24 h')],
  },
  validate: {
    user: [limiter('rl:validate', 30, '1 h'), limiter('rl:validate:daily', 100, '24 h')],
    guest: [limiter('rl:guest:validate', 1, '24 h')],
  },
  refine: {
    user: [limiter('rl:refine', 30, '1 h')],
    guest: [limiter('rl:guest:refine', 10, '24 h')],
  },
  content: {
    user: [limiter('rl:content', 30, '1 h')],
    guest: [limiter('rl:guest:content', 10, '24 h')],
  },
  roadmap: {
    user: [limiter('rl:roadmap', 20, '1 h')],
    guest: [limiter('rl:guest:roadmap', 5, '24 h')],
  },
  expand: {
    user: [limiter('rl:expand', 40, '1 h')],
    guest: [limiter('rl:guest:expand', 15, '24 h')],
  },
} satisfies Record<string, LimitProfile>;

const DEFAULT_GUEST_DAILY_BUDGET = 40;

export function parseGuestBudget(raw: string | undefined): number {
  const value = Number.parseInt(raw ?? '', 10);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_GUEST_DAILY_BUDGET;
}

// Shared across every guest so a public demo has a hard daily ceiling on AI spend.
export const guestBudgetLimiter = limiter(
  'rl:guest:budget',
  parseGuestBudget(process.env.GUEST_DAILY_BUDGET),
  '24 h'
);

export const exploreIdeasLimiter = limiter('rl:explore-ideas', 20, '1 h');

export const quickValidateLimiter = limiter('rl:quick-validate', 30, '1 h');
