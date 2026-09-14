import { notFound } from "next/navigation";
import { noteDetails } from "@/lib/workspace-data";
import { NotePage } from "./_components/note-page";
export default async function Page({ params }: PageProps<"/notes/[noteId]">) {
  const { noteId } = await params;
  const data = await noteDetails(noteId);
  if (!data) notFound();
  return <NotePage key={data.note.id} data={data} />;
}
