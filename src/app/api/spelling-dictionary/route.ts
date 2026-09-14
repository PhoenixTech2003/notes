import { cacheLife } from "next/cache";

async function getDictionary() {
  "use cache";
  cacheLife("max");
  const { default: dictionary } = await import("dictionary-en");
  const decoder = new TextDecoder();
  return {
    aff: decoder.decode(dictionary.aff),
    dic: decoder.decode(dictionary.dic),
  };
}

// Public language data only. Note text is checked entirely on the client.
// Dictionary attribution: /licenses/dictionary-en.txt
export async function GET() {
  return Response.json(await getDictionary(), {
    headers: { "Cache-Control": "public, max-age=86400" },
  });
}
