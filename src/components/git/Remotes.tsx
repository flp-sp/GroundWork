import type { GitRemote } from "../../lib/tauri";

type Props = {
  open: boolean;
  remotes: GitRemote[];
  selected: string;
  name: string;
  url: string;
  disabled: boolean;
  onToggle: () => void;
  onSelect: (name: string) => void;
  onNameChange: (value: string) => void;
  onUrlChange: (value: string) => void;
  onAdd: () => void;
  onRemove: () => void;
};

export default function Remotes({
  open,
  remotes,
  selected,
  name,
  url,
  disabled,
  onToggle,
  onSelect,
  onNameChange,
  onUrlChange,
  onAdd,
  onRemove,
}: Props) {
  const current = remotes.find((remote) => remote.name === selected);
  return (
    <section className="git-remotes">
      <button type="button" className="git-disclosure" aria-expanded={open} aria-controls="git-remotes-body" onClick={onToggle}>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
        <span>Remotes</span>
        <span className="git-badge">{remotes.length}</span>
      </button>
      {open && (
        <div className="git-remotes-body" id="git-remotes-body">
          {remotes.length > 0 ? (
            <select
              className="git-select"
              aria-label="Remote selecionado"
              title={current ? `${current.name} — ${current.fetch || current.push}` : selected}
              value={selected}
              disabled={disabled}
              onChange={(event) => onSelect(event.target.value)}
            >
              {remotes.map((remote) => (
                <option key={remote.name} value={remote.name}>{remote.name} — {remote.fetch || remote.push}</option>
              ))}
            </select>
          ) : (
            <p className="git-muted">Nenhum remote configurado.</p>
          )}
          <input
            className="git-input"
            aria-label="Nome do remote"
            placeholder="nome (origin)"
            value={name}
            disabled={disabled}
            onChange={(event) => onNameChange(event.target.value)}
          />
          <input
            className="git-input"
            aria-label="URL do remote"
            placeholder="url do remote"
            value={url}
            disabled={disabled}
            onChange={(event) => onUrlChange(event.target.value)}
          />
          <div className="git-remotes-actions">
            <button
              type="button"
              className="git-text-btn"
              disabled={disabled || !name.trim() || !url.trim()}
              onClick={onAdd}
              title="Adicionar remote com nome e URL informados"
            >
              Adicionar
            </button>
            <button
              type="button"
              className="git-text-btn"
              disabled={disabled || !selected}
              onClick={onRemove}
              title={selected ? `Remover remote ${selected}` : "Selecione um remote para remover"}
            >
              Remover
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
