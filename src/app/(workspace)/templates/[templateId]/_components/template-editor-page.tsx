"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { useQueryStates } from "nuqs";
import { FileQuestionIcon, PenLineIcon, SaveIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useUploadedTemplates } from "@/hooks/use-uploaded-templates";
import type { FieldRect } from "@/lib/templates";
import {
  createField,
  duplicated,
  FIELD_KINDS,
  nudged,
  pasted,
  sized,
  withRect,
  type EditableField,
  type Tool,
} from "@/lib/templates/editing";
import { templateEditorParsers } from "@/lib/search-params/template-editor";
import { toPdfTemplate, type UploadedTemplate } from "@/lib/templates/uploaded";
import { useWorkspaceRouter, WorkspaceLink } from "@/state/navigation";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { DeleteTemplateDialog } from "../../../../_components/delete-template-dialog";
import { FillInTemplateDialog } from "../../../../_components/fill-in-template-dialog";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { EditorSidebar, type SidebarTab } from "./editor-sidebar";
import { EditorToolbar, ZOOMS } from "./editor-toolbar";
import { FieldSheet } from "./field-sheet";

const TEMPLATES = [{ label: "Templates", href: "/templates" }];
/** Page width at 100% zoom, in CSS pixels. */
const PAGE_WIDTH = 820;
// Copied fields outlive the editor, so a field can be pasted into another template.
let clipboard: { field: EditableField; pastes: number } | null = null;

const SHORTCUTS: Record<string, Tool> = {
  v: "select",
  ...Object.fromEntries(FIELD_KINDS.map(({ kind, shortcut }) => [shortcut.toLowerCase(), kind])),
};

/** Marks out where an uploaded PDF's fields are, so notes can fill them in. */
export function TemplateEditorPage({ templateId }: { templateId: string }) {
  const templates = useUploadedTemplates();
  if (templates === undefined)
    return (
      <>
        <WorkspaceHeader trail={[]} parents={TEMPLATES} current="Loading…" />
        <p className="p-6 text-sm text-muted-foreground" role="status">Loading template…</p>
      </>
    );
  const template = templates.find((candidate) => candidate.id === templateId);
  if (!template)
    return (
      <>
        <WorkspaceHeader trail={[]} parents={TEMPLATES} current="Not found" />
        <Empty className="m-6 border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileQuestionIcon />
            </EmptyMedia>
            <EmptyTitle>This template doesn’t exist</EmptyTitle>
            <EmptyDescription>It may have been deleted on another device.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" render={<WorkspaceLink href="/templates" />} nativeButton={false}>
              See all templates
            </Button>
          </EmptyContent>
        </Empty>
      </>
    );
  return <TemplateEditor key={template.id} template={template} />;
}

