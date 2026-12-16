import { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { DEMO_PASSWORD } from '../prisma/seed-users';
import { BrevoMailer, LogMailer, MAILER } from '../src/mail/mail';
import { createTestApp, resetData, tokenFor } from './fixtures';
import { TestDatabase } from './test-database';

// Dois técnicos no mesmo celular: quem está logado avisa o servidor que há dados de outro
// técnico parados no aparelho. O dono recebe aviso no painel e um e-mail (no máximo 1 por dia).
describe('Aviso de dados parados no celular', () => {
  let app: INestApplication;
  let prisma: TestDatabase;
  let mailer: LogMailer;
  let bruno: string; // quem está com o celular
  let anaId: string; // dona dos dados parados
  let coordId: string;

  const api = () => request(app.getHttpServer());
  const notice = (token: string, owners: unknown) =>
    api().post('/aparelho/pendencias').set({ Authorization: `Bearer ${token}` }).send({ owners });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(TestDatabase);
    await resetData(prisma);
    mailer = app.get(MAILER);
    bruno = await tokenFor(app, 'tecnico@agrointegra.demo');
    const org = (await prisma.organizationMembership.findFirstOrThrow({ where: { user: { email: 'tecnico@agrointegra.demo' } } })).organizationId;
    const ana = await prisma.user.create({
      data: { name: 'Ana Souza', email: 'ana.pendencias@agrointegra.demo', role: 'TECHNICIAN', passwordHash: await bcrypt.hash(DEMO_PASSWORD, 4) },
    });
    await prisma.organizationMembership.create({ data: { userId: ana.id, organizationId: org, role: 'TECHNICIAN' } });
    anaId = ana.id;
    coordId = (await prisma.user.findUniqueOrThrow({ where: { email: 'coordenacao@agrointegra.demo' } })).id;
  });

  afterAll(() => app.close());

  it('exige login', async () => {
    await api().post('/aparelho/pendencias').send({ owners: [] }).expect(401);
  });

  it('avisa a dona no painel e por e-mail, só com a quantidade (sem dado de produtor)', async () => {
    mailer.sent.length = 0;
    const res = await notice(bruno, [{ userId: anaId, count: 3 }]).expect(200);
    expect(res.body.results).toEqual([{ userId: anaId, status: 'notified' }]);

    const n = await prisma.notification.findMany({ where: { userId: anaId, type: 'DEVICE_PENDING' } });
    expect(n).toHaveLength(1);
    expect(n[0].body).toContain('3 itens');

    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toEqual({ email: 'ana.pendencias@agrointegra.demo', name: 'Ana Souza' });
    expect(mailer.sent[0].subject).toMatch(/não enviados/);
    expect(mailer.sent[0].text).toContain('3 itens');
    expect(mailer.sent[0].text).toContain('Ana');

    const audit = await prisma.auditLog.findMany({ where: { action: 'DEVICE_PENDING_NOTICE', entityId: anaId } });
    expect(audit).toHaveLength(1);
  });

  it('não repete em menos de 24 h (nem vindo de outro aparelho)', async () => {
    mailer.sent.length = 0;
    const res = await notice(bruno, [{ userId: anaId, count: 5 }]).expect(200);
    expect(res.body.results).toEqual([{ userId: anaId, status: 'recent' }]);
    expect(mailer.sent).toHaveLength(0);
    expect(await prisma.notification.count({ where: { userId: anaId, type: 'DEVICE_PENDING' } })).toBe(1);
  });

  it('ignora a própria pessoa e quem não é da organização, sem dizer quem existe', async () => {
    mailer.sent.length = 0;
    const brunoId = (await prisma.user.findUniqueOrThrow({ where: { email: 'tecnico@agrointegra.demo' } })).id;
    const fora = await prisma.user.create({
      data: { name: 'Fora', email: 'fora.pendencias@agrointegra.demo', role: 'TECHNICIAN', passwordHash: 'x' },
    });
    const res = await notice(bruno, [
      { userId: brunoId, count: 1 },
      { userId: fora.id, count: 1 },
      { userId: '3f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', count: 1 },
    ]).expect(200);
    expect(res.body.results.map((r: { status: string }) => r.status)).toEqual(['ignored', 'ignored', 'ignored']);
    expect(mailer.sent).toHaveLength(0);
  });

  it('valida o corpo', async () => {
    await notice(bruno, [{ userId: 'abc', count: 1 }]).expect(400);
    await notice(bruno, [{ userId: anaId, count: 0 }]).expect(400);
    await notice(bruno, Array.from({ length: 21 }, () => ({ userId: anaId, count: 1 }))).expect(400);
  });

  it('falha no envio do e-mail não derruba o aviso no painel', async () => {
    await prisma.auditLog.deleteMany({ where: { action: 'DEVICE_PENDING_NOTICE' } });
    const original = mailer.send.bind(mailer);
    mailer.send = async () => {
      throw new Error('Brevo fora do ar');
    };
    try {
      const res = await notice(bruno, [{ userId: coordId, count: 2 }]).expect(200);
      expect(res.body.results).toEqual([{ userId: coordId, status: 'notified' }]);
      expect(await prisma.notification.count({ where: { userId: coordId, type: 'DEVICE_PENDING' } })).toBe(1);
    } finally {
      mailer.send = original;
    }
  });
});

describe('BrevoMailer', () => {
  const msg = { to: { email: 'ana@exemplo.gov.br', name: 'Ana' }, subject: 'Assunto', text: 'Texto', html: '<p>Texto</p>' };

  it('chama a API transacional do Brevo com a chave no cabeçalho', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, status: 201, text: async () => '{"messageId":"m1"}' };
    }) as unknown as typeof fetch;
    await new BrevoMailer({ apiKey: 'chave-secreta', fromEmail: 'nao-responda@exemplo.gov.br', fromName: 'AgroIntegra' }, fake).send(msg);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>)['api-key']).toBe('chave-secreta');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      sender: { email: 'nao-responda@exemplo.gov.br', name: 'AgroIntegra' },
      to: [{ email: 'ana@exemplo.gov.br', name: 'Ana' }],
      subject: 'Assunto',
      textContent: 'Texto',
      htmlContent: '<p>Texto</p>',
    });
  });

  it('resposta de erro vira exceção sem expor a chave', async () => {
    const fake = (async () => ({ ok: false, status: 401, text: async () => '{"message":"Key not found"}' })) as unknown as typeof fetch;
    const err = await new BrevoMailer({ apiKey: 'chave-secreta', fromEmail: 'a@b.c', fromName: 'X' }, fake).send(msg).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String((err as Error).message)).toContain('401');
    expect(String((err as Error).message)).not.toContain('chave-secreta');
  });
});
