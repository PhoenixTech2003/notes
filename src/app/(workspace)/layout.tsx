import { Suspense, type ReactNode } from "react";
import { currentUser } from "@/lib/workspace-data";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/toast";
import { AppSidebar } from "../_components/app-sidebar";
import { SearchProvider } from "../_components/search-command";
import { WorkspaceProvider } from "../_components/workspace-provider";
import { WorkspaceShellSkeleton } from "../_components/workspace-shell-skeleton";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<WorkspaceShellSkeleton />}>
      <AuthenticatedWorkspace>{children}</AuthenticatedWorkspace>
    </Suspense>
  );
}

async function AuthenticatedWorkspace({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <WorkspaceProvider user={user}>
      <SearchProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset className="h-svh min-w-0 overflow-hidden">
            {children}
          </SidebarInset>
        </SidebarProvider>
        <Toaster />
      </SearchProvider>
    </WorkspaceProvider>
  );
}
