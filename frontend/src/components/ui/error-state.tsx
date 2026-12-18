import { AlertCircle, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  secondaryAction,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryAction?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-2.5 rounded-[10px] border border-destructive/40 bg-card px-6 py-8 text-center',
        className,
      )}
    >
      <div className="flex size-10 items-center justify-center rounded-full border border-destructive/30 bg-secondary text-destructive">
        <AlertCircle className="size-5" aria-hidden="true" />
      </div>
      <h3 className="m-0 font-sans text-sm font-semibold text-foreground">{title}</h3>
      <p className="m-0 max-w-md text-[13px] leading-relaxed text-muted-foreground">{message}</p>
      {(onRetry || secondaryAction) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {retryLabel}
            </Button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

