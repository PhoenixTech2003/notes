"use client";

import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useQueryStates } from "nuqs";
import { PenLineIcon, SaveIcon, Trash2Icon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCreateNote } from "@/hooks/use-create-note";
import { useUploadedTemplates } from "@/hooks/use-uploaded-templates";
import type { FieldRect } from "@/lib/templates";
import { templateEditorParsers } from "@/lib/search-params/template-editor";
import { uploadedTemplateKey, type UploadedTemplate } from "@/lib/templates/uploaded";
import { useWorkspaceRouter } from "@/state/navigation";
import { api } from "../../../../../../convex/_generated/api";
import type { Id } from "../../../../../../convex/_generated/dataModel";
import { WorkspaceHeader } from "../../../../_components/workspace-header";
import { FieldInspector } from "./field-inspector";
import { FieldSheet } from "./field-sheet";

const save = api.template_editor.mutations.saveUploadedTemplate;
export type EditableField = FunctionArgs<typeof save>["fields"][number];

/** What the field tool draws; "boxes" is a text field with printed character boxes. */
export const FIELD_KINDS = [
  { kind: "text", label: "Text" },
  { kind: "boxes", label: "Boxes" },
  { kind: "check", label: "Checkbox" },
  { kind: "signature", label: "Signature" },
  { kind: "choice", label: "Choice" },
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number]["kind"];

export const fieldKind = (field: EditableField): FieldKind =>
  field.kind === "text" && field.cells !== undefined ? "boxes" : field.kind;

/** Boxes roughly 12 points wide, as printed forms usually have. */
const boxesFor = (rect: FieldRect) => Math.min(Math.max(Math.round(rect.width / 12), 1), 200);

/** `field` turned into another single-box kind, keeping its id, label and place. */
export function withKind(field: EditableField, kind: FieldKind): EditableField {
  if (field.kind === "choice" || kind === "choice") return field;
  const { id, label, rect } = field;
  if (kind === "boxes") return { kind: "text", id, label, rect, cells: boxesFor(rect) };
  return { kind, id, label, rect };
}

/** A click places a field of a typical size; a drag sets its size. */
function sized(kind: FieldKind, rect: FieldRect, pageSize: { width: number; height: number }): FieldRect {
  if (rect.width >= 4 && rect.height >= 4) return rect;
  const [width, height] = kind === "check" || kind === "choice" ? [10, 10] : kind === "signature" ? [150, 30] : kind === "boxes" ? [120, 14] : [150, 12];
  const x = kind === "check" || kind === "choice" ? rect.x - width / 2 : rect.x;
  const y = rect.y - height / 2;
  return {
    page: rect.page,
    x: Math.min(Math.max(x, 0), pageSize.width - width),
    y: Math.min(Math.max(y, 0), pageSize.height - height),
    width,
    height,
  };
}

/** Marks out where an uploaded PDF's fields are, so notes can fill them in. */
export function TemplateEditorPage({ templateId }: { templateId: string }) {
  const templates = useUploadedTemplates();
  if (templates === undefined) return <p className="p-6" role="status">Loading template…</p>;
  const template = templates.find((candidate) => candidate.id === templateId);
  if (!template) return <p className="p-6" role="status">This template doesn’t exist, or it has been deleted.</p>;
  return <TemplateEditor template={template} />;
}

