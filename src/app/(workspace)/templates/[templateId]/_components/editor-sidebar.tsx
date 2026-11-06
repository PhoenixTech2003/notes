"use client";

import { format } from "date-fns";
import { MousePointerClickIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { FieldRect } from "@/lib/templates";
import { fieldInk, fieldKind, fieldPage, kindInfo, type EditableField } from "@/lib/templates/editing";
import type { UploadedTemplate } from "@/lib/templates/uploaded";
import { FieldInspector } from "./field-inspector";

export type SidebarTab = "field" | "fields" | "details";

// PDF points to millimetres, for describing the paper size.
const mm = (points: number) => Math.round((points / 72) * 25.4);

/** The editor's right-hand panel: the selected field, every field, and the template's details. */
export function EditorSidebar({
  tab,
  onTabChange,
  template,
  name,
  description,
  onNameChange,
  onDescriptionChange,
  fields,
  selected,
  addingOption,
  onSelect,
  onFieldChange,
  onRectChange,
  onDeleteField,
  onAddOption,
  onDeleteTemplate,
}: {
  tab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  template: UploadedTemplate;
  name: string;
  description: string;
  onNameChange: (name: string) => void;
  onDescriptionChange: (description: string) => void;
  fields: readonly EditableField[];
  selected: EditableField | null;
  addingOption: boolean;
  onSelect: (fieldId: string) => void;
  onFieldChange: (field: EditableField) => void;
  onRectChange: (rect: FieldRect) => void;
  onDeleteField: () => void;
  onAddOption: () => void;
  onDeleteTemplate: () => void;
}) {
  const pages = template.pages.map((_, index) => ({
    number: index + 1,
    fields: fields.filter((field) => fieldPage(field) === index + 1),
  }));

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l bg-background" aria-label="Template details">
      <Tabs value={tab} onValueChange={(value) => onTabChange(value as SidebarTab)} className="min-h-0 flex-1 gap-0">
        <div className="border-b px-3 py-2">
          <TabsList className="w-full">
            <TabsTrigger value="field">Field</TabsTrigger>
            <TabsTrigger value="fields">
              Fields <span className="text-muted-foreground tabular-nums">{fields.length}</span>
            </TabsTrigger>
            <TabsTrigger value="details">Details</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="field" className="min-h-0 overflow-y-auto p-4">
          {selected ? (
            <FieldInspector
              key={selected.id}
              field={selected}
              addingOption={addingOption}
              onChange={onFieldChange}
              onRectChange={onRectChange}
              onDelete={onDeleteField}
              onAddOption={onAddOption}
            />
          ) : (
            <Empty className="p-6">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <MousePointerClickIcon />
                </EmptyMedia>
                <EmptyTitle>No field selected</EmptyTitle>
                <EmptyDescription>
                  Pick a field kind in the toolbar, then drag over a space on the page where it gets filled in. Click a field to change it.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </TabsContent>

        <TabsContent value="fields" className="min-h-0 overflow-y-auto p-2">
          {fields.length ? (
            pages.filter((page) => page.fields.length).map((page) => (
              <section key={page.number} className="pb-2" aria-labelledby={`fields-page-${page.number}`}>
                <h3 id={`fields-page-${page.number}`} className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                  Page {page.number}
                </h3>
                <ul>
                  {page.fields.map((field) => (
                    <li key={field.id}>
                      <Button
                        variant={field.id === selected?.id ? "secondary" : "ghost"}
                        size="sm"
                        className="w-full justify-start"
                        onClick={() => onSelect(field.id)}
                      >
                        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: fieldInk(field) }} />
                        <span className="truncate">{field.label || "Untitled field"}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{kindInfo(fieldKind(field)).label}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="p-3 text-sm text-muted-foreground">Fields you draw on the pages are listed here, page by page.</p>
          )}
        </TabsContent>

        <TabsContent value="details" className="flex min-h-0 flex-col gap-6 overflow-y-auto p-4">
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel htmlFor="template-name">Name</FieldLabel>
              <Input id="template-name" value={name} maxLength={200} onChange={(event) => onNameChange(event.target.value)} />
              <FieldDescription>New notes from this template are titled with it.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="template-description">Description</FieldLabel>
              <Textarea
                id="template-description"
                rows={3}
                maxLength={500}
                placeholder="What the form is for, who it goes to"
                value={description}
                onChange={(event) => onDescriptionChange(event.target.value)}
              />
            </Field>
          </FieldGroup>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-muted-foreground">Pages</dt>
            <dd className="tabular-nums">{template.pages.length}</dd>
            <dt className="text-muted-foreground">Paper</dt>
            <dd className="tabular-nums">{mm(template.pageSize.width)} × {mm(template.pageSize.height)} mm</dd>
            <dt className="text-muted-foreground">Uploaded</dt>
            <dd>{format(template.createdAt, "d MMMM yyyy")}</dd>
          </dl>

          <Button variant="outline" size="sm" className="mt-auto text-destructive" onClick={onDeleteTemplate}>
            <Trash2Icon data-icon="inline-start" />
            Delete template
          </Button>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
