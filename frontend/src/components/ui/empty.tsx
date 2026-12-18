import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Empty({
  icon,
  title,
  description,
  action,
  secondaryAction,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed border-border bg-card px-6 py-9 text-center',
        className,
      )}
    >
      {icon && (
        <div className="flex size-10 items-center justify-center rounded-full border border-border bg-secondary text-muted-foreground">
          {icon}
        </div>
      )}
      <h3 className="m-0 font-sans text-sm font-semibold text-foreground">{title}</h3>
      <p className="m-0 max-w-md text-[13px] leading-relaxed text-muted-foreground">{description}</p>
      {(action || secondaryAction) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
