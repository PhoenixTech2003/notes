"use client";

import { RouteError, type RouteErrorProps } from "@/app/_components/route-error";
import { WorkspaceHeaderBar } from "./workspace-header";

export function WorkspaceError({
  title,
  ...props
}: RouteErrorProps & { title: string }) {
  return (
    <>
      <WorkspaceHeaderBar />
      <RouteError title={title} homeHref="/" {...props} />
    </>
  );
}
