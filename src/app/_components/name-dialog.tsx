"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

type NameFormProps = {
  title: string;
  description?: string;
  label: string;
  defaultValue?: string;
  submitLabel: string;
  onSubmit: (name: string) => void | Promise<unknown>;
};

export function NameDialog({
  open,
  onOpenChange,
  ...formProps
}: NameFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so the field starts fresh each time. */}
        <NameForm {...formProps} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function NameForm({
  title,
  description,
  label,
  defaultValue = "",
  submitLabel,
  onSubmit,
  onDone,
}: NameFormProps & { onDone: () => void }) {
  const inputId = useId();
  const [name, setName] = useState(defaultValue);
  const trimmed = name.trim();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="grid gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!trimmed || pending) return;
        setPending(true);
        setError(null);
        try {
          await onSubmit(trimmed);
          onDone();
        } catch (cause) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to save. Please retry.",
          );
        } finally {
          setPending(false);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
        <Input
          id={inputId}
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          autoComplete="off"
        />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={!trimmed || pending}>
          {pending && <Spinner data-icon="inline-start" />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
