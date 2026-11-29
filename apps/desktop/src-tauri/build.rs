fn main() {
    // Gera as permissões allow-<comando> dos comandos do app; só a página local recebe essas
    // permissões (capabilities/default.json). O painel remoto não chama comandos do app.
    println!("cargo:rerun-if-env-changed=AGROINTEGRA_DEFAULT_WEB_URL");
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "connection_get",
            "connection_save",
            "connection_reset",
        ]),
    ))
    .expect("falha no tauri-build");
}
