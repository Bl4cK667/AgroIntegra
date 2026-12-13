// Contrato de dados comum aos dois apps e à plataforma do PC (apps/api).
// Os NOMES dos campos e os VALORES guardados são os da API, em inglês
// (`producerId`, `status: 'SCHEDULED'`...). Na tela, sempre o texto em português.
// A descrição completa está em apps/mobile/API.md.
import { cores } from './tema';

export const Entidade = {
  // Já existem na API (/sync/push e /sync/pull).
  producer: 'producer',
  property: 'property',
  request: 'request',
  visit: 'visit',
  // Usadas pelo app do agricultor. Ainda NÃO existem na API (proposta em API.md).
  program: 'program',
  enrollment: 'enrollment',
  notification: 'notification',
  event: 'event',
  document: 'document',
} as const;
export type Entidade = (typeof Entidade)[keyof typeof Entidade];

/** Situação da solicitação. EN_ROUTE e CANCELED são propostas (API.md). */
export const RequestStatus = {
  newRequest: 'NEW',
  inReview: 'IN_REVIEW',
  scheduled: 'SCHEDULED',
  enRoute: 'EN_ROUTE',
  done: 'DONE',
  canceled: 'CANCELED',
} as const;

/** Ordem do andamento mostrado ao agricultor. */
export const fluxoSolicitacao: string[] = ['NEW', 'SCHEDULED', 'EN_ROUTE', 'DONE'];

export const solicitacaoFechada = (s: string): boolean => s === 'DONE' || s === 'CANCELED';

export function rotuloSituacao(status: string): string {
  switch (status) {
    case 'NEW': return 'Nova';
    case 'IN_REVIEW': return 'Em análise';
    case 'SCHEDULED': return 'Agendada';
    case 'EN_ROUTE': return 'Técnico a caminho';
    case 'DONE': return 'Concluída';
    case 'CANCELED': return 'Cancelada';
    default: return status;
  }
}

export function corSituacao(status: string): string {
  switch (status) {
    case 'IN_REVIEW': return cores.atencao;
    case 'SCHEDULED':
    case 'EN_ROUTE': return cores.marca;
    case 'DONE': return cores.sucesso;
    case 'CANCELED': return cores.erro;
    default: return cores.textoSuave;
  }
}

/** Prioridade da solicitação (valores da API). */
export const Prioridade = { alta: 'HIGH', media: 'MEDIUM', baixa: 'LOW' } as const;
export const prioridades: string[] = ['HIGH', 'MEDIUM', 'LOW'];

export function rotuloPrioridade(p: string): string {
  switch (p) {
    case 'HIGH': return 'Alta';
    case 'MEDIUM': return 'Média';
    case 'LOW': return 'Baixa';
    default: return p;
  }
}

export function corPrioridade(p: string): string {
  if (p === 'HIGH') return cores.erro;
  if (p === 'MEDIUM') return cores.atencao;
  return cores.textoSuave;
}

/** Inscrição num programa. PENDING_DOCUMENTS é proposta (API.md). Sem inscrição = "Posso pedir". */
export const Inscricao = {
  enrolled: 'ENROLLED',
  approved: 'APPROVED',
  rejected: 'REJECTED',
  pendingDocuments: 'PENDING_DOCUMENTS',
} as const;

export function rotuloInscricao(s: string | null | undefined): string {
  switch (s) {
    case null:
    case undefined: return 'Posso pedir';
    case 'ENROLLED': return 'Em análise';
    case 'APPROVED': return 'Aprovado';
    case 'REJECTED': return 'Não aprovado';
    case 'PENDING_DOCUMENTS': return 'Faltam documentos';
    default: return s;
  }
}

export function corInscricao(s: string | null | undefined): string {
  switch (s) {
    case 'APPROVED': return cores.sucesso;
    case 'ENROLLED': return cores.atencao;
    case 'PENDING_DOCUMENTS':
    case 'REJECTED': return cores.erro;
    default: return cores.marca;
  }
}

/** Uma operação de envio no formato do POST /sync/push (igual nos dois apps). */
export interface OperacaoEnvio {
  entity: string;
  op: 'upsert' | 'delete';
  id: string;
  updatedAt: string;
  baseUpdatedAt?: string;
  data?: Record<string, unknown>;
}

/** Resposta do /sync/push para cada operação. */
export interface ResultadoEnvio {
  index: number;
  status: 'applied' | 'duplicate' | 'rejected' | 'error' | string;
  message?: string | null;
  retry?: boolean;
  record?: Record<string, unknown> | null;
}

export const envioDeuCerto = (r: ResultadoEnvio): boolean =>
  r.status === 'applied' || r.status === 'duplicate';

/** Resposta do GET /sync/pull. */
export interface PaginaRecebida {
  cursor: string;
  hasMore: boolean;
  serverTime: string;
  changes: Record<string, Record<string, unknown>[]>;
}
