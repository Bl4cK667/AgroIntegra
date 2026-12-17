import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { DEMO_PASSWORD } from '../prisma/seed-users';
import { AppModule } from '../src/app.module';
import { CLIMA_CONFIG, ClimaConfig } from '../src/clima/clima.config';
import { CLIMA_FETCH, FetchLike } from '../src/clima/http-json';
import { configureApp } from '../src/configure-app';
import { makeCpf, resetData, tokenFor } from './fixtures';
import { TestDatabase } from './test-database';

// Alertas de clima: avisos do INMET -> propriedades atingidas -> notificação à equipe.
// Nenhuma chamada sai para a internet. Os avisos são montados no formato real do INMET
// (ver clima-alerts-parse.spec.ts), com horários relativos a agora.

const ORG_A = '00000000-0000-4000-8000-000000000001';
type Pos = [number, number];
const box = (west: number, north: number, east: number, south: number) => ({
  type: 'Polygon',
  coordinates: [[[west, north], [east, north], [east, south], [west, south], [west, north]] as Pos[]],
});
// Área do aviso de tempestade: em volta de Canaã dos Carajás.
const AREA_CANAA = box(-50.0, -6.3, -49.7, -6.7);
const AREA_LONGE = box(-40.0, -10.0, -39.0, -11.0);
// Polígono que se cruza (gravata): o PostGIS corrige com ST_MakeValid.
const GRAVATA = { type: 'Polygon', coordinates: [[[-45, -10], [-44, -11], [-44, -10], [-45, -11], [-45, -10]]] };
const PERIMETRO = box(-49.9, -6.5, -49.899, -6.501); // dentro da área de Canaã

