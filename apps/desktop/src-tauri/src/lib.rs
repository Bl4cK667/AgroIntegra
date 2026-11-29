//! Casca desktop do AgroIntegra.
//!
//! A janela carrega o painel Next.js servido localmente (padrão `http://localhost:3000`), sem
//! empacotar o front: o painel tem rotas dinâmicas (`/propriedades/[id]/...`) e a API só aceita a
//! origem do painel (`WEB_ORIGIN`). Assim a origem continua a mesma do navegador e o CORS não muda.
//!
//! - `tauri dev`: abre direto o servidor de desenvolvimento (`devUrl`).
//! - App empacotado: abre a página de espera (`loader/`), que entra no painel quando ele responde.
//!
//! A janela não expõe comandos nativos ao painel (sem IPC liberado para a origem remota).

use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const DEFAULT_WEB_URL: &str = "http://localhost:3000";

/// Endereço do painel. `AGROINTEGRA_WEB_URL` permite outra porta/host local; precisa bater com o
/// `WEB_ORIGIN` da API, senão o login falha por CORS.
fn web_url() -> Url {
    std::env::var("AGROINTEGRA_WEB_URL")
        .ok()
        .and_then(|raw| Url::parse(raw.trim()).ok())
        .filter(|url| matches!(url.scheme(), "http" | "https") && url.host().is_some())
        .unwrap_or_else(|| Url::parse(DEFAULT_WEB_URL).expect("URL padrão válida"))
}

/// Navegações que ficam na janela: o próprio painel, a página de espera e downloads (blob/data).
fn stays_in_window(url: &Url, panel: &Url) -> bool {
    match url.scheme() {
        "blob" | "data" | "about" | "tauri" => true,
        "http" | "https" => {
            url.origin() == panel.origin()
                // Página de espera no Windows/Linux (o macOS usa tauri://localhost).
                || url.host_str() == Some("tauri.localhost")
        }
        _ => false,
    }
}

fn open_outside<R: tauri::Runtime>(app: &tauri::AppHandle<R>, url: &Url) {
    // Só abre http(s)/mailto no sistema; outros esquemas são ignorados.
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        if let Err(err) = app.opener().open_url(url.as_str(), None::<&str>) {
            eprintln!("[agrointegra-desktop] não foi possível abrir {url}: {err}");
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let panel = web_url();
            let start = if tauri::is_dev() {
                WebviewUrl::External(panel.clone())
            } else {
                WebviewUrl::App("index.html".into())
            };

            let nav_app = app.handle().clone();
            let nav_panel = panel.clone();
            let popup_app = app.handle().clone();
            // A página de espera lê o endereço daqui (JSON escapa a string com segurança).
            let boot = format!(
                "window.__AGROINTEGRA_WEB_URL__ = {};",
                serde_json_string(panel.as_str())
            );

            WebviewWindowBuilder::new(app, "main", start)
                .title("AgroIntegra")
                .inner_size(1280.0, 820.0)
                .min_inner_size(960.0, 640.0)
                .center()
                .initialization_script(&boot)
                .on_navigation(move |url| {
                    if stays_in_window(url, &nav_panel) {
                        true
                    } else {
                        open_outside(&nav_app, url);
                        false
                    }
                })
                // Links target="_blank" (ex.: ponto no mapa externo) abrem no navegador do sistema.
                // Não cria janelas extras: o painel não depende de pop-ups.
                .on_new_window(move |url, _features| {
                    open_outside(&popup_app, &url);
                    NewWindowResponse::Deny
                })
                // Exportações (KML/KMZ/SHP, relatórios) vão para a pasta Downloads, sem sobrescrever.
                .on_download(|_webview, event| {
                    match event {
                        DownloadEvent::Requested { url, destination } => {
                            eprintln!(
                                "[agrointegra-desktop] download {} -> {}",
                                url.scheme(),
                                destination.display()
                            );
                        }
                        DownloadEvent::Finished { success, .. } => {
                            if !success {
                                eprintln!("[agrointegra-desktop] download falhou");
                            }
                        }
                        _ => {}
                    }
                    true
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o AgroIntegra desktop");
}

/// Literal de string JavaScript seguro (equivalente a JSON.stringify para a URL).
fn serde_json_string(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '<' => out.push_str("\\u003c"),
            c if (c as u32) < 0x20 || c == '\u{2028}' || c == '\u{2029}' => {
                out.push_str(&format!("\\u{:04x}", c as u32))
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn panel() -> Url {
        Url::parse(DEFAULT_WEB_URL).unwrap()
    }

    #[test]
    fn mantem_painel_e_downloads_na_janela() {
        let p = panel();
        for u in [
            "http://localhost:3000/painel",
            "http://localhost:3000/propriedades/abc/mapa?x=1",
            "blob:http://localhost:3000/5a1c",
            "tauri://localhost/index.html",
            "http://tauri.localhost/index.html",
        ] {
            assert!(stays_in_window(&Url::parse(u).unwrap(), &p), "{u}");
        }
    }

    #[test]
    fn manda_o_resto_para_fora() {
        let p = panel();
        for u in [
            "http://localhost:3001/docs",
            "https://www.google.com/maps?q=-6,-49",
            "http://127.0.0.1:3000/painel",
            "file:///etc/passwd",
        ] {
            assert!(!stays_in_window(&Url::parse(u).unwrap(), &p), "{u}");
        }
    }

    #[test]
    fn escapa_string_js() {
        assert_eq!(
            serde_json_string("http://a/\"</script>"),
            "\"http://a/\\\"\\u003c/script>\""
        );
    }
}
