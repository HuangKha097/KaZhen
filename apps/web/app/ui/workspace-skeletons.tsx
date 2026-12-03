import { SkeletonBlock, SkeletonStatus } from "./loading-state";

export function LessonCardsSkeleton({ label }: { label: string }) {
  return (
    <SkeletonStatus label={label}>
      <div className="lesson-feed lesson-feed-skeleton">
        {[0, 1].map(index => (
          <div className="content-card lesson-card" key={index}>
            <div className="lesson-card-main">
              <div className="content-card-header">
                <SkeletonBlock className="h-[26px] w-32 rounded-full" />
                <SkeletonBlock className="h-3 w-6" />
              </div>
              <div className="content-card-body space-y-2">
                <SkeletonBlock className="h-6 w-3/4" />
                <SkeletonBlock className="h-3 w-2/3" />
              </div>
            </div>
            <div className="content-card-footer">
              <SkeletonBlock className="h-11 w-28 rounded-full" />
              <SkeletonBlock className="h-11 w-28 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </SkeletonStatus>
  );
}

export function LessonReaderSkeleton({ label, guest }: { label: string; guest: boolean }) {
  return (
    <SkeletonStatus label={label}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <SkeletonBlock className="h-11 w-44 rounded-xl" />
          <div className="flex gap-2">
            <SkeletonBlock className="h-7 w-20 rounded-full" />
            <SkeletonBlock className="h-7 w-8 rounded-full" />
          </div>
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-card">
          <SkeletonBlock className="h-8 w-3/5 sm:h-9" />
          <SkeletonBlock className="mt-2 h-6 w-4/5" />
        </div>
        {guest && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-mint/70 bg-mint/20 p-4">
            <div className="flex w-full max-w-xl items-center gap-3 lg:w-2/3">
              <SkeletonBlock className="size-8 shrink-0 rounded-full" />
              <div className="w-full space-y-2">
                <SkeletonBlock className="h-3 w-full" />
                <SkeletonBlock className="h-3 w-3/4" />
              </div>
            </div>
            <SkeletonBlock className="h-11 w-24 rounded-xl" />
          </div>
        )}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.15fr)]">
          <div className="space-y-5 rounded-2xl bg-white p-6 shadow-card">
            <div className="flex items-center gap-2.5 border-b border-line/60 pb-4">
              <SkeletonBlock className="size-8 rounded-xl" />
              <SkeletonBlock className="h-6 w-40" />
            </div>
            <SkeletonBlock className="h-9 w-3/4 rounded-xl" />
            <SkeletonBlock className="h-24 w-full rounded-xl" />
          </div>
          <div className="space-y-5 rounded-2xl bg-white p-6 shadow-card">
            <SkeletonBlock className="h-6 w-40" />
            <SkeletonBlock className="h-16 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </SkeletonStatus>
  );
}

export function PracticeSkeleton({ label }: { label: string }) {
  return (
    <SkeletonStatus label={label}>
      <div className="space-y-5">
        <div className="space-y-5 rounded-2xl bg-white p-4 shadow-card sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <SkeletonBlock className="size-11 rounded-xl" />
              <div className="space-y-2">
                <SkeletonBlock className="h-5 w-28 rounded-full" />
                <SkeletonBlock className="h-5 w-40" />
              </div>
            </div>
            <div className="flex gap-2">
              <SkeletonBlock className="h-10 w-20 rounded-xl" />
              <SkeletonBlock className="h-10 w-20 rounded-xl" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between gap-2">
              <SkeletonBlock className="h-4 w-28" />
              <SkeletonBlock className="h-4 w-20" />
            </div>
            <SkeletonBlock className="h-2 w-full rounded-full" />
          </div>
        </div>
        <div className="space-y-5 rounded-2xl bg-white p-5 shadow-card sm:p-6">
          <SkeletonBlock className="h-6 w-2/3 sm:w-2/5" />
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, index) => <SkeletonBlock key={index} className="h-14 rounded-xl" />)}
          </div>
        </div>
      </div>
    </SkeletonStatus>
  );
}

export function ProfileSkeleton({ label }: { label: string }) {
  return (
    <SkeletonStatus label={label}>
      <div className="space-y-6">
        <div className="profile-hero-gradient flex flex-col gap-4 rounded-3xl border border-line/80 p-6 shadow-card sm:flex-row sm:items-center sm:gap-5 sm:p-8">
          <SkeletonBlock className="size-20 shrink-0 rounded-full" />
          <div className="space-y-2">
            <SkeletonBlock className="h-8 w-44 sm:h-9" />
            <SkeletonBlock className="h-5 w-32" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="surface space-y-2 p-4">
              <div className="flex items-center gap-2.5">
                <SkeletonBlock className="size-10 shrink-0 rounded-2xl" />
                <SkeletonBlock className="h-5 w-14" />
              </div>
              <SkeletonBlock className="h-3 w-3/4" />
            </div>
          ))}
        </div>
        <div className="surface space-y-4 p-5 sm:p-6">
          <SkeletonBlock className="h-6 w-40" />
          <SkeletonBlock className="h-16 w-full rounded-xl" />
        </div>
      </div>
    </SkeletonStatus>
  );
}

export function WorkspaceTabsSkeleton({ count }: { count: number }) {
  return (
    <div className="ux-segmented-tabs" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className="ux-segmented-tab"><SkeletonBlock className="h-4 w-20" /></span>
      ))}
    </div>
  );
}
