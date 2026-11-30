//! Casca desktop do AgroIntegra.
//!
//! A janela abre o painel Next.js hospedado (endereço em `connection.rs`), sem empacotar o front:
//! o painel tem rotas dinâmicas e a API só aceita a origem do painel (`WEB_ORIGIN`). A página local
//! `loader/` aparece antes: pede o endereço na primeira abertura, espera o painel responder e
//! explica o que fazer quando ele não responde.
//!
//! macOS: barra de título integrada (`TitleBarStyle::Overlay`) com os botões nativos de fechar,
//! minimizar e zoom. O painel reserva o espaço deles e marca a área de arrastar
//! (`data-tauri-drag-region`) quando roda aqui (`<html data-desktop="macos">`).

mod connection;
mod embedded;
#[cfg(windows)]
mod job;

use connection::{Connection, Source};
use serde::Serialize;
use std::sync::OnceLock;
use tauri::ipc::CapabilityBuilder;
use tauri::menu::{
    AboutMetadataBuilder, Menu, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder,
};
use tauri::webview::{DownloadEvent, NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, Runtime, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

const MAIN: &str = "main";
#[cfg_attr(windows, allow(dead_code))] // Windows não tem barra de menus.
const MENU_CONNECTION: &str = "connection";
#[cfg_attr(windows, allow(dead_code))] // Windows não tem barra de menus.
const MENU_RELOAD: &str = "reload";

/// Altura da faixa superior do painel (`--header-top-h`). Os botões nativos ficam centrados nela.
#[cfg(target_os = "macos")]
const TITLEBAR_HEIGHT: f64 = 56.0;
/// Botões nativos: 14 px de altura no macOS 11+; recuo esquerdo padrão de 20 px.
#[cfg(target_os = "macos")]
const TRAFFIC_LIGHTS: (f64, f64) = (20.0, (TITLEBAR_HEIGHT - 14.0) / 2.0);

/// Endereço da página local (`tauri://localhost/index.html` no macOS).
static LOADER_URL: OnceLock<Url> = OnceLock::new();

/// Navegações que ficam na janela: o painel configurado, a página local e downloads (blob/data).
///
/// A página local é reconhecida pela origem exata em que a janela abriu (`tauri://localhost` no
/// macOS, `http://tauri.localhost` no Windows, `http://localhost:<porta>` no `tauri dev`), e não
/// por qualquer `localhost`.
fn stays_in_window(url: &Url, panel: Option<&Url>, loader: Option<&Url>) -> bool {
    // Compara esquema + host + porta: `tauri://` tem origem "opaca" no padrão URL, e duas origens
    // opacas nunca são iguais entre si.
    let same_origin = |other: Option<&Url>| {
        other.is_some_and(|o| {
            url.scheme() == o.scheme()
                && url.host_str().is_some()
                && url.host_str() == o.host_str()
                && url.port_or_known_default() == o.port_or_known_default()
        })
    };
    match url.scheme() {
        "blob" | "data" | "about" => true,
        _ => same_origin(panel) || same_origin(loader),
    }
}

fn open_outside<R: Runtime>(app: &AppHandle<R>, url: &Url) {
    // Só abre http(s)/mailto no sistema; outros esquemas são ignorados.
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        if let Err(err) = app.opener().open_url(url.as_str(), None::<&str>) {
            eprintln!("[agrointegra-desktop] não foi possível abrir {url}: {err}");
        }
    }
}

/// O painel remoto só ganha o necessário para a barra de título: arrastar e zoom pelo duplo clique.
/// Os comandos do app (`connection_*`) ficam só na página local (capabilities/default.json).
fn allow_panel_titlebar<R: Runtime>(app: &AppHandle<R>, panel: &Url) {
    let origin = panel.origin().ascii_serialization();
    let capability = CapabilityBuilder::new(format!("panel-titlebar-{}", sanitize_id(&origin)))
        .remote(format!("{origin}/*"))
        .local(false)
        .window(MAIN)
        .permission("core:window:allow-start-dragging")
        .permission("core:window:allow-internal-toggle-maximize");
    // Windows: janela sem moldura nativa; o painel desenha minimizar/maximizar/fechar.
    #[cfg(windows)]
    let capability = capability
        .permission("core:window:allow-minimize")
        .permission("core:window:allow-toggle-maximize")
        .permission("core:window:allow-close");
    if let Err(err) = app.add_capability(capability) {
        eprintln!("[agrointegra-desktop] permissão da barra de título não aplicada: {err}");
    }
}

