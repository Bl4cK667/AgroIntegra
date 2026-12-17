import { ExternalSourceError } from './http-json';

// Avisos meteorológicos do INMET (os mesmos de alertas2.inmet.gov.br), lista pública e sem chave:
// GET https://apiprevmet3.inmet.gov.br/avisos/ativos -> { hoje: Aviso[], futuro: Aviso[] }.
// Sem documentação publicada: o formato foi conferido em 16/12/2026 e é validado aqui. Se mudar,
// a importação falha com mensagem clara e as telas continuam com os últimos avisos guardados.
// Licença (RSS do INMET): o conteúdo pode ser reproduzido desde que citada a fonte.
//
// Campos usados de cada aviso:
//   id_aviso, id_sequencia  número do aviso e da reemissão (a mais recente vale)
//   codigo                  identificador CAP ("urn:oid:...")
//   descricao, severidade   evento ("Tempestade") e grau ("Perigo Potencial" | "Perigo" | "Grande Perigo")
//   inicio, fim             "AAAA-MM-DD HH:MM", horário de Brasília (UTC-3, sem horário de verão desde 2019)
//   poligono                GeoJSON (Polygon ou MultiPolygon) em texto
//   geocodes                códigos IBGE dos municípios, separados por vírgula
//   riscos, instrucoes      listas de texto

export type AlertSeverity = 'POTENTIAL_DANGER' | 'DANGER' | 'GREAT_DANGER';

export interface InmetAlert {
  externalId: string;
  sequence: number;
  code: string;
  event: string;
  severity: AlertSeverity;
  color: string | null;
  startsAt: Date;
  endsAt: Date;
  risks: string[];
  instructions: string[];
  states: string;
  geocodes: string[];
  geometry: string; // GeoJSON (Polygon ou MultiPolygon), validado na forma; o PostGIS corrige a topologia
}

export interface ParsedInmetAlerts {
  alerts: InmetAlert[];
  skipped: number; // avisos fora do formato, ignorados
}

export const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  POTENTIAL_DANGER: 'Perigo Potencial',
  DANGER: 'Perigo',
  GREAT_DANGER: 'Grande Perigo',
};

export const SEVERITY_RANK: Record<AlertSeverity, number> = { POTENTIAL_DANGER: 1, DANGER: 2, GREAT_DANGER: 3 };

export const ALERT_ATTRIBUTION = 'Fonte: INMET, Instituto Nacional de Meteorologia (avisos meteorológicos).';

const BY_LABEL: Record<string, AlertSeverity> = {
  'perigo potencial': 'POTENTIAL_DANGER',
  perigo: 'DANGER',
  'grande perigo': 'GREAT_DANGER',
};
// id_severidade conferido em 16/12/2026: 6, 7 e 8. Só usado se o texto do grau vier diferente.
const BY_ID: Record<number, AlertSeverity> = { 6: 'POTENTIAL_DANGER', 7: 'DANGER', 8: 'GREAT_DANGER' };

type Raw = Record<string, unknown>;

const text = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const texts = (v: unknown) => (Array.isArray(v) ? v.map(text).filter((s): s is string => s !== null) : []);
const int = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
};

// "2026-12-16 23:59" (Brasília) -> Date. Sem "inicio"/"fim", monta com data_inicio + hora_inicio.
export function brasiliaTime(value: unknown, date?: unknown, time?: unknown): Date | null {
  let s = text(value);
  if (!s) {
    const d = text(date)?.slice(0, 10);
    const t = text(time);
    s = d && t ? `${d} ${t}` : null;
  }
  const m = s ? /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(s) : null;
  if (!m) return null;
  const parsed = new Date(`${m[1]}T${m[2]}:${m[3]}:00-03:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const isPosition = (p: unknown) =>
  Array.isArray(p) && p.length >= 2 && typeof p[0] === 'number' && typeof p[1] === 'number' && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const isRing = (r: unknown) => Array.isArray(r) && r.length >= 4 && r.every(isPosition);
const isPolygon = (c: unknown) => Array.isArray(c) && c.length >= 1 && c.every(isRing);

// Confere a forma do GeoJSON (tipo, anéis com 4+ pontos, coordenadas no intervalo) e devolve em texto.
export function polygonGeoJson(value: unknown): string | null {
  let g: unknown = value;
  if (typeof value === 'string') {
    try {
      g = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!g || typeof g !== 'object') return null;
  const { type, coordinates } = g as Raw;
  if (type === 'Polygon' && isPolygon(coordinates)) return JSON.stringify({ type, coordinates });
  if (type === 'MultiPolygon' && Array.isArray(coordinates) && coordinates.length >= 1 && coordinates.every(isPolygon)) {
    return JSON.stringify({ type, coordinates });
  }
  return null;
}

function parseOne(raw: unknown): InmetAlert | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Raw;
  if (a.encerrado === true) return null; // encerrado pelo INMET: tratado como fora da lista
  const externalId = int(a.id_aviso);
  const sequence = int(a.id_sequencia) ?? 1;
  const event = text(a.descricao);
  const severity = BY_LABEL[text(a.severidade)?.toLowerCase() ?? ''] ?? BY_ID[int(a.id_severidade) ?? -1];
  const startsAt = brasiliaTime(a.inicio, a.data_inicio, a.hora_inicio);
  const endsAt = brasiliaTime(a.fim, a.data_fim, a.hora_fim);
  const geometry = polygonGeoJson(a.poligono);
  if (externalId === null || !event || !severity || !startsAt || !endsAt || endsAt < startsAt || !geometry) return null;
  const color = text(a.aviso_cor);
  return {
    externalId: String(externalId),
    sequence,
    code: text(a.codigo) ?? `INMET-${externalId}-${sequence}`,
    event,
    severity,
    color: color && /^#[0-9a-f]{6}$/i.test(color) ? color.toUpperCase() : null,
    startsAt,
    endsAt,
    risks: texts(a.riscos),
    instructions: texts(a.instrucoes),
    states: text(a.estados) ?? '',
    geocodes: (text(a.geocodes) ?? '').split(',').map((c) => c.trim()).filter((c) => /^\d{7}$/.test(c)),
    geometry,
  };
}

export function parseInmetAlerts(json: unknown): ParsedInmetAlerts {
  const invalid = () => new ExternalSourceError('INMET', 'A lista de avisos do INMET veio num formato inesperado.');
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw invalid();
  const { hoje, futuro } = json as Raw;
  if (!Array.isArray(hoje) && !Array.isArray(futuro)) throw invalid();
  const items = [...(Array.isArray(hoje) ? hoje : []), ...(Array.isArray(futuro) ? futuro : [])];

  // O mesmo aviso pode aparecer mais de uma vez (reemissões): fica a sequência mais alta.
  const byId = new Map<string, InmetAlert>();
  let skipped = 0;
  for (const item of items) {
    const alert = parseOne(item);
    if (!alert) {
      if (!(item && typeof item === 'object' && (item as Raw).encerrado === true)) skipped++;
      continue;
    }
    const prev = byId.get(alert.externalId);
    if (!prev || alert.sequence > prev.sequence) byId.set(alert.externalId, alert);
  }
  // Tudo fora do formato (e havia avisos): é mudança de formato, não "nenhum aviso".
  if (items.length > 0 && byId.size === 0 && skipped === items.length) throw invalid();
  return { alerts: [...byId.values()], skipped };
}
