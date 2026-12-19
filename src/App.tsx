import { useEffect, useMemo, useRef, useState } from "react";
import { createProject, createTreeItem, gitCommit, gitDiff, gitStatus, onProjectTreeChanged, openProject, pickProjectRoot, projectTree, readMarkdown, saveMarkdown, saveProjectConfig, watchProject, type GitStatus, type MarkdownFile, type ProjectInfo } from "./lib/tauri";
import { agentCli, ptyKill, ptySpawn } from "./lib/pty";
import { clearPtyHistory, startPtyStream } from "./lib/ptyStream";
import PtyView from "./components/PtyView";

type AgentKey = "claude" | "codex" | "opencode";
type Mode = "home" | "git" | "settings" | "wiz" | AgentKey;
type Tab = "app" | "proj";
type LayoutSizes = { tree: number; agent: number; info: number; git: number; terminal: number };
type Cx = "Simples" | "Médio" | "Complexo";
type TreeMenu = { x: number; y: number; parent: string };
type NewItem = { parent: string; kind: "dir" | "file"; value: string };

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
const RESTORABLE_MODES: Mode[] = ["home", "git", "settings", "claude", "codex", "opencode"];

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

function buildTree(files: string[], dirs: string[]) {
  const out: { path: string; label: string; depth: number; kind: "dir" | "file" }[] = [];
  const dirSet = new Set(dirs);
  for (const path of files) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) dirSet.add(parts.slice(0, i).join("/"));
  }
  for (const path of dirSet) {
    const parts = path.split("/");
    out.push({ path, label: parts[parts.length - 1] || path, depth: parts.length - 1, kind: "dir" });
  }
  for (const path of files) {
    const parts = path.split("/");
    out.push({ path, label: parts[parts.length - 1] || path, depth: parts.length - 1, kind: "file" });
  }
  out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return out;
}

