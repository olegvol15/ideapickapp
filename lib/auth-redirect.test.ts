import { describe, expect, it } from 'vitest';
import { authLinkErrorPath, safeNextPath } from './auth-redirect';

describe('safeNextPath', () => {
  it('keeps same-origin paths', () => {
    expect(safeNextPath('/auth/reset-password')).toBe('/auth/reset-password');
    expect(safeNextPath('/validate?id=1')).toBe('/validate?id=1');
  });

  it('falls back to / for missing, absolute or protocol-relative targets', () => {
    for (const raw of [
      null,
      '',
      'https://evil.com',
      '//evil.com',
      '/\\evil.com',
    ]) {
      expect(safeNextPath(raw)).toBe('/');
    }
  });
});

describe('authLinkErrorPath', () => {
  it('sends a failed reset link back to the forgot-password form', () => {
    expect(authLinkErrorPath('/auth/reset-password')).toBe(
      '/auth?mode=forgot&error=link_invalid'
    );
  });

  it('sends other failed links to sign-in', () => {
    expect(authLinkErrorPath('/')).toBe('/auth?mode=signin&error=link_invalid');
  });
});
