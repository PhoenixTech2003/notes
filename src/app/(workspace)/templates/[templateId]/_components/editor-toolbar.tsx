"use client";

import {
  CircleDotIcon,
  ClipboardPasteIcon,
  CopyIcon,
  ScissorsIcon,
  Columns4Icon,
  CopyPlusIcon,
  MousePointer2Icon,
  Redo2Icon,
  SignatureIcon,
  SquareCheckIcon,
  TextCursorInputIcon,
  Trash2Icon,
  Undo2Icon,
  ZoomInIcon,
  ZoomOutIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { FIELD_KINDS, type FieldKind, type Tool } from "@/lib/templates/editing";
import { ToolButton, ToolDivider } from "../../../../_components/editor-controls";

const ICONS: Record<FieldKind, LucideIcon> = {
  text: TextCursorInputIcon,
  boxes: Columns4Icon,
  check: SquareCheckIcon,
  choice: CircleDotIcon,
  signature: SignatureIcon,
};

export const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

/** Tools for drawing fields, editing the selection, undoing and zooming. */
export function EditorToolbar({
  tool,
  onToolChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  hasSelection,
  canPaste,
  onCopy,
  onCut,
  onPaste,
  onDuplicate,
  onDelete,
  zoom,
  onZoomChange,
}: {
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  hasSelection: boolean;
  canPaste: boolean;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
}) {
  const zoomIndex = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]);
  return (
    <div role="toolbar" aria-label="Template tools" className="flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b bg-background px-3">
      <ToolButton label="Select and move (V)" active={tool === "select"} onClick={() => onToolChange("select")}>
        <MousePointer2Icon />
      </ToolButton>
      <ToolDivider />
      {FIELD_KINDS.map(({ kind, label, shortcut, ink }) => {
        const Icon = ICONS[kind];
        return (
          <ToolButton key={kind} label={`${label} field (${shortcut})`} active={tool === kind} onClick={() => onToolChange(kind)}>
            {/* The ink each kind is drawn in on the page, so the toolbar doubles as its key. */}
            <span className="relative flex">
              <Icon />
              <span aria-hidden className="absolute -right-0.5 -bottom-0.5 size-1.5 rounded-full ring-1 ring-background" style={{ background: ink }} />
            </span>
          </ToolButton>
        );
      })}
      <ToolDivider />
      <ToolButton label="Undo (Ctrl+Z)" onClick={onUndo} disabled={!canUndo}>
        <Undo2Icon />
      </ToolButton>
      <ToolButton label="Redo (Ctrl+Shift+Z)" onClick={onRedo} disabled={!canRedo}>
        <Redo2Icon />
      </ToolButton>
      <ToolDivider />
      <ToolButton label="Copy field (Ctrl+C)" onClick={onCopy} disabled={!hasSelection}>
        <CopyIcon />
      </ToolButton>
      <ToolButton label="Cut field (Ctrl+X)" onClick={onCut} disabled={!hasSelection}>
        <ScissorsIcon />
      </ToolButton>
      <ToolButton label="Paste field (Ctrl+V)" onClick={onPaste} disabled={!canPaste}>
        <ClipboardPasteIcon />
      </ToolButton>
      <ToolButton label="Duplicate field (Ctrl+D)" onClick={onDuplicate} disabled={!hasSelection}>
        <CopyPlusIcon />
      </ToolButton>
      <ToolButton label="Delete field (Delete)" onClick={onDelete} disabled={!hasSelection}>
        <Trash2Icon />
      </ToolButton>

      <div className="ml-auto flex items-center gap-0.5 pl-3">
        <ToolButton label="Zoom out" onClick={() => onZoomChange(ZOOMS[zoomIndex - 1])} disabled={zoomIndex <= 0}>
          <ZoomOutIcon />
        </ToolButton>
        <Button variant="ghost" size="sm" className="w-14 tabular-nums" aria-label="Reset zoom to 100%" onClick={() => onZoomChange(1)}>
          {Math.round(zoom * 100)}%
        </Button>
        <ToolButton label="Zoom in" onClick={() => onZoomChange(ZOOMS[zoomIndex + 1])} disabled={zoomIndex >= ZOOMS.length - 1}>
          <ZoomInIcon />
        </ToolButton>
      </div>
    </div>
  );
}
