// Kill switch for every AI-backed API route. Read at request time on the
// server, so changing it in Vercel takes effect on the next deploy.
export function isAiDisabled(env: string | undefined = process.env.AI_DISABLED): boolean {
  return ['true', '1', 'yes', 'on'].includes((env ?? '').trim().toLowerCase());
}
