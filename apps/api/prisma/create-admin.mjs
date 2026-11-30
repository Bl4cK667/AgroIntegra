// Cria (ou atualiza) a organização inicial e o primeiro usuário COORDINATION
// a partir de variáveis de ambiente. Nunca usa senha padrão.
//
// Uso:
//   ADMIN_EMAIL=admin@organizacao.gov.br \
//   ADMIN_NAME="Nome Completo" \
//   ADMIN_PASSWORD="<senha forte>" \
//   npm run admin:create
//
// Opcional:
//   ADMIN_ORG_NAME="Secretaria Municipal de Agricultura" (padrão: "AgroIntegra")

import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

// Carrega .env localmente quando dotenv está disponível (em produção as envs vêm do servidor).
try {
  await import('dotenv/config');
} catch {
  // dotenv é devDependency e não está presente na imagem de produção.
}

const DEFAULT_ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const DEFAULT_ORGANIZATION_NAME = 'AgroIntegra';
// Mesma regra de apps/api/src/invitations/invitation.dto.ts: 8 a 72 caracteres, letras e números.
const PASSWORD_RULE = /^(?=.*[A-Za-zÀ-ÿ])(?=.*\d).{8,72}$/s;
const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readRequiredConfig(env) {
  const errors = [];

  const rawEmail = env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
  if (!rawEmail) {
    errors.push('ADMIN_EMAIL não informada.');
  } else if (rawEmail.length > 254 || !EMAIL_RULE.test(rawEmail)) {
    errors.push('ADMIN_EMAIL não é um e-mail válido.');
  }

  const rawName = env.ADMIN_NAME?.trim().replace(/\s+/g, ' ') ?? '';
  if (!rawName) {
    errors.push('ADMIN_NAME não informada.');
  } else if (rawName.length < 3 || rawName.length > 120) {
    errors.push('ADMIN_NAME precisa ter entre 3 e 120 caracteres.');
  }

  const rawPassword = env.ADMIN_PASSWORD ?? '';
  if (!rawPassword) {
    errors.push('ADMIN_PASSWORD não informada (não existe senha padrão).');
  } else if (!PASSWORD_RULE.test(rawPassword)) {
    errors.push('ADMIN_PASSWORD precisa ter de 8 a 72 caracteres, com pelo menos uma letra e um número.');
  }

  const rawOrgName = env.ADMIN_ORG_NAME?.trim().replace(/\s+/g, ' ') ?? '';
  if (rawOrgName.length > 120) {
    errors.push('ADMIN_ORG_NAME pode ter no máximo 120 caracteres.');
  }

  if (!env.DATABASE_URL?.trim()) {
    errors.push('DATABASE_URL não informada.');
  }

  if (errors.length > 0) {
    console.error('Erro ao criar administrador:');
    for (const err of errors) {
      console.error(`- ${err}`);
    }
    console.error('\nDefina DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME e ADMIN_PASSWORD e tente novamente.');
    process.exit(1);
  }

  return {
    email: rawEmail,
    name: rawName,
    password: rawPassword,
    orgName: rawOrgName || DEFAULT_ORGANIZATION_NAME,
    orgNameProvided: rawOrgName.length > 0,
  };
}

async function main() {
  const cfg = readRequiredConfig(process.env);
  const prisma = new PrismaClient();

  try {
    const org = await prisma.organization.upsert({
      where: { id: DEFAULT_ORGANIZATION_ID },
      create: { id: DEFAULT_ORGANIZATION_ID, name: cfg.orgName, active: true },
      update: cfg.orgNameProvided ? { name: cfg.orgName, active: true } : { active: true },
    });

    const existing = await prisma.user.findUnique({
      where: { email: cfg.email },
      select: { id: true },
    });

    const passwordHash = await bcrypt.hash(cfg.password, 10);

    const user = await prisma.user.upsert({
      where: { email: cfg.email },
      create: {
        name: cfg.name,
        email: cfg.email,
        passwordHash,
        role: Role.COORDINATION,
        active: true,
      },
      update: {
        name: cfg.name,
        passwordHash,
        role: Role.COORDINATION,
        active: true,
      },
    });

    await prisma.organizationMembership.upsert({
      where: { userId_organizationId: { userId: user.id, organizationId: org.id } },
      create: { userId: user.id, organizationId: org.id, role: Role.COORDINATION, active: true },
      update: { role: Role.COORDINATION, active: true },
    });

    const action = existing ? 'atualizado' : 'criado';
    console.log(`Administrador ${action} com sucesso.`);
    console.log(`- Organização: ${org.name} (${org.id})`);
    console.log(`- Usuário: ${user.name} <${user.email}>`);
    console.log(`- Perfil: ${user.role}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Falha ao criar administrador:', err?.message ?? err);
  process.exit(1);
});
