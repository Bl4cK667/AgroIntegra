//! Endereço do painel que a janela abre.
//!
//! O app não embute servidor: ele abre o painel AgroIntegra hospedado em algum lugar. Ordem de
//! prioridade (a primeira que existir vale):
//!
//! 1. `AGROINTEGRA_WEB_URL` no ambiente, ao abrir o app (testes e suporte; trava a edição);
//! 2. endereço salvo pela pessoa na tela "Conexão com o servidor" (`connection.json`);
//! 3. `AGROINTEGRA_DEFAULT_WEB_URL` definido na hora do build (instalador de uma organização);
//! 4. só em build de desenvolvimento: `http://localhost:3000`.
//!
//! Sem nenhum deles, o app empacotado pede o endereço na primeira abertura: ele nunca cai
//! silenciosamente em `localhost`, que em outro Mac não tem servidor.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::Url;

pub const ENV_OVERRIDE: &str = "AGROINTEGRA_WEB_URL";
/// Endereço padrão gravado no binário (`AGROINTEGRA_DEFAULT_WEB_URL=https://... npm run desktop:dmg`).
pub const BUILD_DEFAULT: Option<&str> = option_env!("AGROINTEGRA_DEFAULT_WEB_URL");
const DEV_DEFAULT: &str = "http://localhost:3000";
const FILE_NAME: &str = "connection.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Env,
    Saved,
    Build,
    Dev,
    /// Interface embutida no instalador (`embedded.rs`): trava a edição na tela.
    Embedded,
}

/// Valida e normaliza o endereço do painel para a origem (`esquema://host[:porta]`).
///
/// - `https` sempre; `http` só para o próprio computador (localhost, 127.0.0.1, ::1);
/// - sem usuário/senha, query, fragmento ou caminho: o painel fica na raiz do endereço.
pub fn parse_panel_url(raw: &str) -> Result<Url, String> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Err("Informe o endereço do painel.".into());
    }
    let url = Url::parse(raw).map_err(|_| {
        "Endereço inválido. Use o formato https://painel.exemplo.gov.br".to_string()
    })?;
    let host = url
        .host_str()
        .ok_or_else(|| "O endereço precisa ter um domínio.".to_string())?;
    match url.scheme() {
        "https" => {}
        "http" if is_loopback(host) => {}
        "http" => {
            return Err(
                "Use https://. O http:// sem criptografia só é aceito para este computador (localhost)."
                    .into(),
            )
        }
        _ => return Err("O endereço precisa começar com https://.".into()),
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Não coloque usuário ou senha no endereço.".into());
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("Remova o que vem depois de ? ou # no endereço.".into());
    }
    if url.path() != "/" {
        return Err("Informe só o endereço do painel, sem caminho (ex.: https://painel.exemplo.gov.br).".into());
    }
    Ok(url)
}

pub fn is_loopback(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "[::1]" | "::1")
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavedFile {
    web_url: String,
}

pub struct Connection {
    file: Option<PathBuf>,
    current: Mutex<Option<(Url, Source)>>,
}

impl Connection {
    pub fn load(config_dir: Option<PathBuf>) -> Self {
        let file = config_dir.map(|dir| dir.join(FILE_NAME));
        let current = resolve(
            std::env::var(ENV_OVERRIDE).ok().as_deref(),
            file.as_deref().and_then(read_saved).as_deref(),
            BUILD_DEFAULT,
            cfg!(debug_assertions),
        );
        Self {
            file,
            current: Mutex::new(current),
        }
    }

    pub fn current(&self) -> Option<(Url, Source)> {
        self.current.lock().unwrap().clone()
    }

    pub fn url(&self) -> Option<Url> {
        self.current().map(|(url, _)| url)
    }

    /// Usa a interface embutida, exceto se `AGROINTEGRA_WEB_URL` estiver definida (suporte).
    pub fn use_embedded(&self, url: Url) {
        let mut current = self.current.lock().unwrap();
        if !matches!(*current, Some((_, Source::Env))) {
            *current = Some((url, Source::Embedded));
        }
    }

    /// Salva o endereço digitado. Falha se o endereço vier do ambiente (não teria efeito).
    pub fn save(&self, raw: &str) -> Result<Url, String> {
        if matches!(self.current(), Some((_, Source::Embedded))) {
            return Err("Este app já traz o painel embutido: não há endereço para configurar.".into());
        }
        if matches!(self.current(), Some((_, Source::Env))) {
            return Err(format!(
                "O endereço está fixado pela variável {ENV_OVERRIDE}. Abra o app sem ela para alterar."
            ));
        }
        let url = parse_panel_url(raw)?;
        let file = self
            .file
            .as_ref()
            .ok_or_else(|| "Pasta de configuração indisponível.".to_string())?;
        write_saved(file, &url).map_err(|err| format!("Não foi possível salvar: {err}"))?;
        *self.current.lock().unwrap() = Some((url.clone(), Source::Saved));
        Ok(url)
    }

