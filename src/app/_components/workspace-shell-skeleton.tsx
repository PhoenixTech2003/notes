import { Skeleton } from "@/components/ui/skeleton";
import { AppIcon } from "@/app/_components/app-icon";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { BranchSkeleton } from "./folder-tree";
import { delayedFadeIn } from "./loading-status";
import { ThemeToggle } from "./theme-toggle";
import { WorkspaceHeaderBar } from "./workspace-header";

/** The workspace frame, shown while the signed-in user loads. */
export function WorkspaceShellSkeleton() {
  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader className="h-12 flex-row items-center border-b px-4">
          <span className="flex items-center gap-2 text-[0.9375rem] font-semibold tracking-tight">
            <AppIcon />
            Notes
          </span>
          <ThemeToggle className="-mr-1.5 ml-auto" />
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup className="pb-0">
            <div
              className={`flex h-8 items-center gap-2 px-2 ${delayedFadeIn}`}
            >
              <Skeleton className="size-4 rounded-sm" />
              <Skeleton className="h-3 w-14" />
            </div>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Folders</SidebarGroupLabel>
            <SidebarMenu>
              <BranchSkeleton label="Loading workspace" />
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <div className={`flex h-12 items-center gap-2 p-2 ${delayedFadeIn}`}>
            <Skeleton className="size-6 shrink-0 rounded-full" />
            <div className="grid flex-1 gap-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-2.5 w-36" />
            </div>
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className="h-svh min-w-0 overflow-hidden">
        <WorkspaceHeaderBar />
      </SidebarInset>
    </SidebarProvider>
  );
}
