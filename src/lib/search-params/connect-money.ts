import { parseAsString } from "nuqs/server";

/** What the Money app sends the browser here with to approve connecting. */
export const connectMoneyParsers = {
  state: parseAsString,
};
