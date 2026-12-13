// Regras do agricultor (funções sem tela, testadas em test/regras.test.ts):
// solicitações, programas, caderno, terreno, clima e envio.
import {
  diaIso,
  fData,
  fluxoSolicitacao,
  Inscricao,
  OperacaoEnvio,
  Prioridade,
  RequestStatus,
  ResultadoEnvio,
  envioDeuCerto,
  solicitacaoFechada,
  somarDias,
} from '@agrointegra/mobile-comum';

import { DemoCity, DemoProducer, DemoTechnicians, montarDemo } from './demo';
import { agora, Col, enviaveis, Loja, Registro } from './loja';

// ---------- começo ----------

/** Primeira abertura: grava os dados de exemplo no celular. */
export function prepararLoja(loja: Loja) {
  if (!loja.config('seeded', false)) {
    loja.trocarTudo(montarDemo(loja.novoId));
    loja.setConfig('seeded', true);
  }
}

/** O agricultor que entrou (na demonstração, sempre o mesmo). */
export function eu(loja: Loja): Registro {
  const l = loja.todos(Col.producer);
  return l.length
    ? l[0]
    : { id: DemoProducer.id, name: DemoProducer.name, community: DemoProducer.community, city: DemoProducer.city, phone: DemoProducer.phone };
}

// ---------- solicitações ----------

export const assuntos: { texto: string; icone: string }[] = [
  { texto: 'Praga ou doença na lavoura', icone: 'bug-report' },
  { texto: 'Animal doente', icone: 'monitor-heart' },
  { texto: 'Dúvida de plantio', icone: 'spa' },
  { texto: 'Água e solo', icone: 'water-drop' },
  { texto: 'Documentos e programas', icone: 'description' },
  { texto: 'Outro', icone: 'help-outline' },
];

/** Urgência na tela -> prioridade da API. */
export const urgencias: { valor: string; rotulo: string }[] = [
  { valor: Prioridade.baixa, rotulo: 'Pode esperar' },
  { valor: Prioridade.media, rotulo: 'Esta semana' },
  { valor: Prioridade.alta, rotulo: 'Urgente' },
];

export const rotuloUrgencia = (p: string) => (p === 'HIGH' ? 'Urgente' : p === 'MEDIUM' ? 'Esta semana' : 'Pode esperar');

export const novoProtocolo = (sorte: () => number = Math.random) =>
  `AT-${new Date().getFullYear()}-${Math.floor(sorte() * 9000) + 1000}`;

export function criarSolicitacao(
  loja: Loja,
  o: { subject: string; description?: string; propertyId?: string | null; priority?: string; photos?: string[]; audio?: string | null; location?: Registro | null },
): Registro {
  const props = loja.todos(Col.properties);
  return loja.criar(Col.requests, {
    producerId: DemoProducer.id,
    propertyId: o.propertyId ?? (props[0]?.id ?? null),
    subject: o.subject,
    description: o.description ?? '',
    priority: o.priority ?? Prioridade.baixa,
    status: RequestStatus.newRequest,
    scheduledFor: null,
    scheduledTime: null,
    technicianName: null,
    technicianMessage: null,
    completedAt: null,
    protocol: novoProtocolo(),
    photos: o.photos ?? [],
    audio: o.audio ?? null,
    location: o.location ?? null,
    history: [{ status: RequestStatus.newRequest, at: agora() }],
    rating: null,
  });
}

/** Pode cancelar enquanto ainda não foi agendada. */
export const podeCancelar = (s: string) => s === RequestStatus.newRequest || s === RequestStatus.inReview;

export function cancelarSolicitacao(loja: Loja, r: Registro) {
  loja.atualizar(Col.requests, r.id, {
    status: RequestStatus.canceled,
    history: [...(r.history ?? []), { status: RequestStatus.canceled, at: agora() }],
  });
}

/** Passo do andamento (Em análise conta como Nova). */
export const passoAtual = (s: string) => fluxoSolicitacao.indexOf(s === RequestStatus.inReview ? RequestStatus.newRequest : s);

