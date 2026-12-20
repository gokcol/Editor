const COMMANDS: &[&str] = &[
    "updates_info",
    "updates_check",
    "updates_open",
    "app_support_info",
    "app_support_open",
    "codex_ai_status",
    "codex_ai_login",
    "codex_ai_ask",
    "codex_ai_cancel",
    "recovery_load",
    "recovery_save",
    "recovery_finish_close",
    "open_file",
    "open_recent",
    "open_markdown_link",
    "sync_recent_menu",
    "open_folder",
    "browse_folder",
    "refresh_folder",
    "reveal_file_folder",
    "take_pending_open_files",
    "file_fingerprint",
    "create_browser_entry",
    "rename_browser_entry",
    "move_browser_entry_to_trash",
    "export_document",
    "print_window",
    "save_as",
    "write_file",
];

fn main() {
    println!("cargo:rerun-if-changed=src/pdf_export_bridge.m");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .file("src/pdf_export_bridge.m")
            .flag("-fobjc-arc")
            .compile("seventxt_pdf_export");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=WebKit");
    }
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to build 7TXT's Tauri command manifest");
}
