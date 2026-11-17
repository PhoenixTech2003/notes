"use client";

import { useState, type DragEvent } from "react";
import { FileUpIcon, PenLineIcon, SquareDashedMousePointerIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { useUploadedTemplates, useUploadTemplate } from "@/hooks/use-uploaded-templates";
import { pickableTemplates as builtIn, type Template } from "@/lib/templates";
import { templateEditorHref } from "@/lib/search-params/template-editor";
import { templateCounts, toPdfTemplate, type UploadedTemplate } from "@/lib/templates/uploaded";
import { useWorkspaceRouter } from "@/state/navigation";
import { DeleteTemplateDialog } from "../../../_components/delete-template-dialog";
import { FillInTemplateDialog } from "../../../_components/fill-in-template-dialog";
import { WorkspaceHeader } from "../../../_components/workspace-header";
import { TemplateSheet } from "./template-sheet";
import { UploadTile } from "./upload-tile";

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-6 gap-y-9 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]";
const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/** Every template: the user's uploads, which they edit and delete, and the built-in forms. */
export function TemplatesPage() {
  const router = useWorkspaceRouter();
  const uploaded = useUploadedTemplates();
  const upload = useUploadTemplate();
  const [progress, setProgress] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [filling, setFilling] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState<UploadedTemplate | null>(null);
  const edit = (id: string) => router.push(templateEditorHref(id));

  async function uploadPdf(file: File) {
    if (progress !== null) return;
    setProgress("Reading the PDF");
    try {
      edit(await upload(file, setProgress));
    } catch (cause) {
      toast.add({ type: "error", title: "Unable to upload the PDF", description: cause instanceof Error ? cause.message : "Please retry." });
    } finally {
      setProgress(null);
    }
  }

  return (
    <>
      <WorkspaceHeader trail={[]} current="Templates">
        <Button size="sm" disabled={progress !== null} onClick={() => document.getElementById("template-upload")?.click()}>
          <FileUpIcon data-icon="inline-start" />
          Upload a PDF
        </Button>
      </WorkspaceHeader>
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        onDragOver={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={(event) => {
          if (!hasFiles(event)) return;
          event.preventDefault();
          setDropping(false);
          const file = event.dataTransfer.files[0];
          if (file) void uploadPdf(file);
        }}
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-4 py-10 sm:px-8">
          <div className="max-w-xl">
            <h1 className="text-2xl font-semibold tracking-tight">Templates</h1>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Forms you fill in on the page and download as a PDF. Upload a PDF of your own form, mark where it gets filled in, and it’s ready to use.
            </p>
          </div>

          <section aria-labelledby="your-templates" className="flex flex-col gap-5">
            <h2 id="your-templates" className="text-sm font-medium">Your templates</h2>
            <ul className={GRID}>
              <UploadTile inputId="template-upload" progress={progress} dropping={dropping} onFile={(file) => void uploadPdf(file)} />
              {uploaded === undefined
                ? [0, 1].map((index) => (
                    <li key={index} className="flex flex-col gap-3">
                      <Skeleton className="aspect-[1/1.414] rounded-[3px]" />
                      <Skeleton className="h-4 w-2/3" />
                    </li>
                  ))
                : uploaded.map((upload) => {
                    const template = toPdfTemplate(upload);
                    return (
                      <TemplateSheet
                        key={upload.id}
                        template={template}
                        meta={upload.description || templateCounts(upload)}
                        openLabel={`Edit fields of ${upload.name}`}
                        onOpen={() => edit(upload.id)}
                        menu={
                          <>
                            <DropdownMenuItem onClick={() => edit(upload.id)}>
                              <SquareDashedMousePointerIcon />
                              Edit fields
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled={!upload.fields.length} onClick={() => setFilling(template)}>
                              <PenLineIcon />
                              Fill in…
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(upload)}>
                              <Trash2Icon />
                              Delete
                            </DropdownMenuItem>
                          </>
                        }
                      />
                    );
                  })}
            </ul>
          </section>

          <section aria-labelledby="included-templates" className="flex flex-col gap-5">
            <div>
              <h2 id="included-templates" className="text-sm font-medium">Included</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Ready to fill in. These can’t be changed.</p>
            </div>
            <ul className={GRID}>
              {builtIn.map((template) => (
                <TemplateSheet
                  key={template.key}
                  template={template}
                  meta={template.kind === "pdf" ? templateCounts(template) : "A task list you can send to To-do"}
                  openLabel={`Fill in ${template.name}`}
                  onOpen={() => setFilling(template)}
                  menu={
                    <DropdownMenuItem onClick={() => setFilling(template)}>
                      <PenLineIcon />
                      Fill in…
                    </DropdownMenuItem>
                  }
                />
              ))}
            </ul>
          </section>
        </div>
      </div>

      {filling && (
        <FillInTemplateDialog template={filling} open onOpenChange={(open) => !open && setFilling(null)} />
      )}
      {deleting && (
        <DeleteTemplateDialog template={deleting} open onOpenChange={(open) => !open && setDeleting(null)} />
      )}
    </>
  );
}