export function proximaSituacao(s: string): string {
  const i = passoAtual(s);
  if (i < 0 || i >= fluxoSolicitacao.length - 1) return s;
  return fluxoSolicitacao[i + 1];
}

/** "Simular andamento": cada solicitação aberta avança um passo. Devolve quantas avançaram. */
export function simularAndamento(loja: Loja): number {
  const abertas = loja.todos(Col.requests).filter((r) => !solicitacaoFechada(r.status));
  for (const r of abertas) {
    const status = proximaSituacao(r.status);
    const t = agora();
    const mudanca: Registro = { status, history: [...(r.history ?? []), { status, at: t }] };
    if (status === RequestStatus.scheduled) {
      const dia = diaIso(somarDias(3));
      Object.assign(mudanca, {
        scheduledFor: dia,
        scheduledTime: '09:00',
        technicianName: DemoTechnicians.ana,
        technicianMessage: `Olá, seu José. Sua visita ficou para ${fData(dia)} às 9h. — Ana Paula`,
      });
      loja.criar(Col.events, {
        title: `Visita técnica: ${String(r.subject).toLowerCase()}`,
        date: dia,
        time: '09:00',
        type: 'visit',
        place: 'Sítio Boa Esperança',
        technicianName: DemoTechnicians.ana,
        reminder: true,
        requestId: r.id,
      });
    }
    if (status === RequestStatus.enRoute) {
      const tec: string = r.technicianName ?? 'Técnico';
      mudanca.technicianMessage = `Estou a caminho, chego em uns 40 minutos. — ${tec.split(' ')[0]}`;
    }
    if (status === RequestStatus.done) {
      mudanca.completedAt = t;
      mudanca.technicianMessage = 'Visita feita. As recomendações estão no Histórico de visitas. Qualquer dúvida, chame no WhatsApp.';
      loja.criar(Col.visits, {
        producerId: DemoProducer.id,
        propertyId: r.propertyId,
        requestId: r.id,
        technicianName: r.technicianName ?? DemoTechnicians.ana,
        visitedOn: diaIso(),
        subject: r.subject,
        diagnosis: `Atendimento da solicitação ${r.protocol}. ${r.description ?? ''}`.trim(),
        actionPlan: 'Seguir o tratamento combinado na visita\nMandar foto em 7 dias para o técnico acompanhar',
        recommendations: [
          { id: loja.novoId(), text: 'Seguir o tratamento combinado na visita', done: false },
          { id: loja.novoId(), text: 'Mandar foto em 7 dias para o técnico acompanhar', done: false },
        ],
        returnOn: null,
        location: r.location ?? null,
        attachments: [],
      });
    }
    loja.atualizar(Col.requests, r.id, mudanca);
  }
  return abertas.length;
}

// ---------- programas ----------

export const inscricaoDe = (p: Registro): string | null => p.enrollment?.status ?? null;
export const docsExigidos = (p: Registro): Registro[] => (p.requiredDocuments ?? []).map((d: Registro) => ({ ...d }));

/** Sem documento faltando vai para análise; com falta, "Faltam documentos". */
export function inscrever(loja: Loja, p: Registro) {
  const falta = docsExigidos(p).some((d) => d.sent !== true);
  loja.atualizar(Col.programs, p.id, {
    enrollment: { producerId: DemoProducer.id, status: falta ? Inscricao.pendingDocuments : Inscricao.enrolled },
  });
}

/** Documento enviado pela foto: marca no programa e guarda em "Meus documentos". */
export function enviarDocPrograma(loja: Loja, p: Registro, nome: string, foto: string) {
  const docs = docsExigidos(p).map((d) => (d.name === nome ? { ...d, sent: true } : d));
  const aindaFalta = docs.some((d) => d.sent !== true);
  const mudanca: Registro = { requiredDocuments: docs };
  if (inscricaoDe(p) === Inscricao.pendingDocuments && !aindaFalta) {
    mudanca.enrollment = { producerId: DemoProducer.id, status: Inscricao.enrolled };
  }
  loja.atualizar(Col.programs, p.id, mudanca);
  loja.criar(Col.documents, { name: `${nome} (${p.name})`, category: 'Programas', status: 'SENT', reason: '', photo: foto });
}

