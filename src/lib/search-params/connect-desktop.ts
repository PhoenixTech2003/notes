import { parseAsInteger, parseAsString, parseAsStringLiteral } from "nuqs/server";

/**
 * What the desktop app opens the browser here with: where it listens for the
 * sign-in. The phone app sends `app=mobile` instead and is answered on its
 * `notes://` scheme.
 */
export const connectDesktopParsers = {
  port: parseAsInteger,
  state: parseAsString,
  app: parseAsStringLiteral(["mobile"]),
};
