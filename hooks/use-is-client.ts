'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

// False during SSR and hydration, true afterwards: gates reads of browser-only
// storage so server and client markup match.
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
