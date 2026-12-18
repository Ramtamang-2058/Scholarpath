import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type BadgeVariant = 'default' | 'ok' | 'warn' | 'err' | 'soft';

const VARIANT_CLS: Record<BadgeVariant, string> = {
  default: 'border-border bg-secondary text-muted-foreground',
  ok: 'border-ok bg-transparent text-ok',
  warn: 'border-warn bg-transparent text-warn',
  err: 'border-destructive bg-transparent text-destructive',
  soft: 'border-transparent bg-accent text-accent-foreground',
};

export function Badge({
  className,
  variant = 'default',
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: BadgeVariant }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums',
        VARIANT_CLS[variant],
        className,
      )}
      {...props}
    />
  );
}
