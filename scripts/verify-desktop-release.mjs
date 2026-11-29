#!/usr/bin/env node
// Verifica o artefato que será entregue, sem instalar nem executar o aplicativo.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readlinkSync, readdirSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const production = args.includes('--production');
const universal = args.includes('--universal');
const files = args.filter((arg) => !arg.startsWith('--'));
if (process.platform !== 'darwin' || files.length !== 1 || args.some((arg) => arg.startsWith('--') && !['--production', '--universal'].includes(arg))) {
  console.error('Uso no macOS: node scripts/verify-desktop-release.mjs arquivo.dmg [--production] [--universal]');
  process.exit(1);
}

const dmg = resolve(files[0]);
const checks = [];
function run(command, commandArgs) {
  return execFileSync(command, commandArgs, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 }).trim();
}
function check(name, fn, required = true) {
  try {
    const detail = fn();
    checks.push({ name, ok: true, required, detail });
    return detail;
  } catch (error) {
    // Comandos recebem apenas caminhos dos artefatos, nunca credenciais.
    checks.push({ name, ok: false, required, detail: String(error.stderr?.toString().trim() || error.message) });
    return null;
  }
}
function expect(condition, message) {
  if (!condition) throw new Error(message);
}

let mounted = false;
const mount = mkdtempSync(join(tmpdir(), 'agrointegra-dmg-check-'));
try {
  const image = check('integridade-dmg', () => {
    expect(dmg.toLowerCase().endsWith('.dmg') && existsSync(dmg), 'Informe um arquivo .dmg existente.');
    return run('hdiutil', ['verify', dmg]);
  });
  if (image !== null) {
    const attached = check('montagem-somente-leitura', () => {
      const output = run('hdiutil', ['attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount, dmg]);
      mounted = true;
      return output;
    });
    if (attached !== null) {
      check('atalho-applications', () => {
        const link = join(mount, 'Applications');
        expect(lstatSync(link).isSymbolicLink() && readlinkSync(link) === '/Applications', 'O instalador deve conter o atalho Applications → /Applications.');
        return '/Applications';
      });
      const appName = check('app-unico', () => {
        const apps = readdirSync(mount).filter((name) => name.endsWith('.app'));
        expect(apps.length === 1, 'O DMG deve conter exatamente um aplicativo.');
        return apps[0];
      });
      if (appName) {
        const app = join(mount, appName);
        const info = check('metadados-app', () => {
          const plist = JSON.parse(run('plutil', ['-convert', 'json', '-o', '-', join(app, 'Contents', 'Info.plist')]));
          expect(plist.CFBundleIdentifier === 'br.agrointegra.desktop', 'Identificador do aplicativo inesperado.');
          expect(/^\d+\.\d+\.\d+(?:[.-][\w.-]+)?$/.test(plist.CFBundleShortVersionString), 'Versão do aplicativo ausente ou inválida.');
          expect(plist.CFBundleExecutable && basename(plist.CFBundleExecutable) === plist.CFBundleExecutable, 'Nome do executável inválido.');
          expect(plist.CFBundleIconFile && basename(plist.CFBundleIconFile) === plist.CFBundleIconFile, 'Nome do ícone inválido.');
          expect(existsSync(join(app, 'Contents', 'Resources', plist.CFBundleIconFile)), 'Ícone do aplicativo ausente.');
          return { identifier: plist.CFBundleIdentifier, version: plist.CFBundleShortVersionString, executable: plist.CFBundleExecutable, minimumMacOS: plist.LSMinimumSystemVersion };
        });
        if (info) {
          const executable = join(app, 'Contents', 'MacOS', info.executable);
          check('arquiteturas', () => {
            const archs = run('lipo', ['-archs', executable]).split(/\s+/);
            expect(archs.includes('arm64') || archs.includes('x86_64'), 'Nenhuma arquitetura macOS suportada.');
            if (universal) expect(archs.includes('arm64') && archs.includes('x86_64'), 'O pacote universal precisa de arm64 e x86_64.');
            return archs;
          });
          check('bibliotecas-sem-ambiente-dev', () => {
            // Binários universais têm um cabeçalho por arquitetura, sem indentação. Só as
            // linhas indentadas de bibliotecas representam dependências do executável.
            const libraries = [...new Set(run('otool', ['-L', executable]).split('\n')
              .filter((line) => /^\s+\S.* \(compatibility version /.test(line))
              .map((line) => line.trim().split(' (')[0]))];
            expect(libraries.length > 0, 'Não foi possível identificar as bibliotecas do executável.');
            const external = libraries.filter((library) => library.startsWith('/') && !library.startsWith('/System/Library/') && !library.startsWith('/usr/lib/'));
            expect(external.length === 0, `Bibliotecas fora do sistema/app: ${external.join(', ')}`);
            return libraries;
          });
        }
        check('integridade-assinatura', () => run('codesign', ['--verify', '--deep', '--strict', '--verbose=2', app]));
        check('identidade-distribuicao', () => {
          // codesign escreve os detalhes no stderr mesmo quando retorna sucesso.
          const result = spawnSync('codesign', ['-dv', '--verbose=4', app], { encoding: 'utf8', timeout: 30_000 });
          expect(!result.error && result.status === 0, result.error?.message || result.stderr);
          expect(/^Authority=Developer ID Application:/m.test(result.stderr), 'A distribuição pública exige assinatura Developer ID Application; assinatura ad-hoc não é suficiente.');
          return result.stderr.split('\n').filter((line) => /^(Authority|TeamIdentifier|Identifier)=/.test(line));
        }, production);
        check('gatekeeper', () => run('spctl', ['--assess', '--type', 'execute', '--verbose=2', app]), production);
        check('notarizacao-dmg', () => run('xcrun', ['stapler', 'validate', dmg]), production);
      }
    }
  }
} finally {
  if (mounted) {
    check('desmontagem', () => {
      const output = run('hdiutil', ['detach', mount]);
      mounted = false;
      return output;
    });
  }
  if (!mounted) rmdirSync(mount);
}

const ok = checks.every((item) => item.ok || !item.required);
console.log(JSON.stringify({ artifact: dmg, mode: production ? 'production' : 'local', universal, ok, checks }, null, 2));
process.exitCode = ok ? 0 : 1;
