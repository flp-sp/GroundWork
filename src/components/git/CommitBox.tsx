import { useEffect, useRef } from "react";

type Props = {
  message: string;
  count: number;
  busy: boolean;
  onMessageChange: (value: string) => void;
  onCommit: () => void;
};

export default function CommitBox({ message, count, busy, onMessageChange, onCommit }: Props) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [message]);

  const reason = busy
    ? "Aguarde a operação atual terminar"
    : count === 0
      ? "Adicione arquivos ao stage antes de fazer commit"
      : !message.trim()
        ? "Digite uma mensagem de commit"
        : "";
  const label = count === 1 ? "Commit 1 arquivo" : `Commit ${count} arquivos`;

  return (
    <section className="git-commit-box">
      <textarea
        ref={ref}
        className="git-commit-input"
        aria-label="Mensagem do commit"
        aria-describedby="git-commit-hint"
        placeholder="Mensagem (Ctrl+Enter para commit)"
        value={message}
        rows={2}
        onChange={(event) => onMessageChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            if (!reason) onCommit();
          }
        }}
      />
      <div className="git-commit-actions">
        <button
          type="button"
          className="git-primary"
          onClick={onCommit}
          disabled={Boolean(reason)}
          title={reason || "Fazer commit (Ctrl+Enter)"}
        >
          {busy ? <span className="git-spinner" aria-hidden="true" /> : <span aria-hidden="true">✓</span>}
          <span>{label}</span>
        </button>
        <span className="git-hint" id="git-commit-hint">Ctrl+Enter</span>
      </div>
    </section>
  );
}
