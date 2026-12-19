import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type PtyOutput = { sessionId: string; data: string };

export async function ptySpawn(opts: {
  root?: string | null;
  command?: string;
  cols: number;
  rows: number;
  label: string;
}): Promise<string> {
  return invoke<string>("pty_spawn", {
    root: opts.root ?? null,
    command: opts.command ?? null,
    cols: opts.cols,
    rows: opts.rows,
    label: opts.label,
  });
}

export async function ptyWrite(id: string, data: string): Promise<void> {
  await invoke("pty_write", { id, data });
}

export async function ptyResize(id: string, cols: number, rows: number): Promise<void> {
  await invoke("pty_resize", { id, cols, rows });
}

export async function ptyKill(id: string): Promise<void> {
  await invoke("pty_kill", { id });
}

export async function agentCli(provider: string): Promise<string> {
  return invoke<string>("agent_cli", { provider });
}

export async function onPtyOutput(handler: (payload: PtyOutput) => void): Promise<() => void> {
  return listen<PtyOutput>("pty-output", (event) => handler(event.payload));
}
