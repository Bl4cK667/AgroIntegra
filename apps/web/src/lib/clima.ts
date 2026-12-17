// Módulo clima: previsão do tempo da propriedade (API /clima). Ver README, seção "Clima".
import { request } from './api';

export interface WeatherPeriod {
  period: 'manha' | 'tarde' | 'noite';
  summary: string | null;
  tempMinC: number | null;
  tempMaxC: number | null;
}

export interface WeatherDay {
  date: string; // AAAA-MM-DD
  summary: string | null;
  tempMinC: number | null;
  tempMaxC: number | null;
  humidityMinPct: number | null;
  humidityMaxPct: number | null;
  precipitationMm: number | null;
  precipitationProbabilityPct: number | null;
  windDirection: string | null;
  windIntensity: string | null;
  windMaxKmh: number | null;
  periods: WeatherPeriod[];
}

export interface Forecast {
  source: 'INMET' | 'OPEN_METEO';
  sourceLabel: string;
  attribution: string;
  place: string;
  fetchedAt: string;
  stale: boolean;
  warning: string | null;
  days: WeatherDay[];
}

export interface PropertyWeather {
  property: { id: string; name: string };
  municipality: { ibgeCode: string; name: string; fromRegistration: boolean } | null;
  forecasts: Forecast[];
  warnings: string[];
}

export const getPropertyWeather = (propertyId: string) => request<PropertyWeather>(`/clima/properties/${propertyId}`);

const fmt1 = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const formatTemp = (c: number | null) => (c === null ? '—' : `${fmt1(c)} °C`);
export const formatMm = (mm: number | null) => (mm === null ? '—' : `${fmt1(mm)} mm`);

// "qua 18/11" a partir de "2026-11-18" (data sem hora: não converte fuso).
export function formatDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${weekday} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

export const formatFetchedAt = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// ---------------------------------------------------------------------------------------------
// Alertas de clima: avisos meteorológicos oficiais do INMET (API /clima/alerts). Ver README.
// Na interface se chamam "alertas de clima" ("Avisos" é o nome das notificações do sino).
// ---------------------------------------------------------------------------------------------

export type AlertSeverity = 'POTENTIAL_DANGER' | 'DANGER' | 'GREAT_DANGER';
export type AlertMatch = 'PERIMETER' | 'POINT' | 'MUNICIPALITY' | 'DEFAULT_MUNICIPALITY';

export interface AlertFreshness {
  source: 'INMET';
  sourceLabel: string;
  attribution: string;
  fetchedAt: string | null; // última consulta bem-sucedida ao INMET
  stale: boolean;
  warning: string | null;
}

export interface WeatherAlert {
  id: string;
  event: string;
  severity: AlertSeverity;
  severityLabel: string;
  color: string | null;
  startsAt: string;
  endsAt: string;
  period: string; // "de 18/12 00:00 a 18/12 23:59"
  active: boolean; // false: terminou ou foi encerrado pelo INMET
  started: boolean;
  risks: string[];
  instructions: string[];
  code: string;
  sequence: number;
  updatedAt: string;
}

export interface AlertsOverview extends AlertFreshness {
  alerts: (WeatherAlert & { propertyCount: number })[];
}

export interface AlertProperty {
  id: string;
  name: string;
  locality: string;
  producer: { id: string; name: string };
  matchedBy: AlertMatch;
  matchedByLabel: string;
}

export interface AlertDetail extends AlertFreshness {
  alert: WeatherAlert & { geocodeCount: number; states: string; geometry: { type: 'MultiPolygon'; coordinates: number[][][][] } | null };
  properties: { items: AlertProperty[]; total: number; page: number; pageSize: number };
}

export interface PropertyAlerts extends AlertFreshness {
  property: { id: string; name: string };
  alerts: (WeatherAlert & { matchedBy: AlertMatch; matchedByLabel: string })[];
}

export interface AlertRefreshResult {
  status: 'SUCCESS' | 'FAILED';
  alerts: number;
  skipped: number;
  organizations: number;
  notifications: number;
  message: string;
}

export const getAlerts = () => request<AlertsOverview>('/clima/alerts');
export const getAlert = (id: string, page = 1, pageSize = 20) =>
  request<AlertDetail>(`/clima/alerts/${id}?page=${page}&pageSize=${pageSize}`);
export const getPropertyAlerts = (propertyId: string) => request<PropertyAlerts>(`/clima/properties/${propertyId}/alerts`);
export const refreshAlerts = () => request<AlertRefreshResult>('/clima/alerts/refresh', { method: 'POST' });

// Badge pelo grau (o texto do grau sempre aparece; a cor só reforça).
export const SEVERITY_BADGE: Record<AlertSeverity, string> = {
  POTENTIAL_DANGER: 'badge badge-soft badge-warning',
  DANGER: 'badge badge-warning',
  GREAT_DANGER: 'badge badge-danger',
};

// Cor da área no mapa: a do INMET (amarelo, laranja, vermelho); sem ela, uma reserva por grau.
const FALLBACK_COLOR: Record<AlertSeverity, string> = { POTENTIAL_DANGER: '#FFE600', DANGER: '#FF9900', GREAT_DANGER: '#E00000' };
export const alertColor = (a: Pick<WeatherAlert, 'color' | 'severity'>) => a.color ?? FALLBACK_COLOR[a.severity];

export function alertSituation(a: Pick<WeatherAlert, 'active' | 'started' | 'endsAt'>) {
  if (!a.active) return new Date(a.endsAt) <= new Date() ? 'Terminado' : 'Encerrado pelo INMET';
  return a.started ? 'Em andamento' : 'Previsto';
}
