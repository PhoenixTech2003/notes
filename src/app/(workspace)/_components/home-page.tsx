"use client";

import { useState } from "react";
import { FolderIcon, FolderPlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { CreateFolderDialog } from "../../_components/create-folder-dialog";
import { FolderContents } from "../../_components/folder-contents";
import { WorkspaceHeader } from "../../_components/workspace-header";
import { useWorkspace } from "../../_components/workspace-provider";
import { useValue } from "@legendapp/state/react";

export function HomePage() {
  const { store } = useWorkspace();
  const recent = useValue(() => store.items().slice(0, 30));
  const [creating, setCreating] = useState(false);

  const newFolderButton = (
    <Button onClick={() => setCreating(true)}>
      <FolderPlusIcon data-icon="inline-start" />
      New folder
    </Button>
  );

  return (
    <>
      <WorkspaceHeader trail={[]} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Recent</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                The folders and notes you created most recently.
              </p>
            </div>
            {recent.length > 0 && newFolderButton}
          </div>

          {recent.length > 0 ? (
            <FolderContents items={recent} context="recent" />
          ) : (
            <Empty className="border py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FolderIcon />
                </EmptyMedia>
                <EmptyTitle>Start with a folder</EmptyTitle>
                <EmptyDescription>
                  Notes live inside folders. Create one, then add notes or more
                  folders to it.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>{newFolderButton}</EmptyContent>
            </Empty>
          )}
        </div>
      </div>
      <CreateFolderDialog
        parentId={null}
        open={creating}
        onOpenChange={setCreating}
      />
    </>
  );
}
