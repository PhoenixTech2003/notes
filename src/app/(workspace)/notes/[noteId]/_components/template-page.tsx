"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { useValue } from "@legendapp/state/react";
import { CheckIcon, DownloadIcon, MinusIcon, PenLineIcon, PlusIcon, SquareDashedMousePointerIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { cellCount, cellsKey, DEFAULT_INK, isImageValue, MAX_CELLS_FACTOR } from "@/lib/templates";
import type { FieldRect, PdfTemplate, TemplateField } from "@/lib/templates";
import { templateEditorHref } from "@/lib/search-params/template-editor";
import { uploadedTemplateId } from "@/lib/templates/uploaded";
import { downloadPdf } from "@/lib/utils";
import { useWorkspaceRouter } from "@/state/navigation";
import { ItemActionsMenu } from "../../../../_components/item-actions-menu";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { useWorkspace } from "../../../../_components/workspace-provider";
import { SIGNATURE_FONT, SignatureDialog } from "./signature-dialog";

const CHECKED = "Yes";

/**
 * A note created from a template: the original form, page by page, with its
 * boxes and lines editable in place. Answers sync as note metadata.
 */
export function TemplatePage({ noteId, template }: { noteId: string; template: PdfTemplate }) {
  const { store, updateNoteTemplateValues } = useWorkspace();
  const note = useValue(store.notes$[noteId]);
  const trail = useValue(() => store.getTrail(note.folderId));
  const error = useValue(store.errors$[noteId]);
  const syncing = useValue(() => store.inFlight$.get() > 0 || store.unsynced$.get());
  const online = useValue(store.online$);
  // Keeps the caret steady while typing; cleared on commit so a change synced
  // from another device becomes visible again.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [downloading, setDownloading] = useState(false);
  const router = useWorkspaceRouter();
  const uploadId = uploadedTemplateId(template.key);
  const values = { ...note.templateValues, ...drafts };

  function commit(fieldId: string, value: string) {
    setDrafts((current) => {
      const rest = { ...current };
      delete rest[fieldId];
      return rest;
    });
    if ((note.templateValues[fieldId] ?? "") === value) return;
    updateNoteTemplateValues(noteId, { [fieldId]: value }).catch((cause: unknown) =>
      store.errors$[noteId].set(cause instanceof Error ? cause.message : "Unable to save this change."),
    );
  }

  async function download() {
    setDownloading(true);
    try {
      const { fillTemplatePdf } = await import("@/lib/templates/fill-pdf");
      const bytes = await fillTemplatePdf(template, values);
      downloadPdf(bytes, note.title || template.name);
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to create the PDF", description: cause instanceof Error ? cause.message : "Please retry." });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <>
      <WorkspaceHeader trail={trail} current={note.title || "Untitled"}>
        <span role="status" className="mr-1 text-xs text-muted-foreground">
          {error ? "Sync needs attention" : !online ? "Saved on this device" : syncing ? "Saved locally · syncing…" : "Synced"}
        </span>
        {uploadId && (
          <Button variant="ghost" size="sm" onClick={() => router.push(templateEditorHref(uploadId, { note: noteId }))}>
            <SquareDashedMousePointerIcon data-icon="inline-start" />
            Edit fields
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={downloading} onClick={() => void download()}>
          {downloading ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
          Download PDF
        </Button>
        <ItemActionsMenu item={{ kind: "note", note }} align="end" trigger={<Button variant="ghost" size="icon-sm" />} />
      </WorkspaceHeader>

      {error && (
        <div role="alert" className="flex items-center gap-3 border-b px-6 py-2 text-sm text-destructive">
          <p>{error}</p>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => store.retry()}>Retry</Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto bg-muted/60">
        <div className="mx-auto flex w-full max-w-[920px] min-w-[640px] flex-col gap-6 px-6 py-8">
          {template.pages.map((page, index) => (
            <div
              key={page.src}
              className="relative overflow-hidden rounded-sm bg-white shadow-md ring-1 ring-black/5 [container-type:inline-size]"
            >
              <Image
                src={page.src}
                width={page.width}
                height={page.height}
                alt={`${template.name}, page ${index + 1}`}
                priority={index === 0}
                unoptimized={!!uploadId}
                draggable={false}
                className="h-auto w-full select-none"
              />
              {template.fields.map((field) => (
                <FormField
                  key={field.id}
                  field={field}
                  page={index + 1}
                  pageSize={template.pageSize}
                  value={values[field.id] ?? ""}
                  cells={field.kind === "text" && field.cells ? cellCount(field.cells, values, field.id) : undefined}
                  onCellsChange={(cells) => {
                    if (field.kind !== "text" || !field.cells) return;
                    commit(cellsKey(field.id), cells === field.cells ? "" : String(cells));
                    const value = values[field.id] ?? "";
                    if (value.length > cells) commit(field.id, value.slice(0, cells));
                  }}
                  onDraftChange={(value) => setDrafts((current) => ({ ...current, [field.id]: value }))}
                  onCommit={(value) => commit(field.id, value)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// Tinted like a PDF form field, so what can be filled in is obvious.
const FIELD = "absolute bg-sky-500/10 outline-none transition-colors hover:bg-sky-500/20 focus-visible:bg-sky-500/20 focus-visible:ring-1 focus-visible:ring-sky-600";

/** Renders one field on `page`, or nothing when it belongs to another page. */
function FormField({
  field,
  page,
  pageSize,
  value,
  cells,
  onCellsChange,
  onDraftChange,
  onCommit,
}: {
  field: TemplateField;
  page: number;
  pageSize: PdfTemplate["pageSize"];
  value: string;
  /** Current box count, for box fields. */
  cells?: number;
  onCellsChange: (cells: number) => void;
  onDraftChange: (value: string) => void;
  onCommit: (value: string) => void;
}) {
  // Page-relative units, so fields track the page image at any width.
  const pt = (points: number) => `${(points / pageSize.width) * 100}cqw`;
  const position = (rect: FieldRect): CSSProperties => ({
    left: `${(rect.x / pageSize.width) * 100}%`,
    top: `${(rect.y / pageSize.height) * 100}%`,
    width: `${(rect.width / pageSize.width) * 100}%`,
    height: `${(rect.height / pageSize.height) * 100}%`,
  });

  // Answers are written in the field's own ink, or the form's ballpoint blue.
  const color = field.color ?? DEFAULT_INK;

  if (field.kind === "choice") {
    if (field.options[0].rect.page !== page) return null;
    return (
      <div role="radiogroup" aria-label={field.label} className="contents">
        {field.options.map((option) => (
          <Tick
            key={option.value}
            role="radio"
            label={option.value}
            checked={value === option.value}
            style={{ ...position(option.rect), color }}
            onToggle={() => onCommit(value === option.value ? "" : option.value)}
          />
        ))}
      </div>
    );
  }
  if (field.rect.page !== page) return null;
  if (field.kind === "check")
    return (
      <Tick
        role="checkbox"
        label={field.label}
        checked={value === CHECKED}
        style={{ ...position(field.rect), color }}
        onToggle={() => onCommit(value === CHECKED ? "" : CHECKED)}
      />
    );

  if (field.kind === "signature")
    return <SignatureField label={field.label} value={value} style={position(field.rect)} fontSize={pt(field.fontSize ?? 18)} color={color} onCommit={onCommit} />;

  const input = {
    "aria-label": field.label,
    autoComplete: "off",
    spellCheck: false,
    value,
    onBlur: () => onCommit(value),
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") event.currentTarget.blur();
    },
  };

  if (field.kind === "text" && field.cells && cells) {
    const printed = field.cells;
    // One character per box: a monospace glyph plus letter spacing makes every
    // character advance exactly one box, so text lines up with the boxes.
    const cellPoints = field.rect.width / cells;
    const cell = pt(cellPoints);
    return (
      <div className="group absolute" style={position(field.rect)}>
        {cells !== printed && (
          // More boxes than printed: cover the printed ones and draw narrower boxes.
          <div aria-hidden className="absolute -inset-px flex bg-white p-px">
            {Array.from({ length: cells }, (_, index) => (
              <span key={index} className="flex-1 border border-[#949699] not-first:border-l-0" />
            ))}
          </div>
        )}
        <div aria-hidden className="absolute inset-0 bg-sky-500/10 transition-colors group-focus-within:bg-sky-500/20 group-hover:bg-sky-500/20" />
        <input
          {...input}
          maxLength={cells}
          onChange={(event) => onDraftChange(field.anyCase ? event.target.value : event.target.value.toUpperCase())}
          className="absolute inset-y-0 left-0 bg-transparent p-0 font-mono outline-none"
          style={{
            width: `calc(100% + ${cell})`,
            color,
            fontSize: pt(field.fontSize ?? Math.min(9.5, cellPoints * 0.7)),
            letterSpacing: `calc(${cell} - 1ch)`,
            paddingLeft: `calc((${cell} - 1ch) / 2)`,
          }}
        />
        <div className="absolute right-0 bottom-full z-10 hidden items-center gap-0.5 rounded-md border bg-popover p-0.5 text-xs text-popover-foreground shadow-md group-focus-within:flex group-hover:flex">
          {/* mousedown is cancelled so the input keeps focus while resizing. */}
          <Button variant="ghost" size="icon-xs" aria-label="Fewer boxes" disabled={cells <= printed} onMouseDown={(event) => event.preventDefault()} onClick={() => onCellsChange(cells - 1)}>
            <MinusIcon />
          </Button>
          <span className="min-w-14 text-center tabular-nums">{cells} boxes</span>
          <Button variant="ghost" size="icon-xs" aria-label="More boxes" disabled={cells >= printed * MAX_CELLS_FACTOR} onMouseDown={(event) => event.preventDefault()} onClick={() => onCellsChange(cells + 1)}>
            <PlusIcon />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <input
      {...input}
      onChange={(event) => onDraftChange(event.target.value)}
      className={FIELD}
      style={{ ...position(field.rect), color, fontSize: pt(field.kind === "text" ? field.fontSize ?? 9 : 9), paddingInline: pt(2) }}
    />
  );
}

/** A signature box: opens the signature dialog and shows the result in ink. */
function SignatureField({
  label,
  value,
  style,
  fontSize,
  color,
  onCommit,
}: {
  label: string;
  value: string;
  style: CSSProperties;
  fontSize: string;
  color: string;
  onCommit: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={value ? `${label}: change signature` : `${label}: sign`}
        className={`${FIELD} group flex cursor-pointer items-center justify-center overflow-hidden`}
        style={style}
        onClick={() => setOpen(true)}
      >
        {isImageValue(value) ? (
          // eslint-disable-next-line @next/next/no-img-element -- stored data URL
          <img src={value} alt="" className="max-h-[88%] max-w-[94%] object-contain" />
        ) : value ? (
          <span className="truncate px-1" style={{ fontFamily: SIGNATURE_FONT, color, fontSize }}>{value}</span>
        ) : (
          <span className="flex items-center gap-1 text-xs text-sky-800/70 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <PenLineIcon className="size-3.5" />
            Sign
          </span>
        )}
      </button>
      <SignatureDialog key={String(open)} label={label} value={value} open={open} onOpenChange={setOpen} onSave={onCommit} />
    </>
  );
}

function Tick({
  role,
  label,
  checked,
  style,
  onToggle,
}: {
  role: "checkbox" | "radio";
  label: string;
  checked: boolean;
  style: CSSProperties;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={checked}
      aria-label={label}
      className={`${FIELD} flex cursor-pointer items-center justify-center`}
      style={style}
      onClick={onToggle}
    >
      {checked && <CheckIcon className="size-[85%]" strokeWidth={3} />}
    </button>
  );
}
