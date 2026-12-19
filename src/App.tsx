import { useEffect, useMemo, useRef, useState } from "react";
import { createProject, gitCommit, gitDiff, gitStatus, openProject, pickProjectRoot, readMarkdown, saveProjectConfig, type GitStatus, type MarkdownFile, type ProjectInfo } from "./lib/tauri";
import { agentCli, onPtyOutput, ptyKill, ptySpawn, ptyWrite } from "./lib/pty";

type AgentKey = "claude" | "codex" | "opencode";
type Mode = "home" | "git" | "settings" | "wiz" | AgentKey;
type Tab = "app" | "proj";
type LayoutSizes = { tree: number; agent: number; info: number; git: number; terminal: number };
type Cx = "Simples" | "Médio" | "Complexo";

const AGENTS: Record<AgentKey, { name: string; icon: string; badge?: string }> = {
  claude: { name: "Claude", icon: "✺" },
  codex: { name: "Codex", icon: "◎" },
  opencode: { name: "OpenCode", icon: "O", badge: "O" },
};

const FILES: Record<string, string> = {
  "constitution.md":
    "# Constituição\n> Princípios que valem para todas as features.\n- Testes antes de merge\n- Nada de segredos no repositório",
  "steering/product.md": "# Produto\nLoja online para pequenos varejistas.",
  "steering/tech.md": "# Tecnologia\n- Next.js\n- PostgreSQL",
  "steering/structure.md": "# Estrutura\nCódigo em `src/`, testes em `tests/`.",
  "specs/001-login/requirements.md":
    "# Login com e-mail\nO usuário entra com e-mail e senha.\n## Critérios de aceite\n- Quando o e-mail é válido, o sistema **deve** criar a sessão\n- Quando a senha falha 5 vezes, o sistema *deve* bloquear a conta\n1. Primeiro passo do fluxo\n2. Segundo passo do fluxo\n> Isso é uma citação: clique em qualquer linha para editar\n- [x] Escrever requisitos\n- [ ] Revisar design",
  "specs/001-login/design.md": "# Design do login\nSessão em cookie `httpOnly`.",
  "specs/001-login/tasks.md":
    "# Tarefas\n- [x] Criar tabela de usuários\n- [ ] Rota POST /login\n- [ ] Tela de login",
};

const TREES: Record<Cx, string> = {
  Simples: `.groundwork/\n├── project.md\n└── specs/\n    └── 001-feature/\n        ├── spec.md\n        └── tasks.md`,
  Médio: `.groundwork/\n├── constitution.md\n├── steering/ (product, tech, structure)\n└── specs/\n    └── 001-feature/\n        ├── requirements.md\n        ├── design.md\n        └── tasks.md`,
  Complexo: `.groundwork/\n├── project.md · constitution.md\n├── steering/\n├── planning/ (prd, architecture, epics, decisions/)\n├── specs/<capacidade>/spec.md\n├── changes/<id>/ (proposal, design, tasks, deltas)\n└── archive/`,
};

