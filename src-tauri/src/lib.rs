use std::fs;
use std::path::{Path, PathBuf};

use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};

use notify::{recommended_watcher, Event, RecommendedWatcher, RecursiveMode, Watcher};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use tauri::{command, AppHandle, Emitter, State};

mod templates;

#[command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[derive(Debug, serde::Serialize)]
pub struct MarkdownFile {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ProjectConfig {
    pub version: u32,
    pub name: String,
    pub agent: String,
    pub sdd: String,
    pub complexity: String,
    pub language: String,
    #[serde(default)]
    pub active_mode: String,
}

#[derive(Debug, serde::Serialize)]
pub struct ProjectInfo {
    pub root: String,
    pub name: String,
    pub files: Vec<MarkdownFile>,
    pub dirs: Vec<String>,
    pub config: Option<ProjectConfig>,
}

#[derive(Debug, Serialize)]
pub struct ProjectTree {
    pub files: Vec<MarkdownFile>,
    pub dirs: Vec<String>,
}

fn canonical_root(root: &str) -> Result<PathBuf, String> {
    let path = Path::new(root);
    if !path.is_absolute() {
        return Err("root must be an absolute path".into());
    }
    fs::canonicalize(path).map_err(|e| format!("failed to open root: {}", e))
}

fn safe_file_path(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let target = root.join(rel);
    let canonical = fs::canonicalize(&target).map_err(|e| format!("failed to open file: {}", e))?;
    if !canonical.starts_with(root) {
        return Err("path outside project root".into());
    }
    Ok(canonical)
}

fn read_config(root: &Path) -> Option<ProjectConfig> {
    let path = root.join(".groundwork/config.json");
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

fn write_config(root: &Path, config: &ProjectConfig) -> Result<(), String> {
    let dir = root.join(".groundwork");
    fs::create_dir_all(&dir).map_err(|e| format!("failed to create config dir: {}", e))?;
    let raw = serde_json::to_string_pretty(config).map_err(|e| format!("failed to serialize config: {}", e))?;
    fs::write(dir.join("config.json"), raw).map_err(|e| format!("failed to write config: {}", e))
}

fn relative_path(root: &Path, path: &Path) -> Result<String, String> {
    let rel = path
        .strip_prefix(root)
        .map_err(|_| "failed to resolve relative path".to_string())?;
    Ok(rel.to_string_lossy().replace('\\', "/"))
}

fn walk_markdown(
    root: &Path,
    dir: &Path,
    files: &mut Vec<MarkdownFile>,
    dirs: &mut Vec<String>,
) -> Result<(), String> {
    let entries = fs::read_dir(dir).map_err(|e| format!("failed to read directory: {}", e))?;
    let mut entries: Vec<_> = entries
        .filter_map(|e| e.ok())
        .filter(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            name == ".groundwork" || !name.starts_with('.')
        })
        .collect();
    entries.sort_by_key(|e| e.file_name());

    for entry in entries {
        let path = entry.path();
        if path.is_dir() {
            dirs.push(relative_path(root, &path)?);
            walk_markdown(root, &path, files, dirs)?;
        } else if path.extension().and_then(|e| e.to_str()) == Some("md") {
            let name = path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned();
            files.push(MarkdownFile {
                path: relative_path(root, &path)?,
                name,
            });
        }
    }
    Ok(())
}

fn project_info(root_path: PathBuf) -> Result<ProjectInfo, String> {
    let name = root_path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();

    let tree = project_tree_at(&root_path)?;

    Ok(ProjectInfo {
        root: root_path.to_string_lossy().into_owned(),
        name,
        files: tree.files,
        dirs: tree.dirs,
        config: read_config(&root_path),
    })
}

fn project_tree_at(root_path: &Path) -> Result<ProjectTree, String> {
    let mut files = Vec::new();
    let mut dirs = Vec::new();
    walk_markdown(root_path, root_path, &mut files, &mut dirs)?;
    // .groundwork holds config only; hide it when it contains no markdown (new layout).
    // Keep it (and its subdirs) when markdown exists there for backward compat.
    let has_gw_md = files.iter().any(|f| f.path == ".groundwork" || f.path.starts_with(".groundwork/"));
    if !has_gw_md {
        dirs.retain(|d| d != ".groundwork" && !d.starts_with(".groundwork/"));
    }
    Ok(ProjectTree { files, dirs })
}

#[command]
fn project_tree(root: &str) -> Result<ProjectTree, String> {
    project_tree_at(&canonical_root(root)?)
}

#[derive(Clone, Serialize)]
struct TreeChanged {
    root: String,
    paths: Vec<String>,
}

struct ProjectWatch {
    root: PathBuf,
    _watcher: RecommendedWatcher,
}

#[derive(Default)]
struct ProjectWatchManager {
    current: Mutex<Option<ProjectWatch>>,
}

#[command]
fn watch_project(
    root: &str,
    manager: State<'_, ProjectWatchManager>,
    app: AppHandle,
) -> Result<(), String> {
    let root_path = canonical_root(root)?;
    {
        let current = manager.current.lock().map_err(|_| "lock failed".to_string())?;
        if let Some(watch) = current.as_ref() {
            if watch.root == root_path {
                return Ok(());
            }
        }
    }

    let watch_root = root_path.clone();
    let root_key = root_path.to_string_lossy().into_owned();
    let mut watcher = recommended_watcher(move |result: notify::Result<Event>| {
        let Ok(event) = result else { return };
        let paths: Vec<String> = event
            .paths
            .iter()
            .filter_map(|path| path.strip_prefix(&watch_root).ok())
            .filter(|rel| {
                let first = rel.components().next().and_then(|c| c.as_os_str().to_str());
                if matches!(first, Some(name) if name.starts_with('.') && name != ".groundwork") {
                    return false;
                }
                let ext = rel.extension().and_then(|e| e.to_str());
                ext == Some("md") || ext.is_none()
            })
            .map(|rel| rel.to_string_lossy().replace('\\', "/"))
            .collect();
        if !paths.is_empty() {
            let _ = app.emit("project-tree-changed", TreeChanged { root: root_key.clone(), paths });
        }
    })
    .map_err(|e| format!("failed to create file watcher: {}", e))?;
    watcher
        .watch(&root_path, RecursiveMode::Recursive)
        .map_err(|e| format!("failed to watch project: {}", e))?;

    let mut current = manager.current.lock().map_err(|_| "lock failed".to_string())?;
    *current = Some(ProjectWatch { root: root_path, _watcher: watcher });
    Ok(())
}

#[command]
fn open_project(root: &str) -> Result<ProjectInfo, String> {
    project_info(canonical_root(root)?)
}

fn write_template_files(root: &Path, files: &[(&str, &str)]) -> Result<(), String> {
    for (rel, body) in files {
        let path = root.join(rel);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("failed to create directory: {}", e))?;
        }
        fs::write(&path, body).map_err(|e| format!("failed to write {}: {}", rel, e))?;
    }
    Ok(())
}

