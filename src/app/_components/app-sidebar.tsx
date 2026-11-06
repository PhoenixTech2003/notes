"use client";

import { AppIcon } from "@/app/_components/app-icon";
import { WorkspaceLink as Link, signOut, useWorkspacePathname, useWorkspaceRouter } from "@/state/navigation";
import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import {
  BotIcon,
  ChevronsUpDownIcon,
  FolderPlusIcon,
  LayoutTemplateIcon,
  LinkIcon,
  LogOutIcon,
  SearchIcon,
  UnlinkIcon,
} from "lucide-react";
import { useConnectTodo } from "@/hooks/use-connect-todo";
import { toast } from "@/components/ui/toast";
import { api } from "../../../convex/_generated/api";
import { ThemeToggle } from "@/app/_components/theme-toggle";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useModifierKey } from "@/hooks/use-modifier-key";
import { CreateFolderDialog } from "./create-folder-dialog";
import { FolderTree } from "./folder-tree";
import { useOpenSearch } from "./search-command";
import { useWorkspace, WorkspaceSyncStatus } from "./workspace-provider";

export function AppSidebar() {
  const [creating, setCreating] = useState(false);
  const openSearch = useOpenSearch();
  const { setOpenMobile } = useSidebar();
  const modifierKey = useModifierKey();
  const pathname = useWorkspacePathname();

  return (
    <Sidebar>
      <SidebarHeader className="h-12 flex-row items-center border-b px-4">
        <Link
          href="/"
          className="flex items-center gap-2 text-[0.9375rem] font-semibold tracking-tight"
        >
          <AppIcon />
          Notes
        </Link>
        <ThemeToggle className="-mr-1.5 ml-auto" />
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="pb-0">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => {
                  setOpenMobile(false);
                  openSearch();
                }}
              >
                <SearchIcon />
                <span>Search</span>
                <KbdGroup className="ml-auto">
                  <Kbd>{modifierKey}</Kbd>
                  <Kbd>K</Kbd>
                </KbdGroup>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={pathname === "/templates" || pathname.startsWith("/templates/")}
                render={<Link href="/templates" onClick={() => setOpenMobile(false)} />}
              >
                <LayoutTemplateIcon />
                <span>Templates</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup className="flex-1">
          <SidebarGroupLabel>Folders</SidebarGroupLabel>
          <SidebarGroupAction
            title="New folder"
            onClick={() => setCreating(true)}
          >
            <FolderPlusIcon />
            <span className="sr-only">New folder</span>
          </SidebarGroupAction>
          <SidebarGroupContent className="flex flex-1 flex-col">
            <FolderTree />
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <WorkspaceSyncStatus />
        <UserMenu />
      </SidebarFooter>
      <SidebarRail />

      <CreateFolderDialog
        parentId={null}
        open={creating}
        onOpenChange={setCreating}
      />
    </Sidebar>
  );
}

function UserMenu() {
  const { user } = useWorkspace();
  const workspaceRouter = useWorkspaceRouter();
  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
            <Avatar size="sm">
              <AvatarImage src={user.image} alt="" />
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div className="grid min-w-0 flex-1 leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {user.email}
              </span>
            </div>
            <ChevronsUpDownIcon className="text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top">
            <TodoConnectionItem />
            <DropdownMenuItem onClick={() => workspaceRouter.push("/connect/agent")}>
              <BotIcon />
              AI agents
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => void signOut()}
            >
              <LogOutIcon />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** Connects this account to the To-do app, or disconnects it. */
function TodoConnectionItem() {
  const connection = useQuery(api.global.queries.todoConnection);
  const { connect, connecting } = useConnectTodo();
  const disconnect = useAction(api.global.actions.disconnectTodo);

  if (connection === undefined) return null;
  if (!connection)
    return (
      <DropdownMenuItem disabled={connecting} onClick={() => void connect()}>
        <LinkIcon />
        Connect To-do
      </DropdownMenuItem>
    );
  return (
    <DropdownMenuItem
      onClick={() =>
        void disconnect().then(() =>
          toast.add({ title: "Disconnected To-do", description: "Sent tasks stay in To-do; they no longer tick off here." }),
        )
      }
    >
      <UnlinkIcon />
      Disconnect To-do
    </DropdownMenuItem>
  );
}
