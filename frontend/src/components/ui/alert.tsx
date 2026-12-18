import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type AlertVariant = 'info' | 'ok' | 'warn' | 'err';

const ALERT_CLS: Record<AlertVariant, string> = {
  info: 'border-l-primary',
  ok: 'border-l-ok',
  warn: 'border-l-warn',
  err: 'border-l-destructive',
};

export function Alert({
  variant = 'info',
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: AlertVariant }) {
  return (
    <div
      role={variant === 'err' || variant === 'warn' ? 'alert' : 'note'}
      className={cn(
        'rounded-r-lg border border-border border-l-[3px] bg-muted px-3.5 py-2.5 text-[13.5px] leading-relaxed text-foreground',
        ALERT_CLS[variant],
        className,
      )}
      {...props}
    />
  );
}

