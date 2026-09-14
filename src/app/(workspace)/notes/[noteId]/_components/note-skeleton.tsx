import { Skeleton } from "@/components/ui/skeleton";
import {
  LoadingStatus,
  delayedFadeIn,
} from "../../../../_components/loading-status";
import { WorkspaceHeaderBar } from "../../../../_components/workspace-header";

const TOOL_GROUPS = [3, 4, 4];
// Paragraph-shaped lines; null leaves the gap between paragraphs.
const BODY_LINES = [
  "w-full",
  "w-11/12",
  "w-full",
  "w-3/5",
  null,
  "w-full",
  "w-5/6",
  "w-2/3",
];

export function NoteSkeleton() {
  return (
    <>
      <WorkspaceHeaderBar>
        <div className={`flex flex-1 items-center gap-3 ${delayedFadeIn}`}>
          <Skeleton className="h-3.5 w-44" />
          <Skeleton className="mr-1 ml-auto h-3.5 w-28" />
        </div>
      </WorkspaceHeaderBar>
      <LoadingStatus
        label="Loading note"
        className="flex min-h-0 flex-1 flex-col"
      >
        <NoteEditorSkeleton />
      </LoadingStatus>
    </>
  );
}

/** Stands in for the editor's toolbar, sheet and footer while they mount. */
export function NoteEditorSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-0.5 overflow-hidden border-b bg-background px-2">
        <Skeleton className="mr-1 h-7 w-28 shrink-0 rounded-md" />
        {TOOL_GROUPS.map((count, group) => (
          <div key={group} className="flex shrink-0 items-center gap-0.5">
            <span className="mx-1 h-5 w-px bg-border" />
            {Array.from({ length: count }, (_, index) => (
              <ToolSkeleton key={index} />
            ))}
          </div>
        ))}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {Array.from({ length: 4 }, (_, index) => (
            <ToolSkeleton key={index} />
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden px-2 py-3 sm:px-6 sm:py-6">
        <div className="note-sheet">
          <Skeleton className="my-1 h-8 w-3/5 md:h-9" />
          <div className="mt-8 flex flex-col gap-4">
            {BODY_LINES.map((width, index) =>
              width ? (
                <Skeleton key={index} className={`h-3 ${width}`} />
              ) : (
                <div key={index} className="h-2" />
              ),
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-4 border-t px-4 py-2">
        {["w-14", "w-20", "w-16"].map((width) => (
          <Skeleton key={width} className={`my-[3px] h-2.5 ${width}`} />
        ))}
      </div>
    </div>
  );
}

function ToolSkeleton() {
  return (
    <span className="grid size-7 shrink-0 place-items-center">
      <Skeleton className="size-4 rounded-sm" />
    </span>
  );
}
