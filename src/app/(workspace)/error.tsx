"use client";

import type { RouteErrorProps } from "@/app/_components/route-error";
import { WorkspaceError } from "../_components/workspace-error";

export default function HomeError(props: RouteErrorProps) {
  return <WorkspaceError title="Recent items couldn’t be loaded" {...props} />;
}
