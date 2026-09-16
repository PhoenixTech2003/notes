"use client";

import { WorkspaceLink as Link } from "@/state/navigation";
import { useEffect } from "react";
import { RotateCcwIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export type RouteErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export function RouteError({
  title,
  error,
  retry,
  homeHref,
  className,
}: RouteErrorProps & {
  title: string;
  homeHref?: string;
  className?: string;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>
          Try again. If it keeps failing, reload the page.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex gap-2">
          <Button onClick={() => retry()}>
            <RotateCcwIcon data-icon="inline-start" />
            Try again
          </Button>
          {homeHref && (
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={homeHref} />}
            >
              Go home
            </Button>
          )}
        </div>
        {error.digest && (
          <p className="text-xs text-muted-foreground">
            Reference {error.digest}
          </p>
        )}
      </EmptyContent>
    </Empty>
  );
}
