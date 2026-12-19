import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { authLinkErrorPath, safeNextPath } from '@/lib/auth-redirect';
import { logger } from '@/lib/logger';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = safeNextPath(searchParams.get('next'));

  if (searchParams.get('error') || !code) {
    logger.warn(
      {
        error:
          searchParams.get('error_description') ?? searchParams.get('error'),
      },
      'Auth callback without a usable code'
    );
    return NextResponse.redirect(`${origin}${authLinkErrorPath(next)}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    logger.warn({ error: error.message }, 'Auth code exchange failed');
    return NextResponse.redirect(`${origin}${authLinkErrorPath(next)}`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
