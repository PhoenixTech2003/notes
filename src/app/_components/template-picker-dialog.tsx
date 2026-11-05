"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { CheckIcon, FileUpIcon, ListTodoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { useCreateNote } from "@/hooks/use-create-note";
import { useUploadedTemplates, useUploadTemplate } from "@/hooks/use-uploaded-templates";
import { templates as builtIn } from "@/lib/templates";
import { templateEditorHref } from "@/lib/search-params/template-editor";
import { toPdfTemplate, uploadedTemplateId } from "@/lib/templates/uploaded";
import { useWorkspaceRouter } from "@/state/navigation";

/**
 * Lists templates beside a large preview of the selected one. Using a template
 * creates a note that opens the form itself, ready to fill in. Uploading a PDF
 * adds a template and opens it for marking out its fields.
 */
export function TemplatePickerDialog({
  folderId,
  open,
  onOpenChange,
}: {
  folderId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const createNote = useCreateNote();
  const router = useWorkspaceRouter();
  const uploaded = useUploadedTemplates();
  const upload = useUploadTemplate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const templates = [...builtIn, ...(uploaded ?? []).map(toPdfTemplate)];
  const [selectedKey, setSelectedKey] = useState(templates[0]?.key);
  const selected = templates.find((template) => template.key === selectedKey);
  const selectedUploadId = uploadedTemplateId(selected?.key);

  function editFields(id: string) {
    onOpenChange(false);
    router.push(templateEditorHref(id, { folder: folderId }));
  }

  async function uploadPdf(file: File) {
    setUploading(true);
    try {
      editFields(await upload(file));
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to upload the PDF", description: cause instanceof Error ? cause.message : "Please retry." });
    } finally {
      setUploading(false);
    }
  }

  async function use() {
    if (!selected) return;
    const created = await createNote(folderId, {
      templateKey: selected.key,
      title: selected.title(new Date()),
    });
    if (created) onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="flex flex-col gap-4 p-5">
            <DialogHeader>
              <DialogTitle>Choose a template</DialogTitle>
              <DialogDescription>
                The form opens as a new note you fill in on the page itself.
              </DialogDescription>
            </DialogHeader>
            <ItemGroup className="max-h-96 gap-2 overflow-y-auto" role="listbox" aria-label="Templates">
              {templates.map((template) => {
                const isSelected = template.key === selectedKey;
                return (
                  <Item
                    key={template.key}
                    variant="outline"
                    role="option"
                    aria-selected={isSelected}
                    className="text-left hover:bg-muted aria-selected:border-primary aria-selected:bg-muted"
                    render={<button type="button" />}
                    onClick={() => setSelectedKey(template.key)}
                    onDoubleClick={() => void use()}
                  >
                    {template.kind === "pdf" ? (
                      <ItemMedia
                        variant="image"
                        className="h-14 w-10 border bg-background [&_img]:object-top"
                      >
                        <Image
                          src={template.pages[0].src}
                          alt=""
                          width={template.pages[0].width}
                          height={template.pages[0].height}
                          unoptimized={!!uploadedTemplateId(template.key)}
                        />
                      </ItemMedia>
                    ) : (
                      <ItemMedia
                        variant="icon"
                        className="h-14 w-10 border bg-background"
                      >
                        <ListTodoIcon />
                      </ItemMedia>
                    )}
                    <ItemContent>
                      <ItemTitle>{template.name}</ItemTitle>
                      <ItemDescription>{template.description}</ItemDescription>
                    </ItemContent>
                    {isSelected && <CheckIcon className="text-primary" />}
                  </Item>
                );
              })}
            </ItemGroup>
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void uploadPdf(file);
              }}
            />
            <Button variant="outline" disabled={uploading} onClick={() => fileInput.current?.click()}>
              {uploading ? <Spinner data-icon="inline-start" /> : <FileUpIcon data-icon="inline-start" />}
              {uploading ? "Preparing pages…" : "Upload a PDF"}
            </Button>
          </div>

          {selected && (
            <div className="flex flex-col border-t bg-muted/50 md:border-t-0 md:border-l">
              <div className="flex max-h-72 justify-center overflow-hidden px-8 pt-8 md:max-h-[26rem]">
                {selected.kind === "pdf" ? (
                  <Image
                    src={selected.pages[0].src}
                    alt={`First page of the ${selected.name}`}
                    width={selected.pages[0].width}
                    height={selected.pages[0].height}
                    unoptimized={!!selectedUploadId}
                    className="h-auto w-full max-w-sm rounded-t-md border border-b-0 bg-white object-top shadow-lg"
                  />
                ) : (
                  <TasksPreview />
                )}
              </div>
              <DialogFooter className="mx-0 mb-0 mt-auto rounded-none bg-popover">
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                {selectedUploadId && (
                  <Button variant="outline" onClick={() => editFields(selectedUploadId)}>
                    Edit fields
                  </Button>
                )}
                <Button onClick={() => void use()}>Use template</Button>
              </DialogFooter>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A sketch of a brainstorming note: task cards on the note sheet, priority down each edge. */
function TasksPreview() {
  const tasks = [
    { title: "Draft the launch plan", ink: "var(--text-red)", due: "+2d" },
    { title: "Call the printer", ink: "var(--text-ochre)", due: "Today" },
    { title: "Collect feedback", ink: "var(--border)", due: "—" },
    { title: "Book the venue", ink: "var(--text-blue)", due: "+3w" },
  ];
  return (
    <div aria-hidden className="relative w-full max-w-sm rounded-t-md border border-b-0 bg-card py-5 pr-4 pl-9 shadow-lg">
      <span className="absolute inset-y-0 left-5 w-px bg-(--margin)" />
      <p className="mb-4 font-serif text-lg font-semibold">Brainstorming</p>
      <ol className="flex flex-col gap-2">
        {tasks.map((task) => (
          <li key={task.title} className="relative flex items-baseline gap-3 overflow-hidden rounded-lg border bg-card py-2 pr-3 pl-4 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_4px_12px_-6px_rgb(0_0_0/0.1)]">
            <span className="absolute inset-y-0 left-0 w-1" style={{ background: task.ink }} />
            <span className="flex-1 font-serif text-sm">{task.title}</span>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{task.due}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