#[command]
fn create_project(
    base: &str,
    name: &str,
    agent: &str,
    sdd: &str,
    complexity: &str,
) -> Result<ProjectInfo, String> {
    let base_path = canonical_root(base)?;
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("project name cannot be empty".into());
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed == "." || trimmed == ".." {
        return Err("invalid project name".into());
    }
    let target = base_path.join(trimmed);
    if target.exists() {
        return Err("a folder with this name already exists".into());
    }
    fs::create_dir(&target).map_err(|e| format!("failed to create project folder: {}", e))?;

    let files = templates::files_for(complexity)?;
    write_template_files(&target, &files)?;

    let config = ProjectConfig {
        version: 1,
        name: trimmed.to_string(),
        agent: agent.to_string(),
        sdd: sdd.to_string(),
        complexity: complexity.to_string(),
        language: "pt-BR".to_string(),
        active_mode: "home".to_string(),
    };
    write_config(&target, &config)?;

    project_info(target)
}

#[command]
fn read_markdown(root: &str, rel: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let path = safe_file_path(&root_path, rel)?;
    if path.extension().and_then(|e| e.to_str()) != Some("md") {
        return Err("only markdown files can be read".into());
    }
    fs::read_to_string(path).map_err(|e| format!("failed to read file: {}", e))
}

