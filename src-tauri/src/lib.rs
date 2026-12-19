use std::fs;
use std::path::{Path, PathBuf};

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

#[derive(Debug, serde::Serialize)]
pub struct ProjectInfo {
    pub root: String,
    pub name: String,
    pub files: Vec<MarkdownFile>,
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
fn create_project(base: &str, name: &str, complexity: &str) -> Result<ProjectInfo, String> {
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

    let mut markdown = Vec::new();
    walk_markdown(&target, &target, &mut markdown)?;

    Ok(ProjectInfo {
        root: target.to_string_lossy().into_owned(),
        name: trimmed.to_string(),
        files: markdown,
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet, open_project, create_project, read_markdown])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