fn sanitize_id(value: &str) -> String {
    value
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ConnectionInfo {
    url: Option<String>,
    source: Option<Source>,
    /// `http://localhost`: o painel roda neste computador (mostra os comandos de desenvolvimento).
    local: bool,
    /// Fixado pela variável de ambiente: a tela não permite editar.
    locked: bool,
    build_default: Option<String>,
    /// Windows: o app só usa a interface embutida; não existe tela para digitar endereço.
    configurable: bool,
}

fn info(conn: &Connection) -> ConnectionInfo {
    let current = conn.current();
    ConnectionInfo {
        // Embutido também é localhost, mas não é o `npm run dev`: mostra a ajuda normal.
        local: current
            .as_ref()
            .filter(|(_, source)| *source != Source::Embedded)
            .and_then(|(url, _)| url.host_str())
            .is_some_and(connection::is_loopback),
        locked: matches!(current, Some((_, Source::Env | Source::Embedded))),
        source: current.as_ref().map(|(_, source)| *source),
        url: current.map(|(url, _)| url.to_string()),
        build_default: connection::BUILD_DEFAULT
            .and_then(|raw| connection::parse_panel_url(raw).ok())
            .map(|url| url.to_string()),
        configurable: !cfg!(windows),
    }
}

#[tauri::command]
fn connection_get(conn: State<'_, Connection>) -> ConnectionInfo {
    info(&conn)
}

#[tauri::command]
fn connection_save<R: Runtime>(
    app: AppHandle<R>,
    conn: State<'_, Connection>,
    url: String,
) -> Result<ConnectionInfo, String> {
    let url = conn.save(&url)?;
    allow_panel_titlebar(&app, &url);
    Ok(info(&conn))
}

#[tauri::command]
fn connection_reset<R: Runtime>(
    app: AppHandle<R>,
    conn: State<'_, Connection>,
) -> Result<ConnectionInfo, String> {
    conn.reset()?;
    if let Some(url) = conn.url() {
        allow_panel_titlebar(&app, &url);
    }
    Ok(info(&conn))
}

/// Marca o `<html>` para o painel ajustar a barra de título (CSS em apps/web):
/// `macos` (botões nativos sobre o painel) ou `windows` (painel desenha os botões).
fn desktop_boot_script() -> &'static str {
    // No início do documento o <html> pode ainda não existir: tenta de novo no DOMContentLoaded.
    if cfg!(target_os = "macos") {
        "(function(){function m(){var d=document.documentElement;if(d){d.setAttribute('data-desktop','macos');return true}return false}if(!m()){document.addEventListener('DOMContentLoaded',m,{once:true})}})();"
    } else if cfg!(windows) {
        "(function(){function m(){var d=document.documentElement;if(d){d.setAttribute('data-desktop','windows');return true}return false}if(!m()){document.addEventListener('DOMContentLoaded',m,{once:true})}})();"
    } else {
        ""
    }
}

/// Estado da janela para o painel: em tela cheia o macOS esconde os botões (o painel solta o
/// espaço); no Windows o botão maximizar vira "restaurar" quando a janela está maximizada.
fn sync_fullscreen<R: Runtime>(window: &WebviewWindow<R>) {
    let fullscreen = window.is_fullscreen().unwrap_or(false);
    let maximized = window.is_maximized().unwrap_or(false);
    let _ = window.eval(format!(
        "(function(d){{if(!d)return;d.toggleAttribute('data-desktop-fullscreen',{fullscreen});d.toggleAttribute('data-desktop-maximized',{maximized});}})(document.documentElement);"
    ));
}

#[cfg_attr(windows, allow(dead_code))] // Windows não tem barra de menus.
fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let pkg = app.package_info();
    let about = AboutMetadataBuilder::new()
        .name(Some(pkg.name.clone()))
        .version(Some(pkg.version.to_string()))
        .comments(Some("Assistência técnica rural"))
        .build();
    let connection = MenuItemBuilder::with_id(MENU_CONNECTION, "Conexão com o servidor…").build(app)?;
    let reload = MenuItemBuilder::with_id(MENU_RELOAD, "Recarregar")
        .accelerator("CmdOrCtrl+R")
        .build(app)?;

    let mut app_menu = SubmenuBuilder::new(app, &pkg.name)
        .item(&PredefinedMenuItem::about(app, None, Some(about))?)
        .separator();
    // Windows: interface embutida, sem endereço para configurar.
    if !cfg!(windows) {
        app_menu = app_menu.item(&connection).separator();
    }
    let app_menu = app_menu
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;
    let edit = SubmenuBuilder::new(app, "Editar")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let view = SubmenuBuilder::new(app, "Visualizar")
        .item(&reload)
        .separator()
        .fullscreen()
        .build()?;
    let window = SubmenuBuilder::new(app, "Janela")
        .minimize()
        .maximize()
        .separator()
        .close_window()
        .build()?;
    Menu::with_items(app, &[&app_menu, &edit, &view, &window])
}

