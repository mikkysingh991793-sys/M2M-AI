fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running M2M Studio desktop application");
}
