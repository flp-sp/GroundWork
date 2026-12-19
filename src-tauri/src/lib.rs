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
            !name.starts_with('.')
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
                if rel.components().next().map(|c| c.as_os_str() == ".groundwork").unwrap_or(false) {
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

    let files = templates::files_for(complexity);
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

#[derive(Debug, Serialize)]
pub struct GitChange {
    pub status: String,
    pub path: String,
}

#[derive(Debug, Serialize)]
pub struct GitStatus {
    pub branch: String,
    pub changes: Vec<GitChange>,
}

fn run_git(root: &Path, args: &[&str]) -> Result<String, String> {
    let output = std::process::Command::new("git")
        .current_dir(root)
        .args(args)
        .output()
        .map_err(|e| format!("failed to run git: {}", e))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() { "git command failed".into() } else { stderr });
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

#[command]
fn git_status(root: &str) -> Result<GitStatus, String> {
    let root_path = canonical_root(root)?;
    let raw = run_git(&root_path, &["status", "--porcelain=v1", "--branch"])?;
    let mut branch = String::new();
    let mut changes = Vec::new();
    for line in raw.lines() {
        if let Some(rest) = line.strip_prefix("## ") {
            branch = rest.split("...").next().unwrap_or(rest).trim().to_string();
            continue;
        }
        if line.len() < 4 {
            continue;
        }
        let status = line[..2].trim().to_string();
        let path = line[3..].split(" -> ").last().unwrap_or(&line[3..]).trim().to_string();
        changes.push(GitChange { status, path });
    }
    Ok(GitStatus { branch, changes })
}

#[command]
fn git_diff(root: &str, path: Option<String>) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    match path {
        Some(p) => {
            let rel = safe_file_path(&root_path, &p)?;
            let rel_str = rel.strip_prefix(&root_path).map_err(|_| "invalid path".to_string())?;
            let arg = rel_str.to_string_lossy().into_owned();
            run_git(&root_path, &["diff", "HEAD", "--", &arg])
        }
        None => run_git(&root_path, &["diff", "HEAD"]),
    }
}

#[command]
fn git_commit(root: &str, message: &str) -> Result<String, String> {
    let root_path = canonical_root(root)?;
    if message.trim().is_empty() {
        return Err("commit message cannot be empty".into());
    }
    run_git(&root_path, &["commit", "-am", message])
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
        .invoke_handler(tauri::generate_handler![greet, open_project, create_project, project_tree, watch_project, read_markdown, save_markdown, create_tree_item, read_project_config, save_project_config, git_status, git_diff, git_commit, pty_spawn, pty_write, pty_resize, pty_kill, agent_cli])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