function TemplateEditor({ template }: { template: UploadedTemplate }) {
  const router = useWorkspaceRouter();
  const createNote = useCreateNote();
  const [from] = useQueryStates(templateEditorParsers);
  const [filling, setFilling] = useState(false);
  const saveTemplate = useMutation(save);
  const deleteTemplate = useMutation(api.template_editor.mutations.deleteUploadedTemplate);
  const [name, setName] = useState(template.name);
  const [fields, setFields] = useState<EditableField[]>(() => template.fields.map((field) => structuredClone(field) as EditableField));
  const [saved, setSaved] = useState(() => JSON.stringify({ name: template.name, fields: template.fields }));
  const [tool, setTool] = useState<FieldKind>("text");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addingOption, setAddingOption] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const selected = fields.find((field) => field.id === selectedId) ?? null;
  const dirty = JSON.stringify({ name, fields }) !== saved;
  const id = template.id as Id<"uploadedTemplates">;

  function select(fieldId: string | null) {
    setSelectedId(fieldId);
    setAddingOption(false);
  }

  function update(next: EditableField) {
    setFields((current) => current.map((field) => (field.id === next.id ? next : field)));
  }

  function remove(fieldId: string) {
    setFields((current) => current.filter((field) => field.id !== fieldId));
    select(null);
  }

  // Delete removes the selected field and Escape deselects, unless typing.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (event.key === "Escape") select(null);
      if ((event.key === "Delete" || event.key === "Backspace") && selectedId) remove(selectedId);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function draw(drawn: FieldRect) {
    if (addingOption && selected?.kind === "choice") {
      if (selected.options[0]?.rect.page !== drawn.page) {
        toast.add({ type: "error", title: "Keep a choice's options on one page" });
        return;
      }
      const rect = sized("choice", drawn, template.pageSize);
      update({ ...selected, options: [...selected.options, { value: `Option ${selected.options.length + 1}`, rect }] });
      setAddingOption(false);
      return;
    }
    // A plain click on the page only deselects.
    if (drawn.width < 4 && drawn.height < 4 && selectedId) {
      select(null);
      return;
    }
    const rect = sized(tool, drawn, template.pageSize);
    const fieldId = crypto.randomUUID().slice(0, 8);
    const label = `${FIELD_KINDS.find((option) => option.kind === tool)!.label} ${fields.filter((field) => fieldKind(field) === tool).length + 1}`;
    const field: EditableField =
      tool === "choice" ? { kind: "choice", id: fieldId, label, options: [{ value: "Option 1", rect }] }
      : tool === "boxes" ? { kind: "text", id: fieldId, label, rect, cells: boxesFor(rect) }
      : { kind: tool, id: fieldId, label, rect };
    setFields((current) => [...current, field]);
    select(fieldId);
  }

  function moveRect(fieldId: string, option: number | null, rect: FieldRect) {
    setFields((current) => current.map((field) => {
      if (field.id !== fieldId) return field;
      if (field.kind === "choice")
        return option === null ? field : { ...field, options: field.options.map((other, index) => (index === option ? { ...other, rect } : other)) };
      return { ...field, rect };
    }));
  }

  /** Saves, then opens the form for filling in: the note it came from, or a new note in its folder. */
  async function fillIn() {
    setFilling(true);
    try {
      if (dirty && !(await saveChanges())) return;
      if (from.note) router.push(`/notes/${from.note}`);
      else if (from.folder) await createNote(from.folder, { templateKey: uploadedTemplateKey(template.id), title: name.trim() || template.name });
    } finally {
      setFilling(false);
    }
  }

  async function saveChanges() {
    setSaving(true);
    try {
      const clean = fields.map((field) => ({ ...field, label: field.label.trim() }));
      await saveTemplate({ id, name, fields: clean });
      setFields(clean);
      setSaved(JSON.stringify({ name, fields: clean }));
      toast.add({ type: "success", title: "Template saved" });
      return true;
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to save the template", description: cause instanceof Error ? cause.message : "Please retry." });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function removeTemplate() {
    setDeleting(true);
    try {
      await deleteTemplate({ id });
      router.replace("/");
    } catch (cause) {
      setDeleting(false);
      toast.add({ type: "error", title: "Unable to delete the template", description: cause instanceof Error ? cause.message : "Please retry." });
    }
  }

  return (
    <>
      <WorkspaceHeader trail={[]} current={`Template: ${name || "Untitled"}`}>
        <span role="status" className="mr-1 text-xs text-muted-foreground">
          {dirty ? "Unsaved changes" : "Saved"}
        </span>
        <Button variant="outline" size="sm" disabled={!dirty || saving} onClick={() => void saveChanges()}>
          {saving && !filling ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
          Save
        </Button>
        {(from.note || from.folder) && (
          <Button size="sm" disabled={!fields.length || filling} onClick={() => void fillIn()}>
            {filling ? <Spinner data-icon="inline-start" /> : <PenLineIcon data-icon="inline-start" />}
            {from.note ? "Back to form" : "Fill in"}
          </Button>
        )}
      </WorkspaceHeader>

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 flex-1 overflow-auto bg-muted/60">
          <div className="mx-auto flex w-full max-w-[920px] min-w-[640px] flex-col gap-6 px-6 py-8">
            {template.pages.map((page, index) => (
              <FieldSheet
                key={page.src}
                page={page}
                number={index + 1}
                pageSize={template.pageSize}
                fields={fields}
                selectedId={selectedId}
                onSelect={select}
                onDraw={draw}
                onRectChange={moveRect}
              />
            ))}
          </div>
        </div>

        <aside className="flex w-80 shrink-0 flex-col gap-5 overflow-y-auto border-l p-4">
          <Field>
            <FieldLabel htmlFor="template-name">Template name</FieldLabel>
            <Input id="template-name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
          </Field>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Draw a field</p>
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              className="flex-wrap"
              value={[tool]}
              onValueChange={(value: string[]) => {
                if (value[0]) setTool(value[0] as FieldKind);
              }}
            >
              {FIELD_KINDS.map((option) => (
                <ToggleGroupItem key={option.kind} value={option.kind}>{option.label}</ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-xs text-muted-foreground">
              Drag on a page to draw a field, or click to place one. Drag a field to move it, and its corner to resize it.
            </p>
          </div>

          {selected ? (
            <FieldInspector
              key={selected.id}
              field={selected}
              addingOption={addingOption}
              onChange={update}
              onDelete={() => remove(selected.id)}
              onAddOption={() => setAddingOption((current) => !current)}
            />
          ) : (
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium">Fields ({fields.length})</p>
              {fields.length ? (
                <ul className="flex flex-col">
                  {fields.map((field) => (
                    <li key={field.id}>
                      <Button variant="ghost" size="sm" className="w-full justify-between" onClick={() => select(field.id)}>
                        <span className="truncate">{field.label}</span>
                        <span className="text-xs text-muted-foreground">
                          p. {field.kind === "choice" ? field.options[0]?.rect.page : field.rect.page}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No fields yet.</p>
              )}
            </div>
          )}

          <Button variant="ghost" size="sm" className="mt-auto text-destructive" onClick={() => setConfirmDelete(true)}>
            <Trash2Icon data-icon="inline-start" />
            Delete template
          </Button>
        </aside>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete template?</AlertDialogTitle>
            <AlertDialogDescription>
              “{template.name}” and its PDF will be deleted. Notes made from it can no longer be opened. This can’t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void removeTemplate();
              }}
            >
              {deleting && <Spinner data-icon="inline-start" />}
              Delete template
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
