# Deploy da API na nuvem (Supabase + Render)

Na arquitetura desktop do AgroIntegra:

- **App Windows (`.exe`)**: embute a interface Next.js localmente em `http://127.0.0.1:47800` e conversa com a API pela internet.
- **API NestJS (`apps/api`)**: hospedada no **Render** via Docker (`apps/api/Dockerfile` + `render.yaml`).
- **Banco de dados**: **Supabase** (PostgreSQL + PostGIS).

> **Segurança:** segredos (`DATABASE_URL`, `JWT_SECRET`) ficam **apenas** nas variáveis de ambiente do servidor (Render). Nunca coloque credenciais de banco ou chaves secretas no `.exe` nem no Git.

---

## 1. Criar o banco no Supabase

1. Crie uma conta (ou entre) em [supabase.com](https://supabase.com) e clique em **New project**.
2. Escolha o nome do projeto (ex.: `agrointegra`), defina uma **senha forte para o banco** e selecione uma região próxima (ex.: **South America (São Paulo)**).
   - Dica: evite caracteres especiais que precisem de codificação na URL (`@`, `#`, `?`, `/`, `%`) ou faça URL-encode ao montar a `DATABASE_URL`.
3. Aguarde o projeto ficar pronto (**Active**).

### Obter a `DATABASE_URL` (use o Session Pooler)

1. No painel do projeto Supabase, clique em **Connect** (no topo).
2. Em **Connection string**, selecione **URI** e escolha **Method → Session pooler** (porta **5432**).
   - Formato típico:
     ```text
     postgresql://postgres.<PROJECT_REF>:<SENHA>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require&connection_limit=5
     ```
3. Substitua `[YOUR-PASSWORD]` pela senha do banco criada no passo anterior e adicione `?sslmode=require&connection_limit=5` ao final.

#### Por que Session Pooler (porta 5432) e não Direct ou Transaction Pooler?

- **Conexão direta (`db.<ref>.supabase.co:5432`)**: no Supabase ela é **IPv6-only** por padrão (IPv4 é add-on pago). Serviços no Render usam IPv4, então a conexão direta falha com erro de rede (`P1001`).
- **Session pooler (porta `5432`)**: funciona em **IPv4** no Render e suporta tanto o runtime da API quanto o `prisma migrate deploy` (que usa *advisory locks* do PostgreSQL) com uma única `DATABASE_URL`, **sem alterar o `schema.prisma`**.
- **Transaction pooler (porta `6543`, `?pgbouncer=true`)**: útil apenas se no futuro a API escalar para muitas conexões simultâneas. Como o modo *transaction* não suporta os *advisory locks* do `prisma migrate deploy`, usá-lo exige adicionar `directUrl = env("DIRECT_URL")` em `apps/api/prisma/schema.prisma` (com `DATABASE_URL` na porta `6543` + `?pgbouncer=true&sslmode=require` e `DIRECT_URL` na porta `5432` do Session Pooler).

### PostGIS e RLS no Supabase

- **PostGIS**: a migration `20261118100000_geo_features_sync_base` executa `CREATE EXTENSION IF NOT EXISTS postgis;` automaticamente na primeira subida da API. Não é necessário ativar manualmente antes. (Se o PostGIS já tiver sido ativado pelo painel do Supabase no schema `extensions`, também funciona — nesse caso, não adicione `?schema=public` à `DATABASE_URL`.)
- **RLS e permissões**: as migrations ativam RLS em todas as tabelas e revogam privilégios de `PUBLIC`, `anon` e `authenticated`. A API deve conectar com o papel dono das tabelas (`postgres.<ref>`, padrão da string do Supabase) e mantém o isolamento multi-organização no backend.

---

## 2. Gerar um `JWT_SECRET` forte

A API usa `JWT_SECRET` (mínimo recomendado: 32 bytes aleatórios) para assinar as sessões de login. Gere um valor exclusivo para produção:

**PowerShell (Windows):**
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

**macOS / Linux:**
```bash
openssl rand -base64 48
```

Guarde esse valor com segurança — você vai colá-lo no Render no próximo passo.

---

## 3. Subir a API no Render

O repositório já possui o blueprint [render.yaml](../render.yaml) na raiz, configurado com:

- build Docker usando `apps/api/Dockerfile` (multi-stage com `prisma generate`, `nest build` e `prisma migrate deploy` automático ao iniciar);
- healthcheck em `GET /health`;
- região **`virginia`** (leste dos EUA, a mais perto do Supabase em São Paulo; o padrão do Render, Oregon, deixaria cada consulta ao banco bem mais lenta) e branch `main`;
- `NODE_ENV=production`, `TRUST_PROXY=1`, `WEB_ORIGIN=http://127.0.0.1:47800`, `SUPABASE_AUTH_ENABLED=false` e `SUPABASE_REGISTRATION_ENABLED=false`;
- clima e cotações explícitos: `CLIMA_DEFAULT_IBGE`/`CLIMA_DEFAULT_PLACE` (município padrão), `CLIMA_ALERTS_SCHEDULE_ENABLED` e `CLIMA_ALERTS_IMPORT_ON_START` (avisos do INMET), `COTACOES_UFS`, `COTACOES_SCHEDULE_ENABLED` e `COTACOES_IMPORT_ON_START`. Para outro município, troque esses valores no painel.

Variáveis que **não** estão no `render.yaml` e não são necessárias: `PORT` (o Render injeta), `API_DOCS_ENABLED` (desligada em produção), `SUPABASE_*` (Supabase Auth desligado) e os demais `CLIMA_*`/`COTACOES_*`/`AUTH_*` (os padrões servem). `OPEN_METEO_API_KEY` só se houver plano comercial.

### Passo a passo no Render

1. Crie uma conta (ou entre) em [render.com](https://render.com) e conecte sua conta do **GitHub**.
2. No painel do Render, clique em **New + → Blueprint**.
3. Selecione o repositório **AgroIntegra** e a branch principal (`main`).
4. O Render lerá `render.yaml` e pedirá os valores das variáveis secretas marcadas com `sync: false`:
   - **`DATABASE_URL`**: cole a URI do **Session pooler** (porta `5432`) obtida no Passo 1.
   - **`JWT_SECRET`**: cole o segredo aleatório gerado no Passo 2.
5. (Opcional) Conferir **`WEB_ORIGIN`**:
   - O padrão no `render.yaml` é `http://127.0.0.1:47800` (origem exata da interface embutida no `.exe`).
   - Se quiser liberar também um painel web hospedado ou ambiente local, informe uma lista separada por vírgula (ex.: `http://127.0.0.1:47800,https://painel.exemplo.gov.br`). O curinga `*` é recusado pela API.
6. Clique em **Apply** / **Deploy Blueprint**.
7. Acompanhe a aba **Logs**: o container fará o build, aplicará automaticamente todas as migrations (`prisma migrate deploy`) no Supabase e subirá a API na porta `PORT` fornecida pelo Render.

> **Nota sobre o plano Free do Render:** o plano gratuito coloca o serviço em espera após ~15 minutos sem requisições; a primeira chamada depois disso pode levar de 30 a 60 segundos para responder. Para uso diário contínuo de uma equipe, recomenda-se o plano **Starter** (ou superior).
>
> Em espera, **as tarefas agendadas não rodam**: avisos de clima do INMET (a cada 30 min) e cotações da CONAB (diária). Ao acordar, a API importa de novo se o dado estiver velho (`*_IMPORT_ON_START=true`), então nada se perde, mas um aviso de clima pode chegar atrasado. Para alertas na hora, use o plano Starter.

---

## 4. Testar o `/health`

Quando o deploy aparecer como **Live**, copie a URL HTTPS do serviço no Render (ex.: `https://agrointegra-api.onrender.com`) e acesse `/health`:

**Navegador:**
```text
https://<seu-servico>.onrender.com/health
```

**PowerShell:**
```powershell
Invoke-RestMethod "https://<seu-servico>.onrender.com/health"
```

**curl:**
```bash
curl -sS "https://<seu-servico>.onrender.com/health"
```

Resposta esperada (HTTP `200`):
```json
{"status":"ok","database":"ok"}
```

Isso confirma que tanto a API NestJS quanto a conexão com o PostgreSQL no Supabase estão saudáveis.

---

## 5. Criar o primeiro administrador (`admin:create`)

Um banco novo no Supabase começa **sem usuários**. O script `apps/api/prisma/create-admin.mjs` cria (ou atualiza) a organização inicial e um usuário com perfil `COORDINATION` a partir de variáveis de ambiente — **sem senha padrão** (falha se qualquer variável obrigatória faltar).

Regras das variáveis:

| Variável | Obrigatória | Regras |
| --- | --- | --- |
| `DATABASE_URL` | Sim | String do Session Pooler do Supabase |
| `ADMIN_EMAIL` | Sim | E-mail válido do administrador |
| `ADMIN_NAME` | Sim | Nome completo (3 a 120 caracteres) |
| `ADMIN_PASSWORD` | Sim | 8 a 72 caracteres, com pelo menos uma letra e um número |
| `ADMIN_ORG_NAME` | Não | Nome da organização (padrão: `AgroIntegra`) |

### Opção A — Pelo Render Shell (planos Starter ou superior)

No painel do serviço no Render, abra a aba **Shell** (o diretório já é `/app/apps/api` e `DATABASE_URL` já está definida no ambiente) e execute:

```bash
ADMIN_EMAIL="admin@suaorganizacao.gov.br" \
ADMIN_NAME="Nome do Coordenador" \
ADMIN_PASSWORD="SuaSenhaForte123" \
ADMIN_ORG_NAME="Secretaria Municipal de Agricultura" \
npm run admin:create
```

### Opção B — Rodando localmente contra o Supabase (funciona no plano Free do Render)

O plano Free do Render não oferece acesso ao Shell. Nesse caso, execute o comando na sua máquina na pasta do repositório (as variáveis ficam só na sessão do terminal):

**PowerShell (Windows):**
```powershell
$env:DATABASE_URL="postgresql://postgres.<PROJECT_REF>:<SENHA>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require"
$env:ADMIN_EMAIL="admin@suaorganizacao.gov.br"
$env:ADMIN_NAME="Nome do Coordenador"
$env:ADMIN_PASSWORD="SuaSenhaForte123"
$env:ADMIN_ORG_NAME="Secretaria Municipal de Agricultura"
npm run -w apps/api admin:create
Remove-Item Env:DATABASE_URL, Env:ADMIN_EMAIL, Env:ADMIN_NAME, Env:ADMIN_PASSWORD, Env:ADMIN_ORG_NAME
```

**macOS / Linux:**
```bash
DATABASE_URL="postgresql://postgres.<PROJECT_REF>:<SENHA>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require" \
ADMIN_EMAIL="admin@suaorganizacao.gov.br" \
ADMIN_NAME="Nome do Coordenador" \
ADMIN_PASSWORD="SuaSenhaForte123" \
ADMIN_ORG_NAME="Secretaria Municipal de Agricultura" \
npm run -w apps/api admin:create
```

Saída esperada:
```text
Administrador criado com sucesso.
- Organização: Secretaria Municipal de Agricultura (00000000-0000-4000-8000-000000000001)
- Usuário: Nome do Coordenador <admin@suaorganizacao.gov.br>
- Perfil: COORDINATION
```

Depois do primeiro login no app desktop com essa conta, os demais membros da equipe podem ser convidados diretamente pela tela de **Convites** do sistema.

---

## 6. Conectar o app desktop (`.exe`)

Com o `/health` respondendo `{"status":"ok","database":"ok"}` e o administrador criado, use a URL HTTPS da API no Render (`https://<seu-servico>.onrender.com`, sem barra no final) ao configurar ou gerar o instalador `.exe` do AgroIntegra.

---

## 7. Gerar o APK do técnico apontando para a API

O APK é montado pelo GitHub Actions (`.github/workflows/apks-mobile.yml`):

1. No GitHub, abra **Actions → APKs dos apps de celular → Run workflow**.
2. Em **api_url**, cole a URL HTTPS da API no Render, sem barra no final (ex.: `https://agrointegra-api.onrender.com`).
3. Clique em **Run workflow** e espere terminar. O APK fica na release `mobile-teste` e como anexo da execução.

Regras do campo `api_url`:

- `https://...`: APK de produção. A trava de HTTPS continua ligada (o app recusa abrir se a API não for HTTPS).
- `http://...`: **só para teste** com a API do PC no Wi-Fi. Liga `EXPO_PUBLIC_TESTE_HTTP=true`, que libera tráfego sem cadeado. Nunca distribua esse APK.
- Vazio: modo demonstração, com dados de exemplo e sem API.
- Qualquer outra coisa (ex.: sem `https://`): o workflow para com erro.

O app do agricultor ainda não usa a API (ver `apps/mobile/API.md`, seção 4) e sai sempre em modo demonstração.

---

## Solução de problemas comuns

- **`P1001: Can't reach database server` no Render:** verifique se você usou a URI do **Session pooler** (`*.pooler.supabase.com:5432`), e não a conexão direta (`db.*.supabase.co`, que é IPv6-only).
- **Erro de autenticação na `DATABASE_URL`:** se a senha do Supabase tiver `@`, `#`, `?`, `/` ou `%`, troque por uma senha alfanumérica ou aplique URL-encode.
- **Erro de CORS no `.exe`:** confirme que `WEB_ORIGIN` no Render contém exatamente `http://127.0.0.1:47800` (sem barra no final; `127.0.0.1` e `localhost` são origens diferentes para CORS).
- **`Too many attempts` (429) afetando vários usuários:** confirme que `TRUST_PROXY=1` está definido no Render para a API ler o IP real atrás do proxy reverso.
- **Módulo de clima (Open-Meteo) em produção:** com `NODE_ENV=production`, o Open-Meteo só ativa se `OPEN_METEO_API_KEY` (plano comercial) for preenchida; sem ela, o clima continua funcionando normalmente via INMET.
