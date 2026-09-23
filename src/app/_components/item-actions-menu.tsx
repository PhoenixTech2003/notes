"use client";

import { useState, type ReactElement } from "react";
import {
  FilePlusIcon,
  FolderPlusIcon,
  FolderInputIcon,
  LayoutTemplateIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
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
import { useCreateNote } from "@/hooks/use-create-note";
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
  const { renameFolder, updateNote } = useWorkspace();
  const createNote = useCreateNote();
  const [dialog, setDialog] = useState<Dialog>(null);
  const isFolder = item.kind === "folder";
  const name = item.kind === "folder" ? item.folder.name : item.note.title;

  const dialogProps = (kind: Exclude<Dialog, null>) => ({
    open: dialog === kind,
    onOpenChange: (open: boolean) => setDialog(open ? kind : null),
  });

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