#[command]
fn save_markdown(root: &str, rel: &str, content: &str) -> Result<(), String> {
    let root_path = canonical_root(root)?;
    let path = safe_file_path(&root_path, rel)?;
    if path.extension().and_then(|e| e.to_str()) != Some("md") {
        return Err("only markdown files can be saved".into());
    }
    fs::write(path, content).map_err(|e| format!("failed to save file: {}", e))
}

#[command]
fn create_tree_item(root: &str, parent: &str, name: &str, kind: &str) -> Result<ProjectInfo, String> {
    let root_path = canonical_root(root)?;
    let parent_path = fs::canonicalize(root_path.join(parent))
        .map_err(|e| format!("failed to open folder: {}", e))?;
    if !parent_path.starts_with(&root_path) {
        return Err("folder outside project root".into());
    }

    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("name cannot be empty".into());
    }
    if trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
        || trimmed == "."
        || trimmed == ".."
        || trimmed.starts_with('.')
    {
        return Err("invalid name".into());
    }

    let final_name = if kind == "file" && !trimmed.to_ascii_lowercase().ends_with(".md") {
        format!("{}.md", trimmed)
    } else {
        trimmed.to_string()
    };
    let target = parent_path.join(&final_name);
    if fs::symlink_metadata(&target).is_ok() {
        return Err("an item with this name already exists".into());
    }

    match kind {
        "dir" => fs::create_dir(&target).map_err(|e| format!("failed to create folder: {}", e))?,
        "file" => {
            fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&target)
                .map_err(|e| format!("failed to create file: {}", e))?;
        }
        _ => return Err("unknown item kind".into()),
    }

    project_info(root_path)
}

#[derive(Debug, Serialize, Clone)]
pub struct GitChange {
    pub status: String,
    pub path: String,
    pub old_path: Option<String>,
    pub staged: bool,
}

#[derive(Debug, Serialize)]
pub struct GitStatus {
    pub branch: String,
    pub staged: Vec<GitChange>,
    pub unstaged: Vec<GitChange>,
}

#[derive(Debug, Serialize)]
pub struct GitRemote {
    pub name: String,
    pub fetch: String,
    pub push: String,
}

