import { parseAsString } from "nuqs/server";

/** What the To-do app sends the browser back with after approving. */
export const connectTodoParsers = {
  code: parseAsString,
  state: parseAsString,
};
