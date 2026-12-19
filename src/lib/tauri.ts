import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

export type MarkdownFile = { path: string; name: string };
export type ProjectConfig = {
  version: number;
  name: string;
  agent: string;
  sdd: string;
  complexity: string;
  language: string;
  active_mode: string;
};
export type ProjectInfo = { root: string; name: string; files: MarkdownFile[]; dirs: string[]; config: ProjectConfig | null };

export async function pickProjectRoot(): Promise<string | null> {
  const result = await open({ directory: true, multiple: false, title: "Selecionar raiz do projeto" });
  return typeof result === "string" ? result : null;
}

export async function openProject(root: string): Promise<ProjectInfo> {
  return invoke<ProjectInfo>("open_project", { root });
}

export async function createProject(
  base: string,
  name: string,
  agent: string,
  sdd: string,
  complexity: string,
): Promise<ProjectInfo> {
  return invoke<ProjectInfo>("create_project", { base, name, agent, sdd, complexity });
}

export async function saveProjectConfig(root: string, config: ProjectConfig): Promise<void> {
  await invoke("save_project_config", { root, config });
}

export async function readMarkdown(root: string, rel: string): Promise<string> {
  return invoke<string>("read_markdown", { root, rel });
}

export async function saveMarkdown(root: string, rel: string, content: string): Promise<void> {
  await invoke("save_markdown", { root, rel, content });
}

export async function createTreeItem(
  root: string,
  parent: string,
  name: string,
  kind: "dir" | "file",
): Promise<ProjectInfo> {
  return invoke<ProjectInfo>("create_tree_item", { root, parent, name, kind });
}

export type GitChange = { status: string; path: string };
export type GitStatus = { branch: string; changes: GitChange[] };

export async function gitStatus(root: string): Promise<GitStatus> {
  return invoke<GitStatus>("git_status", { root });
}

export async function gitDiff(root: string, path?: string): Promise<string> {
  return invoke<string>("git_diff", { root, path });
}

export async function gitCommit(root: string, message: string): Promise<string> {
  return invoke<string>("git_commit", { root, message });
}