#[cfg_attr(windows, allow(dead_code))] // Windows não tem barra de menus.
fn on_menu<R: Runtime>(app: &AppHandle<R>, id: &str) {
    let Some(window) = app.get_webview_window(MAIN) else {
        return;
    };
    match id {
        MENU_CONNECTION => {
            if let Some(loader) = LOADER_URL.get() {
                let mut url = loader.clone();
                url.set_fragment(Some("config"));
                let _ = window.navigate(url);
            }
        }
        MENU_RELOAD => {
            let _ = window.eval("location.reload()");
        }
        _ => {}
    }
}

fn create_main_window<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<WebviewWindow<R>> {
    let nav_app = app.clone();
    let popup_app = app.clone();

    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
        .title("AgroIntegra")
        .inner_size(1280.0, 820.0)
        .min_inner_size(960.0, 640.0)
        .center()
        .initialization_script(desktop_boot_script())
        .on_navigation(move |url| {
            // A primeira navegação http(s)/tauri é sempre a página local (`WebviewUrl::App`). No
            // Windows ela acontece antes de `build()` retornar (e vem depois de um `about:blank`
            // do WebView2), então a origem é registrada aqui; senão a própria página local seria
            // tratada como externa (janela vazia + navegador aberto).
            let loader = if matches!(url.scheme(), "about" | "blob" | "data") {
                LOADER_URL.get()
            } else {
                Some(LOADER_URL.get_or_init(|| url.clone()))
            };
            let panel = nav_app.state::<Connection>().url();
            if stays_in_window(url, panel.as_ref(), loader) {
                true
            } else {
                open_outside(&nav_app, url);
                false
            }
        })
        // Links target="_blank" (ex.: ponto no mapa externo) abrem no navegador do sistema.
        .on_new_window(move |url, _features| {
            open_outside(&popup_app, &url);
            NewWindowResponse::Deny
        })
        .on_page_load(|window, payload| {
            if payload.event() == PageLoadEvent::Finished {
                sync_fullscreen(&window);
                #[cfg(debug_assertions)]
                selftest::on_page_load(&window, payload.url());
            }
        })
        // Exportações (KML/KMZ/SHP, relatórios) vão para a pasta Downloads, sem sobrescrever.
        .on_download(|_webview, event| {
            if let DownloadEvent::Finished { success: false, .. } = event {
                eprintln!("[agrointegra-desktop] download falhou");
            }
            true
        });

    #[cfg(debug_assertions)]
    let builder = builder.on_document_title_changed(|_window, title| selftest::on_title(&title));

    // Windows: sem moldura nem menu nativos; a faixa superior do painel é a barra de título,
    // com botões próprios (apps/web WindowControls). A sombra e os cantos arredondados do
    // Windows 11 continuam (`shadow`), e as bordas seguem redimensionando a janela.
    #[cfg(windows)]
    let builder = builder.decorations(false).shadow(true);

    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(TRAFFIC_LIGHTS.0, TRAFFIC_LIGHTS.1));

    builder.build()
}

/// Autoteste só de desenvolvimento (`AGROINTEGRA_DESKTOP_SELFTEST=1 npm run desktop:dev`): no
/// painel remoto, chama a mesma permissão da barra de título (zoom pelo duplo clique) duas vezes
/// e escreve o resultado no terminal. Prova que a permissão em tempo de execução vale para a
/// origem do painel. Não existe no build de release.
#[cfg(debug_assertions)]
mod selftest {
    use super::*;

    fn enabled() -> bool {
        std::env::var("AGROINTEGRA_DESKTOP_SELFTEST").as_deref() == Ok("1")
    }

    pub fn on_page_load<R: Runtime>(window: &WebviewWindow<R>, url: &Url) {
        if !enabled() || !matches!(url.scheme(), "http" | "https") || url.host_str() == Some("tauri.localhost") {
            return;
        }
        let panel = window.state::<Connection>().url();
        if panel.is_none_or(|p| p.origin() != url.origin()) {
            return;
        }
        eprintln!("[selftest] painel carregado: {url}");
        let _ = window.eval(
            "(function(){var i=window.__TAURI_INTERNALS__;if(!i){document.title='selftest:sem-ipc';return}\
             var t=function(){return i.invoke('plugin:window|internal_toggle_maximize')};\
             t().then(function(){return new Promise(function(r){setTimeout(r,700)})}).then(t)\
             .then(function(){document.title='selftest:ok '+document.documentElement.getAttribute('data-desktop')},\
                   function(e){document.title='selftest:erro '+e})})();",
        );
    }

