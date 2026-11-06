"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { MoreHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { FieldRect, Template, TemplateField } from "@/lib/templates";
import { FIELD_KINDS } from "@/lib/templates/editing";

const inkOf = (field: TemplateField) =>
  FIELD_KINDS.find((option) => option.kind === (field.kind === "text" && field.cells ? "boxes" : field.kind))!.ink;
const rectsOf = (field: TemplateField): readonly FieldRect[] =>
  field.kind === "choice" ? field.options.map((option) => option.rect) : [field.rect];

/**
 * A template as a sheet of paper: its first page with the fields marked on it
 * in their kind's ink, so the form and what can be filled in read at a glance.
 * The sheet opens the template; the menu holds its other actions.
 */
export function TemplateSheet({
  template,
  meta,
  onOpen,
  openLabel,
  menu,
}: {
  template: Template;
  meta: string;
  onOpen: () => void;
  openLabel: string;
  menu: ReactNode;
}) {
  return (
    <li className="group/sheet flex min-w-0 flex-col gap-3">
      <button
        type="button"
        aria-label={openLabel}
        onClick={onOpen}
        className="relative aspect-[1/1.414] cursor-pointer overflow-hidden rounded-[3px] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.06),0_18px_40px_-24px_rgb(0_0_0/0.25)] ring-1 ring-black/5 transition-shadow outline-none hover:shadow-[0_1px_2px_rgb(0_0_0/0.06),0_24px_44px_-22px_rgb(0_0_0/0.32)] focus-visible:ring-3 focus-visible:ring-ring/60"
      >
        {template.kind === "pdf" ? <PdfThumbnail template={template} /> : <TaskListThumbnail />}
      </button>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-serif text-[0.9375rem] leading-snug font-medium">{template.name}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{meta}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" className="-mt-0.5 -mr-1.5 text-muted-foreground" />}
            aria-label={`Actions for ${template.name}`}
          >
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto min-w-40">
            {menu}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

function PdfThumbnail({ template }: { template: Extract<Template, { kind: "pdf" }> }) {
  const page = template.pages[0];
  const { width, height } = template.pageSize;
  return (
    <>
      <Image
        src={page.src}
        width={page.width}
        height={page.height}
        alt=""
        sizes="14rem"
        unoptimized={!page.src.startsWith("/")}
        draggable={false}
        className="pointer-events-none size-full object-cover object-top"
      />
      {template.fields.flatMap((field) =>
        rectsOf(field)
          .filter((rect) => rect.page === 1)
          .map((rect, index) => (
            <span
              key={`${field.id}:${index}`}
              aria-hidden
              className="absolute rounded-[1px]"
              style={{
                left: `${(rect.x / width) * 100}%`,
                top: `${(rect.y / height) * 100}%`,
                width: `${(rect.width / width) * 100}%`,
                height: `${(rect.height / height) * 100}%`,
                background: `color-mix(in srgb, ${inkOf(field)} 22%, transparent)`,
                boxShadow: `inset 0 0 0 0.5px color-mix(in srgb, ${inkOf(field)} 70%, transparent)`,
              }}
            />
          )),
      )}
    </>
  );
}

/** A note sheet with its margin rule and a few tasks, for the brainstorming template. */
function TaskListThumbnail() {
  return (
    <span aria-hidden className="absolute inset-0 flex flex-col gap-[7%] bg-white py-[14%] pr-[12%] pl-[22%] text-left">
      <span className="absolute inset-y-0 left-[13%] w-px bg-[#ecbcb6]" />
      <span className="h-[3.5%] w-1/2 rounded-full bg-[#1f2124]/70" />
      {["#c8453d", "#a8781e", "#d6d6d2", "#3a5bd0", "#d6d6d2"].map((ink, index) => (
        <span key={index} className="flex h-[7%] items-center gap-[6%] rounded-[3px] border border-[#e1e1de] pl-[5%]" style={{ borderLeft: `3px solid ${ink}` }}>
          <span className="h-[30%] rounded-full bg-[#1f2124]/25" style={{ width: `${[64, 48, 72, 40, 56][index]}%` }} />
        </span>
      ))}
    </span>
  );
}
