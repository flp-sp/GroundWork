use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::command;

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
}

#[derive(Debug, serde::Serialize)]
pub struct ProjectInfo {
    pub root: String,
    pub name: String,
    pub files: Vec<MarkdownFile>,
    pub config: Option<ProjectConfig>,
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

fn walk_markdown(root: &Path, dir: &Path, out: &mut Vec<MarkdownFile>) -> Result<(), String> {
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
            walk_markdown(root, &path, out)?;
        } else if path.extension().and_then(|e| e.to_str()) == Some("md") {
            let rel = path
                .strip_prefix(root)
                .map_err(|_| "failed to resolve relative path".to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            let name = path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned();
            out.push(MarkdownFile { path: rel, name });
        }
    }
    Ok(())
}

#[command]
fn open_project(root: &str) -> Result<ProjectInfo, String> {
    let root_path = canonical_root(root)?;
    let name = root_path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();

    let mut files = Vec::new();
    walk_markdown(&root_path, &root_path, &mut files)?;

    Ok(ProjectInfo {
        root: root_path.to_string_lossy().into_owned(),
        name,
        files,
        config: read_config(&root_path),
    })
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
    };
    write_config(&target, &config)?;

    let mut markdown = Vec::new();
    walk_markdown(&target, &target, &mut markdown)?;

    Ok(ProjectInfo {
        root: target.to_string_lossy().into_owned(),
        name: trimmed.to_string(),
        files: markdown,
        config: Some(config),
    })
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet, open_project, create_project, read_markdown, read_project_config, save_project_config, git_status, git_diff, git_commit])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