    /// Esquece o endereço salvo e volta ao padrão do build (se houver).
    pub fn reset(&self) -> Result<(), String> {
        if let Some(file) = &self.file {
            match std::fs::remove_file(file) {
                Ok(()) => {}
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
                Err(err) => return Err(format!("Não foi possível apagar: {err}")),
            }
        }
        let mut current = self.current.lock().unwrap();
        if !matches!(*current, Some((_, Source::Env | Source::Embedded))) {
            *current = resolve(None, None, BUILD_DEFAULT, cfg!(debug_assertions));
        }
        Ok(())
    }
}

/// Aplica a ordem de prioridade. Valores inválidos são ignorados (com aviso), não derrubam o app.
pub fn resolve(
    env: Option<&str>,
    saved: Option<&str>,
    build: Option<&str>,
    dev: bool,
) -> Option<(Url, Source)> {
    let candidates = [
        (env, Source::Env),
        (saved, Source::Saved),
        (build, Source::Build),
        (dev.then_some(DEV_DEFAULT), Source::Dev),
    ];
    for (raw, source) in candidates {
        let Some(raw) = raw.filter(|raw| !raw.trim().is_empty()) else {
            continue;
        };
        match parse_panel_url(raw) {
            Ok(url) => return Some((url, source)),
            Err(err) => eprintln!("[agrointegra-desktop] endereço ignorado ({source:?}): {err}"),
        }
    }
    None
}

fn read_saved(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    serde_json::from_str::<SavedFile>(&text)
        .ok()
        .map(|saved| saved.web_url)
}

fn write_saved(path: &Path, url: &Url) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let body = serde_json::to_string_pretty(&SavedFile {
        web_url: url.as_str().to_string(),
    })?;
    // Grava num temporário e renomeia: um arquivo cortado no meio não vira endereço inválido.
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, body)?;
    std::fs::rename(tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aceita_https_e_http_local() {
        assert_eq!(
            parse_panel_url(" https://painel.exemplo.gov.br ").unwrap().as_str(),
            "https://painel.exemplo.gov.br/"
        );
        assert!(parse_panel_url("https://painel.exemplo.gov.br:8443/").is_ok());
        assert!(parse_panel_url("http://localhost:3000").is_ok());
        assert!(parse_panel_url("http://127.0.0.1:3000").is_ok());
        assert!(parse_panel_url("http://[::1]:3000").is_ok());
    }

    #[test]
    fn recusa_enderecos_inseguros_ou_ambiguos() {
        for bad in [
            "",
            "painel.exemplo.gov.br",
            "http://painel.exemplo.gov.br",
            "http://192.168.0.10:3000",
            "ftp://painel.exemplo.gov.br",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "https://user:senha@painel.exemplo.gov.br",
            "https://painel.exemplo.gov.br/?x=1",
            "https://painel.exemplo.gov.br/#login",
            "https://painel.exemplo.gov.br/app",
            "http://localhost.exemplo.com",
        ] {
            assert!(parse_panel_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn prioridade_ambiente_salvo_build_dev() {
        let env = Some("https://env.exemplo.gov.br");
        let saved = Some("https://salvo.exemplo.gov.br");
        let build = Some("https://build.exemplo.gov.br");
        assert_eq!(resolve(env, saved, build, true).unwrap().1, Source::Env);
        assert_eq!(resolve(None, saved, build, true).unwrap().1, Source::Saved);
        assert_eq!(resolve(None, None, build, true).unwrap().1, Source::Build);
        assert_eq!(resolve(None, None, None, true).unwrap().1, Source::Dev);
    }

    #[test]
    fn release_sem_endereco_nao_cai_em_localhost() {
        assert!(resolve(None, None, None, false).is_none());
        // Valor inválido também não vira localhost.
        assert!(resolve(Some("http://192.168.0.1"), None, None, false).is_none());
    }

    #[test]
    fn salva_e_recarrega() {
        let dir = std::env::temp_dir().join(format!("agrointegra-desktop-test-{}", std::process::id()));
        let file = dir.join(FILE_NAME);
        let conn = Connection {
            file: Some(file.clone()),
            current: Mutex::new(None),
        };
        assert!(conn.save("http://192.168.0.1").is_err());
        let url = conn.save("https://painel.exemplo.gov.br").unwrap();
        assert_eq!(read_saved(&file).as_deref(), Some(url.as_str()));
        assert_eq!(conn.current().unwrap().1, Source::Saved);
        conn.reset().unwrap();
        assert!(!file.exists());
        let _ = std::fs::remove_dir_all(dir);
    }
}