// ---------- caderno ----------

export interface ResumoMes {
  ano: number;
  mes: number; // 1 a 12
  entrou: number;
  saiu: number;
  saldo: number;
}

/** Lançamentos de um mês (1-12), sem os apagados. */
export const doMes = (l: Registro[], ano: number, mes: number) =>
  l.filter((e) => {
    if (e.deletedAt != null) return false;
    const [a, m] = String(e.date).split('-').map(Number);
    return a === ano && m === mes;
  });

/** Entradas e saídas somadas em centavos, para não errar na conta. */
export function resumoDoMes(l: Registro[], ano: number, mes: number): ResumoMes {
  let entrou = 0;
  let saiu = 0;
  for (const e of doMes(l, ano, mes)) {
    const c = Math.round(Number(e.amount) * 100);
    if (e.type === 'income') entrou += c;
    else saiu += c;
  }
  return { ano, mes, entrou: entrou / 100, saiu: saiu / 100, saldo: (entrou - saiu) / 100 };
}

/** Últimos n meses (do mais antigo ao atual), para o gráfico. */
export function ultimosMeses(l: Registro[], n: number, ref: Date): ResumoMes[] {
  const out: ResumoMes[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    out.push(resumoDoMes(l, d.getFullYear(), d.getMonth() + 1));
  }
  return out;
}

/** Contagem atual de animais por espécie, aplicando nascimentos, vendas e mortes. */
export function contarAnimais(base: Record<string, number>, eventos: Registro[]): Record<string, number> {
  const total: Record<string, number> = { ...base };
  for (const e of eventos) {
    if (e.deletedAt != null) continue;
    const sp: string = e.species;
    const q = Math.trunc(Number(e.quantity ?? 0));
    total[sp] ??= 0;
    if (e.type === 'birth' || e.type === 'purchase') total[sp] += q;
    if (e.type === 'sale' || e.type === 'death') total[sp] = Math.max(0, total[sp] - q);
  }
  return total;
}

// ---------- terreno ----------

const RAIO_TERRA = 6371008.8;
const rad = (g: number) => (g * Math.PI) / 180;
export type Pt = [number, number];