#[derive(Debug, Serialize)]
pub struct GitBranches {
    pub current: String,
    pub local: Vec<String>,
    pub remote: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct GitLogEntry {
    pub hash: String,
    pub subject: String,
    pub author: String,
    pub date: String,
    /// Data ISO 8601 do autor; usada para datas relativas no frontend.
    pub timestamp: String,
}

#[derive(Debug, Serialize)]
pub struct GitSyncState {
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub unpushed: Vec<String>,
}

fn run_git(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = std::process::Command::new("git")
        .current_dir(root)
        .args(args)
        .output()
        .map_err(|e| format!("failed to run git: {}", e))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let msg = if !stderr.is_empty() { stderr } else if !stdout.is_empty() { stdout } else { "git command failed".into() };
        return Err(msg);
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

/// Verifica se o repositório já tem um commit (HEAD resolvível).
/// Evita depender de mensagens de erro do git, que variam conforme o idioma do sistema.
fn git_has_head(root: &Path) -> bool {
    std::process::Command::new("git")
        .current_dir(root)
        .args(["rev-parse", "--verify", "--quiet", "HEAD"])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

fn parse_porcelain_path(raw: &str) -> (String, Option<String>) {
    if let Some((old, newp)) = raw.split_once(" -> ") {
        (newp.trim().to_string(), Some(old.trim().to_string()))
    } else {
        (raw.trim().to_string(), None)
    }
}

#[command]
fn git_is_repo(root: &str) -> Result<bool, String> {
    let root_path = canonical_root(root)?;
    let output = std::process::Command::new("git")
        .current_dir(&root_path)
        .args(["rev-parse", "--is-inside-work-tree"])
        .output()
        .map_err(|e| format!("failed to run git: {}", e))?;
    Ok(output.status.success())
}

#[command]
fn git_init(root: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    run_git(&root_path, &["init"]).map(|s| s.trim().to_string())
}

#[command]
fn git_status(root: &str) -> Result<GitStatus, String> {
    let root_path = canonical_root(root)?;
    let raw = run_git(&root_path, &["status", "--porcelain=v1", "--branch"])?;
    let mut branch = String::new();
    let mut staged = Vec::new();
    let mut unstaged = Vec::new();
    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            branch = rest.split("...").next().unwrap_or(rest).trim().to_string();
            continue;
        }
        if line.len() < 4 {
            continue;
        }
        let chars: Vec<char> = line.chars().collect();
        let x = chars.get(0).copied().unwrap_or(' ');
        let y = chars.get(1).copied().unwrap_or(' ');
        let raw_path = line[3..].to_string();
        let (path, old_path) = parse_porcelain_path(&raw_path);

        if x == '?' && y == '?' {
            unstaged.push(GitChange { status: "??".into(), path, old_path, staged: false });
            continue;
        }
        if x != ' ' {
            staged.push(GitChange { status: x.to_string(), path: path.clone(), old_path: old_path.clone(), staged: true });
        }
        if y != ' ' {
            unstaged.push(GitChange { status: y.to_string(), path, old_path, staged: false });
        }
    }
    Ok(GitStatus { branch, staged, unstaged })
}

fn run_git_allow(root: &Path, args: &[&str], allowed_exit: &[i32]) -> Result<String, String> {
    let output = std::process::Command::new("git")
        .current_dir(root)
        .args(args)
        .output()
        .map_err(|e| format!("failed to run git: {}", e))?;
    let code = output.status.code().unwrap_or(-1);
    if output.status.success() || allowed_exit.contains(&code) {
        return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let msg = if !stderr.is_empty() { stderr } else if !stdout.is_empty() { stdout } else { "git command failed".into() };
    Err(msg)
}

#[command]
fn git_diff(root: &str, path: Option<String>, staged: Option<bool>) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let is_staged = staged.unwrap_or(false);
    let has_head = git_has_head(&root_path);

    let rel_path = if let Some(p) = path.as_deref() {
        if p.contains("..") || Path::new(p).is_absolute() {
            return Err("invalid path".into());
        }
        Some(p.to_string())
    } else {
        None
    };

    // Untracked file: show full content as an add-style diff.
    if let Some(ref p) = rel_path {
        if !is_staged {
            let ls = std::process::Command::new("git")
                .current_dir(&root_path)
                .args(["ls-files", "--error-unmatch", "--", p])
                .output()
                .map(|o| o.status.success())
                .unwrap_or(false);
            let full = root_path.join(p);
            if !ls && full.exists() {
                // no-index returns exit 1 when files differ
                let empty = if cfg!(windows) { "NUL" } else { "/dev/null" };
                return run_git_allow(&root_path, &["diff", "--no-index", "--", empty, p], &[1]);
            }
        }
    }

    let mut args: Vec<String> = vec!["diff".into()];
    if is_staged {
        args.push("--cached".into());
    }
    if !has_head && !is_staged {
        // fresh repo, unstaged tracked diff not meaningful; plain diff is ok
    }
    if let Some(p) = rel_path {
        args.push("--".into());
        args.push(p);
    }
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    run_git(&root_path, &arg_refs)
}

#[command]
fn git_add(root: &str, paths: Vec<String>, all: Option<bool>) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    if all.unwrap_or(false) {
        return run_git(&root_path, &["add", "-A"]).map(|s| s.trim().to_string());
    }
    if paths.is_empty() {
        return Err("no paths to add".into());
    }
    for p in &paths {
        if p.contains("..") || Path::new(p).is_absolute() {
            return Err("invalid path".into());
        }
    }
    let mut args: Vec<&str> = vec!["add", "--"];
    for p in &paths { args.push(p.as_str()); }
    run_git(&root_path, &args).map(|s| s.trim().to_string())
}