const AGENT_ORDER: AgentKey[] = ["claude", "codex", "opencode"];

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function inlineMd(s: string) {
  return escapeHtml(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}
function blockClass(line: string) {
  if (/^- \[[ x]\]/.test(line)) return "tk";
  if (/^([-*]|\d+\.) /.test(line)) return "li";
  if (/^>/.test(line)) return "q";
  return "";
}
function renderLine(line: string) {
  const h = line.match(/^(#{1,3}) (.*)/);
  if (h) {
    const html = { __html: inlineMd(h[2]) };
    if (h[1].length === 1) return <h1 dangerouslySetInnerHTML={html} />;
    if (h[1].length === 2) return <h2 dangerouslySetInnerHTML={html} />;
    return <h3 dangerouslySetInnerHTML={html} />;
  }
  if (/^- \[[ x]\]/.test(line)) {
    const text = line.replace(/^- \[[ x]\] /, "");
    return (
      <>
        <i />
        <span dangerouslySetInnerHTML={{ __html: inlineMd(text) }} />
      </>
    );
  }
  if (/^[-*] /.test(line)) return <span dangerouslySetInnerHTML={{ __html: inlineMd(line.replace(/^[-*] /, "")) }} />;
  const n = line.match(/^(\d+)\. (.*)/);
  if (n) return <span dangerouslySetInnerHTML={{ __html: inlineMd(n[2]) }} />;
  if (/^> ?/.test(line)) return <span dangerouslySetInnerHTML={{ __html: inlineMd(line.replace(/^> ?/, "")) }} />;
  if (!line.trim()) return <span>&nbsp;</span>;
  return <span dangerouslySetInnerHTML={{ __html: inlineMd(line) }} />;
}
function marker(line: string) {
  const n = line.match(/^(\d+)\./);
  if (n) return `${n[1]}.`;
  if (/^[-*] /.test(line)) return "•";
  return undefined;
}

function buildTree(paths: string[]) {
  const out: { path: string; label: string; depth: number; kind: "dir" | "file" }[] = [];
  const seen = new Set<string>();
  for (const p of paths.sort()) {
    const parts = p.split("/");
    let acc = "";
    parts.forEach((part, i) => {
      const prev = acc;
      acc = acc ? `${acc}/${part}` : part;
      const isFile = i === parts.length - 1;
      if (!isFile) {
        if (seen.has(acc)) return;
        seen.add(acc);
        out.push({ path: acc, label: part, depth: i, kind: "dir" });
      } else {
        out.push({ path: acc, label: part, depth: i, kind: "file", _prev: prev } as any);
      }
    });
  }
  return out;
}

export default function App() {
  const [mode, setMode] = useState<Mode>("home");
  const [enabled, setEnabled] = useState<Record<AgentKey, boolean>>({ claude: true, codex: true, opencode: false });
  const [project, setProject] = useState<{ agent: AgentKey; sdd: string; cx: Cx }>({ agent: "claude", sdd: "Kiro", cx: "Médio" });
  const [termOpen, setTermOpen] = useState(true);
  const [split, setSplit] = useState(false);
  const [pane2, setPane2] = useState<AgentKey>("codex");
  const [settingsTab, setSettingsTab] = useState<Tab>("app");
  const [currentFile, setCurrentFile] = useState("specs/001-login/requirements.md");
  const [lines, setLines] = useState<Record<string, string[]>>(
    () => Object.fromEntries(Object.entries(FILES).map(([k, v]) => [k, v.split("\n")]))
  );
  const [editLine, setEditLine] = useState<number | null>(null);
  const [openDirs, setOpenDirs] = useState<Record<string, boolean>>({ specs: true, "specs/001-login": true, steering: true });
  const [agentInputs, setAgentInputs] = useState<Record<string, string>>({});
  const [termInput, setTermInput] = useState("");
  const [wiz, setWiz] = useState<{ agent: AgentKey; sdd: string; cx: Cx; name: string }>({
    agent: "claude",
    sdd: "Kiro",
    cx: "Médio",
    name: "loja-online",
  });
  const [commitMsg, setCommitMsg] = useState("");
  const [commitStatus, setCommitStatus] = useState("");
  const [repoStatus, setRepoStatus] = useState<GitStatus | null>(null);
  const [diffText, setDiffText] = useState("");
  const [diffPath, setDiffPath] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Record<string, string>>({});
  const [ptyOutputs, setPtyOutputs] = useState<Record<string, string>>({});
  const [sessionErrors, setSessionErrors] = useState<Record<string, string>>({});

  const [sizes, setSizes] = useState<LayoutSizes>(() => {
    try {
      const raw = localStorage.getItem("groundwork.layout.sizes");
      if (raw) return { tree: 275, agent: 486, info: 270, git: 300, terminal: 317, ...JSON.parse(raw) };
    } catch (e) {
      // ignore invalid persisted state
    }
    return { tree: 275, agent: 486, info: 270, git: 300, terminal: 317 };
  });
  const dragRef = useRef<{ key: keyof LayoutSizes; start: number; startSize: number; dir: number; axis: "x" | "y" } | null>(null);

  const [projectRoot, setProjectRoot] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [realFiles, setRealFiles] = useState<MarkdownFile[]>([]);
  const [loadError, setLoadError] = useState("");
  const [wizBase, setWizBase] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem("groundwork.layout.sizes", JSON.stringify(sizes));
    } catch (e) {
      // ignore quota / storage errors
    }
  }, [sizes]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const pos = d.axis === "y" ? e.clientY : e.clientX;
      const delta = (d.dir > 0 ? pos - d.start : d.start - pos);
      const min = d.axis === "y" ? 80 : 160;
      const next = Math.max(min, d.startSize + delta);
      setSizes((prev) => ({ ...prev, [d.key]: next }));
    };
    const onUp = () => { dragRef.current = null; document.body.style.userSelect = ""; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, []);

  function startResize(key: keyof LayoutSizes, e: React.MouseEvent, dir: number, axis: "x" | "y" = "x") {
    e.preventDefault();
    const start = axis === "y" ? e.clientY : e.clientX;
    dragRef.current = { key, start, startSize: sizes[key], dir, axis };
    document.body.style.userSelect = "none";
  }

  const enabledAgents = useMemo(() => AGENT_ORDER.filter((a) => enabled[a]), [enabled]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "'") {
        e.preventDefault();
        setTermOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void onPtyOutput((payload) => {
      if (cancelled) return;
      setPtyOutputs((prev) => ({ ...prev, [payload.sessionId]: (prev[payload.sessionId] || "") + payload.data }));
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => { cancelled = true; unlisten?.(); };
  }, []);

  useEffect(() => {
    const wanted: { key: string; label: string; provider?: AgentKey }[] = [];
    if (termOpen) wanted.push({ key: "term", label: "terminal" });
    if (mode === "home") wanted.push({ key: "home", label: "agent", provider: project.agent });
    else if (mode === "claude" || mode === "codex" || mode === "opencode") {
      wanted.push({ key: "a", label: "agent", provider: mode });
      if (split) wanted.push({ key: "b", label: "agent", provider: pane2 });
    }

    void (async () => {
      for (const item of wanted) {
        if (sessions[item.key]) continue;
        try {
          const command = item.provider ? await agentCli(item.provider) : undefined;
          const id = await ptySpawn({ root: projectRoot, command, cols: 120, rows: 24, label: item.label });
          setSessions((prev) => ({ ...prev, [item.key]: id }));
        } catch (e) {
          setSessionErrors((prev) => ({ ...prev, [item.key]: String(e) }));
        }
      }
      const wantedKeys = wanted.map((w) => w.key);
      for (const [key, id] of Object.entries(sessions)) {
        if (!wantedKeys.includes(key)) {
          void ptyKill(id).catch(() => undefined);
        }
      }
    })();
  }, [projectRoot, termOpen, mode, split, pane2, project.agent, sessions]);

  useEffect(() => {
    if (mode !== "git" || !projectRoot) return;
    void (async () => {
      try {
        const status = await gitStatus(projectRoot);
        setRepoStatus(status);
        const diff = await gitDiff(projectRoot);
        setDiffText(diff);
        setCommitStatus("");
      } catch (e) {
        setCommitStatus(String(e));
        setRepoStatus(null);
      }
    })();
  }, [mode, projectRoot]);

  useEffect(() => {
    if (!enabled[project.agent]) {
      const first = AGENT_ORDER.find((a) => enabled[a]);
      if (first) setProject((p) => ({ ...p, agent: first }));
    }
  }, [enabled, project.agent]);

  async function sendAgent(key: string, value: string) {
    const text = value.trim();
    if (!text) return;
    const id = sessions[key];
    setAgentInputs((prev) => ({ ...prev, [key]: "" }));
    if (!id) {
      setSessionErrors((prev) => prev[key] ? prev : { ...prev, [key]: "Sessão não iniciada." });
      return;
    }
    try {
      await ptyWrite(id, text + "\r");
    } catch (e) {
      setSessionErrors((prev) => ({ ...prev, [key]: String(e) }));
    }
  }
  async function sendTerm(value: string) {
    const text = value.trim();
    if (!text) return;
    const id = sessions.term;
    setTermInput("");
    if (!id) {
      setSessionErrors((prev) => prev.term ? prev : { ...prev, term: "Terminal não iniciado." });
      return;
    }
    try {
      await ptyWrite(id, text + "\r");
    } catch (e) {
      setSessionErrors((prev) => ({ ...prev, term: String(e) }));
    }
  }

  function updateLine(file: string, index: number, value: string) {
    setLines((prev) => {
      const next = [...(prev[file] || [])];
      next[index] = value;
      return { ...prev, [file]: next };
    });
  }

  function onEditorKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>, file: string, index: number) {
    const fileLines = lines[file] || [];
    if (e.key === "Enter") {
      e.preventDefault();
      const cur = fileLines[index] || "";
      const m = cur.match(/^(- |\d+\. |> |- \[ \] |- \[x\] )/);
      let prefix = "";
      if (m && cur.length > m[0].length) {
        const raw = m[0];
        const num = raw.match(/^(\d+)\. /);
        prefix = num ? `${Number(num[1]) + 1}. ` : raw.replace("[x]", "[ ]");
      }
      const next = [...fileLines];
      next.splice(index + 1, 0, prefix);
      setLines((prev) => ({ ...prev, [file]: next }));
      setEditLine(index + 1);
    } else if (e.key === "Backspace" && !(e.target as HTMLTextAreaElement).value && fileLines.length > 1) {
      e.preventDefault();
      const next = [...fileLines];
      next.splice(index, 1);
      setLines((prev) => ({ ...prev, [file]: next }));
      setEditLine(Math.max(0, index - 1));
    } else if (e.key === "ArrowUp" && index > 0) {
      e.preventDefault();
      setEditLine(index - 1);
    } else if (e.key === "ArrowDown" && index < fileLines.length - 1) {
      e.preventDefault();
      setEditLine(index + 1);
    } else if (e.key === "Escape") {
      setEditLine(null);
    }
  }

  const treePaths = projectRoot ? realFiles.map((f) => f.path) : [];
  const tree = useMemo(() => buildTree(treePaths), [treePaths]);

  async function selectFile(path: string) {
    setCurrentFile(path);
    setEditLine(null);
    if (projectRoot) {
      try {
        const content = await readMarkdown(projectRoot, path);
        setLines((prev) => ({ ...prev, [path]: content.split("\n") }));
      } catch (e) {
        setLoadError(String(e));
      }
    }
  }

  const visibleTree = tree.filter((node) => {
    const parent = node.path.includes("/") ? node.path.slice(0, node.path.lastIndexOf("/")) : "";
    if (!parent) return true;
    const parts = node.path.split("/");
    // visible if every ancestor dir is open
    let acc = "";
    for (let i = 0; i < parts.length - 1; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i];
      if (!openDirs[acc]) return false;
    }
    return true;
  });

  const navItems: { key: Mode; icon: string; label: string; badge?: string }[] = [
    { key: "home", icon: "⌂", label: "Início" },
    ...enabledAgents.map((a) => ({ key: a as Mode, icon: AGENTS[a].icon, label: AGENTS[a].name, badge: AGENTS[a].badge })),
    { key: "git", icon: "⑂", label: "Git" },
  ];

  function toggleProvider(a: AgentKey) {
    setEnabled((prev) => {
      const onCount = Object.values(prev).filter(Boolean).length;
      if (prev[a] && onCount === 1) return prev;
      return { ...prev, [a]: !prev[a] };
    });
  }

  function agentPane(key: string, agent: AgentKey, extra?: React.ReactNode) {
    const output = ptyOutputs[sessions[key] || ""] || "";
    return (
      <section className="pn" style={{ flex: 1 }}>
        <div className="hd">
          {AGENTS[agent].badge ? <b>{AGENTS[agent].badge}</b> : AGENTS[agent].icon} {AGENTS[agent].name}
          {extra}
        </div>
        <div className="log" style={{ whiteSpace: "pre-wrap" }}>{output || <span style={{ color: sessionErrors[key] ? "#e08a8a" : "var(--mu)" }}>{sessionErrors[key] || "Sessão iniciada."}</span>}</div>
        <input
          className="pill"
          value={agentInputs[key] || ""}
          onChange={(e) => setAgentInputs((p) => ({ ...p, [key]: e.target.value }))}
          onKeyDown={(e) => { if (e.key === "Enter") void sendAgent(key, e.currentTarget.value); }}
          placeholder="Pergunte ou dê uma instrução…"
          aria-label="Mensagem ao agente"
        />
      </section>
    );
  }

  function infoPanel(agent: AgentKey) {
    return (
      <aside className="pn" id="inf" style={{ width: sizes.info }}>
        <h4>Tokens</h4>
        <div className="meter"><i style={{ width: "38%" }} /></div>
        <div className="kv"><span>Contexto</span><span>76k / 200k</span></div>
        <div className="kv"><span>Entrada</span><span>61.200</span></div>
        <div className="kv"><span>Saída</span><span>14.800</span></div>
        <h4>Info</h4>
        <div className="kv"><span>Agente</span><span>{AGENTS[agent].name}</span></div>
        <div className="kv"><span>Modelo</span><span>—</span></div>
        <div className="kv"><span>Pasta</span><span>~/projeto</span></div>
        <div className="kv"><span>Sessão</span><span>a41f</span></div>
        <h4>MCPs</h4>
        {["filesystem", "github", "postgres"].map((m, i) => (
          <div className="tg" key={m}>
            <span>{m}</span>
            <button className={`sw ${i < 2 ? "on" : ""}`} aria-label={m} onClick={(e) => e.currentTarget.classList.toggle("on")} />
          </div>
        ))}
        <p style={{ color: "var(--mu)", fontSize: 11.5, marginTop: 12 }}>Valores de exemplo. Os reais dependem do que cada agente expõe.</p>
      </aside>
    );
  }

  function renderHome() {
    const fileLines = lines[currentFile] || [];
    return (
      <>
        <aside className="pn" id="tree" style={{ width: sizes.tree }}>
          <div className="hd" style={{ padding: "4px 14px", border: 0, color: "var(--mu)", fontSize: 12 }}>
            Markdown
          </div>
          {!projectRoot && <div style={{ color: "var(--mu)", fontSize: 12, padding: "8px 14px" }}>Nenhum projeto aberto</div>}
          {loadError && <div style={{ color: "#e08a8a", fontSize: 12, padding: "4px 14px" }}>{loadError}</div>}
          {visibleTree.map((node) => {
            if (node.kind === "dir") {
              const isOpen = !!openDirs[node.path];
              return (
                <div key={node.path} className="ti" style={{ paddingLeft: 14 + node.depth * 14 }} onClick={() => setOpenDirs((p) => ({ ...p, [node.path]: !p[node.path] }))}>
                  {isOpen ? "▾" : "▸"} {node.label}
                </div>
              );
            }
            return (
              <div key={node.path} className={`ti ${node.path === currentFile ? "cur" : ""}`} style={{ paddingLeft: 14 + node.depth * 14 }}
                onClick={() => void selectFile(node.path)}>
                {node.label}
              </div>
            );
          })}
        </aside>
        <div className="resizer" onMouseDown={(e) => startResize("tree", e, 1)} />
        <section className="pn" id="ed" style={{ flex: 1 }}>
          <div className="hd">{projectRoot ? currentFile.replace(/\//g, " / ") : "Nenhum projeto aberto"}</div>
          <div id="doc">
            {!projectRoot && <p style={{ color: "var(--mu)", fontSize: 13 }}>Abra um projeto em Novo projeto para visualizar e editar arquivos Markdown.</p>}
            {projectRoot && fileLines.length === 0 && <p style={{ color: "var(--mu)", fontSize: 13 }}>Selecione um arquivo Markdown na árvore.</p>}
            {projectRoot && fileLines.map((line, i) => {
              const cls = blockClass(line);
              const done = /^- \[x\]/.test(line);
              return (
                <div
                  key={i}
                  className={`blk ${cls} ${done ? "d" : ""}`.trim()}
                  data-m={marker(line)}
                  onClick={() => { if (editLine !== i) setEditLine(i); }}
                >
                  {editLine === i ? (
                    <textarea
                      rows={1}
                      value={line}
                      autoFocus
                      onFocus={(e) => { e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; e.target.setSelectionRange(e.target.value.length, e.target.value.length); }}
                      onChange={(e) => { updateLine(currentFile, i, e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
                      onBlur={() => setEditLine(null)}
                      onKeyDown={(e) => onEditorKeyDown(e, currentFile, i)}
                    />
                  ) : (
                    renderLine(line)
                  )}
                </div>
              );
            })}
          </div>
        </section>
        <div className="resizer" onMouseDown={(e) => startResize("agent", e, -1)} />
        <section className="pn" id="agp" style={{ width: sizes.agent }}>
          <div className="hd">{AGENTS[project.agent].badge ? <b>{AGENTS[project.agent].badge}</b> : AGENTS[project.agent].icon} {AGENTS[project.agent].name} <span style={{ color: "var(--mu)", fontWeight: 400 }}>agente principal</span></div>
          <div className="log" style={{ whiteSpace: "pre-wrap" }}>
            {ptyOutputs[sessions.home || ""] || <span style={{ color: sessionErrors.home ? "#e08a8a" : "var(--mu)" }}>{sessionErrors.home || "Sessão iniciada."}</span>}
          </div>
          <input className="pill" value={agentInputs.home || ""} onChange={(e) => setAgentInputs((p) => ({ ...p, home: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") void sendAgent("home", e.currentTarget.value); }} placeholder="Pergunte ou dê uma instrução…" aria-label="Mensagem ao agente" />
        </section>
      </>
    );
  }

  function renderAgentView(agent: AgentKey) {
    const on = enabledAgents;
    if (split) {
      const p2 = enabled[pane2] ? pane2 : (on.find((a) => a !== agent) || agent);
      return (
        <>
          {agentPane("a", agent, <span className="r"><button className="mini on" onClick={() => setSplit(false)}>Dividir</button></span>)}
          {agentPane("b", p2, (
            <span className="r">
              <select className="mini" value={p2} onChange={(e) => setPane2(e.target.value as AgentKey)}>
                {on.map((a) => <option key={a} value={a}>{AGENTS[a].name}</option>)}
              </select>
            </span>
          ))}
        </>
      );
    }
    return (
      <>
        {agentPane("a", agent, <span className="r"><button className="mini" onClick={() => setSplit(true)}>Dividir</button></span>)}
        {infoPanel(agent)}
      </>
    );
  }

  async function selectDiff(path: string | null) {
    if (!projectRoot) return;
    setDiffPath(path);
    try {
      setDiffText(await gitDiff(projectRoot, path || undefined));
    } catch (e) {
      setCommitStatus(String(e));
    }
  }

  async function doCommit() {
    if (!projectRoot) return;
    setCommitStatus("");
    try {
      setCommitStatus(await gitCommit(projectRoot, commitMsg));
      setCommitMsg("");
      const status = await gitStatus(projectRoot);
      setRepoStatus(status);
      setDiffText(await gitDiff(projectRoot, diffPath || undefined));
    } catch (e) {
      setCommitStatus(String(e));
    }
  }

  function renderGit() {
    return (
      <>
        <aside className="pn" style={{ width: sizes.git, flex: "none" }}>
          <div className="hd">Controle de versão <span className="r" style={{ color: "var(--mu)", fontWeight: 400 }}>{repoStatus?.branch || "—"}</span></div>
          <input className="pill" style={{ borderRadius: 6, margin: "10px 14px 6px", width: "calc(100% - 28px)" }} placeholder="Mensagem do commit" aria-label="Mensagem do commit" value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} />
          <button className="btn" style={{ margin: "4px 14px 12px" }} onClick={() => void doCommit()}>Fazer commit</button>
          {commitStatus && <div style={{ color: "var(--mu)", fontSize: 12, padding: "0 16px 8px", whiteSpace: "pre-wrap" }}>{commitStatus}</div>}
          <div style={{ color: "var(--mu)", fontSize: 12, padding: "4px 16px" }}>Alterações</div>
          {!projectRoot && <div style={{ color: "var(--mu)", fontSize: 12, padding: "4px 16px" }}>Nenhum projeto aberto</div>}
          {repoStatus?.changes.map((change) => (
            <div key={change.path} className={`gi ${diffPath === change.path ? "cur" : ""}`} style={{ cursor: "pointer" }} onClick={() => void selectDiff(change.path)}>
              <b className={change.status.includes("A") ? "a" : ""}>{change.status.trim() || "M"}</b>{change.path}
            </div>
          ))}
          {repoStatus && repoStatus.changes.length === 0 && <div style={{ color: "var(--mu)", fontSize: 12, padding: "4px 16px" }}>Nenhuma alteração</div>}
        </aside>
        <section className="pn" style={{ flex: 1 }}>
          <div className="hd">{diffPath || "diff"} <span style={{ color: "var(--mu)", fontWeight: 400 }}>diff</span></div>
          <div className="log" style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>
            {diffText || <span style={{ color: "var(--mu)" }}>Sem alterações para exibir.</span>}
          </div>
        </section>
      </>
    );
  }

  async function persistConfig(next: { agent: AgentKey; sdd: string; cx: Cx }) {
    if (!projectRoot) return;
    setLoadError("");
    try {
      await saveProjectConfig(projectRoot, {
        version: 1,
        name: projectName,
        agent: next.agent,
        sdd: next.sdd,
        complexity: next.cx,
        language: "pt-BR",
      });
    } catch (e) {
      setLoadError(String(e));
    }
  }

  function renderSettings() {
    return (
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
        <div className="tabs">
          <button className={settingsTab === "app" ? "on" : ""} onClick={() => setSettingsTab("app")}>Aplicativo</button>
          <button className={settingsTab === "proj" ? "on" : ""} onClick={() => setSettingsTab("proj")}>Projeto</button>
        </div>
        <div className="pg">
          {settingsTab === "app" ? (
            <>
              <h2>Aplicativo</h2>
              <p className="s">Vale para todos os projetos.</p>
              <div className="fd">
                <label>Agentes disponíveis (cada um ganha uma tela na barra lateral)</label>
                {AGENT_ORDER.map((a) => (
                  <div className="tg" key={a} style={{ maxWidth: 300 }}>
                    <span>{AGENTS[a].name}</span>
                    <button className={`sw ${enabled[a] ? "on" : ""}`} aria-label={AGENTS[a].name} onClick={() => toggleProvider(a)} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2>Projeto</h2>
              <p className="s">Vale só para o projeto aberto.</p>
              <div className="fd">
                <label>Agente principal</label>
                <div className="seg">
                  {enabledAgents.map((a) => (
                    <button key={a} className={project.agent === a ? "on" : ""} onClick={() => { setProject((p) => ({ ...p, agent: a })); void persistConfig({ ...project, agent: a }); }}>{AGENTS[a].name}</button>
                  ))}
                </div>
              </div>
              <div className="fd">
                <label>Tipo de SDD</label>
                <select value={project.sdd} onChange={(e) => { setProject((p) => ({ ...p, sdd: e.target.value })); void persistConfig({ ...project, sdd: e.target.value }); }}>
                  {["Spec Kit", "Kiro", "OpenSpec", "BMAD", "Groundwork"].map((x) => <option key={x}>{x}</option>)}
                </select>
              </div>
              <div className="fd">
                <label>Complexidade</label>
                <div className="seg">
                  {(["Simples", "Médio", "Complexo"] as Cx[]).map((cx) => (
                    <button key={cx} className={project.cx === cx ? "on" : ""} onClick={() => { setProject((p) => ({ ...p, cx })); void persistConfig({ ...project, cx }); }}>{cx}</button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  async function chooseBase() {
    try {
      const picked = await pickProjectRoot();
      if (!picked) return;
      setWizBase(picked);
      setLoadError("");
    } catch (e) {
      setLoadError(String(e));
    }
  }

  function applyProject(info: ProjectInfo) {
    setProjectRoot(info.root);
    setProjectName(info.name);
    setRealFiles(info.files);
    setCurrentFile(info.files[0]?.path || "");
    setLines({});
    if (info.config) {
      const cx = (["Simples", "Médio", "Complexo"] as Cx[]).find((c) => c === info.config!.complexity);
      const agent = (["claude", "codex", "opencode"] as AgentKey[]).find((a) => a === info.config!.agent);
      setProject({
        agent: agent || "claude",
        sdd: info.config.sdd,
        cx: cx || "Médio",
      });
      if (agent) setEnabled((prev) => ({ ...prev, [agent]: true }));
      setWiz({ agent: agent || "claude", sdd: info.config.sdd, cx: cx || "Médio", name: info.config.name });
    }
  }

  async function submitNewProject() {
    setLoadError("");
    if (!wizBase) {
      setLoadError("Selecione a localização do projeto.");
      return;
    }
    try {
      const info = await createProject(wizBase, wiz.name, wiz.agent, wiz.sdd, wiz.cx);
      applyProject(info);
      setProject({ agent: wiz.agent, sdd: wiz.sdd, cx: wiz.cx });
      setEnabled((prev) => ({ ...prev, [wiz.agent]: true }));
      setMode("home");
    } catch (e) {
      setLoadError(String(e));
    }
  }

  async function openExistingProject() {
    setLoadError("");
    try {
      const picked = await pickProjectRoot();
      if (!picked) return;
      const info = await openProject(picked);
      applyProject(info);
      if (info.files[0]) {
        const content = await readMarkdown(info.root, info.files[0].path);
        setLines({ [info.files[0].path]: content.split("\n") });
      }
      setMode("home");
    } catch (e) {
      setLoadError(String(e));
    }
  }

  function renderWiz() {
    return (
      <div className="pg">
        <h2>Novo / Abrir projeto</h2>
        <p className="s">Configurações deste projeto. As do aplicativo ficam em Configurações.</p>
        <div className="fd"><label>Nome</label><input value={wiz.name} aria-label="Nome" onChange={(e) => setWiz((w) => ({ ...w, name: e.target.value }))} /></div>
        <div className="fd">
          <label>Localização</label>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input value={wizBase} readOnly aria-label="Localização" style={{ minWidth: 360, flex: 1 }} />
            <button className="mini" onClick={() => void chooseBase()}>Selecionar localização</button>
          </div>
          <p style={{ color: "var(--mu)", fontSize: 12, marginTop: 4 }}>Uma pasta com o nome do projeto será criada nesta localização.</p>
        </div>
        <div className="fd">
          <label>Agente primário</label>
          <div className="seg">
            {AGENT_ORDER.map((a) => (
              <button key={a} className={wiz.agent === a ? "on" : ""} onClick={() => setWiz((w) => ({ ...w, agent: a }))}>{AGENTS[a].name}</button>
            ))}
          </div>
        </div>
        <div className="fd">
          <label>Tipo de SDD</label>
          <select value={wiz.sdd} onChange={(e) => setWiz((w) => ({ ...w, sdd: e.target.value }))}>
            {["Spec Kit", "Kiro", "OpenSpec", "BMAD", "Groundwork"].map((x) => <option key={x}>{x}</option>)}
          </select>
        </div>
        <div className="fd">
          <label>Complexidade</label>
          <div className="seg">
            {(["Simples", "Médio", "Complexo"] as Cx[]).map((cx) => (
              <button key={cx} className={wiz.cx === cx ? "on" : ""} onClick={() => setWiz((w) => ({ ...w, cx }))}>{cx}</button>
            ))}
          </div>
        </div>
        <div className="fd"><label>Estrutura que será criada</label><pre className="pv">{TREES[wiz.cx]}</pre></div>
        <button className="btn" onClick={() => void submitNewProject()}>Criar projeto</button>
        {loadError && <p style={{ color: "#e08a8a", fontSize: 12, marginTop: 10 }}>{loadError}</p>}
        <p style={{ color: "var(--mu)", fontSize: 12, marginTop: 10 }}>Os arquivos da estrutura são criados em português-BR, conforme o perfil escolhido.</p>
      </div>
    );
  }

  return (
    <div id="app">
      <div id="top">
        Groundwork <span>— {projectRoot ? projectName : "nenhum projeto aberto"}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button className="mini" onClick={() => setMode("wiz")}>Novo projeto</button>
          <button className="mini" onClick={() => void openExistingProject()}>Abrir projeto</button>
        </span>
      </div>
      <div id="row">
        <nav id="bar">
          {navItems.map((item) => (
            <button key={item.key} className={mode === item.key ? "on" : ""} title={item.label} aria-label={item.label} onClick={() => setMode(item.key)}>
              {item.badge ? <b>{item.badge}</b> : item.icon}
            </button>
          ))}
          <div className="sp" />
          <button className={mode === "settings" ? "on" : ""} title="Configurações" aria-label="Configurações" onClick={() => setMode("settings")}>⚙</button>
        </nav>
        <div id="work">
          <div id="main">
            {mode === "home" && renderHome()}
            {mode === "git" && renderGit()}
            {mode === "settings" && renderSettings()}
            {mode === "wiz" && renderWiz()}
            {(mode === "claude" || mode === "codex" || mode === "opencode") && renderAgentView(mode)}
          </div>
          {termOpen && (
            <div id="term" style={{ height: sizes.terminal }}>
              <div className="hd">Terminal <span className="r"><button className="mini" onClick={() => setTermOpen(false)}>Ocultar</button></span></div>
              <div className="resizer resizer-h" onMouseDown={(e) => startResize("terminal", e, -1, "y")} />
              <div className="log" id="l-t" style={{ whiteSpace: "pre-wrap" }}>
                {ptyOutputs[sessions.term || ""] || <span style={{ color: sessionErrors.term ? "#e08a8a" : "var(--mu)" }}>{sessionErrors.term || "Terminal pronto."}</span>}
              </div>
              <input className="pill" value={termInput} onChange={(e) => setTermInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void sendTerm(e.currentTarget.value); }} placeholder="$" aria-label="Terminal" />
            </div>
          )}
        </div>
      </div>
      <div id="st">
        <span>{project.sdd} · {project.cx}</span>
        <span>⑂ main</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => setTermOpen((v) => !v)}>{termOpen ? "Ocultar" : "Mostrar"} terminal (Ctrl+')</button>
      </div>
    </div>
  );
}
