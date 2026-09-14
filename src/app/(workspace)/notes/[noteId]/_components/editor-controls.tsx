"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * A labelled icon control. Formatting that can be on or off is a toggle so it
 * announces its pressed state; one-off actions like undo are plain buttons.
 */
export function ToolButton({
  label,
  onClick,
  active,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  const control =
    active === undefined ? (
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
      />
    ) : (
      <Toggle
        size="sm"
        className="px-1.5"
        pressed={active}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
      />
    );

  return (
    <Tooltip>
      <TooltipTrigger render={control}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ToolDivider() {
  return (
    <Separator
      orientation="vertical"
      className="mx-1 data-vertical:h-5 data-vertical:self-center"
    />
  );
}
