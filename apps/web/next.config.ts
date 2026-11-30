import path from 'node:path';
import type { NextConfig } from 'next';
import { assertNoForbiddenPublicSecrets } from './src/lib/backend-config';

// Valida no build/start do Next.js usando o process.env completo do servidor,
// bloqueando nomes arbitrários de segredos em variáveis NEXT_PUBLIC_*.
assertNoForbiddenPublicSecrets(process.env);

// Build do app desktop (apps/desktop/scripts/prepare-runtime.mjs): servidor "standalone",
// com só os arquivos necessários, para rodar embutido no instalador com um node.exe próprio.
const desktopBuild = process.env.AGROINTEGRA_DESKTOP_BUILD === '1';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(desktopBuild && {
    output: 'standalone' as const,
    // Monorepo: rastreia dependências a partir da raiz (node_modules içados pelo npm).
    outputFileTracingRoot: path.resolve(process.cwd(), '..', '..'),
  }),
};

export default nextConfig;
