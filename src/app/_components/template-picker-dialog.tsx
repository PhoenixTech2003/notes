"use client";

import Image from "next/image";
import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { templates } from "@/lib/templates";

/**
 * Lists templates beside a large preview of the selected one. Using a template
 * creates a note that opens the form itself, ready to fill in.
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
  const [selectedKey, setSelectedKey] = useState(templates[0]?.key);
  const selected = templates.find((template) => template.key === selectedKey);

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
            <ItemGroup className="gap-2" role="listbox" aria-label="Templates">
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
                    <ItemMedia
                      variant="image"
                      className="h-14 w-10 border bg-background [&_img]:object-top"
                    >
                      <Image
                        src={template.pages[0].src}
                        alt=""
                        width={template.pages[0].width}
                        height={template.pages[0].height}
                      />
                    </ItemMedia>
                    <ItemContent>
                      <ItemTitle>{template.name}</ItemTitle>
                      <ItemDescription>{template.description}</ItemDescription>
                    </ItemContent>
                    {isSelected && <CheckIcon className="text-primary" />}
                  </Item>
                );
              })}
            </ItemGroup>
          </div>

          {selected && (
            <div className="flex flex-col border-t bg-muted/50 md:border-t-0 md:border-l">
              <div className="flex max-h-72 justify-center overflow-hidden px-8 pt-8 md:max-h-[26rem]">
                <Image
                  src={selected.pages[0].src}
                  alt={`First page of the ${selected.name}`}
                  width={selected.pages[0].width}
                  height={selected.pages[0].height}
                  className="h-auto w-full max-w-sm rounded-t-md border border-b-0 bg-white object-top shadow-lg"
                />
              </div>
              <DialogFooter className="mx-0 mb-0 mt-auto rounded-none bg-popover">
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button onClick={() => void use()}>Use template</Button>
              </DialogFooter>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
