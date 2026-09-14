import { Skeleton } from "@/components/ui/skeleton";
import { LoadingStatus } from "../../../_components/loading-status";
import { WorkspaceHeader } from "../../../_components/workspace-header";

export function SearchSkeleton() {
  return (
    <>
      <WorkspaceHeader trail={[]} current="Search" />
      <LoadingStatus
        label="Loading search"
        className="mx-auto w-full max-w-3xl p-6"
      >
        <div className="h-8 rounded-lg border border-input dark:bg-input/30" />
        <div className="mt-6 flex flex-col gap-0.5">
          {["w-1/3", "w-2/5", "w-1/4"].map((width) => (
            <div key={width} className="flex h-12 items-center gap-2.5 px-2.5">
              <Skeleton className="size-4 shrink-0 rounded-sm" />
              <Skeleton className={`h-3.5 ${width}`} />
            </div>
          ))}
        </div>
      </LoadingStatus>
    </>
  );
}
