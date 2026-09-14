import { HomePage } from "./_components/home-page";
import { recentItems } from "@/lib/workspace-data";
export default async function Page() {
  return <HomePage recent={await recentItems()} />;
}
