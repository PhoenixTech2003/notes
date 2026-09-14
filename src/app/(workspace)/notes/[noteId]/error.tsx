"use client";

import type { RouteErrorProps } from "@/app/_components/route-error";
import { WorkspaceError } from "../../../_components/workspace-error";

export default function NoteError(props: RouteErrorProps) {
  return <WorkspaceError title="This note couldn’t be loaded" {...props} />;
}
