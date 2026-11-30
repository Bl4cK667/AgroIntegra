//! Interface embutida (instalador Windows).
//!
//! O instalador leva `runtime/` (montado por `scripts/prepare-runtime.mjs`): um `node.exe` e o
//! servidor Next.js "standalone" da interface. Ao abrir, o app sobe esse servidor só em
//! `127.0.0.1` e a janela abre nele; a API (com os segredos) fica na nuvem. Sem `runtime/`
//! (macOS, `tauri dev`), nada muda: vale o endereço de `connection.rs`.

use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::Url;

/// Porta fixa: a API precisa da origem exata no `WEB_ORIGIN` (CORS).
pub const PORT: u16 = 47800;

pub fn url() -> Url {
    Url::parse(&format!("http://127.0.0.1:{PORT}/")).expect("endereço fixo válido")
}

/// Servidor da interface em execução; encerrado ao sair do app.
pub struct Embedded {
    child: Mutex<Option<Child>>,
}

impl Embedded {
    /// `Some` quando o instalador trouxe a interface embutida.
    pub fn detect(resource_dir: Option<PathBuf>) -> Option<Paths> {
        resource_dir
            .map(|dir| dir.join("runtime"))
            .into_iter()
            .chain(dev_runtime())
            .find_map(|runtime| Paths::at(&runtime))
    }

    /// O `node.exe` herda o Job Object do app (`job.rs`): morre junto se o app terminar.
    pub fn start(paths: &Paths) -> Self {
        clear_route_cache(&paths.app_dir);
        let child = spawn(&paths.node, &paths.app_dir)
            .map_err(|err| eprintln!("[agrointegra-desktop] não foi possível iniciar a interface: {err}"))
            .ok();
        Self {
            child: Mutex::new(child),
        }
    }

    pub fn stop(&self) {
        if let Some(mut child) = self.child.lock().unwrap().take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

pub struct Paths {
    node: PathBuf,
    app_dir: PathBuf,
}

impl Paths {
    fn at(runtime: &Path) -> Option<Self> {
        let node = runtime.join("node").join(if cfg!(windows) { "node.exe" } else { "node" });
        let app_dir = runtime.join("web").join("apps").join("web");
        (node.is_file() && app_dir.join("server.js").is_file()).then_some(Self { node, app_dir })
    }
}

/// Executável aberto direto de `src-tauri/target/{release,debug}/` (sem instalar): usa o
/// `apps/desktop/runtime/` do projeto. Só nesse caminho exato, para um app instalado nunca
/// carregar código de fora da própria pasta.
fn dev_runtime() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let profile = exe.parent()?;
    let target = profile.parent()?;
    let is_build_dir = matches!(profile.file_name()?.to_str()?, "release" | "debug")
        && target.file_name()? == "target"
        && target.parent()?.file_name()? == "src-tauri";
    is_build_dir.then(|| target.parent()?.parent().map(|desktop| desktop.join("runtime")))?
}

/// O Next grava, enquanto roda, as páginas que gera em `.next/server/route-cache/` (dentro da
/// pasta instalada) e depois serve dali mesmo que o build tenha mudado: após uma atualização do
/// app, a interface antiga continuaria aparecendo. Começa sempre sem esse cache.
fn clear_route_cache(app_dir: &Path) {
    let cache = app_dir.join(".next").join("server").join("route-cache");
    match std::fs::remove_dir_all(&cache) {
        Ok(()) => {}
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
        Err(err) => eprintln!("[agrointegra-desktop] não foi possível limpar {}: {err}", cache.display()),
    }
}

fn spawn(node: &Path, app_dir: &Path) -> std::io::Result<Child> {
    let mut cmd = Command::new(node);
    cmd.arg("server.js")
        .current_dir(app_dir)
        .env("PORT", PORT.to_string())
        .env("HOSTNAME", "127.0.0.1")
        .env("NODE_ENV", "production")
        .env("NEXT_TELEMETRY_DISABLED", "1");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.spawn()
}
