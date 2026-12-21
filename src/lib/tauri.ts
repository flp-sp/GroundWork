import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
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
export type ProjectTree = { files: MarkdownFile[]; dirs: string[] };
export type ProjectTreeChange = { root: string; paths: string[] };

export async function pickProjectRoot(): Promise<string | null> {
  const result = await open({ directory: true, multiple: false, title: "Selecionar raiz do projeto" });
  return typeof result === "string" ? result : null;
}

export async function openProject(root: string): Promise<ProjectInfo> {
  return invoke<ProjectInfo>("open_project", { root });
}

export async function projectTree(root: string): Promise<ProjectTree> {
  return invoke<ProjectTree>("project_tree", { root });
}

export async function watchProject(root: string): Promise<void> {
  await invoke("watch_project", { root });
}

export async function onProjectTreeChanged(handler: (change: ProjectTreeChange) => void): Promise<() => void> {
  return listen<ProjectTreeChange>("project-tree-changed", (event) => handler(event.payload));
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

export type GitChange = { status: string; path: string; old_path?: string | null; staged: boolean };
export type GitStatus = { branch: string; staged: GitChange[]; unstaged: GitChange[] };
export type GitRemote = { name: string; fetch: string; push: string };
export type GitBranches = { current: string; local: string[]; remote: string[] };
export type GitLogEntry = { hash: string; subject: string; author: string; date: string; timestamp: string };
export type GitSyncState = { upstream: string | null; ahead: number; behind: number; unpushed: string[] };

export async function gitIsRepo(root: string): Promise<boolean> {
  return invoke<boolean>("git_is_repo", { root });
}
export async function gitInit(root: string): Promise<string> {
  return invoke<string>("git_init", { root });
}
export async function gitStatus(root: string): Promise<GitStatus> {
  return invoke<GitStatus>("git_status", { root });
}
export async function gitDiff(root: string, path?: string, staged?: boolean): Promise<string> {
  return invoke<string>("git_diff", { root, path, staged });
}
export async function gitAdd(root: string, paths: string[], all?: boolean): Promise<string> {
  return invoke<string>("git_add", { root, paths, all });
}
export async function gitUnstage(root: string, paths: string[]): Promise<string> {
  return invoke<string>("git_unstage", { root, paths });
}
export async function gitCommit(root: string, message: string): Promise<string> {
  return invoke<string>("git_commit", { root, message });
}
export async function gitRemotes(root: string): Promise<GitRemote[]> {
  return invoke<GitRemote[]>("git_remotes", { root });
}
export async function gitRemoteAdd(root: string, name: string, url: string): Promise<string> {
  return invoke<string>("git_remote_add", { root, name, url });
}
export async function gitRemoteRemove(root: string, name: string): Promise<string> {
  return invoke<string>("git_remote_remove", { root, name });
}
export async function gitFetch(root: string, remote: string): Promise<string> {
  return invoke<string>("git_fetch", { root, remote });
}
export async function gitPull(root: string, remote: string, branch: string): Promise<string> {
  return invoke<string>("git_pull", { root, remote, branch });
}
export async function gitPush(root: string, remote: string, branch: string, setUpstream?: boolean): Promise<string> {
  return invoke<string>("git_push", { root, remote, branch, setUpstream });
}
export async function gitBranches(root: string): Promise<GitBranches> {
  return invoke<GitBranches>("git_branches", { root });
}
export async function gitCheckout(root: string, name: string, create?: boolean): Promise<string> {
  return invoke<string>("git_checkout", { root, name, create });
}
export async function gitLog(root: string, limit?: number): Promise<GitLogEntry[]> {
  return invoke<GitLogEntry[]>("git_log", { root, limit });
}
export async function gitSyncState(root: string): Promise<GitSyncState> {
  return invoke<GitSyncState>("git_sync_state", { root });
}
export async function gitDiscard(root: string, paths: string[]): Promise<string> {
  return invoke<string>("git_discard", { root, paths });
}
