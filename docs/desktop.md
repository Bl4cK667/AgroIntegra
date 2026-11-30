# App desktop (macOS e Windows)

`apps/desktop` é o app [Tauri 2](https://v2.tauri.app) do AgroIntegra.

- **Windows:** o instalador **embute a interface** (Next.js "standalone" + `node.exe`). Ao abrir, o app sobe esse servidor só em `http://127.0.0.1:47800` e a janela abre nele: não há site para acessar nem navegador. A **API NestJS fica na nuvem** com o banco **Supabase** ([deploy-api.md](deploy-api.md)); é ela que guarda `DATABASE_URL` e `JWT_SECRET`, que **nunca** entram no instalador (qualquer um extrairia do `.exe`).
- **macOS:** casca que abre o painel servido pelo servidor da organização (seções abaixo).

```mermaid
flowchart LR
  subgraph PC[Computador do técnico - AgroIntegra.exe]
    W[Janela Tauri / WebView2] --> N[node.exe + Next.js standalone<br/>127.0.0.1:47800]
  end
  W -->|HTTPS + JWT| API[API NestJS na nuvem]
  API --> DB[(Supabase Postgres + PostGIS)]
```

## Por que não empacotar o painel

- O painel tem rotas dinâmicas (`/propriedades/[id]/mapa`, ...) e depende da API NestJS e do PostgreSQL/PostGIS. O export estático do Next não cobre esse caso.
- A API só aceita chamadas da origem do painel (`WEB_ORIGIN`). Como a janela abre o próprio endereço do painel, o CORS continua igual ao do navegador, sem liberar `tauri://localhost` nem `http://tauri.localhost`.

## Endereço do servidor

A primeira regra que existir vale (`apps/desktop/src-tauri/src/connection.rs`):

1. `AGROINTEGRA_WEB_URL` no ambiente, ao abrir o app (testes e suporte). Trava a edição na tela.
2. Endereço salvo na tela **Conexão com o servidor**:
   - **macOS:** `~/Library/Application Support/br.agrointegra.desktop/connection.json`
   - **Windows:** `%APPDATA%\br.agrointegra.desktop\connection.json`
3. `AGROINTEGRA_DEFAULT_WEB_URL` definido **na hora do build** (instalador de uma organização):
   - **macOS (bash/zsh):** `AGROINTEGRA_DEFAULT_WEB_URL=https://painel.exemplo.gov.br npm run desktop:dmg`
   - **Windows (PowerShell):** `$env:AGROINTEGRA_DEFAULT_WEB_URL="https://painel.exemplo.gov.br"; npm run desktop:exe`
4. Só em build de desenvolvimento: `http://localhost:3000`.

Sem nenhum deles, o app empacotado abre a tela de configuração. **Ele nunca cai sozinho em `localhost`**, que em outro computador não tem servidor.

Regras do endereço: `https://` sempre. `http://` só para este computador (`localhost`, `127.0.0.1`, `::1`). Usuário/senha, `?`, `#` e caminho são recusados. A API do servidor precisa ter `WEB_ORIGIN` igual a esse endereço.

Para trocar o endereço depois, use o menu **AgroIntegra → Conexão com o servidor…**. Quando o servidor não responde, a tela de espera explica o problema e oferece "Tentar agora" e "Alterar servidor".

## Janela e barra de título

- **macOS:** usa `TitleBarStyle::Overlay` com o título escondido. Os botões **nativos** de fechar, minimizar e zoom continuam do macOS: estados (janela ativa/inativa, hover), tela cheia, zoom e ⌥-clique funcionam como em qualquer app.
  - O app marca `<html data-desktop="macos">` e, em tela cheia, `data-desktop-fullscreen`. O painel reserva o espaço dos botões só nesse caso (`apps/web/src/app/globals.css`, `topbar.module.css`, `nav.module.css`); no navegador e no Windows nada muda.
    - **Topbar:** a faixa verde superior (56 px) é a barra de título. Os botões ficam centrados nela e arrastar nas áreas vazias move a janela.
    - **Barra lateral:** os botões ficam no topo da barra lateral, acima da marca. O topo da barra arrasta a janela.
    - **Login/cadastro/carregando:** faixa transparente de 56 px no topo para arrastar.
  - Arrastar e dar duplo clique (zoom) usam `data-tauri-drag-region`. O painel remoto recebe **só** essas duas permissões (`core:window:allow-start-dragging` e `allow-internal-toggle-maximize`), concedidas em tempo de execução para a origem configurada. Os comandos de configuração ficam só na página local.
  - Fechar a janela (botão vermelho ou ⌘W) só esconde: o app fica no Dock com a sessão aberta e clicar no ícone reabre. ⌘Q encerra.
- **Windows:** janela **sem moldura nem barra de menus nativas** (`decorations(false)`, com a sombra e os cantos arredondados do Windows 11). O app marca `<html data-desktop="windows">` e o painel faz o papel da barra de título:
  - Botões minimizar/maximizar(restaurar)/fechar desenhados pelo painel, no padrão do Windows 11 (46 px, fechar vermelho no hover): `apps/web/src/components/desktop/WindowControls.tsx`; na página local, `loader/` (mesmo desenho). O maximizar vira "restaurar" com `data-desktop-maximized`.
  - **Menu superior (Topbar):** os botões ocupam a altura da faixa superior (56 px), à direita, depois de um divisor; a faixa arrasta a janela e o duplo clique maximiza.
  - **Barra lateral:** botões no canto superior direito (40 px) e faixa de arrastar no respiro do topo do conteúdo (`shell.module.css` `.dragStrip`).
  - **Login/cadastro/carregando:** faixa transparente de 40 px para arrastar, com os botões à direita.
  - Permissões da janela (minimizar, maximizar, fechar, arrastar) concedidas à origem do painel em tempo de execução e, na página local, em `capabilities/default.json`.
  - Sem barra de menus: recarregar no `F5`/`Ctrl+R` do WebView2; copiar/colar nos atalhos de sempre; fechar (`X` ou `Alt+F4`) encerra o app.
  - O app entra num *Job Object* do Windows (`src/job.rs`): se travar ou for encerrado pelo Gerenciador de Tarefas, o WebView2 e o `node.exe` morrem junto. Sem isso, um WebView2 órfão segura a pasta de dados e o app não abre de novo ("Recurso solicitado em uso").
  - Ao subir a interface embutida, o app apaga `.next/server/route-cache/` (cache de páginas que o Next grava enquanto roda): senão, depois de uma atualização, as telas antigas continuariam aparecendo.
- Menus (só macOS): AgroIntegra (Sobre, Conexão, Ocultar, Serviços, Encerrar), Editar (copiar/colar), Visualizar (Recarregar `⌘R`, Tela cheia), Janela.
- Tamanho mínimo 960×640. Abaixo de 1100 px a busca rápida da Topbar encolhe para caber ao lado dos botões.
- Links externos abrem no navegador do sistema. Downloads (KML/KMZ/SHP, relatórios) vão para a pasta Downloads, sem sobrescrever.

## Ícone

- Arte-fonte: `apps/desktop/assets/icon-source.png` (1024×1024, círculo com cantos transparentes).
- `npm run -w apps/desktop icons` gera `src-tauri/icons/` (`icon.icns` para Dock/Finder/Launchpad/instalador no macOS e `icon.ico` para o executável e o instalador NSIS no Windows). O mesmo `icons/128x128.png` é copiado para `loader/logo.png`.
- No macOS, se o Dock ou o Finder mostrarem o ícone antigo depois de reinstalar, é cache do sistema: tire o app antigo do Dock e da pasta Aplicativos antes de instalar a versão nova.

## Instalador macOS (.dmg)

```bash
npm run desktop:dmg            # só o processador deste Mac (ex.: aarch64)
npm run desktop:dmg:universal  # Apple Silicon + Intel; antes: rustup target add x86_64-apple-darwin
npm run desktop:verify -- apps/desktop/src-tauri/target/release/bundle/dmg/AgroIntegra_<versão>_aarch64.dmg
```

- Saída: `apps/desktop/src-tauri/target/[universal-apple-darwin/]release/bundle/dmg/`.
- A janela do instalador tem fundo próprio (`assets/dmg-background.tiff`, gerado por `npm run -w apps/desktop dmg-background`) com o app à esquerda e o atalho **Aplicativos** à direita, para arrastar.
- O `.app` é autocontido: o binário liga só frameworks e bibliotecas do sistema (sem Node, Homebrew ou arquivos do repositório). O WebView é o WebKit do macOS. Requer macOS 11 ou mais novo.
- `scripts/verify-desktop-release.mjs` monta o `.dmg` só leitura e confere o app, o atalho Aplicativos, a versão, as arquiteturas, as bibliotecas ligadas e a assinatura. `--production` também exige Developer ID, Gatekeeper e notarização.

## Instalador Windows (.exe)

### Como funciona

- `npm run desktop:exe` roda `apps/desktop/scripts/prepare-runtime.mjs`: build do `apps/web` com `AGROINTEGRA_DESKTOP_BUILD=1` (`output: 'standalone'` no `next.config.ts`) e `NEXT_PUBLIC_API_URL` = endereço da API, e monta `apps/desktop/runtime/` (fora do Git) com o servidor, `.next/static`, `public` e o `node.exe` da máquina de build. Depois gera o NSIS.
- `src-tauri/tauri.windows.conf.json` coloca `runtime/` nos recursos do instalador (só Windows; o macOS não muda).
- `src-tauri/src/embedded.rs`: ao abrir, sobe `node server.js` sem janela de console, em `127.0.0.1:47800`, dentro de um *Job Object* do Windows: se o app fechar ou travar, o `node.exe` é encerrado junto e a porta não fica presa. A tela de conexão fica travada (fonte `embedded`). `AGROINTEGRA_WEB_URL` no ambiente ainda tem prioridade, para suporte.
- A API na nuvem precisa ter `http://127.0.0.1:47800` em `WEB_ORIGIN` (aceita lista separada por vírgula).
- **O endereço da API é gravado no build** (`NEXT_PUBLIC_API_URL`): trocou a API, gere o instalador de novo.

Pré-requisitos na máquina de build (Windows 10/11 64 bits):

- Node.js 20+ e dependências instaladas na raiz (`npm install`);
- Toolchain Rust (`rustup`, alvo `x86_64-pc-windows-msvc`);
- Visual Studio Build Tools com a carga **Desenvolvimento para desktop com C++** (MSVC + Windows SDK);
- Microsoft Edge WebView2 Runtime (já pré-instalado no Windows 11 e em Windows 10 atualizado).

```powershell
$env:AGROINTEGRA_API_URL="https://api.exemplo.com.br"   # API publicada (docs/deploy-api.md)
npm run desktop:exe

npm run desktop:exe:local      # testes: interface apontando para a API em http://localhost:3001
```

Tamanho: ~33 MB o instalador, ~130 MB instalado (a maior parte é o `node.exe`).

- **Instalador NSIS (recomendado para distribuir):** `apps/desktop/src-tauri/target/release/bundle/nsis/AgroIntegra_<versão>_x64-setup.exe`.
- No Windows **não existe tela de "Conexão com o servidor"** nem o item de menu: o app abre direto no login. Se faltar `runtime/`, mostra "instalação incompleta" e pede para reinstalar.
- O `agrointegra-desktop.exe` solto em `src-tauri/target/{release,debug}/` usa o `apps/desktop/runtime/` do projeto (só nesse caminho exato), para testar sem instalar. Para outras pessoas, distribua sempre o `-setup.exe`.
- O instalador NSIS está configurado em `tauri.conf.json` com:
  - idioma **Português do Brasil** (`PortugueseBR`);
  - modo `currentUser` (instala em `%LOCALAPPDATA%`, **sem exigir privilégios de Administrador** — adequado para computadores corporativos/prefeituras);
  - `webviewInstallMode: embedBootstrapper` (`silent: false`), que embute o bootstrapper oficial da Microsoft: se o PC não tiver WebView2, o instalador baixa e instala o runtime mostrando o progresso; se já tiver, pula direto.
- O build do Windows não inclui a janela de console extra em release (`windows_subsystem = "windows"` em `src/main.rs`).

## Distribuição

**Estado atual: instaladores de teste, não de distribuição pública.**

### macOS

- O app é assinado **ad-hoc** (`signingIdentity: "-"`, hardened runtime): o pacote é íntegro, mas não tem a identidade de um desenvolvedor Apple. Em outro Mac, o arquivo baixado da internet ganha quarentena e o Gatekeeper bloqueia a primeira abertura. Para testar: clique com o botão direito → **Abrir**, ou Ajustes do Sistema → Privacidade e Segurança → **Abrir Mesmo Assim**.
- Para distribuir a outras pessoas é preciso:
  1. Conta Apple Developer da organização e certificado **Developer ID Application** no chaveiro do Mac que gera o build.
  2. Build com `APPLE_SIGNING_IDENTITY="Developer ID Application: <Organização> (<TEAMID>)"`, que substitui o `-` do `tauri.conf.json`.
  3. Notarização: `APPLE_ID`, `APPLE_PASSWORD` (senha de app) e `APPLE_TEAM_ID`, ou `APPLE_API_KEY`/`APPLE_API_ISSUER`/`APPLE_API_KEY_PATH`. O `tauri build` notariza e grampeia (staple) o ticket.
  4. `npm run desktop:verify -- <dmg> --universal --production` tem de passar.
  5. Definir o endereço de produção (`AGROINTEGRA_DEFAULT_WEB_URL`) ou orientar quem instala a digitá-lo.
- Nunca grave credenciais Apple no repositório. Use variáveis de ambiente ou segredos de CI.

### Windows

- O instalador `.exe` gerado localmente **não é assinado digitalmente** (Authenticode). Ao baixar em outro computador Windows, o **Microsoft Defender SmartScreen** exibirá o aviso *"O Windows protegeu o computador"*. Para testar: clique em **Mais informações** → **Executar assim mesmo**.
- Para distribuir publicamente sem bloqueio do SmartScreen é preciso:
  1. Certificado de assinatura de código Authenticode (OV/EV) ou **Azure Trusted Signing** da organização.
  2. Configurar `bundle.windows.certificateThumbprint` (ou `signCommand` no CI) e `timestampUrl` (ex.: `http://timestamp.digicert.com`), mantendo certificados/credenciais fora do repositório.
  3. Definir `AGROINTEGRA_DEFAULT_WEB_URL` no build ou orientar quem instala a informar o endereço do servidor.

## Versões e atualizações

- A versão do app vem de `apps/desktop/package.json` (`tauri.conf.json` aponta para ela). Suba a versão a cada instalador novo: o nome do `.dmg` e do `-setup.exe` leva a versão e evita conflito de cache/atualização.
- O identificador `br.agrointegra.desktop` não deve mudar: é ele que liga a configuração salva e as permissões do sistema ao app.
- Atualização automática ainda não está ligada. O caminho previsto é o plugin `tauri-plugin-updater`, que precisa de (a) par de chaves de assinatura de atualização, (b) endereço HTTPS que publique o `latest.json` e os pacotes e (c) assinatura de código (Developer ID/notarização no macOS e Authenticode no Windows). Hoje a atualização é manual: baixar e instalar a versão nova por cima.

## Desenvolvimento

- `npm run desktop:dev` roda o `npm run dev` da raiz (API + painel) e abre a janela com a página local servida pelo `tauri dev`. O banco precisa estar no ar (`npm run db:up`).
- `AGROINTEGRA_DESKTOP_SELFTEST=1 npm run desktop:dev`: ao entrar no painel, testa a permissão da barra de título (zoom duas vezes) e escreve `[selftest] selftest:ok macos` no terminal (no Windows, imprime `selftest:ok null`, pois `data-desktop` é só macOS). Só existe em build de desenvolvimento.
- Testes do Rust: `cd apps/desktop/src-tauri && cargo test` (endereço, prioridade, navegação permitida).

## O que foi validado e o que não foi

Validado num Mac Apple Silicon (arm64) com macOS 26:

- `cargo test`; build e `.dmg` arm64; verificador em modo local (montagem só leitura, atalho Aplicativos, versão, bibliotecas só do sistema, `codesign --verify --deep --strict`).
- App empacotado e `desktop:dev` abrindo a janela, entrando no painel e respondendo ao autoteste da barra de título.
- Layout do painel com a marcação desktop no WebKit, em 960×640 e 1440×900, nos modos Topbar e barra lateral, login e tela cheia: sem sobreposição com os botões nativos e sem rolagem horizontal.

**Não** validado ainda:

- Execução em Mac Intel ou em outro Mac físico. O universal é verificado por arquiteturas (`lipo`), não por execução.
- Instalação com quarentena real (download pela internet), Gatekeeper com Developer ID e notarização no macOS; assinatura Authenticode/SmartScreen no Windows.
- Windows: login de ponta a ponta com a API na nuvem (ainda não publicada) e Windows 10. Já validado no Windows 11: instalação do `-setup.exe`, tela de login dentro da janela (sem navegador) e `node.exe` encerrado ao matar o app.
- Servidor de produção: não existe endereço definido.