export function haversine(a: Pt, b: Pt): number {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO_TERRA * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function centro(p: Pt[]): Pt {
  const s = p.reduce((acc, x) => [acc[0] + x[0], acc[1] + x[1]], [0, 0]);
  return [s[0] / p.length, s[1] / p.length];
}

/** Área (fórmula de Gauss sobre uma projeção local em metros). */
export function areaM2(p: Pt[] | null | undefined): number {
  if (!p || p.length < 3) return 0;
  const o = centro(p);
  const cosLat = Math.cos(rad(o[0]));
  const xy = p.map((q) => [RAIO_TERRA * rad(q[1] - o[1]) * cosLat, RAIO_TERRA * rad(q[0] - o[0])]);
  let soma = 0;
  for (let i = 0; i < xy.length; i++) {
    const a = xy[i];
    const b = xy[(i + 1) % xy.length];
    soma += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(soma) / 2;
}

export const areaHa = (p: Pt[] | null | undefined) => areaM2(p) / 10000;

export function perimetroM(p: Pt[] | null | undefined): number {
  if (!p || p.length < 2) return 0;
  let t = 0;
  for (let i = 0; i < p.length; i++) t += haversine(p[i], p[(i + 1) % p.length]);
  return t;
}

/** Lê a lista de pontos guardada no registro (`boundary`). */
export const contornoDe = (prop: Registro): Pt[] =>
  Array.isArray(prop.boundary)
    ? prop.boundary.filter((q: unknown) => Array.isArray(q) && q.length >= 2).map((q: number[]) => [Number(q[0]), Number(q[1])] as Pt)
    : [];

// ---------- clima ----------

export interface DiaPrevisao {
  date: string;
  code: number;
  max: number;
  min: number;
  rain: number;
  chance: number | null;
  wind: number;
}

export function urlClima(): string {
  const q = new URLSearchParams({
    latitude: String(DemoCity.lat),
    longitude: String(DemoCity.lon),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    timezone: DemoCity.timezone,
    forecast_days: '3',
  });
  return `https://api.open-meteo.com/v1/forecast?${q.toString()}`;
}

/** Converte a resposta da Open-Meteo em 3 dias simples. */
export function converterClima(j: any): DiaPrevisao[] {
  const d = j.daily;
  const em = (k: string, i: number) => Number(d[k]?.[i] ?? 0);
  return (d.time as string[]).map((date, i) => ({
    date,
    code: Math.trunc(em('weather_code', i)),
    max: Math.round(em('temperature_2m_max', i)),
    min: Math.round(em('temperature_2m_min', i)),
    rain: Math.round(em('precipitation_sum', i) * 10) / 10,
    chance: d.precipitation_probability_max?.[i] == null ? null : Math.trunc(d.precipitation_probability_max[i]),
    wind: Math.round(em('wind_speed_10m_max', i)),
  }));
}

/** Previsão de exemplo (sem internet e sem previsão guardada). */
export const climaDeExemplo = (hoje = new Date()): DiaPrevisao[] => [
  { date: diaIso(hoje), code: 2, max: 33, min: 22, rain: 0, chance: 10, wind: 9 },
  { date: diaIso(somarDias(1, hoje)), code: 95, max: 29, min: 21, rain: 38, chance: 90, wind: 34 },
  { date: diaIso(somarDias(2, hoje)), code: 61, max: 30, min: 21, rain: 6, chance: 60, wind: 14 },
];

export async function buscarClima(buscar: typeof fetch): Promise<DiaPrevisao[]> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await buscar(urlClima(), { signal: c.signal });
    if (!r.ok) throw new Error(`clima ${r.status}`);
    return converterClima(await r.json());
  } finally {
    clearTimeout(t);
  }
}

export function descricaoClima(c: number): string {
  if (c === 0) return 'Céu limpo';
  if (c <= 2) return 'Sol com nuvens';
  if (c === 3) return 'Nublado';
  if (c <= 48) return 'Neblina';
  if (c <= 57) return 'Garoa';
  if (c <= 67) return 'Chuva';
  if (c <= 77) return 'Granizo fino';
  if (c <= 82) return 'Pancadas de chuva';
  if (c <= 99) return 'Tempestade';
  return 'Tempo variável';
}

export function iconeClima(c: number): string {
  if (c === 0) return 'wb-sunny';
  if (c <= 2) return 'wb-cloudy';
  if (c === 3) return 'cloud';
  if (c <= 48) return 'foggy';
  if (c <= 82) return 'water-drop';
  return 'thunderstorm';
}

/** Frase simples para o produtor. */
export function conselho(d: DiaPrevisao, dia: string): string {
  if (d.code >= 95 || d.rain >= 25) return `Vai chover forte ${dia}: proteja a colheita e recolha as ferramentas.`;
  if (d.wind >= 40) return `Vento forte ${dia}: não aplique defensivo e prenda o que pode voar.`;
  if (d.code >= 51 || d.rain >= 2) return `Chuva ${dia}: bom para o plantio, evite adubar ou aplicar defensivo antes da chuva.`;
  if (d.max >= 34) return `Muito calor ${dia}: deixe água e sombra para os animais.`;
  return `Tempo firme ${dia}: bom para colheita e trabalho no campo.`;
}

/** Frases para hoje e amanhã, sem repetir o mesmo tipo de conselho. */
export function conselhos(dias: DiaPrevisao[], nomes: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < dias.length && i < 2; i++) {
    const f = conselho(dias[i], nomes[i]);
    if (!out.some((x) => x.split(' ')[0] === f.split(' ')[0])) out.push(f);
  }
  return out;
}

