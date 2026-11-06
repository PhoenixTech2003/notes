"use client";
import { useWorkspacePathname as usePathname } from "@/state/navigation";
import { HomePage } from "../(workspace)/_components/home-page";
import { ConnectAgentPage } from "../(workspace)/connect/agent/_components/connect-agent-page";
import { ConnectDesktopPage } from "../(workspace)/connect/desktop/_components/connect-desktop-page";
import { ConnectMoneyPage } from "../(workspace)/connect/money/_components/connect-money-page";
import { ConnectTodoPage } from "../(workspace)/connect/todo/_components/connect-todo-page";
import { FolderPage } from "../(workspace)/folders/[folderId]/_components/folder-page";
import { NotePage } from "../(workspace)/notes/[noteId]/_components/note-page";
import { SearchPage } from "../(workspace)/search/_components/search-page";
import { TemplateEditorPage } from "../(workspace)/templates/[templateId]/_components/template-editor-page";
import { TemplatesPage } from "../(workspace)/templates/_components/templates-page";
import { ItemNotFound } from "./item-not-found";
export function WorkspaceRoutes() {
  const pathname = usePathname();
  if (pathname === "/") return <HomePage />;
  if (pathname === "/search") return <SearchPage />;
  if (pathname === "/templates") return <TemplatesPage />;
  if (pathname === "/connect/todo") return <ConnectTodoPage />;
  if (pathname === "/connect/agent") return <ConnectAgentPage />;
  if (pathname === "/connect/money") return <ConnectMoneyPage />;
  if (pathname === "/connect/desktop") return <ConnectDesktopPage />;
  const match = /^\/(folders|notes|templates)\/([^/]+)$/.exec(pathname);
  if (match?.[1] === "folders") return <FolderPage key={match[2]} folderId={match[2]} />;
  if (match?.[1] === "notes") return <NotePage key={match[2]} noteId={match[2]} />;
  if (match?.[1] === "templates") return <TemplateEditorPage key={match[2]} templateId={match[2]} />;
  return <ItemNotFound kind="note" />;
}
