import type { User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export interface Caller {
  key: string;
  isGuest: boolean;
  user: User | null;
}

// x-real-ip is set by Vercel's edge and cannot be spoofed by the client there;
// x-forwarded-for is only a fallback for other hosts and local dev.
export function guestKey(headers: Headers): string {
  const ip =
    headers.get('x-real-ip')?.trim() ||
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';
  return `ip:${ip}`;
}

export async function resolveCaller(req: Request): Promise<Caller> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) return { key: user.id, isGuest: false, user };
  return { key: guestKey(req.headers), isGuest: true, user: null };
}
