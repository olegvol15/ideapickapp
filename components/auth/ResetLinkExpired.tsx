import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function ResetLinkExpired() {
  return (
    <div className="space-y-4 text-center">
      <p className="text-sm text-muted-foreground">
        This reset link has expired, was already used, or was opened in a
        different browser. Request a new one to continue.
      </p>
      <Button asChild className="w-full">
        <Link href="/auth?mode=forgot">Request a new link</Link>
      </Button>
    </div>
  );
}
