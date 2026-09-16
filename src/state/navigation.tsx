"use client";
import Link from "next/link";
import type { ComponentProps } from "react";

// All workspace URLs share one client route shell. Native history updates keep
// navigation and newly created IDs usable without requesting an RSC payload.
export function useWorkspaceRouter() {
  return {
    push: (href: string) => window.history.pushState(null, "", href),
    replace: (href: string) => window.history.replaceState(null, "", href),
  };
}
export function WorkspaceLink({ onClick, ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} prefetch={false} onClick={event => {
    onClick?.(event);
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0 || props.target === "_blank") return;
    const href = typeof props.href === "string" ? props.href : undefined;
    if (href?.startsWith("/") && !href.startsWith("//")) {
      event.preventDefault(); window.history.pushState(null, "", href);
    }
  }} />;
}