    pub fn on_title(title: &str) {
        if enabled() && title.starts_with("selftest:") {
            eprintln!("[selftest] {title}");
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(windows)]
    job::kill_children_on_exit();
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            connection_get,
            connection_save,
            connection_reset
        ]);
    // Windows: sem barra de menus (o painel tem o próprio menu). Recarregar continua no F5/Ctrl+R
    // do WebView2; copiar/colar, nos atalhos de sempre.
    #[cfg(not(windows))]
    let builder = builder
        .menu(build_menu)
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()));
    builder
        .setup(|app| {
            let conn = Connection::load(app.path().app_config_dir().ok());
            // Instalador Windows: sobe a interface embutida e a janela abre nela.
            if let Some(paths) = embedded::Embedded::detect(app.path().resource_dir().ok()) {
                app.manage(embedded::Embedded::start(&paths));
                conn.use_embedded(embedded::url());
            }
            if let Some(url) = conn.url() {
                allow_panel_titlebar(app.handle(), &url);
            }
            app.manage(conn);

            let window = create_main_window(app.handle())?;
            // A página local é registrada pela primeira navegação (ver `on_navigation`): no
            // Windows, `window.url()` aqui ainda é `about:blank`.
            let watched = window.clone();
            window.on_window_event(move |event| match event {
                tauri::WindowEvent::Resized(_) => sync_fullscreen(&watched),
                // macOS: fechar a janela (botão vermelho, ⌘W) esconde e mantém o app no Dock, com
                // a sessão aberta; clicar no ícone do Dock reabre. ⌘Q encerra.
                #[cfg(target_os = "macos")]
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    // Sai da tela cheia antes, senão fica um Space vazio.
                    if watched.is_fullscreen().unwrap_or(false) {
                        let _ = watched.set_fullscreen(false);
                    }
                    let _ = watched.hide();
                }
                _ => {}
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("erro ao iniciar o AgroIntegra desktop")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(server) = app.try_state::<embedded::Embedded>() {
                    server.stop();
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                if let Some(window) = app.get_webview_window(MAIN) {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mantem_painel_e_downloads_na_janela() {
        let p = Url::parse("https://painel.exemplo.gov.br/").unwrap();
        for u in [
            "https://painel.exemplo.gov.br/painel",
            "https://painel.exemplo.gov.br/propriedades/abc/mapa?x=1",
            "blob:https://painel.exemplo.gov.br/5a1c",
            "tauri://localhost/index.html#config",
        ] {
            assert!(stays_in_window(&Url::parse(u).unwrap(), Some(&p), Some(&loader())), "{u}");
        }
    }

    fn loader() -> Url {
        Url::parse("tauri://localhost/index.html").unwrap()
    }

    #[test]
    fn manda_o_resto_para_fora() {
        let p = Url::parse("http://localhost:3000/").unwrap();
        for u in [
            "http://localhost:3001/docs",
            "https://www.google.com/maps?q=-6,-49",
            "http://127.0.0.1:3000/painel",
            "file:///etc/passwd",
        ] {
            assert!(!stays_in_window(&Url::parse(u).unwrap(), Some(&p), Some(&loader())), "{u}");
        }
    }

    #[test]
    fn sem_endereco_configurado_so_a_pagina_local() {
        let l = loader();
        assert!(stays_in_window(&Url::parse("tauri://localhost/index.html#config").unwrap(), None, Some(&l)));
        assert!(!stays_in_window(&Url::parse("http://localhost:3000/").unwrap(), None, Some(&l)));
        assert!(!stays_in_window(&Url::parse("tauri://outro/index.html").unwrap(), None, Some(&l)));
    }

    #[test]
    fn pagina_local_do_tauri_dev_so_na_porta_exata() {
        let dev = Url::parse("http://localhost:1430/index.html").unwrap();
        assert!(stays_in_window(&Url::parse("http://localhost:1430/index.html#config").unwrap(), None, Some(&dev)));
        assert!(!stays_in_window(&Url::parse("http://localhost:1431/").unwrap(), None, Some(&dev)));
    }

    #[test]
    fn id_de_permissao_seguro() {
        assert_eq!(sanitize_id("https://a.b:8443"), "https---a-b-8443");
    }
}