#[command]
fn git_unstage(root: &str, paths: Vec<String>) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    if paths.is_empty() {
        return Err("no paths to unstage".into());
    }
    for p in &paths {
        if p.contains("..") || Path::new(p).is_absolute() {
            return Err("invalid path".into());
        }
    }
    if !git_has_head(&root_path) {
        // Sem commits, `restore --staged` e `reset HEAD` não conseguem resolver HEAD.
        // O índice só contém arquivos novos, então removê-los dele equivale a desestagiar.
        let mut args: Vec<&str> = vec!["rm", "--cached", "--"];
        for p in &paths { args.push(p.as_str()); }
        return run_git(&root_path, &args).map(|s| s.trim().to_string());
    }

    // Prefer restore --staged; fallback for older git
    let mut args: Vec<&str> = vec!["restore", "--staged", "--"];
    for p in &paths { args.push(p.as_str()); }
    match run_git(&root_path, &args) {
        Ok(s) => Ok(s.trim().to_string()),
        Err(_) => {
            let mut args2: Vec<&str> = vec!["reset", "HEAD", "--"];
            for p in &paths { args2.push(p.as_str()); }
            run_git(&root_path, &args2).map(|s| s.trim().to_string())
        }
    }
}

#[command]
fn git_commit(root: &str, message: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    if message.trim().is_empty() {
        return Err("commit message cannot be empty".into());
    }
    run_git(&root_path, &["commit", "-m", message]).map(|s| s.trim().to_string())
}

#[command]
fn git_remotes(root: &str) -> Result<Vec<GitRemote>, String> {
    let root_path = canonical_root(root)?;
    let raw = run_git(&root_path, &["remote", "-v"])?;
    let mut map: HashMap<String, GitRemote> = HashMap::new();
    let mut order: Vec<String> = Vec::new();
    for line in raw.lines() {
        // name\turl (fetch|push)
        let Some((name, rest)) = line.split_once('\t') else { continue; };
        let name = name.trim().to_string();
        let (url, kind) = if let Some(u) = rest.strip_suffix(" (fetch)") {
            (u.trim().to_string(), "fetch")
        } else if let Some(u) = rest.strip_suffix(" (push)") {
            (u.trim().to_string(), "push")
        } else {
            (rest.trim().to_string(), "")
        };
        if !map.contains_key(&name) {
            order.push(name.clone());
            map.insert(name.clone(), GitRemote { name: name.clone(), fetch: String::new(), push: String::new() });
        }
        if let Some(entry) = map.get_mut(&name) {
            if kind == "fetch" || entry.fetch.is_empty() { if kind == "fetch" || kind == "" { entry.fetch = url.clone(); } }
            if kind == "push" || entry.push.is_empty() { if kind == "push" || kind == "" { entry.push = url.clone(); } }
        }
    }
    Ok(order.into_iter().filter_map(|n| map.remove(&n)).collect())
}

#[command]
fn git_remote_add(root: &str, name: &str, url: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let name = name.trim();
    let url = url.trim();
    if name.is_empty() || url.is_empty() {
        return Err("remote name and url are required".into());
    }
    run_git(&root_path, &["remote", "add", name, url]).map(|s| s.trim().to_string())
}

#[command]
fn git_remote_remove(root: &str, name: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let name = name.trim();
    if name.is_empty() { return Err("remote name is required".into()); }
    run_git(&root_path, &["remote", "remove", name]).map(|s| s.trim().to_string())
}

#[command]
fn git_fetch(root: &str, remote: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let remote = remote.trim();
    if remote.is_empty() { return Err("remote is required".into()); }
    run_git(&root_path, &["fetch", remote]).map(|s| s.trim().to_string())
}

#[command]
fn git_pull(root: &str, remote: &str, branch: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let remote = remote.trim();
    let branch = branch.trim();
    if remote.is_empty() { return Err("remote is required".into()); }
    if branch.is_empty() {
        return run_git(&root_path, &["pull", remote]).map(|s| s.trim().to_string());
    }
    run_git(&root_path, &["pull", remote, branch]).map(|s| s.trim().to_string())
}