// "AAAA-MM-DD HH:MM" no horário de Brasília, deslocado de agora.
const br = (hours: number) => new Date(Date.now() + hours * 3_600_000 - 3 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

function aviso(id: number, over: Record<string, unknown>) {
  return {
    id: id * 10, id_aviso: id, id_sequencia: 1, codigo: `urn:oid:2.49.0.0.76.0.2026.${id}.1`,
    descricao: 'Tempestade', severidade: 'Perigo', id_severidade: 7, aviso_cor: '#FFB84D',
    inicio: br(-1), fim: br(10), poligono: JSON.stringify(AREA_CANAA), geocodes: '1502152', estados: 'Pará',
    riscos: ['Chuva entre 30 e 60 mm/h, ventos intensos (60-100 km/h).'], instrucoes: ['Em caso de rajadas de vento, não se abrigue debaixo de árvores.'],
    encerrado: false, ...over,
  };
}
const TEMPESTADE = (over: Record<string, unknown> = {}) => aviso(100, over);
const BAIXA_UMIDADE = aviso(200, {
  descricao: 'Baixa Umidade', severidade: 'Perigo Potencial', id_severidade: 6, aviso_cor: '#FFFE00',
  inicio: br(24), fim: br(36), poligono: JSON.stringify(AREA_LONGE), geocodes: '1505536,2900207', riscos: ['Umidade entre 30% e 20%.'],
});
const DISTANTE = aviso(300, { descricao: 'Onda de Calor', severidade: 'Grande Perigo', id_severidade: 8, poligono: JSON.stringify(GRAVATA), geocodes: '2900207' });

const IBGE_PA = [
  { 'municipio-id': 1502152, 'municipio-nome': 'Canaã dos Carajás' },
  { 'municipio-id': 1505536, 'municipio-nome': 'Parauapebas' },
];

const config: ClimaConfig = {
  inmetBaseUrl: 'https://inmet.teste',
  ibgeBaseUrl: 'https://ibge.teste',
  openMeteo: { enabled: false, baseUrl: 'https://open-meteo.teste', apiKey: null },
  defaultMunicipality: { ibgeCode: '1502152', name: 'Canaã dos Carajás/PA' },
  cacheMinutes: 180,
  failureBackoffMinutes: 10,
  timeoutMs: 1000,
  retryDelaysMs: [0, 0],
  timezone: 'America/Belem',
  alerts: { scheduleEnabled: false, importOnStart: false, cron: '0 */30 * * * *', staleMinutes: 90, notifyMinSeverity: 'POTENTIAL_DANGER', retentionDays: 365, timeoutMs: 1000 },
};

describe('Clima: alertas (avisos do INMET)', () => {
  let app: INestApplication;
  let prisma: TestDatabase;
  let coord: string;
  let tech: string;
  let techId: string;
  let coordId: string;
  let orgB: string;
  let coordB: string;
  let coordBId: string;
  let feed: unknown = { hoje: [], futuro: [] };
  let inmetDown = false;
  const p: Record<string, string> = {};

  const fakeFetch: FetchLike = async (url) => {
    const host = new URL(url).host;
    if (host === 'inmet.teste') {
      if (inmetDown) return { ok: false, status: 503, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => feed };
    }
    if (host === 'ibge.teste') return { ok: true, status: 200, json: async () => IBGE_PA };
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const api = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const refresh = async () => (await api().post('/clima/alerts/refresh').set(as(coord)).expect(200)).body;
  const alertId = async (externalId: number) => (await prisma.weatherAlert.findFirstOrThrow({ where: { externalId: String(externalId) } })).id;
  const notices = (userId: string) =>
    prisma.notification.findMany({ where: { userId, type: 'WEATHER_ALERT' }, orderBy: { createdAt: 'asc' } });

  async function property(organizationId: string, seed: number, name: string, extra: Record<string, unknown>) {
    const producer = await prisma.producer.create({
      data: { organizationId, name: `Produtor ${name}`, searchName: `produtor ${seed}`, cpf: makeCpf(seed), community: 'Vila', createdById: techId },
    });
    const created = await prisma.property.create({
      data: { organizationId, producerId: producer.id, name, areaHa: 5, locality: 'Vila', createdById: techId, ...extra },
    });
    return created.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule], providers: [TestDatabase] })
      .overrideProvider(CLIMA_FETCH)
      .useValue(fakeFetch)
      .overrideProvider(CLIMA_CONFIG)
      .useValue(config)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(TestDatabase);
    await prisma.weatherAlert.deleteMany();
    await prisma.weatherAlertImport.deleteMany();
    await resetData(prisma);
    coord = await tokenFor(app, 'coordenacao@agrointegra.demo');
    tech = await tokenFor(app, 'tecnico@agrointegra.demo');
    techId = (await prisma.user.findUniqueOrThrow({ where: { email: 'tecnico@agrointegra.demo' } })).id;
    coordId = (await prisma.user.findUniqueOrThrow({ where: { email: 'coordenacao@agrointegra.demo' } })).id;

    orgB = (await prisma.organization.create({ data: { name: 'Secretaria de Teste B (clima)' } })).id;
    const userB = await prisma.user.create({
      data: { name: 'Coordenação B', email: 'coord.b.clima@agrointegra.demo', role: 'COORDINATION', passwordHash: await bcrypt.hash(DEMO_PASSWORD, 4) },
    });
    coordBId = userB.id;
    await prisma.organizationMembership.create({ data: { userId: userB.id, organizationId: orgB, role: 'COORDINATION' } });
    coordB = await tokenFor(app, 'coord.b.clima@agrointegra.demo');

    // Organização A
    p.perimetro = await property(ORG_A, 7101, 'A1 Sítio Perímetro', { latitude: -6.0, longitude: -49.0 }); // ponto fora; o perímetro vale
    p.ponto = await property(ORG_A, 7102, 'A2 Sítio Ponto', { latitude: -6.45, longitude: -49.85 });
    p.fora = await property(ORG_A, 7103, 'A3 Sítio Fora', { latitude: -6.0, longitude: -49.0, city: 'Canaã dos Carajás', state: 'PA' });
    p.municipio = await property(ORG_A, 7104, 'A4 Sítio Parauapebas', { city: 'Parauapebas', state: 'PA' });
    p.padrao = await property(ORG_A, 7105, 'A5 Sítio Sem Endereço', {});
    p.excluida = await property(ORG_A, 7106, 'A6 Sítio Excluído', { latitude: -6.45, longitude: -49.85, deletedAt: new Date() });
    await api().post(`/properties/${p.perimetro}/features`).set(as(tech)).send({ type: 'PERIMETER', geometry: PERIMETRO }).expect(201);
    // Organização B: uma propriedade na área da tempestade.
    p.orgB = await property(orgB, 7201, 'B1 Sítio Outra Secretaria', { latitude: -6.5, longitude: -49.8 });

    feed = { hoje: [TEMPESTADE(), DISTANTE], futuro: [BAIXA_UMIDADE] };
  });

  afterAll(async () => {
    await prisma.weatherAlert.deleteMany();
    await prisma.weatherAlertImport.deleteMany();
    await prisma.notification.deleteMany({ where: { type: 'WEATHER_ALERT' } });
    await prisma.property.deleteMany({ where: { organizationId: orgB } });
    await prisma.producer.deleteMany({ where: { organizationId: orgB } });
    await prisma.organizationMembership.deleteMany({ where: { organizationId: orgB } });
    await prisma.user.delete({ where: { id: coordBId } });
    await prisma.organization.delete({ where: { id: orgB } });
    await app.close();
  });

  it('exige login; só a coordenação manda consultar agora', async () => {
    await api().get('/clima/alerts').expect(401);
    await api().post('/clima/alerts/refresh').set(as(tech)).expect(403);
  });

  it('antes da primeira consulta: lista vazia, com aviso de que ainda não consultou', async () => {
    const res = await api().get('/clima/alerts').set(as(coord)).expect(200);
    expect(res.body).toMatchObject({ source: 'INMET', fetchedAt: null, stale: true, alerts: [] });
    expect(res.body.warning).toBe('Os avisos do INMET ainda não foram consultados.');
  });

  it('consulta: grava os avisos (polígono corrigido) e notifica cada organização atingida', async () => {
    const result = await refresh();
    expect(result).toMatchObject({ status: 'SUCCESS', alerts: 3, skipped: 0 });
    expect(result.notifications).toBe(3); // A: tempestade + baixa umidade; B: tempestade

    const [{ type, valid }] = await prisma.$queryRaw<{ type: string; valid: boolean }[]>`
      SELECT GeometryType(geom) AS type, ST_IsValid(geom) AS valid FROM "WeatherAlert" WHERE "externalId" = '300'`;
    expect({ type, valid }).toEqual({ type: 'MULTIPOLYGON', valid: true });
  });

  it('lista da organização: só avisos que atingem propriedades dela, do grau mais alto para o mais baixo', async () => {
    const res = await api().get('/clima/alerts').set(as(coord)).expect(200);
    expect(res.body).toMatchObject({ stale: false, warning: null, sourceLabel: 'INMET' });
    expect(res.body.attribution).toContain('INMET');
    expect(new Date(res.body.fetchedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(res.body.alerts.map((a: { event: string; severity: string; propertyCount: number }) => [a.event, a.severity, a.propertyCount])).toEqual([
      ['Tempestade', 'DANGER', 3], // perímetro, ponto e município padrão (a excluída e a de fora não contam)
      ['Baixa Umidade', 'POTENTIAL_DANGER', 1], // Parauapebas, pelo município do cadastro
    ]);
    const storm = res.body.alerts[0];
    expect(storm).toMatchObject({ severityLabel: 'Perigo', color: '#FFB84D', active: true, started: true });
    expect(storm.period).toMatch(/^de \d{2}\/\d{2} \d{2}:\d{2} a \d{2}\/\d{2} \d{2}:\d{2}$/);
    expect(storm.risks[0]).toContain('mm/h');
    expect(res.body.alerts[1].started).toBe(false); // aviso futuro já aparece

    const resB = await api().get('/clima/alerts').set(as(coordB)).expect(200);
    expect(resB.body.alerts.map((a: { event: string; propertyCount: number }) => [a.event, a.propertyCount])).toEqual([['Tempestade', 1]]);
  });

  it('por propriedade: perímetro vale mais que o ponto; localização vale mais que o município', async () => {
    const of = async (id: string) => (await api().get(`/clima/properties/${id}/alerts`).set(as(tech)).expect(200)).body.alerts;
    expect((await of(p.perimetro)).map((a: { matchedBy: string }) => a.matchedBy)).toEqual(['PERIMETER']);
    expect((await of(p.ponto)).map((a: { matchedBy: string }) => a.matchedBy)).toEqual(['POINT']);
    expect(await of(p.fora)).toEqual([]);
    const mun = await of(p.municipio);
    expect(mun.map((a: { event: string; matchedBy: string }) => [a.event, a.matchedBy])).toEqual([['Baixa Umidade', 'MUNICIPALITY']]);
    expect(mun[0].matchedByLabel).toBe('O município do cadastro está na lista do aviso.');
    expect((await of(p.padrao)).map((a: { matchedBy: string }) => a.matchedBy)).toEqual(['DEFAULT_MUNICIPALITY']);

    await api().get(`/clima/properties/${p.excluida}/alerts`).set(as(tech)).expect(404);
    await api().get(`/clima/properties/${p.perimetro}/alerts`).set(as(coordB)).expect(404); // outra organização
  });

  it('detalhe: área em GeoJSON e propriedades atingidas da organização, paginadas', async () => {
    const id = await alertId(100);
    const page1 = await api().get(`/clima/alerts/${id}?pageSize=2`).set(as(coord)).expect(200);
    expect(page1.body.alert.geometry.type).toBe('MultiPolygon');
    expect(page1.body.alert).toMatchObject({ event: 'Tempestade', geocodeCount: 1, states: 'Pará' });
    expect(page1.body.properties).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(page1.body.properties.items.map((i: { name: string }) => i.name)).toEqual(['A1 Sítio Perímetro', 'A2 Sítio Ponto']);
    expect(page1.body.properties.items[0].producer.name).toBe('Produtor A1 Sítio Perímetro');
    const page2 = await api().get(`/clima/alerts/${id}?pageSize=2&page=2`).set(as(coord)).expect(200);
    expect(page2.body.properties.items.map((i: { name: string }) => i.name)).toEqual(['A5 Sítio Sem Endereço']);

    // Aviso que não atinge a organização: aparece, sem propriedades.
    const far = await api().get(`/clima/alerts/${await alertId(300)}`).set(as(coord)).expect(200);
    expect(far.body.properties.total).toBe(0);
    await api().get('/clima/alerts/00000000-0000-4000-8000-00000000abcd').set(as(coord)).expect(404);
    await api().get(`/clima/alerts/${id}?pageSize=500`).set(as(coord)).expect(400);
  });

  it('notificação: coordenação e técnicos, uma por aviso, com link para o aviso', async () => {
    const storm = await alertId(100);
    for (const userId of [coordId, techId]) {
      const list = await notices(userId);
      expect(list.map((n) => n.title).sort()).toEqual(['Aviso do INMET: Baixa Umidade (Perigo Potencial)', 'Aviso do INMET: Tempestade (Perigo)']);
      const n = list.find((x) => x.title.includes('Tempestade'))!;
      expect(n.body).toMatch(/^Atinge 3 propriedades, de \d{2}\/\d{2} \d{2}:\d{2} a \d{2}\/\d{2} \d{2}:\d{2}\. Chuva entre 30 e 60 mm\/h/);
      expect(n.href).toBe(`/clima/avisos/${storm}`);
      expect(n.organizationId).toBe(ORG_A);
    }
    const listB = await notices(coordBId);
    expect(listB.map((n) => [n.title, n.organizationId])).toEqual([['Aviso do INMET: Tempestade (Perigo)', orgB]]);
    expect(listB[0].body).toMatch(/^Atinge 1 propriedade,/);
  });

  it('consultar de novo não repete a notificação', async () => {
    const result = await refresh();
    expect(result.notifications).toBe(0);
    expect(await notices(coordId)).toHaveLength(2);
  });

  it('reemissão com grau maior avisa de novo; grau menor ou sequência antiga, não', async () => {
    feed = { hoje: [TEMPESTADE({ id_sequencia: 2, severidade: 'Grande Perigo', id_severidade: 8 }), DISTANTE], futuro: [BAIXA_UMIDADE] };
    expect((await refresh()).notifications).toBe(2); // A e B
    const last = (await notices(coordId)).pop()!;
    expect(last.title).toBe('Aviso do INMET agravado: Tempestade (Grande Perigo)');

    feed = { hoje: [TEMPESTADE({ id_sequencia: 3, severidade: 'Perigo', id_severidade: 7 }), DISTANTE], futuro: [BAIXA_UMIDADE] };
    expect((await refresh()).notifications).toBe(0);
    feed = { hoje: [TEMPESTADE({ id_sequencia: 1, severidade: 'Grande Perigo' }), DISTANTE], futuro: [BAIXA_UMIDADE] };
    expect((await refresh()).notifications).toBe(0);
    const stored = await prisma.weatherAlert.findFirstOrThrow({ where: { externalId: '100' } });
    expect({ sequence: stored.sequence, severity: stored.severity }).toEqual({ sequence: 3, severity: 'DANGER' });
    expect(await notices(coordId)).toHaveLength(3);
  });

  it('propriedade que muda de lugar sai do aviso na consulta seguinte', async () => {
    await prisma.property.update({ where: { id: p.ponto }, data: { latitude: -6.0, longitude: -49.0 } });
    await refresh();
    const res = await api().get('/clima/alerts').set(as(coord)).expect(200);
    expect(res.body.alerts.find((a: { event: string }) => a.event === 'Tempestade').propertyCount).toBe(2);
    expect((await api().get(`/clima/properties/${p.ponto}/alerts`).set(as(coord)).expect(200)).body.alerts).toEqual([]);
  });

  it('INMET fora do ar: mantém os avisos guardados; depois de 90 min sem resposta, avisa que está desatualizado', async () => {
    inmetDown = true;
    const result = await refresh();
    expect(result).toMatchObject({ status: 'FAILED', message: 'INMET respondeu HTTP 503.' });
    let res = await api().get('/clima/alerts').set(as(coord)).expect(200);
    expect(res.body).toMatchObject({ stale: false, warning: null });
    expect(res.body.alerts).toHaveLength(2);

    await prisma.weatherAlertImport.updateMany({ where: { status: 'SUCCESS' }, data: { startedAt: new Date(Date.now() - 3 * 3_600_000) } });
    res = await api().get('/clima/alerts').set(as(coord)).expect(200);
    expect(res.body.stale).toBe(true);
    expect(res.body.warning).toMatch(/^Avisos desatualizados: o INMET não responde desde \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2}\. Os avisos podem ter mudado\.$/);
    expect(res.body.alerts).toHaveLength(2);
    inmetDown = false;
  });

  it('formato diferente: falha com mensagem clara e não apaga nada', async () => {
    feed = { avisos: 'mudou' };
    const result = await refresh();
    expect(result).toMatchObject({ status: 'FAILED', message: 'A lista de avisos do INMET veio num formato inesperado.' });
    expect(await prisma.weatherAlert.count({ where: { endedAt: null } })).toBe(3);
  });

  it('aviso que sai da lista antes do fim é encerrado; encerrado há mais de um ano é apagado', async () => {
    feed = { hoje: [DISTANTE], futuro: [BAIXA_UMIDADE] };
    const result = await refresh();
    expect(result).toMatchObject({ status: 'SUCCESS', alerts: 2 });
    const ended = await prisma.weatherAlert.findFirstOrThrow({ where: { externalId: '100' } });
    expect(ended.endedAt).not.toBeNull();
    const res = await api().get('/clima/alerts').set(as(coord)).expect(200);
    expect(res.body.alerts.map((a: { event: string }) => a.event)).toEqual(['Baixa Umidade']);
    expect((await api().get(`/clima/properties/${p.perimetro}/alerts`).set(as(coord)).expect(200)).body.alerts).toEqual([]);
    // O histórico fica: o detalhe ainda abre, marcado como inativo.
    const detail = await api().get(`/clima/alerts/${ended.id}`).set(as(coord)).expect(200);
    expect(detail.body.alert.active).toBe(false);

    const old = new Date(Date.now() - 400 * 86_400_000);
    await prisma.weatherAlert.update({ where: { id: ended.id }, data: { startsAt: old, endsAt: old, endedAt: old } });
    await refresh();
    expect(await prisma.weatherAlert.count({ where: { externalId: '100' } })).toBe(0);
    expect(await prisma.weatherAlertProperty.count({ where: { alertId: ended.id } })).toBe(0);
  });
});
