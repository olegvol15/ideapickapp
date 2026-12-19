export const AUTH_LINK_ERROR = 'link_invalid';

// Only same-origin paths: "//host" and "/\host" are treated by browsers as
// other origins, which would make the auth callbacks an open redirect.
export function safeNextPath(raw: string | null): string {
  if (
    !raw ||
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    raw.startsWith('/\\')
  ) {
    return '/';
  }
  return raw;
}

export function authLinkErrorPath(next: string): string {
  const mode = next.startsWith('/auth/reset-password') ? 'forgot' : 'signin';
  return `/auth?mode=${mode}&error=${AUTH_LINK_ERROR}`;
}
