"use client";

import type { RouteErrorProps } from "@/app/_components/route-error";
import { WorkspaceError } from "../_components/workspace-error";

export default function WorkspaceRouteError(props: RouteErrorProps) {
  return <WorkspaceError title="This page couldn’t be loaded" {...props} />;
}
