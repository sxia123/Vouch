export function FeedSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading squad feed">
      {/* Story tray skeleton */}
      <div className="bg-surface border-hairline flex items-center gap-4 overflow-hidden rounded-2xl border p-4">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="flex shrink-0 flex-col items-center gap-2">
            <div className="skeleton h-16 w-16 rounded-full" />
            <div className="skeleton h-2.5 w-12 rounded-full" />
          </div>
        ))}
      </div>

      {/* Receipt card skeletons */}
      {[0, 1].map((idx) => (
        <div
          key={idx}
          className="bg-surface border-hairline overflow-hidden rounded-2xl border"
        >
          {/* Card header */}
          <div className="flex items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <div className="skeleton h-9 w-9 shrink-0 rounded-full" />
              <div className="space-y-2">
                <div className="skeleton h-3 w-28 rounded-full" />
                <div className="skeleton h-2.5 w-20 rounded-full" />
              </div>
            </div>
            <div className="skeleton h-6 w-16 rounded-full" />
          </div>

          {/* Proof canvas area */}
          <div className="skeleton h-72 w-full" />

          {/* Actions & caption */}
          <div className="space-y-4 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="skeleton h-8 w-20 rounded-full" />
                <div className="skeleton h-8 w-16 rounded-full" />
              </div>
              <div className="skeleton h-8 w-8 rounded-full" />
            </div>

            <div className="space-y-2">
              <div className="skeleton h-3 w-3/4 rounded-full" />
              <div className="skeleton h-3 w-1/2 rounded-full" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function LeaderboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading squad leaderboard">
      {/* Header skeleton */}
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="skeleton h-6 w-44 rounded-lg" />
          <div className="skeleton h-3 w-64 rounded-full" />
        </div>
        <div className="skeleton h-10 w-36 rounded-xl" />
      </div>

      {/* Co-op target card skeleton */}
      <div className="bg-surface border-hairline space-y-4 rounded-2xl border p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="skeleton h-3 w-28 rounded-full" />
            <div className="skeleton h-7 w-40 rounded-lg" />
          </div>
          <div className="skeleton h-7 w-20 rounded-full" />
        </div>
        <div className="skeleton h-2.5 w-full rounded-full" />
        <div className="flex items-center justify-between">
          <div className="skeleton h-3 w-24 rounded-full" />
          <div className="skeleton h-3 w-28 rounded-full" />
        </div>
      </div>

      {/* Ranked rows skeleton */}
      <div className="bg-surface border-hairline divide-hairline divide-y overflow-hidden rounded-2xl border">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-4">
              <div className="skeleton h-5 w-6 rounded-md" />
              <div className="skeleton h-11 w-11 shrink-0 rounded-full" />
              <div className="space-y-2">
                <div className="skeleton h-3.5 w-32 rounded-full" />
                <div className="skeleton h-2.5 w-24 rounded-full" />
              </div>
            </div>
            <div className="space-y-2 text-right">
              <div className="skeleton ml-auto h-4 w-16 rounded-full" />
              <div className="skeleton ml-auto h-2.5 w-12 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
