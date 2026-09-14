"use client";

import type { RouteErrorProps } from "@/app/_components/route-error";
import { WorkspaceError } from "../../../_components/workspace-error";

export default function FolderError(props: RouteErrorProps) {
  return <WorkspaceError title="This folder couldn’t be loaded" {...props} />;
}
