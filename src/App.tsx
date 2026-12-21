import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createProject, createTreeItem, onProjectTreeChanged, openProject, pickProjectRoot, projectTree, readMarkdown, saveMarkdown, saveProjectConfig, watchProject,
  gitIsRepo, gitInit, gitStatus, gitDiff, gitAdd, gitUnstage, gitCommit, gitDiscard,
  gitRemotes, gitRemoteAdd, gitRemoteRemove, gitFetch, gitPull, gitPush,
  gitBranches, gitCheckout, gitLog, gitSyncState,
  type GitStatus, type GitRemote, type GitBranches, type GitLogEntry, type GitSyncState, type MarkdownFile, type ProjectInfo,
} from "./lib/tauri";
import { agentCli, ptyKill, ptySpawn } from "./lib/pty";
import { clearPtyHistory, startPtyStream } from "./lib/ptyStream";
import PtyView from "./components/PtyView";
import BranchSelector from "./components/git/BranchSelector";
import ChangesList from "./components/git/ChangesList";
import CommitBox from "./components/git/CommitBox";
import CommitHistory from "./components/git/CommitHistory";
import GitFeedback from "./components/git/GitFeedback";
import Remotes from "./components/git/Remotes";
import SyncBar from "./components/git/SyncBar";
import type { GitActionKey, GitBusyAction, GitNotice, NoticeKind } from "./components/git/types";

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
  Simples: `.groundwork/\n└── config.json\n\nsdd/\n├── project.md\n└── specs/\n    └── 001-feature/\n        ├── spec.md\n        └── tasks.md`,
  Médio: `.groundwork/\n└── config.json\n\nsdd/\n├── constitution.md\n├── steering/ (product, tech, structure)\n└── specs/\n    └── 001-feature/\n        ├── requirements.md\n        ├── design.md\n        └── tasks.md`,
  Complexo: `.groundwork/\n└── config.json\n\nsdd/\n├── project.md · constitution.md\n├── steering/\n├── planning/ (prd, architecture, epics, decisions/)\n├── specs/<capacidade>/spec.md\n├── changes/<id>/ (proposal, design, tasks, deltas)\n└── archive/`,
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

type GitBadge = { code: string; label: string; tone: "mod" | "add" | "del" | "untracked" | "renamed" };

function gitBadgeFor(status: string): GitBadge {
  const s = status.trim();
  if (s === "??" || s === "?" || s === "U") return { code: "U", label: "Untracked", tone: "untracked" };
  if (s === "A") return { code: "A", label: "Added", tone: "add" };
  if (s === "D") return { code: "D", label: "Deleted", tone: "del" };
  if (s === "R") return { code: "R", label: "Renamed", tone: "renamed" };
  if (s === "C") return { code: "C", label: "Copied", tone: "add" };
  return { code: "M", label: "Modified", tone: "mod" };
}

