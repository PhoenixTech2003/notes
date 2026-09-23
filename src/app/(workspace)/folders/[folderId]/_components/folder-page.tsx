"use client";

import { FolderOpenIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useValue } from "@legendapp/state/react";
import { pluralize } from "@/lib/utils";
import { FolderContents } from "../../../../_components/folder-contents";
import { ItemActionsMenu } from "../../../../_components/item-actions-menu";
import { ItemNotFound } from "../../../../_components/item-not-found";
import { NewItemMenu } from "../../../../_components/new-item-menu";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import {
  toWorkspaceItems,
  useWorkspace,
} from "../../../../_components/workspace-provider";

export function FolderPage({ folderId }: { folderId: string }) {
  const { store } = useWorkspace();
  const data = useValue(() => ({
    trail: store.getTrail(folderId),
    folders: Object.values(store.folders$.get()).filter(f => !f.deleted && f.parentId === folderId),
    notes: Object.values(store.notes$.get()).filter(n => !n.deleted && n.folderId === folderId),
  }));
  const folder = data.trail.at(-1);
  if (!folder) return <ItemNotFound kind="folder" />;
  const childFolders = data.folders;
  const childNotes = data.notes;
  const isEmpty = childFolders.length === 0 && childNotes.length === 0;

  const actions = <NewItemMenu folderId={folder.id} />;

  return (
    <>
      <WorkspaceHeader trail={data.trail.slice(0, -1)} current={folder.name}>
        <ItemActionsMenu
          item={{ kind: "folder", folder }}
          align="end"
          trigger={<Button variant="ghost" size="icon-sm" />}
        />
      </WorkspaceHeader>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-10 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight break-words">
                {folder.name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {isEmpty
                  ? "Empty"
                  : `${pluralize(childFolders.length, "folder")}, ${pluralize(childNotes.length, "note")}`}
              </p>
            </div>
            {!isEmpty && actions}
          </div>

          <div>
            {isEmpty ? (
              <Empty className="border py-16">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FolderOpenIcon />
                  </EmptyMedia>
                  <EmptyTitle>This folder is empty</EmptyTitle>
                  <EmptyDescription>
                    Add a note, a folder, or a note from a template.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>{actions}</EmptyContent>
              </Empty>
            ) : (
              <FolderContents
                items={toWorkspaceItems(childFolders, childNotes)}
                context="folder"
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
