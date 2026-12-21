import type { GitLogEntry } from "../../lib/tauri";

type Props = {
  entries: GitLogEntry[];
  unpushed: string[];
};

function plural(value: number, one: string, many: string): string {
  return `há ${value} ${value === 1 ? one : many}`;
}

function relativeDate(entry: GitLogEntry): string {
  const raw = entry.timestamp || entry.date;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return entry.date;
  const minutes = Math.max(0, Math.round((Date.now() - parsed) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return plural(minutes, "min", "min");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return plural(hours, "h", "h");
  const days = Math.round(hours / 24);
  if (days === 1) return "ontem";
  if (days < 7) return plural(days, "dia", "dias");
  const weeks = Math.round(days / 7);
  if (weeks < 5) return plural(weeks, "semana", "semanas");
  const months = Math.round(days / 30);
  if (months < 12) return plural(months, "mês", "meses");
  return plural(Math.round(days / 365), "ano", "anos");
}

function absoluteDate(entry: GitLogEntry): string {
  const raw = entry.timestamp || entry.date;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleString("pt-BR") : entry.date;
}

export default function CommitHistory({ entries, unpushed }: Props) {
  const unpushedSet = new Set(unpushed);
  return (
    <section className="git-history">
      <div className="git-section-head">
        <span className="git-section-label">Commits recentes</span>
        <span className="git-badge">{entries.length}</span>
      </div>
      {entries.length === 0 ? (
        <div className="git-empty">Nenhum commit ainda</div>
      ) : (
        <div className="git-commit-list">
          {entries.map((entry) => (
            <div className="git-commit" key={entry.hash}>
              <div className="git-commit-subject" title={entry.subject}>{entry.subject || "(sem mensagem)"}</div>
              <div className="git-commit-meta" title={`${entry.hash} · ${entry.author} · ${absoluteDate(entry)}`}>
                {unpushedSet.has(entry.hash) && (
                  <span className="git-unpushed" role="img" aria-label="Commit ainda não enviado" title="Ainda não enviado">●</span>
                )}
                <span className="git-commit-hash" title={entry.hash}>{entry.hash.slice(0, 7)}</span>
                <span aria-hidden="true">·</span>
                <span className="git-commit-author">{entry.author}</span>
                <span aria-hidden="true">·</span>
                <span className="git-commit-date">{relativeDate(entry)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
