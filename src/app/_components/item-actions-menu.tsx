"use client";

import { useState, type ReactElement } from "react";
import {
  DownloadIcon,
  FilePlusIcon,
  FolderPlusIcon,
  FolderInputIcon,
  LayoutTemplateIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
  WorkflowIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CreateFolderDialog } from "./create-folder-dialog";
import { DeleteItemDialog } from "./delete-item-dialog";
import { NameDialog } from "./name-dialog";
import { MoveItemDialog } from "./move-item-dialog";
import { TemplatePickerDialog } from "./template-picker-dialog";
import { useConvex } from "convex/react";
import { toast } from "@/components/ui/toast";
import { useCreateNote } from "@/hooks/use-create-note";
import { errorMessage } from "@/lib/error-message";
import { diagram } from "@/lib/templates/diagram";
import { downloadFile, pluralize } from "@/lib/utils";
import { useWorkspace, type WorkspaceItem } from "./workspace-provider";

type Dialog = "new-template" | "new-folder" | "rename" | "move" | "delete" | null;

export function ItemActionsMenu({
  item,
  trigger,
  align = "start",
}: {
  item: WorkspaceItem;
  trigger: ReactElement;
  align?: "start" | "end";
}) {
  const { store, renameFolder, updateNote } = useWorkspace();
  const client = useConvex();
  const createNote = useCreateNote();
  const [dialog, setDialog] = useState<Dialog>(null);
  const isFolder = item.kind === "folder";
  const name = item.kind === "folder" ? item.folder.name : item.note.title;

  const dialogProps = (kind: Exclude<Dialog, null>) => ({
    open: dialog === kind,
    onOpenChange: (open: boolean) => setDialog(open ? kind : null),
  });

  /** Saves the folder, with everything in it, as a zip of documents. */
  function downloadFolder(folderId: string) {
    const zipped = import("@/lib/folder-zip").then(({ zipFolder }) => zipFolder(client, store, folderId));
    void toast.promise(zipped, {
      loading: { title: "Zipping folder…" },
      success: ({ name, bytes, skipped }) => {
        downloadFile(bytes, name, "application/zip");
        return skipped.length
          ? { type: "warning", title: `Downloaded without ${pluralize(skipped.length, "note")}`, description: `Could not be exported: ${skipped.join(", ")}` }
          : { title: "Folder downloaded" };
      },
      error: (cause) => ({ title: "Unable to download this folder", description: errorMessage(cause) }),
    }).catch(() => {});
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={trigger}
          aria-label={`Actions for ${name || "Untitled"}`}
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-auto min-w-40">
          {item.kind === "folder" && (
            <>
              <DropdownMenuItem
                onClick={() => void createNote(item.folder.id)}
              >
                <FilePlusIcon />
                New note
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void createNote(item.folder.id, { templateKey: diagram.key, title: "" })}>
                <WorkflowIcon />
                New diagram
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("new-folder")}>
                <FolderPlusIcon />
                New folder
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("new-template")}>
                <LayoutTemplateIcon />
                New from template…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={() => setDialog("rename")}>
            <PencilIcon />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("move")}>
            <FolderInputIcon />
            Move to…
          </DropdownMenuItem>
          {item.kind === "folder" && (
            <DropdownMenuItem onClick={() => downloadFolder(item.folder.id)}>
              <DownloadIcon />
              Download as zip
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDialog("delete")}
          >
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {item.kind === "folder" && (
        <>
          <CreateFolderDialog
            parentId={item.folder.id}
            {...dialogProps("new-folder")}
          />
          <TemplatePickerDialog
            folderId={item.folder.id}
            {...dialogProps("new-template")}
          />
        </>
      )}
      <NameDialog
        {...dialogProps("rename")}
        title={isFolder ? "Rename folder" : "Rename note"}
        label={isFolder ? "Folder name" : "Note title"}
        defaultValue={name}
        submitLabel="Rename"
        onSubmit={(value) =>
          item.kind === "folder"
            ? renameFolder(item.folder.id, value)
            : updateNote(item.note.id, { title: value })
        }
      />
      <DeleteItemDialog item={item} {...dialogProps("delete")} />
      {dialog === "move" && (
        <MoveItemDialog item={item} {...dialogProps("move")} />
      )}
    </>
  );
}
