import { useEffect, useState } from "react";
import type { GitNotice } from "./types";

type Props = {
  notice: GitNotice | null;
  onDismiss: () => void;
};

export default function GitFeedback({ notice, onDismiss }: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!notice || notice.kind === "error") return;
    const timer = window.setTimeout(onDismiss, 4_500);
    return () => window.clearTimeout(timer);
  }, [notice, onDismiss]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1_500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyError() {
    if (!notice || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(notice.text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="git-feedback" aria-live="polite" aria-atomic="true">
      {notice && (
        <div
          className={`git-notice git-notice--${notice.kind}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          <span className="git-notice-icon" aria-hidden="true">
            {notice.kind === "error" ? "!" : notice.kind === "success" ? "✓" : "i"}
          </span>
          <span className="git-notice-text">{notice.text}</span>
          {notice.kind === "error" && (
            <button
              type="button"
              className="git-notice-action"
              aria-label="Copiar texto do erro"
              title="Copiar texto do erro"
              onClick={() => void copyError()}
            >
              {copied ? "✓" : "⧉"}
            </button>
          )}
          <button
            type="button"
            className="git-notice-action"
            aria-label="Fechar mensagem"
            title="Fechar mensagem"
            onClick={onDismiss}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
