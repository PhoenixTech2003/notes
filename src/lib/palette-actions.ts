"use server";

import { api } from "../../convex/_generated/api";
import { fetchAuthQuery } from "./auth-server";

export async function searchPalette(text: string) {
  const query = text.trim().slice(0, 200);
  return query
    ? fetchAuthQuery(api.search.queries.search, { text: query })
    : fetchAuthQuery(api.home.queries.recent, {});
}
