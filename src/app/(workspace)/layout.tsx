import type { ReactNode } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/toast";
import { AppSidebar } from "../_components/app-sidebar";
import { SearchProvider } from "../_components/search-command";
import { WorkspaceGate, WorkspaceProvider } from "../_components/workspace-provider";
import { WorkspaceSidebarSkeleton } from "../_components/workspace-sidebar-skeleton";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceProvider><SearchProvider><SidebarProvider>
    <WorkspaceGate fallback={<WorkspaceSidebarSkeleton />}><AppSidebar /></WorkspaceGate>
    <SidebarInset className="h-svh min-w-0 overflow-hidden">{children}</SidebarInset>
  </SidebarProvider><Toaster /></SearchProvider></WorkspaceProvider>;
}
