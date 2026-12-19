import { onPtyOutput } from "./pty";

type Listener = (sessionId: string, data: string) => void;

const listeners = new Set<Listener>();
const history = new Map<string, string>();
let started: Promise<void> | null = null;

/** Starts a single global listener that buffers output and fans it out to views. */
export function startPtyStream(): Promise<void> {
  if (!started) {
    started = onPtyOutput((payload) => {
      history.set(payload.sessionId, (history.get(payload.sessionId) || "") + payload.data);
      for (const listener of listeners) listener(payload.sessionId, payload.data);
    }).then(() => undefined);
  }
  return started;
}

export function subscribePty(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function ptyHistory(sessionId: string | undefined): string {
  return sessionId ? history.get(sessionId) || "" : "";
}

export function clearPtyHistory(sessionId: string | undefined): void {
  if (sessionId) history.delete(sessionId);
}
