# M2M Studio — Windows Desktop App (Tauri v2)

This directory contains native Windows Desktop packaging (`tauri.conf.json`, `Cargo.toml`, and `.m2mst` file associations) for **M2M Studio**.

## Requirements on Windows 10 / 11
1. Install **Rust** (`https://rustup.rs/`) and **Visual Studio C++ Build Tools** (Desktop development with C++).
2. Install Tauri CLI:
   ```bash
   cargo install tauri-cli --version "^2"
   ```
3. Build the Windows `.msi` and `.exe` (NSIS) installers from `desktop-tauri/`:
   ```bash
   cargo tauri build
   ```
4. Built installers appear in:
   - `desktop-tauri/src-tauri/target/release/bundle/nsis/M2M Studio_1.0.0_x64-setup.exe`
   - `desktop-tauri/src-tauri/target/release/bundle/msi/M2M Studio_1.0.0_x64_en-US.msi`

## Shared Project Format (`.m2mst`)
Export any project from **M2M Studio → My Projects → Export .m2mst** and open it across **Web**, **Windows Desktop**, and **Android**.
