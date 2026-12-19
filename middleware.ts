import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getSupabaseEnv } from '@/lib/supabase/config';
import { isAiDisabled } from '@/lib/ai-flag';
import { AppError } from '@/lib/errors/app-error';

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    // 'strict-dynamic' lets nonce-whitelisted scripts load further scripts.
    // 'unsafe-eval' is needed in dev for Next.js hot-reload; omitted in prod.
    // 'self' is a fallback for browsers that don't support strict-dynamic.
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'self'${isDev ? " 'unsafe-eval'" : ''}`,
    // Framer Motion and Radix UI inject inline styles; fonts come from Google.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: https:",
    // Supabase auth + DB (REST and realtime websocket).
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

const MAX_BODY_BYTES = 100 * 1024;
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

// Handlers on these routes accept guests and apply per-IP limits themselves.
const PUBLIC_API_ROUTES = new Set([
  '/api/generate',
  '/api/validate',
  '/api/refine',
  '/api/health',
]);

// Same body shape as route handlers (lib/errors/api-handler.ts) so the client
// handles middleware rejections like any other API error.
function apiError(err: AppError): NextResponse {
  return NextResponse.json(
    {
      status: 'error',
      code: err.errorCode,
      message: err.message,
      data: err.payload,
    },
    { status: err.statusCode, headers: err.headers }
  );
}

export async function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');

  // Forward the nonce on the request so Server Components can read it via
  // headers(). We must include it in every NextResponse.next({ request })
  // call — including the one Supabase may make inside setAll.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);

  let supabaseResponse = NextResponse.next({
    request: { headers: requestHeaders },
  });

  const { url, anonKey } = getSupabaseEnv();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        // Supabase recreates the response here — re-attach the nonce header
        // so it isn't lost.
        supabaseResponse = NextResponse.next({
          request: { headers: requestHeaders },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refresh the session — required for Server Component auth to work.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isApiRoute =
    pathname.startsWith('/api/') && !pathname.startsWith('/api/auth/');

  // Every app API route except /api/health calls the AI provider.
  if (isApiRoute && pathname !== '/api/health' && isAiDisabled()) {
    return apiError(AppError.aiDisabled());
  }

  if (isApiRoute && BODY_METHODS.has(request.method)) {
    const declared = Number(request.headers.get('content-length') ?? NaN);
    if (!Number.isFinite(declared)) {
      return apiError(AppError.lengthRequired());
    }
    if (declared > MAX_BODY_BYTES) {
      return apiError(AppError.payloadTooLarge());
    }
  }

  if (!user && isApiRoute && !PUBLIC_API_ROUTES.has(pathname)) {
    return apiError(AppError.authRequired());
  }

  const PROTECTED_PAGES = ['/ideas', '/workspace', '/roadmap'];
  if (
    !user &&
    PROTECTED_PAGES.some((p) => request.nextUrl.pathname.startsWith(p))
  ) {
    return NextResponse.redirect(new URL('/auth', request.url));
  }

  // /onboarding: requires auth; bounce away if already completed
  if (request.nextUrl.pathname.startsWith('/onboarding')) {
    if (!user) return NextResponse.redirect(new URL('/auth', request.url));
    if (user.user_metadata?.onboarding_completed) {
      return NextResponse.redirect(new URL('/', request.url));
    }
  }

  // Set the per-request CSP on whatever response Supabase ended up with.
  supabaseResponse.headers.set('Content-Security-Policy', buildCsp(nonce));

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
