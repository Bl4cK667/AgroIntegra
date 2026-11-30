// Monta apps/desktop/runtime/ com a interface do AgroIntegra para embutir no instalador Windows:
//
//   runtime/node/node.exe            Node.js (o mesmo que roda este script)
//   runtime/web/apps/web/server.js   servidor Next.js "standalone" + .next/static + public
//
// O app desktop sobe esse servidor em http://127.0.0.1:47800 e abre a janela nele. A API e o
// banco NÃO entram aqui: a API fica na nuvem (docs/deploy-api.md) e guarda os segredos.
//
// Uso:
//   AGROINTEGRA_API_URL=https://api.exemplo.com.br node scripts/prepare-runtime.mjs
//   node scripts/prepare-runtime.mjs --local     # testes: API em http://localhost:3001
//
// O endereço da API é gravado no build da interface (NEXT_PUBLIC_API_URL): para trocar, gere de novo.
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(desktop, '..', '..');
const web = path.join(root, 'apps', 'web');
const out = path.join(desktop, 'runtime');

const local = process.argv.includes('--local');
const apiUrl = process.env.AGROINTEGRA_API_URL?.trim() || (local ? 'http://localhost:3001' : '');
if (!apiUrl) {
  console.error(
    'Informe o endereço da API na nuvem:\n' +
      '  PowerShell: $env:AGROINTEGRA_API_URL="https://api.exemplo.com.br"; npm run desktop:exe\n' +
      'Para testar com a API rodando neste computador: npm run desktop:exe:local',
  );
  process.exit(1);
}
console.log(`Interface apontando para a API: ${apiUrl}`);

execSync('npm run build', {
  cwd: web,
  stdio: 'inherit',
  env: { ...process.env, AGROINTEGRA_DESKTOP_BUILD: '1', NEXT_PUBLIC_API_URL: apiUrl, NODE_ENV: 'production' },
});

const standalone = path.join(web, '.next', 'standalone');
if (!existsSync(path.join(standalone, 'apps', 'web', 'server.js'))) {
  console.error('Build standalone não encontrado em apps/web/.next/standalone.');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'node'), { recursive: true });
cpSync(standalone, path.join(out, 'web'), { recursive: true });
// O standalone não inclui os arquivos estáticos: copiados ao lado do server.js, como o Next espera.
cpSync(path.join(web, '.next', 'static'), path.join(out, 'web', 'apps', 'web', '.next', 'static'), { recursive: true });
cpSync(path.join(web, 'public'), path.join(out, 'web', 'apps', 'web', 'public'), { recursive: true });
// .env* locais nunca vão para o instalador.
for (const name of ['.env', '.env.local', '.env.production', '.env.production.local']) {
  rmSync(path.join(out, 'web', 'apps', 'web', name), { force: true });
}
cpSync(process.execPath, path.join(out, 'node', path.basename(process.execPath)));

console.log(`Runtime pronto em ${out} (Node ${process.version}).`);
