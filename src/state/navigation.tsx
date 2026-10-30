"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import { authClient } from "@/lib/auth-client";
import { clearLocalSession } from "@/state/session";

// All workspace URLs share one client route shell. Native history updates keep
// navigation and newly created IDs usable without requesting an RSC payload.
// The desktop app (apps/desktop) swaps this module for one without Next.js, so
// the same pages run in both.
export function useWorkspaceRouter() {
  return {
    push: (href: string) => window.history.pushState(null, "", href),
    replace: (href: string) => window.history.replaceState(null, "", href),
  };
}
export const useWorkspacePathname = usePathname;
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
export async function signOut() {
  await authClient.signOut();
  await clearLocalSession();
  window.location.replace("/sign-in");
}
