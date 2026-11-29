# App desktop (macOS)

`apps/desktop` é uma casca [Tauri 2](https://v2.tauri.app) que abre o painel AgroIntegra numa janela própria do macOS. O painel continua sendo o mesmo site Next.js, servido pelo servidor da organização. O app não embute front, API nem banco.

## Por que não empacotar o painel

- O painel tem rotas dinâmicas (`/propriedades/[id]/mapa`, ...) e depende da API NestJS e do PostgreSQL/PostGIS. O export estático do Next não cobre esse caso.
- A API só aceita chamadas da origem do painel (`WEB_ORIGIN`). Como a janela abre o próprio endereço do painel, o CORS continua igual ao do navegador, sem liberar `tauri://localhost`.

## Endereço do servidor

A primeira regra que existir vale (`apps/desktop/src-tauri/src/connection.rs`):

1. `AGROINTEGRA_WEB_URL` no ambiente, ao abrir o app (testes e suporte). Trava a edição na tela.
2. Endereço salvo na tela **Conexão com o servidor** (`~/Library/Application Support/br.agrointegra.desktop/connection.json`).
3. `AGROINTEGRA_DEFAULT_WEB_URL` definido **na hora do build** (instalador de uma organização):
   `AGROINTEGRA_DEFAULT_WEB_URL=https://painel.exemplo.gov.br npm run desktop:dmg`
4. Só em build de desenvolvimento: `http://localhost:3000`.

Sem nenhum deles, o app empacotado abre a tela de configuração. **Ele nunca cai sozinho em `localhost`**, que em outro Mac não tem servidor.

Regras do endereço: `https://` sempre. `http://` só para este computador (`localhost`, `127.0.0.1`, `::1`). Usuário/senha, `?`, `#` e caminho são recusados. A API do servidor precisa ter `WEB_ORIGIN` igual a esse endereço.

Para trocar o endereço depois, use o menu **AgroIntegra → Conexão com o servidor…**. Quando o servidor não responde, a tela de espera explica o problema e oferece "Tentar agora" e "Alterar servidor".

## Janela e barra de título

- `TitleBarStyle::Overlay` com o título escondido. Os botões **nativos** de fechar, minimizar e zoom continuam do macOS: estados (janela ativa/inativa, hover), tela cheia, zoom e ⌥-clique funcionam como em qualquer app.
- O app marca `<html data-desktop="macos">` e, em tela cheia, `data-desktop-fullscreen`. O painel reserva o espaço dos botões só nesse caso (`apps/web/src/app/globals.css`, `topbar.module.css`, `nav.module.css`); no navegador nada muda.
  - **Topbar:** a faixa verde superior (56 px) é a barra de título. Os botões ficam centrados nela e arrastar nas áreas vazias move a janela.
  - **Barra lateral:** os botões ficam no topo da barra lateral, acima da marca. O topo da barra arrasta a janela.
  - **Login/cadastro/carregando:** faixa transparente de 56 px no topo para arrastar.
- Arrastar e dar duplo clique (zoom) usam `data-tauri-drag-region`. O painel remoto recebe **só** essas duas permissões (`core:window:allow-start-dragging` e `allow-internal-toggle-maximize`), concedidas em tempo de execução para a origem configurada. Os comandos de configuração ficam só na página local.
- Fechar a janela (botão vermelho ou ⌘W) só esconde: o app fica no Dock com a sessão aberta e clicar no ícone reabre. ⌘Q encerra.
- Menus: AgroIntegra (Sobre, Conexão, Ocultar, Encerrar), Editar (copiar/colar), Visualizar (Recarregar ⌘R, Tela cheia), Janela.
- Tamanho mínimo 960×640. Abaixo de 1100 px a busca rápida da Topbar encolhe para caber ao lado dos botões.
- Links externos abrem no navegador do sistema. Downloads (KML/KMZ/SHP, relatórios) vão para a pasta Downloads, sem sobrescrever.

## Ícone

- Arte-fonte: `apps/desktop/assets/icon-source.png` (1024×1024, círculo com cantos transparentes).
- `npm run -w apps/desktop icons` gera `src-tauri/icons/` (`icon.icns` para Dock/Finder/Launchpad/instalador). O mesmo `icons/128x128.png` é copiado para `loader/logo.png`.
- Se o Dock ou o Finder mostrarem o ícone antigo depois de reinstalar, é cache do macOS: tire o app antigo do Dock e da pasta Aplicativos antes de instalar a versão nova.

## Instalador (.dmg)

```bash
npm run desktop:dmg            # só o processador deste Mac (ex.: aarch64)
npm run desktop:dmg:universal  # Apple Silicon + Intel; antes: rustup target add x86_64-apple-darwin
npm run desktop:verify -- apps/desktop/src-tauri/target/release/bundle/dmg/AgroIntegra_<versão>_aarch64.dmg
```

- Saída: `apps/desktop/src-tauri/target/[universal-apple-darwin/]release/bundle/dmg/`.
- A janela do instalador tem fundo próprio (`assets/dmg-background.tiff`, gerado por `npm run -w apps/desktop dmg-background`) com o app à esquerda e o atalho **Aplicativos** à direita, para arrastar.
- O `.app` é autocontido: o binário liga só frameworks e bibliotecas do sistema (sem Node, Homebrew ou arquivos do repositório). O WebView é o WebKit do macOS. Requer macOS 11 ou mais novo.
- `scripts/verify-desktop-release.mjs` monta o `.dmg` só leitura e confere o app, o atalho Aplicativos, a versão, as arquiteturas, as bibliotecas ligadas e a assinatura. `--production` também exige Developer ID, Gatekeeper e notarização.

## Distribuição

**Estado atual: instalador de teste, não de distribuição pública.**

- O app é assinado **ad-hoc** (`signingIdentity: "-"`, hardened runtime): o pacote é íntegro, mas não tem a identidade de um desenvolvedor Apple. Em outro Mac, o arquivo baixado da internet ganha quarentena e o Gatekeeper bloqueia a primeira abertura. Para testar: clique com o botão direito → **Abrir**, ou Ajustes do Sistema → Privacidade e Segurança → **Abrir Mesmo Assim**.
- Para distribuir a outras pessoas é preciso:
  1. Conta Apple Developer da organização e certificado **Developer ID Application** no chaveiro do Mac que gera o build.
  2. Build com `APPLE_SIGNING_IDENTITY="Developer ID Application: <Organização> (<TEAMID>)"`, que substitui o `-` do `tauri.conf.json`.
  3. Notarização: `APPLE_ID`, `APPLE_PASSWORD` (senha de app) e `APPLE_TEAM_ID`, ou `APPLE_API_KEY`/`APPLE_API_ISSUER`/`APPLE_API_KEY_PATH`. O `tauri build` notariza e grampeia (staple) o ticket.
  4. `npm run desktop:verify -- <dmg> --universal --production` tem de passar.
  5. Definir o endereço de produção (`AGROINTEGRA_DEFAULT_WEB_URL`) ou orientar quem instala a digitá-lo.
- Nunca grave credenciais Apple no repositório. Use variáveis de ambiente ou segredos de CI.

## Versões e atualizações

- A versão do app vem de `apps/desktop/package.json` (`tauri.conf.json` aponta para ela). Suba a versão a cada instalador novo: o nome do `.dmg` leva a versão e o macOS não confunde com o cache do anterior.
- O identificador `br.agrointegra.desktop` não deve mudar: é ele que liga a configuração salva e as permissões do macOS ao app.
- Atualização automática ainda não está ligada. O caminho previsto é o plugin `tauri-plugin-updater`, que precisa de (a) par de chaves de assinatura de atualização, (b) endereço HTTPS que publique o `latest.json` e os pacotes e (c) Developer ID e notarização. Hoje a atualização é manual: baixar o `.dmg` novo e arrastar por cima do app.

## Desenvolvimento

- `npm run desktop:dev` roda o `npm run dev` da raiz (API + painel) e abre a janela com a página local servida pelo `tauri dev`. O banco precisa estar no ar (`npm run db:up`).
- `AGROINTEGRA_DESKTOP_SELFTEST=1 npm run desktop:dev`: ao entrar no painel, testa a permissão da barra de título (zoom duas vezes) e escreve `[selftest] selftest:ok macos` no terminal. Só existe em build de desenvolvimento.
- Testes do Rust: `cd apps/desktop/src-tauri && cargo test` (endereço, prioridade, navegação permitida).

## O que foi validado e o que não foi

Validado num Mac Apple Silicon (arm64) com macOS 26:

- `cargo test`; build e `.dmg` arm64; verificador em modo local (montagem só leitura, atalho Aplicativos, versão, bibliotecas só do sistema, `codesign --verify --deep --strict`).
- App empacotado e `desktop:dev` abrindo a janela, entrando no painel e respondendo ao autoteste da barra de título.
- Layout do painel com a marcação desktop no WebKit, em 960×640 e 1440×900, nos modos Topbar e barra lateral, login e tela cheia: sem sobreposição com os botões nativos e sem rolagem horizontal.

**Não** validado:

- Execução em Mac Intel ou em outro Mac físico. O universal é verificado por arquiteturas (`lipo`), não por execução.
- Instalação com quarentena real (download pela internet), Gatekeeper com Developer ID e notarização: dependem da conta Apple.
- Servidor de produção: não existe endereço definido.
