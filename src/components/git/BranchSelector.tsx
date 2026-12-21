import { useState } from "react";
import type { GitSyncState } from "../../lib/tauri";
import IconButton from "./IconButton";

const NEW_BRANCH = "__new_branch__";

type Props = {
  current: string;
  branches: string[];
  sync: GitSyncState | null;
  newBranchName: string;
  disabled: boolean;
  onCheckout: (name: string) => void;
  onNewBranchChange: (value: string) => void;
  onCreateBranch: (name: string) => void;
  onCancelNewBranch: () => void;
};

export default function BranchSelector({
  current,
  branches,
  sync,
  newBranchName,
  disabled,
  onCheckout,
  onNewBranchChange,
  onCreateBranch,
  onCancelNewBranch,
}: Props) {
  const [creating, setCreating] = useState(false);
  const options = branches.includes(current) ? branches : [current, ...branches];
  const hasUpstream = Boolean(sync?.upstream);
  const ahead = sync?.ahead ?? 0;
  const behind = sync?.behind ?? 0;
  const syncLabel = hasUpstream
    ? `${ahead} commit(s) à frente, ${behind} commit(s) atrás`
    : "Sem upstream configurado";

  function cancel() {
    setCreating(false);
    onCancelNewBranch();
  }

  return (
    <section className="git-branch">
      <div className="git-branch-line">
        <span className="git-branch-icon" aria-hidden="true">⑂</span>
        <select
          className="git-select"
          aria-label="Branch atual"
          title={current}
          value={current}
          disabled={disabled}
          onChange={(event) => {
            if (event.target.value === NEW_BRANCH) {
              setCreating(true);
              return;
            }
            setCreating(false);
            onCheckout(event.target.value);
          }}
        >
          {options.map((branch) => (
            <option key={branch} value={branch}>{branch}</option>
          ))}
          <option value={NEW_BRANCH}>+ Nova branch…</option>
        </select>
        <span className="git-sync-counts" aria-label={syncLabel} title={syncLabel}>
          {!hasUpstream ? "—" : (
            <>
              {ahead > 0 && <span className="git-count ahead" title={`${ahead} commit(s) à frente`}>↑{ahead}</span>}
              {behind > 0 && <span className="git-count behind" title={`${behind} commit(s) atrás`}>↓{behind}</span>}
              {ahead === 0 && behind === 0 && <span className="git-count synced" title="Sincronizado">✓</span>}
            </>
          )}
        </span>
      </div>
      {creating && (
        <div className="git-new-branch">
          <input
            className="git-input"
            autoFocus
            aria-label="Nome da nova branch"
            placeholder="nome-da-branch"
            value={newBranchName}
            disabled={disabled}
            onChange={(event) => onNewBranchChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (!newBranchName.trim()) return;
                onCreateBranch(newBranchName);
                setCreating(false);
              } else if (event.key === "Escape") {
                event.preventDefault();
                cancel();
              }
            }}
          />
          <button
            type="button"
            className="git-text-btn"
            disabled={disabled || !newBranchName.trim()}
            onClick={() => {
              onCreateBranch(newBranchName);
              setCreating(false);
            }}
          >
            Criar
          </button>
          <IconButton icon="×" label="Cancelar nova branch" onClick={cancel} disabled={disabled} />
        </div>
      )}
    </section>
  );
}
