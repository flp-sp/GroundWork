import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

export type MarkdownFile = { path: string; name: string };
export type ProjectInfo = { root: string; name: string; files: MarkdownFile[] };

export async function pickProjectRoot(): Promise<string | null> {
  const result = await open({ directory: true, multiple: false, title: "Selecionar raiz do projeto" });
  return typeof result === "string" ? result : null;
}

export async function openProject(root: string): Promise<ProjectInfo> {
  return invoke<ProjectInfo>("open_project", { root });
}

export async function createProject(base: string, name: string, complexity: string): Promise<ProjectInfo> {
  return invoke<ProjectInfo>("create_project", { base, name, complexity });
}

export async function readMarkdown(root: string, rel: string): Promise<string> {
  return invoke<string>("read_markdown", { root, rel });
}
