"use client";

import { useWorkspaceRouter as useRouter } from "@/state/navigation";
import { NameDialog } from "./name-dialog";
import { useWorkspace } from "./workspace-provider";

export function CreateFolderDialog({
  parentId,
  open,
  onOpenChange,
}: {
  parentId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { createFolder } = useWorkspace();
  const router = useRouter();

  return (
    <NameDialog
      open={open}
      onOpenChange={onOpenChange}
      title="New folder"
      label="Folder name"
      submitLabel="Create folder"
      onSubmit={async (name) =>
        router.push(`/folders/${await createFolder(name, parentId)}`)
      }
    />
  );
}
