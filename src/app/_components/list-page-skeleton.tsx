import { Skeleton } from "@/components/ui/skeleton";
import { LoadingStatus, delayedFadeIn } from "./loading-status";
import { WorkspaceHeaderBar } from "./workspace-header";

// Varied widths, some with an excerpt, so it reads like a real list.
const ROWS = [
  { title: "w-2/5", excerpt: "w-3/5" },
  { title: "w-1/4", excerpt: null },
  { title: "w-1/3", excerpt: "w-1/2" },
  { title: "w-2/5", excerpt: null },
  { title: "w-1/4", excerpt: "w-2/5" },
];

/** Loading state for pages that list folders and notes. */
export function ListPageSkeleton() {
  return (
    <>
      <WorkspaceHeaderBar>
        <Skeleton className={`h-3.5 w-32 ${delayedFadeIn}`} />
      </WorkspaceHeaderBar>
      <LoadingStatus label="Loading" className="min-h-0 flex-1 overflow-hidden">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-3 py-1">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-3.5 w-56" />
            </div>
            <Skeleton className="h-8 w-28 rounded-lg" />
          </div>
          <div className="flex flex-col gap-0.5">
            {ROWS.map((row, index) => (
              <div
                key={index}
                className="flex items-center gap-2.5 px-2.5 py-2.5"
              >
                <Skeleton
                  className={`size-4 shrink-0 rounded-sm ${row.excerpt ? "translate-y-0.5 self-start" : ""}`}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex h-5 items-center">
                    <Skeleton className={`h-3.5 ${row.title}`} />
                  </div>
                  {row.excerpt && (
                    <div className="flex h-5 items-center">
                      <Skeleton className={`h-3 ${row.excerpt}`} />
                    </div>
                  )}
                </div>
                <Skeleton className="hidden h-3 w-24 sm:block" />
                <div className="size-7 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </LoadingStatus>
    </>
  );
}
