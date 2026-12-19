'use client';

import Link from 'next/link';
import { useAuth } from '@/context/auth';

export function DemoBanner() {
  const { user, loading } = useAuth();
  if (loading || user) return null;

  return (
    <div className="relative z-10 border-b border-accent-hi bg-accent-lo px-4 py-2 text-center text-xs text-ink-2">
      Demo mode: one free brainstorm and one validation per day.{' '}
      <Link href="/auth" className="font-medium text-accent-brand hover:underline">
        Sign in
      </Link>{' '}
      to save your ideas and get more runs.
    </div>
  );
}
