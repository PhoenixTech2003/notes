import { WorkspaceLink as Link } from "@/state/navigation";
import { Fragment, type ReactNode } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { Folder } from "./workspace-provider";

/** The bar every workspace page starts with; loading and error states reuse it. */
export function WorkspaceHeaderBar({ children }: { children?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
      <SidebarTrigger />
      <Separator
        orientation="vertical"
        className="mr-1 data-vertical:h-4 data-vertical:self-center"
      />
      {children}
    </header>
  );
}

/**
 * `trail` holds the folders above the current page, outermost first; `parents`
 * holds other pages above it, such as Templates above a template. With
 * `onCurrentChange`, the last crumb is a field that names the page.
 */
export function WorkspaceHeader({
  trail,
  parents = [],
  current,
  onCurrentChange,
  children,
}: {
  trail: Folder[];
  parents?: { label: string; href: string }[];
  current?: string;
  onCurrentChange?: (value: string) => void;
  children?: ReactNode;
}) {
  const crumbs = [
    { key: "home", label: "Home", href: "/" },
    ...trail.map((folder) => ({
      key: folder.id,
      label: folder.name,
      href: `/folders/${folder.id}`,
    })),
    ...parents.map((parent) => ({ key: parent.href, ...parent })),
  ];
  const last = current ?? crumbs.pop()?.label;

  return (
    <WorkspaceHeaderBar>
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb) => (
            <Fragment key={crumb.key}>
              <BreadcrumbItem className="hidden min-w-0 sm:inline-flex">
                <BreadcrumbLink
                  className="truncate"
                  render={<Link href={crumb.href} />}
                >
                  {crumb.label}
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="hidden sm:block" />
            </Fragment>
          ))}
          <BreadcrumbItem className="min-w-0">
            {onCurrentChange ? (
              <Input
                value={current}
                maxLength={200}
                placeholder="Untitled"
                aria-label="Note title"
                spellCheck={false}
                onChange={(event) => onCurrentChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                className="h-7 max-w-full min-w-24 border-transparent px-1.5 font-normal text-foreground shadow-none [field-sizing:content] hover:border-input dark:bg-transparent"
              />
            ) : (
              <BreadcrumbPage className="truncate">{last}</BreadcrumbPage>
            )}
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {children && <div className="flex shrink-0 items-center">{children}</div>}
    </WorkspaceHeaderBar>
  );
}