function buildGitStatusMap(status: GitStatus | null): Record<string, GitBadge> {
  const out: Record<string, GitBadge> = {};
  if (!status) return out;
  const apply = (entries: GitStatus["staged"]) => {
    for (const e of entries) {
      const badge = gitBadgeFor(e.status);
      // worktree (unstaged) overrides staged; staged sets if missing
      if (!out[e.path] || !e.staged) out[e.path] = badge;
      // also mark old path for renames
      if (e.old_path && !out[e.old_path]) out[e.old_path] = badge;
    }
  };
  // staged first, then unstaged so unstaged wins
  apply(status.staged);
  apply(status.unstaged);

  // propagate to parent dirs (keep highest-priority badge)
  const rank: Record<GitBadge["tone"], number> = { del: 5, mod: 4, add: 3, renamed: 2, untracked: 1 };
  const dirOut: Record<string, GitBadge> = {};
  for (const [path, badge] of Object.entries(out)) {
    const parts = path.split("/");
    let acc = "";
    for (let i = 0; i < parts.length - 1; i++) {
      acc = acc ? `${acc}/${parts[i]}` : parts[i];
      const prev = dirOut[acc];
      if (!prev || rank[badge.tone] >= rank[prev.tone]) dirOut[acc] = badge;
    }
  }
  for (const [dir, badge] of Object.entries(dirOut)) {
    if (!out[dir]) out[dir] = badge;
  }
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
  const [editingLine, setEditingLine] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState("");
  const [openDirs, setOpenDirs] = useState<Record<string, boolean>>({ sdd: true, "sdd/specs": true, "sdd/steering": true, specs: true, "specs/001-login": true, steering: true });
  const [wiz, setWiz] = useState<{ agent: AgentKey; sdd: string; cx: Cx; name: string }>({
    agent: "claude",
    sdd: "Kiro",
    cx: "Médio",
    name: "loja-online",
  });
  const [commitMsg, setCommitMsg] = useState("");
  const [gitNotice, setGitNotice] = useState<GitNotice | null>(null);
  const [isRepo, setIsRepo] = useState<boolean | null>(null);
  const [repoStatus, setRepoStatus] = useState<GitStatus | null>(null);
  const [remotes, setRemotes] = useState<GitRemote[]>([]);
  const [selectedRemote, setSelectedRemote] = useState("");
  const [branches, setBranches] = useState<GitBranches | null>(null);
  const [syncState, setSyncState] = useState<GitSyncState | null>(null);
  const [logEntries, setLogEntries] = useState<GitLogEntry[]>([]);
  const [diffText, setDiffText] = useState("");
  const [diffPath, setDiffPath] = useState<string | null>(null);
  const [diffStaged, setDiffStaged] = useState(false);
  const [remoteName, setRemoteName] = useState("");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [newBranchName, setNewBranchName] = useState("");
  const [remotesOpen, setRemotesOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<GitBusyAction>(null);
  const noticeIdRef = useRef(0);
  const gitBusy = busyAction !== null;
  const diffPathRef = useRef<string | null>(null);
  const diffStagedRef = useRef(false);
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
  const pendingCaretRef = useRef<number | null>(null);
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
    if (editingLine === null) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest("#doc")) setEditingLine(null);
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [editingLine]);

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

  const dismissNotice = useCallback(() => setGitNotice(null), []);

  function notify(kind: NoticeKind, text: string) {
    const clean = text.trim();
    if (!clean) return;
    noticeIdRef.current += 1;
    setGitNotice({ id: noticeIdRef.current, kind, text: clean });
  }

  async function runBusy<T>(key: GitActionKey, action: () => Promise<T>): Promise<T> {
    setBusyAction(key);
    try {
      return await action();
    } finally {
      setBusyAction(null);
    }
  }

  async function refreshGitStatusLight(root: string) {
    try {
      const repo = await gitIsRepo(root);
      setIsRepo((prev) => (prev === repo ? prev : repo));
      if (!repo) { setRepoStatus(null); return; }
      setRepoStatus(await gitStatus(root));
    } catch { /* silencioso: indicador da árvore não deve poluir a UI */ }
  }

  async function refreshGit(root: string, opts?: { keepDiff?: boolean; diffPath?: string | null; diffStaged?: boolean }) {
    try {
      const repo = await gitIsRepo(root);
      setIsRepo(repo);
      if (!repo) {
        setRepoStatus(null);
        setRemotes([]);
        setSelectedRemote("");
        setBranches(null);
        setSyncState(null);
        setLogEntries([]);
        setDiffText("");
        setDiffPath(null);
        setDiffStaged(false);
        diffPathRef.current = null;
        diffStagedRef.current = false;
        return;
      }
      const [status, rems, brs, log, sync] = await Promise.all([
        gitStatus(root),
        gitRemotes(root),
        gitBranches(root),
        gitLog(root, 10),
        gitSyncState(root).catch(() => null),
      ]);
      setRepoStatus(status);
      setRemotes(rems);
      setBranches(brs);
      setLogEntries(log);
      setSyncState(sync);
      setSelectedRemote((prev) => {
        if (prev && rems.some((r) => r.name === prev)) return prev;
        const origin = rems.find((r) => r.name === "origin");
        return origin?.name || rems[0]?.name || "";
      });
      const keepPath = opts?.keepDiff ? (opts.diffPath ?? null) : null;
      const keepStaged = opts?.keepDiff ? !!opts.diffStaged : false;
      if (!opts?.keepDiff) {
        diffPathRef.current = null;
        diffStagedRef.current = false;
        setDiffPath(null);
        setDiffStaged(false);
        setDiffText("");
      } else if (keepPath) {
        diffPathRef.current = keepPath;
        diffStagedRef.current = keepStaged;
        setDiffPath(keepPath);
        setDiffStaged(keepStaged);
        try { setDiffText(await gitDiff(root, keepPath, keepStaged)); } catch { setDiffText(""); }
      } else {
        diffPathRef.current = null;
        diffStagedRef.current = false;
        setDiffPath(null);
        setDiffStaged(false);
        setDiffText("");
      }
    } catch (e) {
      notify("error", String(e));
    }
  }

  useEffect(() => {
    if (!projectRoot) { setRepoStatus(null); setIsRepo(null); return; }
    void refreshGitStatusLight(projectRoot);
  }, [projectRoot]);

  useEffect(() => {
    if (mode !== "git" || !projectRoot) return;
    void runBusy("refresh", () => refreshGit(projectRoot));
  }, [mode, projectRoot]);

  type GitActionOptions = {
    refresh?: boolean;
    keepDiff?: boolean;
    success?: (result: string | void) => string | null;
  };

  async function runGitAction(key: GitActionKey, action: () => Promise<string | void>, opts?: GitActionOptions) {
    if (!projectRoot) return;
    setGitNotice(null);
    await runBusy(key, async () => {
      try {
        const result = await action();
        const message = opts?.success ? opts.success(result) : typeof result === "string" ? result.trim() : "";
        if (message) notify("success", message);
        if (opts?.refresh !== false) {
          await refreshGit(projectRoot, { keepDiff: opts?.keepDiff, diffPath: diffPathRef.current, diffStaged: diffStagedRef.current });
        }
      } catch (e) {
        notify("error", String(e));
        try {
          if (opts?.refresh !== false) {
            await refreshGit(projectRoot, { keepDiff: true, diffPath: diffPathRef.current, diffStaged: diffStagedRef.current });
          }
        } catch { /* ignore */ }
      }
    });
  }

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
      void refreshGitStatusLight(projectRoot);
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

  function splitLine(file: string, index: number, caret: number) {
    const current = lines[file] || [];
    const value = current[index] || "";
    const before = value.slice(0, caret);
    const after = value.slice(caret);
    setSaveStatus("");
    setLines((prev) => {
      const next = [...(prev[file] || [])];
      next.splice(index, 1, before, after);
      return { ...prev, [file]: next };
    });
    setEditingLine(index + 1);
  }

  function mergeLineUp(file: string, index: number) {
    if (index <= 0) return;
    const current = lines[file] || [];
    const caret = (current[index - 1] || "").length;
    setSaveStatus("");
    setLines((prev) => {
      const next = [...(prev[file] || [])];
      next.splice(index - 1, 2, (next[index - 1] || "") + (next[index] || ""));
      return { ...prev, [file]: next };
    });
    setEditingLine(index - 1);
    pendingCaretRef.current = caret;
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
    setEditingLine(null);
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
      void refreshGitStatusLight(root);
      const active = currentFileRef.current;
      const exists = tree.files.some((f) => f.path === active);
      if (!active || !exists) {
        if (active) setSaveStatus("Arquivo removido fora do app");
        setCurrentFile("");
        setEditingLine(null);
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
        setEditingLine(0);
      }
      setNewItem(null);
      void refreshGitStatusLight(projectRoot);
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

  function infoPanel(agent: AgentKey, sessionId?: string, sessionError?: string) {
    const sessionLabel = sessionError ? "erro" : sessionId ? sessionId.slice(0, 8) : "não iniciada";
    return (
      <aside className="pn" id="inf" style={{ width: sizes.info }}>
        <h4>Tokens</h4>
        <div className="meter"><i style={{ width: "0%" }} /></div>
        <div className="kv"><span>Status</span><span>Não disponível</span></div>
        <p style={{ color: "var(--mu)", fontSize: 11.5, marginTop: 4 }}>A CLI do agente não expõe contagem de tokens/contexto.</p>
        <h4>Info</h4>
        <div className="kv"><span>Agente</span><span>{AGENTS[agent].name}</span></div>
        <div className="kv"><span>Modelo</span><span>Não disponível</span></div>
        <div className="kv"><span>Pasta</span><span style={{ textAlign: "right", wordBreak: "break-all" }}>{projectRoot || "—"}</span></div>
        <div className="kv"><span>Sessão</span><span title={sessionId || sessionError || ""}>{sessionLabel}</span></div>
        {sessionError && <p style={{ color: "#e08a8a", fontSize: 11.5, marginTop: 6, wordBreak: "break-word" }}>{sessionError}</p>}
        <h4>MCPs</h4>
        <p style={{ color: "var(--mu)", fontSize: 12.5 }}>Não disponível (depende do agente).</p>
        <p style={{ color: "var(--mu)", fontSize: 11.5, marginTop: 12 }}>Somente dados reais são exibidos. Tokens, modelo e MCPs dependem do que a CLI do agente expõe.</p>
      </aside>
    );
  }

  function autoSizeTextarea(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }

  function renderLineEditor(file: string, index: number, value: string) {
    const caret = pendingCaretRef.current;
    return (
      <textarea
        className="blk-edit"
        value={value}
        autoFocus
        spellCheck={false}
        aria-label={`Editar linha ${index + 1}`}
        ref={(el) => {
          if (!el) return;
          autoSizeTextarea(el);
          if (caret !== null) {
            el.setSelectionRange(caret, caret);
            pendingCaretRef.current = null;
          }
        }}
        onChange={(e) => {
          updateLine(file, index, e.target.value);
          autoSizeTextarea(e.currentTarget);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            setEditingLine(null);
          } else if (e.key === "Enter") {
            e.preventDefault();
            splitLine(file, index, e.currentTarget.selectionStart);
          } else if (e.key === "Backspace" && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0) {
            e.preventDefault();
            mergeLineUp(file, index);
          }
        }}
      />
    );
  }

  function renderBlocks(source: string[], file: string, interactive: boolean, editingIndex: number | null = null) {
    return source.map((line, i) => {
      const cls = blockClass(line);
      const done = /^- \[x\]/.test(line);
      return (
        <div
          key={i}
          className={`blk ${cls} ${done ? "d" : ""} ${editingIndex === i ? "editing" : ""}`.trim()}
          data-m={marker(line)}
          onClick={interactive ? () => setEditingLine(i) : undefined}
        >
          {interactive && editingIndex === i ? renderLineEditor(file, i, line) : renderLine(line)}
        </div>
      );
    });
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
            const dirty = node.kind === "file" && isDirty(node.path);
            const git = gitStatusMap[node.path];
            if (node.kind === "dir") {
              const isOpen = !!openDirs[node.path];
              return (
                <div key={node.path} className="ti ti-dir" style={{ paddingLeft: 14 + node.depth * 14 }}
                  onClick={() => setOpenDirs((p) => ({ ...p, [node.path]: !p[node.path] }))}
                  onContextMenu={(e) => openTreeMenu(e, node.path)}>
                  <span className="ti-label">{isOpen ? "▾" : "▸"} {node.label}</span>
                  {git && <span className={`git-badge git-${git.tone}`} title={git.label}>{git.code}</span>}
                </div>
              );
            }
            return (
              <div key={node.path} className={`ti ${node.path === currentFile ? "cur" : ""} ${dirty ? "dirty" : ""}`.trim()} style={{ paddingLeft: 14 + node.depth * 14 }}
                onClick={() => void selectFile(node.path)}
                onContextMenu={(e) => openTreeMenu(e, parentPath(node.path))}>
                <span className="ti-label">{node.label}{dirty ? <span className="dirty-mark" aria-label="não salvo"> *</span> : null}</span>
                {git && <span className={`git-badge git-${git.tone}`} title={git.label}>{git.code}</span>}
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
          <div className="hd">
            {projectRoot ? `${currentFile.replace(/\//g, " / ")}${isDirty(currentFile) ? " *" : ""}` : "Nenhum projeto aberto"}
            {projectRoot && currentFile && editingLine !== null && (
              <span className="r"><button className="mini" onClick={() => setEditingLine(null)}>Concluir</button></span>
            )}
          </div>
          <div id="doc">
            {!projectRoot && <p style={{ color: "var(--mu)", fontSize: 13 }}>Abra um projeto em Novo projeto para visualizar e editar arquivos Markdown.</p>}
            {projectRoot && !currentFile && <p style={{ color: "var(--mu)", fontSize: 13 }}>Selecione um arquivo Markdown na árvore.</p>}
            {projectRoot && currentFile && fileLines.length === 0 && <p style={{ color: "var(--mu)", fontSize: 13 }}>Carregando arquivo...</p>}
            {projectRoot && currentFile && fileLines.length > 0 && (
              renderBlocks(fileLines, currentFile, true, editingLine)
            )}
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
        {projectRoot && infoPanel(agent, sessions["a"], sessionErrors["a"])}
      </>
    );
  }

  async function selectDiff(path: string | null, staged: boolean) {
    if (!projectRoot) return;
    diffPathRef.current = path;
    diffStagedRef.current = staged;
    setDiffPath(path);
    setDiffStaged(staged);
    if (!path) { setDiffText(""); return; }
    try {
      setDiffText(await gitDiff(projectRoot, path, staged));
    } catch (e) {
      notify("error", String(e));
      setDiffText("");
    }
  }

  async function doCommit() {
    if (!projectRoot) return;
    const msg = commitMsg.trim();
    if (!msg) { notify("info", "Digite uma mensagem de commit."); return; }
    await runGitAction("commit", async () => {
      const out = await gitCommit(projectRoot, msg);
      setCommitMsg("");
      return out;
    }, { success: () => "Commit criado." });
  }

  async function doInit() {
    if (!projectRoot) return;
    await runGitAction("init", () => gitInit(projectRoot), { success: () => "Repositório Git inicializado." });
  }

  async function doAdd(paths: string[], all = false) {
    if (!projectRoot) return;
    await runGitAction("stage", () => gitAdd(projectRoot, paths, all), {
      keepDiff: true,
      success: () => all ? "Todos os arquivos foram adicionados ao stage." : "Arquivo adicionado ao stage.",
    });
  }

  async function doUnstage(paths: string[]) {
    if (!projectRoot) return;
    await runGitAction("unstage", () => gitUnstage(projectRoot, paths), {
      keepDiff: true,
      success: () => paths.length === 1 ? "Arquivo removido do stage." : `${paths.length} arquivos removidos do stage.`,
    });
  }

  async function doDiscard(paths: string[]) {
    if (!projectRoot) return;
    await runGitAction("discard", () => gitDiscard(projectRoot, paths), {
      keepDiff: true,
      success: () => paths.length === 1 ? "Alterações descartadas." : `${paths.length} arquivos descartados.`,
    });
  }

  async function doRemoteAdd() {
    if (!projectRoot) return;
    const name = remoteName.trim();
    const url = remoteUrl.trim();
    if (!name || !url) { notify("info", "Informe nome e URL do remote."); return; }
    await runGitAction("remote", async () => {
      await gitRemoteAdd(projectRoot, name, url);
      setRemoteName("");
      setRemoteUrl("");
      setSelectedRemote(name);
    }, { success: () => `Remote "${name}" adicionado.` });
  }

  async function doRemoteRemove() {
    if (!projectRoot || !selectedRemote) return;
    const removed = selectedRemote;
    await runGitAction("remote", () => gitRemoteRemove(projectRoot, removed), {
      success: () => `Remote "${removed}" removido.`,
    });
  }

  function selectedRemoteOrNotify(): string | null {
    if (projectRoot && selectedRemote) return selectedRemote;
    notify("info", "Configure ou selecione um remote antes de sincronizar.");
    return null;
  }

  async function refreshOnly() {
    if (!projectRoot) return;
    await runBusy("refresh", () => refreshGit(projectRoot));
  }

  async function doFetch() {
    if (!projectRoot) return;
    const remote = selectedRemoteOrNotify();
    if (!remote) return;
    await runGitAction("fetch", () => gitFetch(projectRoot, remote), { success: () => "Fetch concluído." });
  }

  async function doPull() {
    if (!projectRoot) return;
    const remote = selectedRemoteOrNotify();
    if (!remote) return;
    const branch = branches?.current || "";
    await runGitAction("pull", () => gitPull(projectRoot, remote, branch), { success: () => "Pull concluído." });
  }

  async function doPush() {
    if (!projectRoot) return;
    const remote = selectedRemoteOrNotify();
    if (!remote) return;
    const branch = branches?.current || "";
    await runGitAction("push", () => gitPush(projectRoot, remote, branch, true), { success: () => "Push concluído." });
  }

  async function doCheckout(name: string, create = false) {
    if (!projectRoot) return;
    const target = name.trim();
    if (!target) { notify("info", "Informe o nome da branch."); return; }
    await runGitAction("checkout", () => gitCheckout(projectRoot, target, create), {
      success: () => create ? `Branch "${target}" criada.` : `Branch "${target}" selecionada.`,
    });
    if (create) setNewBranchName("");
  }

  function renderGit() {
    const staged = repoStatus?.staged ?? [];
    const unstaged = repoStatus?.unstaged ?? [];
    const currentBranch = branches?.current || repoStatus?.branch || "—";
    return (
      <>
        <aside className="pn git-panel" style={{ width: sizes.git, flex: "none" }}>
          <div className="hd git-head">Controle de versão</div>
          <GitFeedback notice={gitNotice} onDismiss={dismissNotice} />

          {!projectRoot && <div className="git-blank">Nenhum projeto aberto</div>}

          {projectRoot && isRepo === false && (
            <div className="git-blank">
              <p>Este diretório não é um repositório Git.</p>
              <button type="button" className="btn" onClick={() => void doInit()} disabled={gitBusy}>Git init</button>
            </div>
          )}

          {projectRoot && isRepo && (
            <>
              <BranchSelector
                current={currentBranch}
                branches={branches?.local ?? []}
                sync={syncState}
                newBranchName={newBranchName}
                disabled={gitBusy}
                onCheckout={(name) => void doCheckout(name)}
                onNewBranchChange={setNewBranchName}
                onCreateBranch={(name) => void doCheckout(name, true)}
                onCancelNewBranch={() => setNewBranchName("")}
              />
              <SyncBar
                sync={syncState}
                busy={busyAction}
                hasRemote={Boolean(selectedRemote)}
                onFetch={() => void doFetch()}
                onPull={() => void doPull()}
                onPush={() => void doPush()}
                onRefresh={() => void refreshOnly()}
                onRemotes={() => setRemotesOpen(true)}
              />
              <Remotes
                open={remotesOpen}
                remotes={remotes}
                selected={selectedRemote}
                name={remoteName}
                url={remoteUrl}
                disabled={gitBusy}
                onToggle={() => setRemotesOpen((value) => !value)}
                onSelect={setSelectedRemote}
                onNameChange={setRemoteName}
                onUrlChange={setRemoteUrl}
                onAdd={() => void doRemoteAdd()}
                onRemove={() => void doRemoteRemove()}
              />
              <CommitBox
                message={commitMsg}
                count={staged.length}
                busy={gitBusy}
                onMessageChange={setCommitMsg}
                onCommit={() => void doCommit()}
              />
              <div className="git-scroll">
                <ChangesList
                  staged={staged}
                  unstaged={unstaged}
                  busy={busyAction}
                  activePath={diffPath}
                  activeStaged={diffStaged}
                  onOpenDiff={(path, stagedRow) => void selectDiff(path, stagedRow)}
                  onStage={(path) => void doAdd([path])}
                  onUnstage={(path) => void doUnstage([path])}
                  onDiscard={(path) => void doDiscard([path])}
                  onStageAll={() => void doAdd([], true)}
                  onUnstageAll={() => void doUnstage(repoStatus?.staged.map((change) => change.path) ?? [])}
                />
                <CommitHistory entries={logEntries} unpushed={syncState?.unpushed ?? []} />
              </div>
            </>
          )}
        </aside>
        <section className="pn" style={{ flex: 1 }}>
          <div className="hd">
            {diffPath ? `${diffPath}${diffStaged ? " (staged)" : " (working tree)"}` : "diff"}
            <span style={{ color: "var(--mu)", fontWeight: 400, marginLeft: 8 }}>diff</span>
          </div>
          <div className="log" style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>
            {diffText || <span style={{ color: "var(--mu)" }}>{diffPath ? "Sem diff para exibir." : "Selecione um arquivo para ver o diff."}</span>}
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
    const preferredNames = ["project.md", "constitution.md", "README.md"];
    const defaultFile =
      info.files.find((f) => preferredNames.includes(f.name))?.path ||
      info.files[0]?.path ||
      "";
    setCurrentFile(defaultFile);
    setLines({});
    setSavedLines({});
    setEditingLine(null);
    setSaveStatus("");
    if (defaultFile) void loadFile(info.root, defaultFile);
    const open: Record<string, boolean> = { sdd: true, ".groundwork": true };
    for (const d of info.dirs || []) {
      const parts = d.split("/");
      if (parts[0] === "sdd" && parts.length <= 3) open[d] = true;
      else if (parts[0] === ".groundwork" && parts.length <= 3) open[d] = true; // compat projetos antigos
      else if (parts.length <= 2) open[d] = true;
    }
    setOpenDirs(open);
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
  const gitStatusMap = useMemo(() => buildGitStatusMap(repoStatus), [repoStatus]);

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
        <span>⑂ {branches?.current || repoStatus?.branch || "main"}</span>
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