function parentPath(path: string) {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

export default function App() {
  const [mode, setMode] = useState<Mode>("home");
  const [enabled, setEnabled] = useState<Record<AgentKey, boolean>>({ claude: false, codex: false, opencode: false });
  const [project, setProject] = useState<{ agent: AgentKey; sdd: string; cx: Cx }>({ agent: "claude", sdd: "Kiro", cx: "Médio" });
  const [termOpen, setTermOpen] = useState(true);
  const [split, setSplit] = useState(false);
  const [pane2, setPane2] = useState<AgentKey>("codex");
  const [settingsTab, setSettingsTab] = useState<Tab>("app");
  const [currentFile, setCurrentFile] = useState("specs/001-login/requirements.md");
  const [lines, setLines] = useState<Record<string, string[]>>(
    () => Object.fromEntries(Object.entries(FILES).map(([k, v]) => [k, v.split("\n")]))
  );
  const [savedLines, setSavedLines] = useState<Record<string, string[]>>(
    () => Object.fromEntries(Object.entries(FILES).map(([k, v]) => [k, v.split("\n")]))
  );
  const [editLine, setEditLine] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState("");
  const [openDirs, setOpenDirs] = useState<Record<string, boolean>>({ specs: true, "specs/001-login": true, steering: true });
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
  const hasConfigRef = useRef(false);
  const sessionsRef = useRef<Record<string, string>>({});
  const pendingSessionsRef = useRef<Map<string, number>>(new Map());
  const sessionGenerationRef = useRef(0);
  const sessionRootRef = useRef<string | null>(null);
  const agentIdentityRef = useRef("");
  const treeRefreshTimerRef = useRef<number | null>(null);
  const currentFileRef = useRef(currentFile);
  const linesRef = useRef(lines);
  const savedLinesRef = useRef(savedLines);

  const [projectRoot, setProjectRoot] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [realFiles, setRealFiles] = useState<MarkdownFile[]>([]);
  const [realDirs, setRealDirs] = useState<string[]>([]);
  const [loadError, setLoadError] = useState("");
  const [treeMenu, setTreeMenu] = useState<TreeMenu | null>(null);
  const [newItem, setNewItem] = useState<NewItem | null>(null);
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveActiveFile();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "'") {
        e.preventDefault();
        setTermOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [projectRoot, currentFile, lines]);

  useEffect(() => {
    if (!treeMenu) return;
    const close = () => setTreeMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("contextmenu", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", close);
    };
  }, [treeMenu]);

  useEffect(() => {
    if (editLine === null) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest("#doc")) setEditLine(null);
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [editLine]);

  useEffect(() => {
    currentFileRef.current = currentFile;
    linesRef.current = lines;
    savedLinesRef.current = savedLines;
  });

  useEffect(() => {
    if (!projectRoot) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    let pendingPaths = new Set<string>();
    void onProjectTreeChanged((change) => {
      if (change.root !== projectRoot) return;
      for (const path of change.paths) pendingPaths.add(path);
      if (treeRefreshTimerRef.current !== null) window.clearTimeout(treeRefreshTimerRef.current);
      treeRefreshTimerRef.current = window.setTimeout(() => {
        treeRefreshTimerRef.current = null;
        const paths = [...pendingPaths];
        pendingPaths = new Set();
        void refreshTreeFromDisk(change.root, paths);
      }, 150);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
      if (treeRefreshTimerRef.current !== null) {
        window.clearTimeout(treeRefreshTimerRef.current);
        treeRefreshTimerRef.current = null;
      }
    };
  }, [projectRoot]);

  useEffect(() => {
    if (!projectRoot) return;
    void watchProject(projectRoot).catch((e) => setLoadError(String(e)));
  }, [projectRoot]);

  const agentIdentity = `${projectRoot || ""}|${project.agent}`;

  useEffect(() => {
    const rootChanged = sessionRootRef.current !== projectRoot;
    const identityChanged = agentIdentityRef.current !== agentIdentity;
    if (!rootChanged && !identityChanged) return;
    sessionRootRef.current = projectRoot;
    agentIdentityRef.current = agentIdentity;
    sessionGenerationRef.current += 1;
    const resetKeys = rootChanged ? ["home", "a", "b", "term"] : ["home", "a", "b"];
    const next = { ...sessionsRef.current };
    for (const key of resetKeys) {
      const id = next[key];
      if (id) {
        void ptyKill(id).catch(() => undefined);
        clearPtyHistory(id);
      }
      delete next[key];
      pendingSessionsRef.current.delete(key);
    }
    sessionsRef.current = next;
    setSessions(next);
    setSessionErrors((prev) => {
      const errors = { ...prev };
      for (const key of resetKeys) delete errors[key];
      return errors;
    });
  }, [agentIdentity, projectRoot]);

  useEffect(() => {
    void startPtyStream();
  }, []);

  useEffect(() => {
    const wanted: { key: string; label: string; provider?: AgentKey }[] = [];
    if (termOpen) wanted.push({ key: "term", label: "terminal" });
    if (projectRoot) {
      if (mode === "home") wanted.push({ key: "home", label: "agent", provider: project.agent });
      else if (mode === "claude" || mode === "codex" || mode === "opencode") {
        wanted.push({ key: "a", label: "agent", provider: mode });
        if (split) wanted.push({ key: "b", label: "agent", provider: pane2 });
      }
    }

    void (async () => {
      await startPtyStream();
      const generation = sessionGenerationRef.current;
      for (const item of wanted) {
        if (generation !== sessionGenerationRef.current) return;
        if (sessionsRef.current[item.key] || pendingSessionsRef.current.get(item.key) === generation) continue;
        pendingSessionsRef.current.set(item.key, generation);
        try {
          const command = item.provider ? await agentCli(item.provider) : undefined;
          if (generation !== sessionGenerationRef.current) return;
          const id = await ptySpawn({ root: projectRoot, command, cols: 120, rows: 24, label: item.label });
          if (generation !== sessionGenerationRef.current) {
            void ptyKill(id).catch(() => undefined);
            clearPtyHistory(id);
            return;
          }
          sessionsRef.current = { ...sessionsRef.current, [item.key]: id };
          setSessions(sessionsRef.current);
          setSessionErrors((prev) => {
            if (!prev[item.key]) return prev;
            const next = { ...prev };
            delete next[item.key];
            return next;
          });
        } catch (e) {
          if (generation === sessionGenerationRef.current) {
            setSessionErrors((prev) => ({ ...prev, [item.key]: String(e) }));
          }
        } finally {
          if (pendingSessionsRef.current.get(item.key) === generation) pendingSessionsRef.current.delete(item.key);
        }
      }
      if (generation !== sessionGenerationRef.current) return;
      const wantedKeys = wanted.map((w) => w.key);
      let cleaned = false;
      for (const [key, id] of Object.entries(sessionsRef.current)) {
        if (!wantedKeys.includes(key)) {
          void ptyKill(id).catch(() => undefined);
          clearPtyHistory(id);
          const next = { ...sessionsRef.current };
          delete next[key];
          sessionsRef.current = next;
          cleaned = true;
        }
      }
      if (cleaned) setSessions(sessionsRef.current);
    })();
  }, [projectRoot, termOpen, mode, split, pane2, project.agent]);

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
      if (first) {
        setProject((p) => ({ ...p, agent: first }));
        void persistConfig({ agent: first, sdd: project.sdd, cx: project.cx, mode });
      }
    }
  }, [enabled, project.agent, project.sdd, project.cx, mode]);

  function isDirty(file: string) {
    const current = lines[file];
    if (!current) return false;
    const saved = savedLines[file];
    if (!saved) return true;
    return current.join("\n") !== saved.join("\n");
  }

  async function saveActiveFile() {
    if (!projectRoot || !currentFile) return;
    const content = (lines[currentFile] || []).join("\n");
    try {
      await saveMarkdown(projectRoot, currentFile, content);
      const saved = content.split("\n");
      setSavedLines((prev) => ({ ...prev, [currentFile]: saved }));
      setLines((prev) => ({ ...prev, [currentFile]: saved }));
      setSaveStatus(`Salvo: ${currentFile}`);
      setLoadError("");
    } catch (e) {
      setSaveStatus("");
      setLoadError(String(e));
    }
  }

  function updateLine(file: string, index: number, value: string) {
    setSaveStatus("");
    setLines((prev) => {
      const next = [...(prev[file] || [])];
      next[index] = value;
      return { ...prev, [file]: next };
    });
  }

  function onEditorKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>, file: string, index: number) {
    if (e.key === "Enter" || e.key === "Backspace") setSaveStatus("");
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
  const treeDirs = projectRoot ? realDirs : [];
  const tree = useMemo(() => buildTree(treePaths, treeDirs), [treePaths, treeDirs]);

  async function loadFile(root: string, path: string) {
    try {
      const content = await readMarkdown(root, path);
      const loaded = content.split("\n");
      setLines((prev) => ({ ...prev, [path]: loaded }));
      setSavedLines((prev) => ({ ...prev, [path]: loaded }));
    } catch (e) {
      setLoadError(String(e));
    }
  }

  async function selectFile(path: string) {
    setCurrentFile(path);
    setEditLine(null);
    setSaveStatus("");
    if (!projectRoot) return;
    if (savedLines[path] !== undefined || lines[path] !== undefined) return;
    await loadFile(projectRoot, path);
  }

  async function refreshTreeFromDisk(root: string, changedPaths: string[] = []) {
    try {
      const tree = await projectTree(root);
      setRealFiles(tree.files);
      setRealDirs(tree.dirs);
      const active = currentFileRef.current;
      const exists = tree.files.some((f) => f.path === active);
      if (!active || !exists) {
        if (active) setSaveStatus("Arquivo removido fora do app");
        setCurrentFile("");
        setEditLine(null);
        return;
      }
      if (changedPaths.length > 0 && !changedPaths.includes(active)) return;
      const current = linesRef.current[active];
      const saved = savedLinesRef.current[active];
      const dirty = !!current && (!saved || current.join("\n") !== saved.join("\n"));
      if (dirty) {
        setSaveStatus("Arquivo alterado fora do app — alterações locais preservadas");
        return;
      }
      const content = await readMarkdown(root, active);
      const loaded = content.split("\n");
      setLines((prev) => ({ ...prev, [active]: loaded }));
      setSavedLines((prev) => ({ ...prev, [active]: loaded }));
    } catch (e) {
      setLoadError(String(e));
    }
  }

  const visibleTree = tree.filter((node) => {
    const parent = parentPath(node.path);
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

  function openTreeMenu(e: React.MouseEvent, parent: string) {
    if (!projectRoot) return;
    e.preventDefault();
    e.stopPropagation();
    setNewItem(null);
    setTreeMenu({ x: e.clientX, y: e.clientY, parent });
  }

  function beginNewItem(kind: "dir" | "file") {
    if (!treeMenu) return;
    const parent = treeMenu.parent;
    setTreeMenu(null);
    setNewItem({ parent, kind, value: "" });
    if (parent) setOpenDirs((p) => ({ ...p, [parent]: true }));
  }

  async function commitNewItem() {
    if (!projectRoot || !newItem) return;
    const name = newItem.value.trim();
    if (!name) {
      setNewItem(null);
      return;
    }
    const { parent, kind } = newItem;
    setLoadError("");
    try {
      const info = await createTreeItem(projectRoot, parent, name, kind);
      setRealFiles(info.files);
      setRealDirs(info.dirs);
      if (parent) setOpenDirs((p) => ({ ...p, [parent]: true }));
      if (kind === "file") {
        const fileName = name.toLowerCase().endsWith(".md") ? name : `${name}.md`;
        const path = parent ? `${parent}/${fileName}` : fileName;
        await selectFile(path);
        setEditLine(0);
      }
      setNewItem(null);
    } catch (e) {
      setLoadError(String(e));
    }
  }

  function renderNewItemInput() {
    if (!newItem) return null;
    const depth = newItem.parent ? newItem.parent.split("/").length : 0;
    return (
      <div className="ti" style={{ paddingLeft: 14 + depth * 14 }}>
        <input
          className="ti-input"
          autoFocus
          aria-label={newItem.kind === "dir" ? "Nome da nova pasta" : "Nome do novo arquivo Markdown"}
          placeholder={newItem.kind === "dir" ? "nome da pasta" : "nome.md"}
          value={newItem.value}
          onChange={(e) => setNewItem((p) => (p ? { ...p, value: e.target.value } : p))}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") void commitNewItem();
            else if (e.key === "Escape") setNewItem(null);
          }}
          onBlur={() => setNewItem(null)}
        />
      </div>
    );
  }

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
    return (
      <section className="pn" style={{ flex: 1 }}>
        <div className="hd">
          {projectRoot ? (
            <>{AGENTS[agent].badge ? <b>{AGENTS[agent].badge}</b> : AGENTS[agent].icon} {AGENTS[agent].name}</>
          ) : "Agente"}
          {extra}
        </div>
        {projectRoot ? (
          <PtyView key={sessions[key] || "none"} sessionId={sessions[key]} error={sessionErrors[key]} />
        ) : (
          <div className="agent-empty">Selecione ou crie um projeto</div>
        )}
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
        <aside
          className="pn"
          id="tree"
          style={{ width: sizes.tree }}
          onContextMenu={(e) => {
            const target = e.target as HTMLElement;
            if (!target.closest(".ti")) openTreeMenu(e, "");
          }}
        >
          <div className="hd" style={{ padding: "4px 14px", border: 0, color: "var(--mu)", fontSize: 12 }}>
            Markdown
          </div>
          {!projectRoot && <div style={{ color: "var(--mu)", fontSize: 12, padding: "8px 14px" }}>Nenhum projeto aberto</div>}
          {loadError && <div style={{ color: "#e08a8a", fontSize: 12, padding: "4px 14px" }}>{loadError}</div>}
          {visibleTree.map((node) => {
            if (node.kind === "dir") {
              const isOpen = !!openDirs[node.path];
              return (
                <div key={node.path} className="ti" style={{ paddingLeft: 14 + node.depth * 14 }}
                  onClick={() => setOpenDirs((p) => ({ ...p, [node.path]: !p[node.path] }))}
                  onContextMenu={(e) => openTreeMenu(e, node.path)}>
                  {isOpen ? "▾" : "▸"} {node.label}
                </div>
              );
            }
            return (
              <div key={node.path} className={`ti ${node.path === currentFile ? "cur" : ""}`} style={{ paddingLeft: 14 + node.depth * 14 }}
                onClick={() => void selectFile(node.path)}
                onContextMenu={(e) => openTreeMenu(e, parentPath(node.path))}>
                {node.label}
              </div>
            );
          })}
          {renderNewItemInput()}
        </aside>
        {treeMenu && (
          <div
            className="tree-menu"
            style={{ left: treeMenu.x, top: treeMenu.y }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
          >
            <button onClick={() => beginNewItem("dir")}>Nova pasta</button>
            <button onClick={() => beginNewItem("file")}>Novo arquivo Markdown</button>
          </div>
        )}
        <div className="resizer" onMouseDown={(e) => startResize("tree", e, 1)} />
        <section className="pn" id="ed" style={{ flex: 1 }}>
          <div className="hd">{projectRoot ? `${currentFile.replace(/\//g, " / ")}${isDirty(currentFile) ? " *" : ""}` : "Nenhum projeto aberto"}</div>
          <div
            id="doc"
            onClick={(e) => {
              if (!projectRoot || !currentFile) return;
              if (lines[currentFile] === undefined && savedLines[currentFile] === undefined) {
                void selectFile(currentFile).then(() => setEditLine(0));
                return;
              }
              if (fileLines.length === 0) return;
              const target = e.target as HTMLElement;
              const block = target.closest<HTMLElement>("[data-line]");
              const index = block ? Number(block.dataset.line) : fileLines.length - 1;
              if (!Number.isNaN(index) && editLine !== index) setEditLine(index);
            }}
          >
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
                  data-line={i}
                >
                  {editLine === i ? (
                    <textarea
                      rows={1}
                      value={line}
                      autoFocus
                      onFocus={(e) => { e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; e.target.setSelectionRange(e.target.value.length, e.target.value.length); }}
                      onChange={(e) => { updateLine(currentFile, i, e.target.value); e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; }}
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
          <div className="hd">
            {projectRoot ? (
              <>{AGENTS[project.agent].badge ? <b>{AGENTS[project.agent].badge}</b> : AGENTS[project.agent].icon} {AGENTS[project.agent].name} <span style={{ color: "var(--mu)", fontWeight: 400 }}>agente principal</span></>
            ) : "Agente principal"}
          </div>
          {projectRoot ? (
            <PtyView key={sessions.home || "none"} sessionId={sessions.home} error={sessionErrors.home} />
          ) : (
            <div className="agent-empty">Selecione ou crie um projeto</div>
          )}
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
        {projectRoot && infoPanel(agent)}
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

  async function persistConfig(next: { agent: AgentKey; sdd: string; cx: Cx; mode: Mode; name?: string }) {
    if (!projectRoot || !hasConfigRef.current) return;
    setLoadError("");
    try {
      await saveProjectConfig(projectRoot, {
        version: 1,
        name: next.name ?? projectName,
        agent: next.agent,
        sdd: next.sdd,
        complexity: next.cx,
        language: "pt-BR",
        active_mode: next.mode,
      });
    } catch (e) {
      setLoadError(String(e));
    }
  }

  function changeMode(next: Mode) {
    setTreeMenu(null);
    setNewItem(null);
    setMode(next);
    void persistConfig({ agent: project.agent, sdd: project.sdd, cx: project.cx, mode: next });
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
                    <button key={a} className={project.agent === a ? "on" : ""} onClick={() => { setProject((p) => ({ ...p, agent: a })); void persistConfig({ ...project, agent: a, mode }); }}>{AGENTS[a].name}</button>
                  ))}
                </div>
              </div>
              <div className="fd">
                <label>Tipo de SDD</label>
                <select value={project.sdd} onChange={(e) => { setProject((p) => ({ ...p, sdd: e.target.value })); void persistConfig({ ...project, sdd: e.target.value, mode }); }}>
                  {["Spec Kit", "Kiro", "OpenSpec", "BMAD", "Groundwork"].map((x) => <option key={x}>{x}</option>)}
                </select>
              </div>
              <div className="fd">
                <label>Complexidade</label>
                <div className="seg">
                  {(["Simples", "Médio", "Complexo"] as Cx[]).map((cx) => (
                    <button key={cx} className={project.cx === cx ? "on" : ""} onClick={() => { setProject((p) => ({ ...p, cx })); void persistConfig({ ...project, cx, mode }); }}>{cx}</button>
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

  function applyProject(info: ProjectInfo): Mode {
    setProjectRoot(info.root);
    setProjectName(info.name);
    setRealFiles(info.files);
    setRealDirs(info.dirs || []);
    setCurrentFile(info.files[0]?.path || "");
    setLines({});
    setSavedLines({});
    setEditLine(null);
    setSaveStatus("");
    if (info.files[0]) void loadFile(info.root, info.files[0].path);
    hasConfigRef.current = !!info.config;
    let restored: Mode = "home";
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
      const saved = info.config.active_mode as Mode;
      if (RESTORABLE_MODES.includes(saved)) {
        restored = saved;
        if (saved !== "home" && saved !== "git" && saved !== "settings") {
          setEnabled((prev) => ({ ...prev, [saved]: true }));
        }
      }
    }
    return restored;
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
      void persistConfig({ agent: wiz.agent, sdd: wiz.sdd, cx: wiz.cx, mode: "home", name: wiz.name });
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
      const restored = applyProject(info);
      setMode(restored);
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

  const dirtyFiles = Object.keys(lines).filter((path) => isDirty(path));

  return (
    <div id="app">
      <div id="top">
        Groundwork <span>— {projectRoot ? projectName : "nenhum projeto aberto"}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button className="mini" onClick={() => changeMode("wiz")}>Novo projeto</button>
          <button className="mini" onClick={() => void openExistingProject()}>Abrir projeto</button>
        </span>
      </div>
      <div id="row">
        <nav id="bar">
          {navItems.map((item) => (
            <button key={item.key} className={mode === item.key ? "on" : ""} title={item.label} aria-label={item.label} onClick={() => changeMode(item.key)}>
              {item.badge ? <b>{item.badge}</b> : item.icon}
            </button>
          ))}
          <div className="sp" />
          <button className={mode === "settings" ? "on" : ""} title="Configurações" aria-label="Configurações" onClick={() => changeMode("settings")}>⚙</button>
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
              <PtyView key={sessions.term || "none"} sessionId={sessions.term} error={sessionErrors.term} />
            </div>
          )}
        </div>
      </div>
      <div id="st">
        <span>{project.sdd} · {project.cx}</span>
        <span>⑂ main</span>
        <span
          style={{ color: saveStatus ? "var(--ok)" : dirtyFiles.length ? "var(--wr)" : "var(--mu)" }}
          title="Ctrl+S salva apenas o arquivo aberto no editor"
        >
          {saveStatus || (dirtyFiles.length ? `● ${dirtyFiles.length} não salvo(s) — Ctrl+S` : "Sem alterações pendentes")}
        </span>
        <span style={{ flex: 1 }} />
        <button onClick={() => setTermOpen((v) => !v)}>{termOpen ? "Ocultar" : "Mostrar"} terminal (Ctrl+')</button>
      </div>
    </div>
  );
}
