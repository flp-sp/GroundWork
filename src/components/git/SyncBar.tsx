import { useEffect, useRef, useState } from "react";
import type { GitSyncState } from "../../lib/tauri";
import type { GitBusyAction } from "./types";

type Props = {
  sync: GitSyncState | null;
  busy: GitBusyAction;
  hasRemote: boolean;
  onFetch: () => void;
  onPull: () => void;
  onPush: () => void;
  onRefresh: () => void;
  onRemotes: () => void;
};

type MenuKey = "fetch" | "pull" | "push" | "refresh" | "remotes";

export default function SyncBar({ sync, busy, hasRemote, onFetch, onPull, onPush, onRefresh, onRemotes }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const ahead = sync?.ahead ?? 0;
  const behind = sync?.behind ?? 0;
  const primary: Exclude<MenuKey, "refresh" | "remotes"> = behind > 0 ? "pull" : ahead > 0 ? "push" : "fetch";
  const primaryMeta = {
    fetch: { icon: "↕", label: "Fetch", title: "Buscar referências do remote" },
    pull: { icon: "↓", label: "Pull", title: "Trazer commits do remote" },
    push: { icon: "↑", label: "Push", title: "Enviar commits para o remote" },
  }[primary];
  const syncBusy = busy === "fetch" || busy === "pull" || busy === "push" || busy === "refresh";
  const disabled = busy !== null || !hasRemote;
  const primaryTitle = !hasRemote
    ? "Configure um remote para sincronizar"
    : busy !== null
      ? "Aguarde a operação atual terminar"
      : primaryMeta.title;

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const items: { key: MenuKey; icon: string; label: string; title: string; run: () => void }[] = [
    { key: "fetch", icon: "↕", label: "Fetch", title: "Buscar referências do remote", run: onFetch },
    { key: "pull", icon: "↓", label: "Pull", title: "Trazer commits do remote", run: onPull },
    { key: "push", icon: "↑", label: "Push", title: "Enviar commits para o remote", run: onPush },
    { key: "refresh", icon: "⟳", label: "Atualizar painel", title: "Recarregar status do Git", run: onRefresh },
    { key: "remotes", icon: "⚙", label: "Remotes…", title: "Configurar remotes", run: onRemotes },
  ];

  return (
    <section className="git-sync-bar" ref={rootRef}>
      <button
        type="button"
        className="git-primary"
        onClick={() => (primary === "fetch" ? onFetch() : primary === "pull" ? onPull() : onPush())}
        disabled={disabled}
        title={primaryTitle}
      >
        {syncBusy ? <span className="git-spinner" aria-hidden="true" /> : <span aria-hidden="true">{primaryMeta.icon}</span>}
        <span>{busy !== null && syncBusy ? `${primaryMeta.label}…` : primaryMeta.label}</span>
      </button>
      <button
        type="button"
        className="git-icon-btn"
        aria-label="Mais ações de sincronização"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="git-sync-menu"
        title="Mais ações de sincronização"
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div className="git-menu" id="git-sync-menu" role="menu">
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              title={item.title}
              disabled={busy !== null || (item.key !== "remotes" && item.key !== "refresh" && !hasRemote)}
              onClick={() => {
                setOpen(false);
                item.run();
              }}
            >
              <span className="git-menu-icon" aria-hidden="true">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
