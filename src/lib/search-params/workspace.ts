import { createLoader, createSerializer, parseAsString } from "nuqs/server";
export const workspaceParsers = {
  q: parseAsString.withDefault(""),
  foldersCursor: parseAsString,
  notesCursor: parseAsString,
};
export const loadWorkspaceParams = createLoader(workspaceParsers);
export const serializeWorkspaceParams = createSerializer(workspaceParsers);