#[command]
fn git_push(root: &str, remote: &str, branch: &str, set_upstream: Option<bool>) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let remote = remote.trim();
    let branch = branch.trim();
    if remote.is_empty() { return Err("remote is required".into()); }
    let mut args: Vec<&str> = vec!["push"];
    if set_upstream.unwrap_or(false) { args.push("-u"); }
    args.push(remote);
    if !branch.is_empty() { args.push(branch); }
    run_git(&root_path, &args).map(|s| s.trim().to_string())
}

#[command]
fn git_branches(root: &str) -> Result<GitBranches, String> {
    let root_path = canonical_root(root)?;
    let raw = run_git(&root_path, &["branch", "--list", "-a", "--format=%(refname:short)%00%(HEAD)"])?;
    let mut current = String::new();
    let mut local: Vec<String> = Vec::new();
    let mut remote: Vec<String> = Vec::new();
    for line in raw.lines() {
        if line.trim().is_empty() { continue; }
        let mut parts = line.splitn(2, '\0');
        let name = parts.next().unwrap_or("").trim().to_string();
        let head = parts.next().unwrap_or("").trim();
        if name.is_empty() || name.ends_with("/HEAD") { continue; }
        if head == "*" { current = name.clone(); }
        if name.starts_with("remotes/") {
            let short = name.trim_start_matches("remotes/").to_string();
            if !remote.contains(&short) { remote.push(short); }
        } else if !local.contains(&name) {
            local.push(name.clone());
        }
    }
    if current.is_empty() {
        // fallback
        let head = run_git(&root_path, &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap_or_default();
        current = head.trim().to_string();
    }
    Ok(GitBranches { current, local, remote })
}

#[command]
fn git_checkout(root: &str, name: &str, create: Option<bool>) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    let name = name.trim();
    if name.is_empty() { return Err("branch name is required".into()); }
    if create.unwrap_or(false) {
        run_git(&root_path, &["checkout", "-b", name]).map(|s| s.trim().to_string())
    } else {
        run_git(&root_path, &["checkout", name]).map(|s| s.trim().to_string())
    }
}

#[command]
fn git_log(root: &str, limit: Option<u32>) -> Result<Vec<GitLogEntry>, String> {
    let root_path = canonical_root(root)?;
    // Repositório iniciado mas sem commits: não há histórico e `git log` falharia
    // com uma mensagem localizada (ex.: "seu branch atual 'main' ainda não tem nenhum commit").
    if !git_has_head(&root_path) {
        return Ok(Vec::new());
    }
    let lim = limit.unwrap_or(10).max(1).min(100);
    let lim_s = lim.to_string();
    // Use a delimiter unlikely to appear
    let fmt = "%H%x1f%s%x1f%an%x1f%ad%x1f%aI";
    let raw = run_git(&root_path, &["log", "-n", &lim_s, &format!("--pretty=format:{}", fmt), "--date=short"]);
    let raw = match raw {
        Ok(s) => s,
        Err(e) => {
            // no commits yet
            if e.to_lowercase().contains("does not have any commits") || e.to_lowercase().contains("unknown revision") || e.to_lowercase().contains("ambiguous argument 'head'") {
                return Ok(Vec::new());
            }
            return Err(e);
        }
    };
    let mut out = Vec::new();
    for line in raw.lines() {
        if line.trim().is_empty() { continue; }
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() < 4 { continue; }
        out.push(GitLogEntry {
            hash: parts[0].to_string(),
            subject: parts[1].to_string(),
            author: parts[2].to_string(),
            date: parts[3].to_string(),
            timestamp: parts.get(4).copied().unwrap_or_default().to_string(),
        });
    }
    Ok(out)
}

fn git_count_range(root: &Path, range: &str) -> Result<u32, String> {
    let raw = run_git(root, &["rev-list", "--count", range])?;
    raw.trim()
        .parse::<u32>()
        .map_err(|e| format!("failed to parse git count: {}", e))
}

