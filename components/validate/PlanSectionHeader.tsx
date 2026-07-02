import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type PlanSectionAccent = 'brand' | 'amber' | 'emerald';

interface PlanSectionHeaderProps {
  icon: LucideIcon;
  label: string;
  accent: PlanSectionAccent;
  count?: number;
  hint?: string;
  action?: ReactNode;
}

const ACCENT_CHIP: Record<PlanSectionAccent, string> = {
  brand: 'bg-brand/10 text-brand',
  amber: 'bg-amber-400/10 text-amber-400',
  emerald: 'bg-emerald-400/10 text-emerald-400',
};

export function PlanSectionHeader({
  icon: Icon,
  label,
  accent,
  count,
  hint,
  action,
}: PlanSectionHeaderProps) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
          ACCENT_CHIP[accent]
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold text-foreground">{label}</span>
        {hint && (
          <span className="text-[11px] text-muted-foreground/50">{hint}</span>
        )}
      </div>
      {typeof count === 'number' && (
        <span className="rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
          {count}
        </span>
      )}
      <span
        aria-hidden
        className="h-px flex-1 bg-gradient-to-r from-border to-transparent"
      />
      {action}
    </div>
  );
}
