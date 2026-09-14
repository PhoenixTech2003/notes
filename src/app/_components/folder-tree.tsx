"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { useConvexAuth, usePaginatedQuery } from "convex/react";
import { ChevronRightIcon, FileTextIcon, FolderIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { ItemActionsMenu } from "./item-actions-menu";
import { delayedFadeIn } from "./loading-status";
import {
  useWorkspace,
  type Folder,
  type Note,
  type WorkspaceItem,
} from "./workspace-provider";

const ROOT = "root";
const dropHighlight =
  "bg-sidebar-accent/60 ring-1 ring-sidebar-ring/50 ring-inset";
// Folders expand mid-drag and shift the rows below them.
const measuring = { droppable: { strategy: MeasuringStrategy.Always } };

/** Where an item lands: inside `folderId`, or at the top level when null. */
type DropTarget = { folderId: string | null; ancestors: string[] };

function canDrop(item: WorkspaceItem, { folderId, ancestors }: DropTarget) {
  return item.kind === "folder"
    ? item.folder.parentId !== folderId &&
        item.folder.id !== folderId &&
        !ancestors.includes(item.folder.id)
    : folderId !== null && item.note.folderId !== folderId;
}

/** Folder drop zones nest, so the smallest one under the pointer wins. */
const innermostUnderPointer: CollisionDetection = (args) => {
  const area = (id: UniqueIdentifier) => {
    const rect = args.droppableRects.get(id);
    return rect ? rect.width * rect.height : Infinity;
  };
  return pointerWithin(args)
    .sort((a, b) => area(a.id) - area(b.id))
    .slice(0, 1);
};

/** dnd-kit only stops the click ending a drag from propagating; stop links following it too. */
function preventNextClick() {
  const prevent = (event: MouseEvent) => event.preventDefault();
  window.addEventListener("click", prevent, { capture: true, once: true });
  setTimeout(() =>
    window.removeEventListener("click", prevent, { capture: true }),
  );
}

export function FolderTree() {
  const { moveFolder, moveNote } = useWorkspace();
  const router = useRouter();
  const [dragged, setDragged] = useState<WorkspaceItem | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Long-press on touch screens so the sidebar still scrolls.
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
  );

  async function handleDragEnd({ active, over }: DragEndEvent) {
    setDragged(null);
    preventNextClick();
    const item = active.data.current as WorkspaceItem;
    const target = over?.data.current as DropTarget | undefined;
    if (!target || !canDrop(item, target)) return;
    try {
      if (item.kind === "folder")
        await moveFolder(item.folder.id, target.folderId);
      else if (target.folderId) await moveNote(item.note.id, target.folderId);
      router.refresh();
    } catch (cause) {
      toast.add({
        type: "error",
        title: "Unable to move",
        description: cause instanceof Error ? cause.message : "Please retry.",
      });
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={innermostUnderPointer}
      measuring={measuring}
      onDragStart={({ active }) =>
        setDragged(active.data.current as WorkspaceItem)
      }
      onDragCancel={() => setDragged(null)}
      onDragEnd={(event) => void handleDragEnd(event)}
    >
      <TreeRoot />
      <DragOverlay dropAnimation={null}>
        {dragged && (
          <div className="flex h-8 cursor-grabbing items-center gap-2 rounded-md border bg-sidebar pr-2 pl-7 text-sm text-sidebar-foreground shadow-lg [&_svg]:size-4 [&_svg]:shrink-0">
            {dragged.kind === "folder" ? <FolderIcon /> : <FileTextIcon />}
            <span className="truncate">
              {dragged.kind === "folder"
                ? dragged.folder.name
                : dragged.note.title || "Untitled"}
            </span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
function TreeRoot() {
  const { setNodeRef, accepts } = useDropTarget(null, []);
  return (
    <SidebarMenu
      ref={setNodeRef}
      className={cn("flex-1 rounded-md", accepts && dropHighlight)}
    >
      <Branch parentId={null} ancestors={[]} />
    </SidebarMenu>
  );
}
function useDropTarget(folderId: string | null, ancestors: string[]) {
  const target: DropTarget = { folderId, ancestors };
  const { setNodeRef, isOver, active } = useDroppable({
    id: folderId ?? ROOT,
    data: target,
  });
  const accepts =
    isOver && !!active && canDrop(active.data.current as WorkspaceItem, target);
  return { setNodeRef, accepts };
}
function Branch({
  parentId,
  ancestors,
}: {
  parentId: Id<"folders"> | null;
  /** Ids of every folder above this branch's children, including `parentId`. */
  ancestors: string[];
}) {
  const { isAuthenticated } = useConvexAuth();
  const { results, status, loadMore } = usePaginatedQuery(
    api.global.queries.branch,
    isAuthenticated ? { parentId } : "skip",
    { initialNumItems: 30 },
  );
  const notes = usePaginatedQuery(
    api.global.queries.noteBranch,
    isAuthenticated && parentId ? { folderId: parentId } : "skip",
    { initialNumItems: 30 },
  );
  return (
    <>
      {results.map((folder) => (
        <FolderNode key={folder.id} folder={folder} ancestors={ancestors} />
      ))}
      {status === "LoadingFirstPage" && (
        <BranchSkeleton label="Loading folders" />
      )}
      {status === "Exhausted" && !results.length && !parentId && (
        <li className="px-2 text-xs text-muted-foreground">No folders.</li>
      )}
      {(status === "CanLoadMore" || status === "LoadingMore") && (
        <li>
          <Button
            variant="ghost"
            size="sm"
            disabled={status === "LoadingMore"}
            onClick={() => loadMore(30)}
          >
            {status === "LoadingMore" && <Spinner data-icon="inline-start" />}
            More folders
          </Button>
        </li>
      )}
      {parentId &&
        notes.results.map((note) => <NoteNode key={note.id} note={note} />)}
      {parentId &&
        notes.status === "LoadingFirstPage" &&
        status !== "LoadingFirstPage" && (
          <BranchSkeleton label="Loading notes" />
        )}
      {parentId &&
        (notes.status === "CanLoadMore" || notes.status === "LoadingMore") && (
          <li>
            <Button
              variant="ghost"
              size="sm"
              disabled={notes.status === "LoadingMore"}
              onClick={() => notes.loadMore(30)}
            >
              {notes.status === "LoadingMore" && (
                <Spinner data-icon="inline-start" />
              )}
              More notes
            </Button>
          </li>
        )}
      {parentId &&
        status === "Exhausted" &&
        notes.status === "Exhausted" &&
        !results.length &&
        !notes.results.length && (
          <li className="px-2 text-xs text-muted-foreground">Empty folder.</li>
        )}
    </>
  );
}
function NoteNode({ note }: { note: Note }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `note:${note.id}`,
    data: { kind: "note", note } satisfies WorkspaceItem,
  });
  return (
    <SidebarMenuItem
      ref={setNodeRef}
      {...listeners}
      className={cn("[-webkit-touch-callout:none]", isDragging && "opacity-50")}
    >
      <SidebarMenuButton
        isActive={pathname === `/notes/${note.id}`}
        className="pl-7"
        render={
          <Link
            href={`/notes/${note.id}`}
            draggable={false}
            onClick={() => setOpenMobile(false)}
          />
        }
      >
        <FileTextIcon />
        <span>{note.title || "Untitled"}</span>
      </SidebarMenuButton>
      <ItemActionsMenu
        item={{ kind: "note", note }}
        trigger={<SidebarMenuAction showOnHover />}
      />
    </SidebarMenuItem>
  );
}
function FolderNode({
  folder,
  ancestors,
}: {
  folder: Folder;
  ancestors: string[];
}) {
  const pathname = usePathname();
  const selected = pathname === `/folders/${folder.id}`;
  const [open, setOpen] = useState(selected);
  const [wasSelected, setWasSelected] = useState(selected);
  if (selected !== wasSelected) {
    setWasSelected(selected);
    if (selected) setOpen(true);
  }
  const { setOpenMobile } = useSidebar();
  const {
    setNodeRef: setDragRef,
    listeners,
    isDragging,
  } = useDraggable({
    id: `folder:${folder.id}`,
    data: { kind: "folder", folder } satisfies WorkspaceItem,
  });
  const { setNodeRef: setDropRef, accepts } = useDropTarget(
    folder.id,
    ancestors,
  );
  useEffect(() => {
    if (!accepts || open) return;
    // Expand a collapsed folder held under the pointer to reach nested folders.
    const timer = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(timer);
  }, [accepts, open]);
  return (
    <Collapsible
      ref={setDropRef}
      open={open}
      onOpenChange={setOpen}
      render={<li />}
      className={cn("rounded-md", accepts && dropHighlight)}
    >
      <div
        ref={setDragRef}
        {...listeners}
        className={cn(
          "group/menu-item relative [-webkit-touch-callout:none]",
          isDragging && "opacity-50",
        )}
      >
        <SidebarMenuButton
          isActive={selected}
          className="pl-7"
          render={
            <Link
              href={`/folders/${folder.id}`}
              draggable={false}
              onClick={() => setOpenMobile(false)}
            />
          }
        >
          <FolderIcon />
          <span>{folder.name}</span>
        </SidebarMenuButton>
        <CollapsibleTrigger
          aria-label={`${open ? "Collapse" : "Expand"} ${folder.name}`}
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              className="absolute top-1 left-1 size-6"
            />
          }
        >
          <ChevronRightIcon className={open ? "rotate-90" : ""} />
        </CollapsibleTrigger>
        <ItemActionsMenu
          item={{ kind: "folder", folder }}
          trigger={<SidebarMenuAction showOnHover />}
        />
      </div>
      <CollapsibleContent>
        {open && (
          <SidebarMenuSub className="mr-0 pr-0">
            <Branch
              parentId={folder.id as Id<"folders">}
              ancestors={[...ancestors, folder.id]}
            />
          </SidebarMenuSub>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
/** Rows shaped like folder links, shown while a branch loads. */
export function BranchSkeleton({ label }: { label: string }) {
  return (
    <>
      <li className="sr-only">
        <span role="status">{label}</span>
      </li>
      {["w-24", "w-32", "w-20"].map((width) => (
        <li
          key={width}
          aria-hidden="true"
          className={`flex h-8 items-center gap-2 pr-2 pl-7 ${delayedFadeIn}`}
        >
          <Skeleton className="size-4 shrink-0 rounded-sm" />
          <Skeleton className={`h-3 ${width}`} />
        </li>
      ))}
    </>
  );
}
