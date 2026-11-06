"use client";

import { useState } from "react";
import { PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { FieldRect } from "@/lib/templates";
import { FIELD_KINDS, fieldKind, withKind, type EditableField, type FieldKind } from "@/lib/templates/editing";

/** Settings for the selected field: its label, kind, place and kind-specific options. */
export function FieldInspector({
  field,
  addingOption,
  onChange,
  onRectChange,
  onDelete,
  onAddOption,
}: {
  field: EditableField;
  addingOption: boolean;
  onChange: (field: EditableField) => void;
  onRectChange: (rect: FieldRect) => void;
  onDelete: () => void;
  onAddOption: () => void;
}) {
  const kind = fieldKind(field);
  // A choice's options can't become one box, so choices keep their kind.
  const kinds = FIELD_KINDS.filter((option) => option.kind !== "choice" || kind === "choice");

  return (
    <FieldGroup className="gap-5">
      <Field>
        <FieldLabel htmlFor="field-label">Label</FieldLabel>
        <Input id="field-label" value={field.label} maxLength={200} onChange={(event) => onChange({ ...field, label: event.target.value })} />
        <FieldDescription>Shown when you hover the field while filling it in.</FieldDescription>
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
              <SelectItem key={option.kind} value={option.kind}>
                <span aria-hidden className="size-2 rounded-full" style={{ background: option.ink }} />
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {field.kind !== "choice" && (
        <FieldSet className="gap-2">
          <FieldLegend variant="label">Position and size, in points</FieldLegend>
          <div className="grid grid-cols-4 gap-1.5">
            {(["x", "y", "width", "height"] as const).map((key) => (
              <Field key={key} className="gap-1">
                <FieldLabel htmlFor={`field-${key}`} className="text-xs text-muted-foreground">
                  {{ x: "X", y: "Y", width: "W", height: "H" }[key]}
                </FieldLabel>
                <NumberInput
                  id={`field-${key}`}
                  value={field.rect[key]}
                  min={key === "x" || key === "y" ? 0 : 2}
                  step={0.5}
                  onChange={(value) => onRectChange({ ...field.rect, [key]: value })}
                />
              </Field>
            ))}
          </div>
        </FieldSet>
      )}

      {field.kind === "text" && field.cells !== undefined && (
        <>
          <Field>
            <FieldLabel htmlFor="field-cells">Boxes</FieldLabel>
            <NumberInput id="field-cells" value={field.cells} min={1} max={200} step={1} onChange={(cells) => onChange({ ...field, cells })} />
            <FieldDescription>One character goes in each box.</FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <Switch id="field-any-case" checked={field.anyCase ?? false} onCheckedChange={(checked) => onChange({ ...field, anyCase: checked || undefined })} />
            <FieldLabel htmlFor="field-any-case">Keep lowercase letters</FieldLabel>
          </Field>
        </>
      )}

      {field.kind === "choice" && (
        <FieldSet className="gap-2">
          <FieldLegend variant="label">Options</FieldLegend>
          <FieldDescription>Only one option can be ticked. Drag an option’s box on the page to move it.</FieldDescription>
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
          <Button variant={addingOption ? "secondary" : "outline"} size="sm" aria-pressed={addingOption} onClick={onAddOption}>
            <PlusIcon data-icon="inline-start" />
            {addingOption ? "Click or drag on the page" : "Add an option"}
          </Button>
        </FieldSet>
      )}

      <Button variant="outline" size="sm" className="text-destructive" onClick={onDelete}>
        <Trash2Icon data-icon="inline-start" />
        Delete field
      </Button>
    </FieldGroup>
  );
}

/** A number that can be cleared while typing; each valid value applies as it's typed. */
function NumberInput({
  id,
  value,
  min,
  max,
  step,
  onChange,
}: {
  id: string;
  value: number;
  min: number;
  max?: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      id={id}
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      className="tabular-nums"
      value={draft ?? String(value)}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = Number(event.target.value);
        const whole = step < 1 || Number.isInteger(next);
        if (event.target.value !== "" && Number.isFinite(next) && whole && next >= min && (max === undefined || next <= max)) onChange(next);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