/// Estado de sincronização com o upstream da branch atual.
/// Sem HEAD ou sem upstream, retorna valores zerados em vez de erro.
#[command]
fn git_sync_state(root: &str) -> Result<GitSyncState, String> {
    let root_path = canonical_root(root)?;
    let empty = || GitSyncState {
        upstream: None,
        ahead: 0,
        behind: 0,
        unpushed: Vec::new(),
    };
    if !git_has_head(&root_path) {
        return Ok(empty());
    }
    let upstream = std::process::Command::new("git")
        .current_dir(&root_path)
        .args(["rev-parse", "--abbrev-ref", "--quiet", "@{upstream}"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty());
    let Some(up) = upstream.as_deref() else {
        return Ok(empty());
    };
    let ahead_range = format!("{}..HEAD", up);
    let behind_range = format!("HEAD..{}", up);
    let ahead = git_count_range(&root_path, &ahead_range)?;
    let behind = git_count_range(&root_path, &behind_range)?;
    let raw = run_git(&root_path, &["rev-list", &ahead_range])?;
    let unpushed = raw.lines().map(str::to_string).collect();
    Ok(GitSyncState { upstream, ahead, behind, unpushed })
}

/// Descarta alterações do working tree para caminhos específicos.
/// Arquivos versionados usam `restore --worktree`; untracked usam `clean -f`.
#[command]
fn git_discard(root: &str, paths: Vec<String>) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    if paths.is_empty() {
        return Err("no paths to discard".into());
    }
    let mut tracked: Vec<&str> = Vec::new();
    let mut untracked: Vec<&str> = Vec::new();
    for p in &paths {
        if p.contains("..") || Path::new(p).is_absolute() {
            return Err("invalid path".into());
        }
        let is_tracked = std::process::Command::new("git")
            .current_dir(&root_path)
            .args(["ls-files", "--error-unmatch", "--", p])
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if is_tracked {
            tracked.push(p.as_str());
        } else {
            untracked.push(p.as_str());
        }
    }
    let mut messages: Vec<String> = Vec::new();
    if !tracked.is_empty() {
        let mut args: Vec<&str> = vec!["restore", "--worktree", "--"];
        args.extend(tracked.iter().copied());
        match run_git(&root_path, &args) {
            Ok(s) => {
                if !s.trim().is_empty() {
                    messages.push(s.trim().to_string());
                }
            }
            Err(_) => {
                // Fallback para versões antigas do git.
                let mut fallback: Vec<&str> = vec!["checkout", "--"];
                fallback.extend(tracked.iter().copied());
                let s = run_git(&root_path, &fallback)?;
                if !s.trim().is_empty() {
                    messages.push(s.trim().to_string());
                }
            }
        }
    }
    if !untracked.is_empty() {
        let mut args: Vec<&str> = vec!["clean", "-f", "--"];
        args.extend(untracked.iter().copied());
        let s = run_git(&root_path, &args)?;
        if !s.trim().is_empty() {
            messages.push(s.trim().to_string());
        }
    }
    Ok(messages.join("\n"))
}

#[command]
fn read_project_config(root: &str) -> Result<Option<ProjectConfig>, String> {
    let root_path = canonical_root(root)?;
    Ok(read_config(&root_path))
}

#[command]
fn save_project_config(root: &str, config: ProjectConfig) -> Result<(), String> {
    let root_path = canonical_root(root)?;
    write_config(&root_path, &config)
}

struct PtySession {
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    _child: Mutex<Box<dyn Child + Send + Sync>>,
}

pub struct PtyManager {
    sessions: Mutex<HashMap<String, Arc<PtySession>>>,
}

#[derive(Clone, Serialize)]
struct PtyOutput {
    #[serde(rename = "sessionId")]
    session_id: String,
    data: String,
}

fn default_shell() -> String {
    #[cfg(windows)]
    {
        std::env::var("COMSPEC").unwrap_or_else(|_| "cmd.exe".to_string())
    }
    #[cfg(not(windows))]
    {
        std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string())
    }
}

