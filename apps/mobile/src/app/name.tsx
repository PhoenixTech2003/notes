import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Button, Field, SheetBody, SheetTitle } from "~/components/ui";
import { uuid } from "~/lib/crypto";
import { showError } from "~/lib/ui-state";
import { useWorkspace } from "~/lib/workspace";

/** Create a folder, or rename a folder or a note. */
export default function NameSheet() {
  const { kind, id, parentId } = useLocalSearchParams<{ kind: "folder" | "note"; id?: string; parentId?: string }>();
  const { folders, notes, writeFolder, writeNote } = useWorkspace();
  const current = id ? (kind === "folder" ? folders[id]?.name : notes[id]?.title) : "";
  const [name, setName] = useState(current ?? "");
  const noun = kind === "folder" ? "folder" : "note";

  const save = () => {
    const value = name.trim();
    if (!value) return;
    const write =
      kind === "note"
        ? writeNote({ id: id!, title: value })
        : id
          ? writeFolder({ id, name: value })
          : writeFolder({ id: uuid(), name: value, parentId: parentId ?? null });
    write.catch(showError);
    router.back();
  };

  return (
    <SheetBody>
      <SheetTitle eyebrow={id ? "Rename" : "New"} title={id ? `Rename ${noun}` : `New ${noun}`} />
      <Field
        value={name}
        onChangeText={setName}
        placeholder={kind === "folder" ? "Work, Recipes, Ideas…" : "Untitled"}
        maxLength={200}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Button label={id ? "Save" : `Create ${noun}`} disabled={!name.trim()} onPress={save} />
    </SheetBody>
  );
}
