import { createLoader, createParser, createSerializer } from "nuqs/server";

/** A path in this app; anything else (another site, `//host`) is dropped. */
const parseAsLocalPath = createParser({
  parse: (value) => (value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : null),
  serialize: (value) => value,
});

/** Where to go back to after signing in. */
export const signInParsers = {
  next: parseAsLocalPath,
};
export const loadSignIn = createLoader(signInParsers);
export const signInHref = createSerializer(signInParsers);
