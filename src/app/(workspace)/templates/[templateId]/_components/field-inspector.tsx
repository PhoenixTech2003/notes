"use client";

import { useState } from "react";
import { PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FIELD_KINDS, fieldKind, withKind, type EditableField, type FieldKind } from "./template-editor-page";

/** Settings for the selected field: its label, kind and kind-specific options. */
export function FieldInspector({
  field,
  addingOption,
  onChange,
  onDelete,
  onAddOption,
}: {
  field: EditableField;
  addingOption: boolean;
  onChange: (field: EditableField) => void;
  onDelete: () => void;
  onAddOption: () => void;
}) {
  const kind = fieldKind(field);
  // A choice's options can't become one box, so choices keep their kind.
  const kinds = FIELD_KINDS.filter((option) => option.kind !== "choice" || kind === "choice");
  return (
    <FieldGroup className="gap-4">
      <Field>
        <FieldLabel htmlFor="field-label">Label</FieldLabel>
        <Input id="field-label" value={field.label} maxLength={200} onChange={(event) => onChange({ ...field, label: event.target.value })} />
      </Field>

      <Field>
        <FieldLabel htmlFor="field-kind">Kind</FieldLabel>
        <Select
          items={kinds.map((option) => ({ value: option.kind, label: option.label }))}
          value={kind}
          disabled={kind === "choice"}
          onValueChange={(value: FieldKind | null) => {
            if (value) onChange(withKind(field, value));
          }}
        >
          <SelectTrigger id="field-kind" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {kinds.map((option) => (
              <SelectItem key={option.kind} value={option.kind}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {field.kind === "text" && field.cells !== undefined && (
        <>
          <Field>
            <FieldLabel htmlFor="field-cells">Boxes</FieldLabel>
            <BoxCount cells={field.cells} onChange={(cells) => onChange({ ...field, cells })} />
            <FieldDescription>One character goes in each box.</FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <Switch id="field-any-case" checked={field.anyCase ?? false} onCheckedChange={(checked) => onChange({ ...field, anyCase: checked || undefined })} />
            <FieldLabel htmlFor="field-any-case">Keep lowercase letters</FieldLabel>
          </Field>
        </>
      )}

      {field.kind === "choice" && (
        <Field>
          <FieldLabel>Options</FieldLabel>
          <FieldDescription>Only one option can be ticked.</FieldDescription>
          {field.options.map((option, index) => (
            <div key={index} className="flex items-center gap-1">
              <Input
                aria-label={`Option ${index + 1}`}
                value={option.value}
                maxLength={200}
                onChange={(event) => onChange({ ...field, options: field.options.map((other, at) => (at === index ? { ...other, value: event.target.value } : other)) })}
              />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove option ${index + 1}`}
                disabled={field.options.length === 1}
                onClick={() => onChange({ ...field, options: field.options.filter((_, at) => at !== index) })}
              >
                <XIcon />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" aria-pressed={addingOption} onClick={onAddOption}>
            <PlusIcon data-icon="inline-start" />
            {addingOption ? "Drag on the page to place it" : "Draw another option"}
          </Button>
        </Field>
      )}

      <Button variant="destructive" size="sm" onClick={onDelete}>
        <Trash2Icon data-icon="inline-start" />
        Delete field
      </Button>
    </FieldGroup>
  );
}

/** The number of boxes; it can be cleared while typing, and applies each valid count as it's typed. */
function BoxCount({ cells, onChange }: { cells: number; onChange: (cells: number) => void }) {
  const [draft, setDraft] = useState(String(cells));
  return (
    <Input
      id="field-cells"
      type="number"
      inputMode="numeric"
      min={1}
      max={200}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
        const count = Number(event.target.value);
        if (Number.isInteger(count) && count >= 1 && count <= 200) onChange(count);
      }}
      onBlur={() => setDraft(String(cells))}
    />
  );
}
