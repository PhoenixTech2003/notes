import { parseAsInteger, parseAsString } from "nuqs/server";

/** What the desktop app opens the browser here with: where it listens for the sign-in. */
export const connectDesktopParsers = {
  port: parseAsInteger,
  state: parseAsString,
};