fn agent_command(provider: &str) -> Option<&'static str> {
    match provider {
        "claude" => Some("claude"),
        "codex" => Some("codex"),
        "opencode" => Some("opencode"),
        _ => None,
    }
}

#[command]
#[allow(clippy::too_many_arguments)]
fn pty_spawn(
    app: tauri::AppHandle,
    manager: State<'_, PtyManager>,
    root: Option<String>,
    command: Option<String>,
    cols: u16,
    rows: u16,
    label: String,
) -> Result<String, String> {
    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| format!("failed to create pty: {}", e))?;

    let program = command.clone().unwrap_or_else(default_shell);
    let mut builder = CommandBuilder::new(&program);
    if let Some(dir) = root.as_deref() {
        if !dir.is_empty() {
            builder.cwd(dir);
        }
    }
    let child = pair
        .slave
        .spawn_command(builder)
        .map_err(|e| format!("command not found or failed to start: `{}` ({})", program, e))?;
    drop(pair.slave);

    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("failed to clone pty reader: {}", e))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("failed to open pty writer: {}", e))?;

    let id = format!("{}-{}", label, uuid_like());
    let session = Arc::new(PtySession {
        master: Mutex::new(pair.master),
        writer: Mutex::new(writer),
        _child: Mutex::new(child),
    });
    manager.sessions.lock().map_err(|_| "lock failed".to_string())?.insert(id.clone(), session);

    let event_id = id.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    let data = String::from_utf8_lossy(&buf[..n]).into_owned();
                    let _ = app.emit("pty-output", PtyOutput { session_id: event_id.clone(), data });
                }
                Err(_) => break,
            }
        }
    });

    Ok(id)
}

fn uuid_like() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    format!("{:x}", nanos)
}

#[command]
fn pty_write(manager: State<'_, PtyManager>, id: String, data: String) -> Result<(), String> {
    let sessions = manager.sessions.lock().map_err(|_| "lock failed".to_string())?;
    let session = sessions.get(&id).ok_or("session not found")?;
    let mut writer = session.writer.lock().map_err(|_| "lock failed".to_string())?;
    writer.write_all(data.as_bytes()).map_err(|e| format!("failed to write to pty: {}", e))?;
    writer.flush().map_err(|e| format!("failed to flush pty: {}", e))
}

#[command]
fn pty_resize(manager: State<'_, PtyManager>, id: String, cols: u16, rows: u16) -> Result<(), String> {
    let sessions = manager.sessions.lock().map_err(|_| "lock failed".to_string())?;
    let session = sessions.get(&id).ok_or("session not found")?;
    let master = session.master.lock().map_err(|_| "lock failed".to_string())?;
    master.resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }).map_err(|e| format!("failed to resize pty: {}", e))
}

#[command]
fn pty_kill(manager: State<'_, PtyManager>, id: String) -> Result<(), String> {
    let mut sessions = manager.sessions.lock().map_err(|_| "lock failed".to_string())?;
    if let Some(session) = sessions.remove(&id) {
        if let Ok(mut child) = session._child.lock() {
            let _ = child.kill();
        }
    }
    Ok(())
}

#[command]
fn agent_cli(provider: &str) -> Result<String, String> {
    agent_command(provider)
        .map(|c| c.to_string())
        .ok_or_else(|| format!("unknown provider: {}", provider))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(PtyManager { sessions: Mutex::new(HashMap::new()) })
        .manage(ProjectWatchManager::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            open_project,
            create_project,
            project_tree,
            watch_project,
            read_markdown,
            save_markdown,
            create_tree_item,
            read_project_config,
            save_project_config,
            git_is_repo,
            git_init,
            git_status,
            git_diff,
            git_add,
            git_unstage,
            git_commit,
            git_remotes,
            git_remote_add,
            git_remote_remove,
            git_fetch,
            git_pull,
            git_push,
            git_branches,
            git_checkout,
            git_log,
            git_sync_state,
            git_discard,
            pty_spawn,
            pty_write,
            pty_resize,
            pty_kill,
            agent_cli
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
