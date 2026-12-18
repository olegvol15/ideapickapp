import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { AppError } from '@/lib/errors/app-error';
import { withErrorHandling } from '@/lib/errors/api-handler';

// Hit daily by the Vercel cron in vercel.json: a real database query keeps the
// free Supabase project from being paused for inactivity.
export const GET = withErrorHandling(async (req: NextRequest) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    throw AppError.authRequired();
  }

  const supabase = await createClient();
  const { error } = await supabase.from('generations').select('id').limit(1);
  if (error) throw AppError.internal(`Database check failed: ${error.message}`);

  return NextResponse.json({ status: 'ok' });
});