export function mm(v: number): string {
  const s = v === Math.round(v) ? String(Math.trunc(v)) : v.toFixed(1).replace('.', ',');
  return `${s} mm`;
}

// ---------- links ----------

export const linkWhatsapp = (numero: string, texto: string) =>
  `https://wa.me/${numero.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;

export const linkMapa = (lat: number, lon: number, nome: string) => `geo:${lat},${lon}?q=${lat},${lon}(${encodeURIComponent(nome)})`;

// ---------- envio ----------

export class SemInternet extends Error {}

export interface ApiProdutor {
  enviar(ops: OperacaoEnvio[]): Promise<ResultadoEnvio[]>;
}

/** Demonstração: o "servidor" aceita tudo. */
export const apiDemo: ApiProdutor = {
  enviar: async (ops) => ops.map((_, index) => ({ index, status: 'applied' })),
};

/** Servidor de verdade (só quando o APK é gerado com o endereço da API). */
export function apiHttp(base: string, token: () => string | null, buscar: typeof fetch): ApiProdutor {
  return {
    async enviar(ops) {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 30000);
      let r: Response;
      try {
        const tk = token();
        r = await buscar(`${base.replace(/\/$/, '')}/sync/push`, {
          method: 'POST',
          signal: c.signal,
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(tk ? { Authorization: `Bearer ${tk}` } : {}) },
          body: JSON.stringify({ operations: ops }),
        });
      } catch {
        throw new SemInternet();
      } finally {
        clearTimeout(t);
      }
      if (r.status >= 500) throw new SemInternet();
      if (!r.ok) throw new Error(`Envio recusado (${r.status}).`);
      const j = await r.json();
      return (j.results ?? []) as ResultadoEnvio[];
    },
  };
}

/** Monta a operação de envio de um registro, com os nomes da API. */
export function operacaoPara(col: string, r: Registro): OperacaoEnvio {
  const entity = enviaveis[col];
  const apagado = r.deletedAt != null;
  let data: Registro = { ...r };
  delete data.syncStatus;
  if (col === Col.programs) {
    // Programa: o agricultor só envia a inscrição dele.
    data = { programId: r.id, producerId: r.enrollment?.producerId ?? null, status: r.enrollment?.status ?? null, requiredDocuments: r.requiredDocuments };
  }
  return { entity, id: r.id, op: apagado ? 'delete' : 'upsert', updatedAt: r.updatedAt, ...(apagado ? {} : { data }) };
}

/** Envia tudo o que está "Aguardando envio". Devolve quantos foram. Sem internet não faz nada. */
export async function enviarPendentes(loja: Loja, api: ApiProdutor): Promise<number> {
  if (!loja.online()) return 0;
  const itens: [string, Registro][] = [];
  for (const c of Object.keys(enviaveis)) for (const r of loja.bruto(c)) if (r.syncStatus === 'pending') itens.push([c, r]);
  if (!itens.length) return 0;
  let res: ResultadoEnvio[];
  try {
    res = await api.enviar(itens.map(([c, r]) => operacaoPara(c, r)));
  } catch (e) {
    if (e instanceof SemInternet) return 0;
    throw e;
  }
  const ok = new Map<string, string>();
  for (const x of res) {
    if (envioDeuCerto(x) && x.index < itens.length) ok.set(itens[x.index][1].id, itens[x.index][1].updatedAt);
  }
  for (const c of Object.keys(enviaveis)) {
    const lista = loja.bruto(c);
    // Só marca "Enviado" se o registro não mudou enquanto ia para o servidor.
    if (!lista.some((r) => ok.get(r.id) === r.updatedAt)) continue;
    loja.trocar(c, lista.map((r) => (ok.get(r.id) === r.updatedAt ? { ...r, syncStatus: 'sent' } : r)));
  }
  return ok.size;
}

export const contarPendentes = (loja: Loja) => loja.pendentes(Object.keys(enviaveis));
