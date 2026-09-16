import { Suspense } from "react";
import { ListPageSkeleton } from "../../_components/list-page-skeleton";
import { WorkspaceGate } from "../../_components/workspace-provider";
import { WorkspaceRoutes } from "../../_components/workspace-routes";
export default function Page() {
  return <WorkspaceGate fallback={<ListPageSkeleton />}>
    <Suspense fallback={<ListPageSkeleton />}><WorkspaceRoutes /></Suspense>
  </WorkspaceGate>;
}
