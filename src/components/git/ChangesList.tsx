import { useState } from "react";
import type { GitChange } from "../../lib/tauri";
import type { GitBusyAction } from "./types";
import IconButton from "./IconButton";

type Props = {
  staged: GitChange[];
  unstaged: GitChange[];
  busy: GitBusyAction;
  activePath: string | null;
  activeStaged: boolean;
  onOpenDiff: (path: string, staged: boolean) => void;
  onStage: (path: string) => void;
  onUnstage: (path: string) => void;
  onDiscard: (path: string) => void;
  onStageAll: () => void;
  onUnstageAll: () => void;
};

type StatusInfo = { mark: string; label: string; tone: string };

function statusInfo(status: string): StatusInfo {
  const code = status.replace(/\s/g, "");
  if (code.includes("?")) return { mark: "?", label: "Novo arquivo (untracked)", tone: "untracked" };
  const first = code[0] ?? "?";
  switch (first) {
    case "A": return { mark: "A", label: "Adicionado", tone: "added" };
    case "D": return { mark: "D", label: "Excluído", tone: "deleted" };
    case "R": return { mark: "R", label: "Renomeado", tone: "renamed" };
    case "C": return { mark: "C", label: "Copiado", tone: "added" };
    case "U": return { mark: "U", label: "Conflito", tone: "conflict" };
    case "M": return { mark: "M", label: "Modificado", tone: "modified" };
    default: return { mark: first, label: `Status ${first}`, tone: "modified" };
  }
}

function middleEllipsis(value: string, max: number): string {
  if (value.length <= max) return value;
  const side = Math.max(1, Math.floor((max - 1) / 2));
  return `${value.slice(0, side)}…${value.slice(value.length - side)}`;
}

export default function ChangesList({
  staged,
  unstaged,
  busy,
  activePath,
  activeStaged,
  onOpenDiff,
  onStage,
  onUnstage,
  onDiscard,
  onStageAll,
  onUnstageAll,
}: Props) {
  const [collapsed, setCollapsed] = useState({ staged: false, unstaged: false });
  const [confirmPath, setConfirmPath] = useState<string | null>(null);
  const disabled = busy !== null;

  function renderRow(change: GitChange, stagedRow: boolean) {
    const info = statusInfo(change.status);
    const active = activePath === change.path && activeStaged === stagedRow;
    const label = change.old_path ? `${change.old_path} → ${change.path}` : change.path;
    const slash = change.path.lastIndexOf("/");
    const dir = slash >= 0 ? change.path.slice(0, slash) : "";
    const file = slash >= 0 ? change.path.slice(slash + 1) : change.path;
    return (
      <div className={`git-change${active ? " active" : ""}`} key={`${stagedRow ? "s" : "u"}-${change.path}`}>
        <div className="git-change-line">
          <button
            type="button"
            className="git-change-main"
            title={`Ver diff: ${label}`}
            onClick={() => onOpenDiff(change.path, stagedRow)}
          >
            <span className={`git-status git-status--${info.tone}`} role="img" aria-label={info.label}>{info.mark}</span>
            <span className="git-file-text" title={label}>
              {dir && (
                <>
                  <span className="git-file-dir">{middleEllipsis(dir, 20)}</span>
                  <span className="git-file-sep">/</span>
                </>
              )}
              <span className="git-file-name">{file}</span>
            </span>
          </button>
          <span className="git-change-actions">
            {stagedRow ? (
              <IconButton
                icon="−"
                label={`Remover ${change.path} do stage`}
                title="Remover do stage"
                onClick={() => onUnstage(change.path)}
                disabled={disabled}
              />
            ) : (
              <>
                <IconButton
                  icon="+"
                  label={`Adicionar ${change.path} ao stage`}
                  title="Adicionar ao stage"
                  onClick={() => onStage(change.path)}
                  disabled={disabled}
                />
                <IconButton
                  icon="×"
                  label={`Descartar alterações em ${change.path}`}
                  title="Descartar alterações"
                  onClick={() => setConfirmPath(change.path)}
                  disabled={disabled}
                  danger
                />
              </>
            )}
          </span>
        </div>
        {confirmPath === change.path && !stagedRow && (
          <div className="git-confirm" role="alertdialog" aria-label={`Confirmar descarte de ${file}`}>
            <span>Descartar alterações?</span>
            <button
              type="button"
              className="git-text-btn danger"
              disabled={disabled}
              onClick={() => {
                onDiscard(change.path);
                setConfirmPath(null);
              }}
            >
              Confirmar
            </button>
            <button type="button" className="git-text-btn" onClick={() => setConfirmPath(null)}>Cancelar</button>
          </div>
        )}
      </div>
    );
  }

  function renderSection(
    id: "staged" | "unstaged",
    title: string,
    items: GitChange[],
    actionLabel: string,
    actionTitle: string,
    onAction: () => void,
  ) {
    const isOpen = !collapsed[id];
    return (
      <section className="git-section">
        <div className="git-section-head">
          <button
            type="button"
            className="git-disclosure"
            aria-expanded={isOpen}
            aria-controls={`git-${id}-items`}
            onClick={() => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }))}
          >
            <span aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
            <span>{title}</span>
            <span className="git-badge">{items.length}</span>
          </button>
          {items.length > 0 && (
            <button
              type="button"
              className="git-text-btn"
              onClick={onAction}
              disabled={disabled}
              title={disabled ? "Aguarde a operação atual terminar" : actionTitle}
            >
              {actionLabel}
            </button>
          )}
        </div>
        {isOpen && items.length > 0 && (
          <div id={`git-${id}-items`} className="git-change-list">
            {items.map((change) => renderRow(change, id === "staged"))}
          </div>
        )}
      </section>
    );
  }

  if (staged.length === 0 && unstaged.length === 0) {
    return (
      <section className="git-changes">
        <div className="git-empty">
          <strong>Tudo limpo ✓</strong>
          <span>Nenhuma alteração</span>
        </div>
      </section>
    );
  }

  return (
    <section className="git-changes">
      {renderSection("staged", "Staged", staged, "Unstage all", "Remover todos os arquivos do stage", onUnstageAll)}
      {renderSection("unstaged", "Alterações", unstaged, "Stage all", "Adicionar todos os arquivos ao stage", onStageAll)}
    </section>
  );
}
