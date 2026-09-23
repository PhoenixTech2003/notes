"use client";

import { WorkspaceLink as Link } from "@/state/navigation";
import { formatDistanceToNowStrict } from "date-fns";
import { FileTextIcon, FolderIcon, LayoutTemplateIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { ItemActionsMenu } from "./item-actions-menu";
import { getItemRecord, type WorkspaceItem } from "./workspace-provider";

type Context = "folder" | "recent";

/**
 * In a folder, rows show note excerpts and when each item was last edited.
 * In the recent list, rows show where each item lives and when it was created.
 */
export function FolderContents({
  items,
  context,
}: {
  items: WorkspaceItem[];
  context: Context;
}) {
  return (
    <ItemGroup className="gap-0.5">
      {items.map((item) => (
        <ContentRow
          key={`${item.kind}-${getItemRecord(item).id}`}
          item={item}
          context={context}
        />
      ))}
    </ItemGroup>
  );
}

function ContentRow({
  item,
  context,
}: {
  item: WorkspaceItem;
  context: Context;
}) {
  const record = getItemRecord(item);
  const isRecent = context === "recent";
  const Icon =
    item.kind === "folder"
      ? FolderIcon
      : item.note.templateKey
        ? LayoutTemplateIcon
        : FileTextIcon;
  const href = `/${item.kind === "folder" ? "folders" : "notes"}/${record.id}`;
  const title =
    item.kind === "folder" ? item.folder.name : item.note.title || "Untitled";

  const description = item.kind === "note" ? item.note.excerpt : "";

  const timestamp = isRecent ? record.createdAt : record.updatedAt;

  return (
    <Item
      role="listitem"
      size="sm"
      className="relative flex-nowrap px-2.5 hover:bg-muted has-[a:focus-visible]:border-ring has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50"
    >
      <ItemMedia variant="icon" className="text-muted-foreground">
        <Icon />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0.5">
        <ItemTitle className="block w-full truncate">
          {/* Stretched link: the whole row opens the item. */}
          <Link
            href={href}
            className="outline-none after:absolute after:inset-0"
          >
            {title}
          </Link>
        </ItemTitle>
        {description && (
          <ItemDescription className="line-clamp-1">
            {description}
          </ItemDescription>
        )}
      </ItemContent>
      <time
        dateTime={new Date(timestamp).toISOString()}
        className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block"
        suppressHydrationWarning
      >
        {isRecent ? "Created" : "Edited"}{" "}
        {formatDistanceToNowStrict(timestamp, { addSuffix: true })}
      </time>
      <ItemActions className="relative">
        <ItemActionsMenu
          item={item}
          align="end"
          trigger={<Button variant="ghost" size="icon-sm" />}
        />
      </ItemActions>
    </Item>
  );
}
