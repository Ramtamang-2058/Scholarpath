import { Skeleton } from './skeleton';

export function ProjectsSkeleton() {
  return (
    <main className="page-wrap" aria-busy="true" aria-label="Loading projects">
      <div className="top">
        <div className="flex min-w-0 w-full max-w-md flex-col gap-2">
          <Skeleton className="h-7 w-40 max-w-full" />
          <Skeleton className="h-4 w-full" />
        </div>
        <div className="row">
          <Skeleton className="h-8 w-44 max-w-full" />
          <Skeleton className="h-8 w-24" />
        </div>
      </div>
      <div className="grid2">
        <div className="card flex min-w-0 flex-col gap-3">
          <Skeleton className="h-6 w-36 max-w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-9.5 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-9.5 w-full" />
          <Skeleton className="h-9.5 w-full" />
        </div>
        <div className="flex min-w-0 flex-col gap-2.5">
          <Skeleton className="h-6 w-32 max-w-full" />
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="card flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-3.5 w-4/5" />
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-5 w-20" />
                </div>
              </div>
              <Skeleton className="size-8 shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="flex min-h-screen bg-background" aria-busy="true" aria-label="Loading research workspace">
      <aside className="hidden w-[262px] shrink-0 border-r border-border bg-muted p-4 md:flex md:flex-col md:gap-3">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-4 w-44" />
        <div className="mt-3 flex flex-col gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="studio-bar">
          <div className="studio-bar-left">
            <Skeleton className="h-5 w-40" />
          </div>
          <div className="studio-bar-right">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-20" />
          </div>
        </header>
        <main className="main">
          <div className="top">
            <div className="flex min-w-0 w-full max-w-md flex-col gap-2">
              <Skeleton className="h-5 w-36 max-w-full" />
              <Skeleton className="h-8 w-64 max-w-full" />
              <Skeleton className="h-4 w-full" />
            </div>
            <Skeleton className="h-9 w-36" />
          </div>
          <div className="card flex flex-col gap-3">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}

export function AdminSkeleton() {
  return (
    <div className="studio-shell" aria-busy="true" aria-label="Connecting to Master Control">
      <header className="studio-bar">
        <div className="studio-bar-left">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-24" />
        </div>
        <div className="studio-bar-right">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-28" />
        </div>
      </header>
      <main className="main">
        <div className="top">
          <div className="flex min-w-0 w-full max-w-md flex-col gap-2">
            <Skeleton className="h-5 w-44 max-w-full" />
            <Skeleton className="h-8 w-64 max-w-full" />
          </div>
          <Skeleton className="h-8 w-32" />
        </div>
        <div className="kpi-grid">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="card kpi-card flex min-w-0 flex-col gap-2">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-7 w-14" />
              <Skeleton className="h-3 w-28" />
            </div>
          ))}
        </div>
        <div className="card flex min-w-0 flex-col gap-3">
          <Skeleton className="h-6 w-48 max-w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </main>
    </div>
  );
}
