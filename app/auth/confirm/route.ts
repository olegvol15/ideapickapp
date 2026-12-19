import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { authLinkErrorPath, safeNextPath } from '@/lib/auth-redirect';
import { logger } from '@/lib/logger';

const OTP_TYPES: readonly EmailOtpType[] = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
];

// Target of the Supabase email templates ({{ .TokenHash }} links). Unlike the
// PKCE code in /auth/callback, a token hash works in any browser or device.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const next = safeNextPath(searchParams.get('next'));

  if (!tokenHash || !type || !OTP_TYPES.includes(type)) {
    return NextResponse.redirect(`${origin}${authLinkErrorPath(next)}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    type,
    token_hash: tokenHash,
  });
  if (error) {
    logger.warn(
      { error: error.message, type },
      'Auth email link verification failed'
    );
    return NextResponse.redirect(`${origin}${authLinkErrorPath(next)}`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
