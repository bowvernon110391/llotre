/** Loading shells (used by loading.tsx files = Suspense boundaries for per-request pages). */
export function PageSkeleton() {
  return (
    <div className="flex flex-1 flex-col bg-slate-50 dark:bg-slate-950">
      <div className="h-12 bg-trello-dark" />
      <div className="mx-auto w-full max-w-6xl animate-pulse p-4 sm:p-8">
        <div className="mb-4 h-5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-24 rounded-md bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div className="flex h-dvh flex-col bg-trello">
      <div className="h-12 bg-black/25" />
      <div className="flex animate-pulse gap-3 p-3">
        {[5, 3, 4].map((n, i) => (
          <div key={i} className="w-[272px] shrink-0 space-y-2 rounded-xl bg-list/80 p-2">
            <div className="h-5 w-24 rounded bg-slate-300" />
            {Array.from({ length: n }, (_, j) => (
              <div key={j} className="h-10 rounded-lg bg-white/90" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CenteredSkeleton() {
  return <div className="flex flex-1 items-center justify-center bg-slate-100 dark:bg-slate-950" />;
}