function TemplateEditor({ template }: { template: UploadedTemplate }) {
  const router = useWorkspaceRouter();
  const [{ note: fromNote }] = useQueryStates(templateEditorParsers);
  const saveTemplate = useMutation(api.template_editor.mutations.saveUploadedTemplate);
  const { pageSize } = template;

  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description);
  const [fields, setFields] = useState<EditableField[]>(() => structuredClone(template.fields) as EditableField[]);
  const [saved, setSaved] = useState(() => JSON.stringify({ name: template.name, description: template.description, fields: template.fields }));
  // Undo history of the field list. Typing into one setting is one step.
  const [past, setPast] = useState<EditableField[][]>([]);
  const [future, setFuture] = useState<EditableField[][]>([]);
  const lastChange = useRef<string | null>(null);

  const [tool, setTool] = useState<Tool>("select");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addingOption, setAddingOption] = useState(false);
  const [tab, setTab] = useState<SidebarTab>("field");
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<"fill" | "delete" | null>(null);
  const [canPaste, setCanPaste] = useState(() => clipboard !== null);

  const selected = fields.find((field) => field.id === selectedId) ?? null;
  const dirty = JSON.stringify({ name, description, fields }) !== saved;

  function change(next: EditableField[], coalesce?: string) {
    if (!coalesce || coalesce !== lastChange.current) setPast((current) => [...current.slice(-99), fields]);
    lastChange.current = coalesce ?? null;
    setFuture([]);
    setFields(next);
  }
  const updateField = (next: EditableField, coalesce?: string) =>
    change(fields.map((field) => (field.id === next.id ? next : field)), coalesce);

  function undo() {
    const previous = past.at(-1);
    if (!previous) return;
    setPast(past.slice(0, -1));
    setFuture([fields, ...future]);
    setFields(previous);
    lastChange.current = null;
  }
  function redo() {
    const [next, ...rest] = future;
    if (!next) return;
    setFuture(rest);
    setPast([...past, fields]);
    setFields(next);
    lastChange.current = null;
  }

  function select(fieldId: string | null, reveal = false) {
    setSelectedId(fieldId);
    setAddingOption(false);
    if (fieldId) setTab("field");
    if (fieldId && reveal) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.querySelector(`[data-field-id="${fieldId}"]`)?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
    }
  }

  function removeSelected() {
    if (!selectedId) return;
    change(fields.filter((field) => field.id !== selectedId));
    select(null);
  }

  function duplicateSelected() {
    if (!selected) return;
    const copy = duplicated(selected, pageSize);
    change([...fields, copy]);
    select(copy.id);
  }

  function copySelected() {
    if (!selected) return;
    clipboard = { field: structuredClone(selected), pastes: 0 };
    setCanPaste(true);
  }

  function cutSelected() {
    copySelected();
    removeSelected();
  }

  /** Pastes the copied field, each paste a little lower and to the right of the last. */
  function paste() {
    if (!clipboard) return;
    clipboard.pastes += 1;
    const copy = pasted(clipboard.field, template.pages.length, pageSize, clipboard.pastes * 10);
    change([...fields, copy]);
    select(copy.id, true);
  }

  function draw(drawn: FieldRect) {
    if (addingOption && selected?.kind === "choice") {
      if (selected.options[0]?.rect.page !== drawn.page) {
        toast.add({ type: "error", title: "Keep a choice’s options on one page" });
        return;
      }
      updateField({ ...selected, options: [...selected.options, { value: `Option ${selected.options.length + 1}`, rect: sized("choice", drawn, pageSize) }] });
      setAddingOption(false);
      return;
    }
    if (tool === "select") return;
    const field = createField(tool, sized(tool, drawn, pageSize), fields);
    change([...fields, field]);
    select(field.id);
  }

  async function saveChanges() {
    setSaving(true);
    try {
      const clean = fields.map((field) => ({ ...field, label: field.label.trim() }));
      await saveTemplate({ id: template.id as Id<"uploadedTemplates">, name, description, fields: clean });
      setFields(clean);
      setSaved(JSON.stringify({ name, description, fields: clean }));
      toast.add({ type: "success", title: "Template saved" });
      return true;
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to save the template", description: cause instanceof Error ? cause.message : "Please retry." });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function fillIn() {
    if (dirty && !(await saveChanges())) return;
    if (fromNote) router.push(`/notes/${fromNote}`);
    else setDialog("fill");
  }

  // Tools, undo, nudging and saving from the keyboard; typing in a setting only saves.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === "s") {
        event.preventDefault();
        if (dirty && !saving) void saveChanges();
        return;
      }
      const target = event.target as HTMLElement;
      if (dialog || target.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=listbox]")) return;
      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && key === "y") {
        event.preventDefault();
        redo();
      } else if (mod && (key === "c" || key === "x") && selected && !window.getSelection()?.toString()) {
        event.preventDefault();
        if (key === "c") copySelected();
        else cutSelected();
      } else if (mod && key === "v" && clipboard) {
        event.preventDefault();
        paste();
      } else if (mod && key === "d") {
        event.preventDefault();
        duplicateSelected();
      } else if (!mod && !event.altKey && SHORTCUTS[key]) {
        setTool(SHORTCUTS[key]);
      } else if (event.key === "Escape") {
        if (addingOption) setAddingOption(false);
        else if (selectedId) select(null);
        else setTool("select");
      } else if ((event.key === "Delete" || event.key === "Backspace") && selectedId) {
        event.preventDefault();
        removeSelected();
      } else if (event.key.startsWith("Arrow") && selected) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        updateField(nudged(selected, dx, dy, pageSize), `nudge:${selected.id}`);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  // Reloading or closing the tab with unsaved fields asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <>
      <WorkspaceHeader trail={[]} parents={TEMPLATES} current={name.trim() || "Untitled template"}>
        <span role="status" className="mr-2 hidden text-xs text-muted-foreground sm:inline">
          {saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" disabled={!dirty || saving} onClick={() => void saveChanges()}>
            {saving ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
            Save
          </Button>
          <Button size="sm" disabled={!fields.length || saving} onClick={() => void fillIn()}>
            <PenLineIcon data-icon="inline-start" />
            {fromNote ? "Back to form" : "Fill in"}
          </Button>
        </div>
      </WorkspaceHeader>

      <EditorToolbar
        tool={tool}
        onToolChange={setTool}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={undo}
        onRedo={redo}
        hasSelection={!!selected}
        canPaste={canPaste}
        onCopy={copySelected}
        onCut={cutSelected}
        onPaste={paste}
        onDuplicate={duplicateSelected}
        onDelete={removeSelected}
        zoom={zoom}
        onZoomChange={(next) => setZoom(ZOOMS.includes(next as (typeof ZOOMS)[number]) ? next : 1)}
      />

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto bg-muted/60">
          <div className="mx-auto flex flex-col gap-3 px-8 py-10" style={{ width: PAGE_WIDTH * zoom + 64 }}>
            {template.pages.map((page, index) => (
              <figure key={page.src} className="flex flex-col gap-2 not-first:mt-6">
                <FieldSheet
                  page={page}
                  number={index + 1}
                  pageSize={pageSize}
                  fields={fields}
                  selectedId={selectedId}
                  tool={addingOption ? "choice" : tool}
                  onSelect={(fieldId) => select(fieldId)}
                  onDraw={draw}
                  onDragStart={() => change(fields)}
                  onRectChange={(fieldId, option, rect) =>
                    setFields((current) => current.map((field) => (field.id === fieldId ? withRect(field, option, rect, pageSize) : field)))
                  }
                />
                <figcaption className="text-center text-xs text-muted-foreground tabular-nums">
                  Page {index + 1} of {template.pages.length}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>

        <EditorSidebar
          tab={tab}
          onTabChange={setTab}
          template={template}
          name={name}
          description={description}
          onNameChange={setName}
          onDescriptionChange={setDescription}
          fields={fields}
          selected={selected}
          addingOption={addingOption}
          onSelect={(fieldId) => select(fieldId, true)}
          onFieldChange={(next) => updateField(next, `edit:${next.id}`)}
          onRectChange={(rect) => selected && updateField(withRect(selected, null, rect, pageSize), `rect:${selected.id}`)}
          onDeleteField={removeSelected}
          onAddOption={() => setAddingOption((current) => !current)}
          onDeleteTemplate={() => setDialog("delete")}
        />
      </div>

      <FillInTemplateDialog
        template={toPdfTemplate({ ...template, name: name.trim() || template.name, description, fields })}
        open={dialog === "fill"}
        onOpenChange={(open) => setDialog(open ? "fill" : null)}
      />
      <DeleteTemplateDialog
        template={{ id: template.id, name: template.name }}
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        onDeleted={() => router.replace("/templates")}
      />
    </>
  );
}
