// Escrita offline: grava no aparelho e põe na fila de envio.
// - Produtor, propriedade e visita vão para a fila do /sync/push (id criado no aparelho).
// - Solicitação vai para a fila REST com id criado no aparelho; na tela usa "local-<id>" até subir.
import { areaHectares, paraGeoJson, Ponto, problemaParaFechar } from '@agrointegra/mobile-comum';

import { Banco, Registro } from './banco';
import { digitosCpf, isoUtc, limpar, mascararCpf } from './texto';
import { T } from '../textos';

export const PREFIXO_LOCAL = 'local-';
export const idLocal = (id: string): boolean => id.startsWith(PREFIXO_LOCAL);

/** Versão de referência para conflito: a do servidor. Registro criado no aparelho não tem. */
export function baseDe(r: Registro): string | null {
  if (r._created === true) return null;
  return (r.updatedAt as string) ?? null;
}

export class ErroDeRegra extends Error {}

export interface Relogio {
  agora(): Date;
}

/** Dia "AAAA-MM-DD" de uma data. */
export function dia(d: Date): string {
  const y = String(d.getFullYear()).padStart(4, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/** Só põe a chave se o valor existir (como `'campo': ?valor` no app antigo). */
function se(obj: Registro, chave: string, valor: unknown) {
  if (valor !== null && valor !== undefined) obj[chave] = valor;
}

export class Escrita {
  constructor(private banco: Banco, private relogio: Relogio, private novoId: () => string) {}

  private agora(): string {
    return isoUtc(this.relogio.agora());
  }

  // ---------- produtor ----------
  criarProdutor(p: { name: string; cpf: string; phone?: string; community: string; consent: boolean }): string {
    const id = this.novoId();
    const agora = this.agora();
    const digitos = digitosCpf(p.cpf);
    const telefone = limpar(p.phone);
    const payload: Registro = { name: p.name.trim(), cpf: digitos };
    se(payload, 'phone', telefone);
    payload.community = p.community.trim();
    payload.consent = p.consent;
    this.banco.enfileirar({ entity: 'producer', entityId: id, op: 'upsert', payload, updatedAt: agora });
    this.banco.gravarRegistro('producer', {
      id,
      name: p.name.trim(),
      cpf: mascararCpf(digitos),
      phone: telefone,
      community: p.community.trim(),
      consentAt: p.consent ? agora : null,
      updatedAt: agora,
      _created: true,
    });
    return id;
  }

  /** Só os campos que mudaram vão na operação. O CPF não muda depois de cadastrado. */
  editarProdutor(atual: Registro, m: { name?: string; phone?: string; community?: string; consent?: boolean }) {
    const mudancas: Registro = {};
    if (m.name != null) mudancas.name = m.name.trim();
    if (m.phone != null) mudancas.phone = limpar(m.phone);
    if (m.community != null) mudancas.community = m.community.trim();
    if (m.consent != null) mudancas.consent = m.consent;
    if (!Object.keys(mudancas).length) return;
    const agora = this.agora();
    this.banco.enfileirar({
      entity: 'producer',
      entityId: atual.id,
      op: 'upsert',
      payload: mudancas,
      updatedAt: agora,
      baseUpdatedAt: baseDe(atual),
    });
    const novo: Registro = { ...atual };
    if (m.name != null) novo.name = m.name.trim();
    if (m.phone != null) novo.phone = limpar(m.phone);
    if (m.community != null) novo.community = m.community.trim();
    if (m.consent != null) novo.consentAt = m.consent ? agora : null;
    novo._pending = true;
    this.banco.gravarRegistro('producer', novo);
  }

  // ---------- propriedade ----------
  private camposPropriedade(p: {
    mainActivity?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }): Registro {
    const c: Registro = {};
    se(c, 'mainActivity', limpar(p.mainActivity));
    se(c, 'address', limpar(p.address));
    se(c, 'city', limpar(p.city));
    if (p.state) c.state = p.state;
    // A API só aceita latitude e longitude nas coordenadas.
    if (p.latitude != null && p.longitude != null) c.coordinates = { latitude: p.latitude, longitude: p.longitude };
    return c;
  }

  criarPropriedade(p: {
    producerId: string;
    name: string;
    areaHa: number;
    locality: string;
    mainActivity?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }): string {
    const id = this.novoId();
    const agora = this.agora();
    const campos = this.camposPropriedade(p);
    const base = { producerId: p.producerId, name: p.name.trim(), areaHa: p.areaHa, locality: p.locality.trim(), ...campos };
    this.banco.enfileirar({ entity: 'property', entityId: id, op: 'upsert', payload: base, updatedAt: agora });
    this.banco.gravarRegistro('property', { id, ...base, updatedAt: agora, _created: true });
    return id;
  }

  editarPropriedade(
    atual: Registro,
    p: {
      name?: string;
      areaHa?: number;
      locality?: string;
      mainActivity?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    },
  ) {
    const mudancas: Registro = {};
    if (p.name != null) mudancas.name = p.name.trim();
    if (p.areaHa != null) mudancas.areaHa = p.areaHa;
    if (p.locality != null) mudancas.locality = p.locality.trim();
    Object.assign(mudancas, this.camposPropriedade(p));
    if (!Object.keys(mudancas).length) return;
    this.banco.enfileirar({
      entity: 'property',
      entityId: atual.id,
      op: 'upsert',
      payload: mudancas,
      updatedAt: this.agora(),
      baseUpdatedAt: baseDe(atual),
    });
    this.banco.gravarRegistro('property', { ...atual, ...mudancas, _pending: true });
  }

  // ---------- contorno (demarcação) ----------
  /** Contorno atual da propriedade (perímetro), se houver. */
  contornoDe(propertyId: string): Registro | null {
    return this.banco.registros('feature').find((f) => f.propertyId === propertyId && f.type === 'PERIMETER' && !f.deletedAt) ?? null;
  }

  /**
   * Salva o contorno da propriedade sem internet: vira um perímetro (feição PERIMETER) em GeoJSON
   * na fila do /sync/push. Já existe um: edita só a geometria, com a versão que o aparelho conhece.
   * A área local é só para mostrar; a oficial é a que o servidor calcula (PostGIS) e devolve.
   */
  salvarContorno(propriedade: Registro, pontos: Ponto[]): string {
    const problema = problemaParaFechar(pontos);
    if (problema === 'poucos') throw new ErroDeRegra(T.demarcarPoucos);
    if (problema === 'cruzado') throw new ErroDeRegra(T.demarcarCruzado);
    const geometry = paraGeoJson(pontos);
    const areaHa = areaHectares(pontos);
    const agora = this.agora();
    const atual = this.contornoDe(propriedade.id);
    if (atual) {
      this.banco.enfileirar({
        entity: 'feature',
        entityId: atual.id,
        op: 'upsert',
        payload: { geometry },
        updatedAt: agora,
        baseUpdatedAt: baseDe(atual),
      });
      this.banco.gravarRegistro('feature', { ...atual, geometry, areaHa, _pending: true });
      return atual.id;
    }
    const id = this.novoId();
    const payload = { propertyId: propriedade.id, type: 'PERIMETER', geometry };
    this.banco.enfileirar({ entity: 'feature', entityId: id, op: 'upsert', payload, updatedAt: agora });
    this.banco.gravarRegistro('feature', { id, ...payload, areaHa, updatedAt: agora, _created: true });
    return id;
  }

  // ---------- visita ----------
  /** A visita não muda depois de criada. As fotos sobem só depois que a visita for aceita. */
  criarVisita(v: {
    producerId: string;
    propertyId?: string | null;
    requestId?: string | null;
    visitedOn: string;
    diagnosis: string;
    actionPlan: string;
    returnOn?: string | null;
    impact?: string | null;
    signature?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    accuracy?: number | null;
    photoPaths?: string[];
  }): string {
    const id = this.novoId();
    const agora = this.agora();
    const payload: Registro = { producerId: v.producerId };
    se(payload, 'propertyId', v.propertyId);
    se(payload, 'requestId', v.requestId);
    payload.visitedOn = v.visitedOn;
    payload.diagnosis = v.diagnosis.trim();
    payload.actionPlan = v.actionPlan.trim();
    se(payload, 'returnOn', v.returnOn);
    se(payload, 'impact', limpar(v.impact));
    se(payload, 'signature', v.signature);
    if (v.latitude != null && v.longitude != null) {
      const loc: Registro = { latitude: v.latitude, longitude: v.longitude };
      se(loc, 'accuracy', v.accuracy);
      payload.location = loc;
    }
    this.banco.enfileirar({ entity: 'visit', entityId: id, op: 'upsert', payload, updatedAt: agora });
    const fotos = v.photoPaths ?? [];
    for (const caminho of fotos) this.banco.enfileirarFoto({ photoId: this.novoId(), visitId: id, filePath: caminho });
    this.banco.gravarRegistro('visit', { ...payload, id, updatedAt: agora, photoCount: fotos.length, _created: true });
    return id;
  }

  // ---------- solicitação (fila REST) ----------
  criarSolicitacao(s: { producerId: string; propertyId?: string | null; subject: string; description?: string; priority: string }): string {
    // O id vai junto ao servidor e é sempre o mesmo em cada tentativa: se a resposta se perder,
    // o reenvio devolve a solicitação já criada em vez de criar outra.
    const idServidor = this.novoId();
    const temp = PREFIXO_LOCAL + idServidor;
    const agora = this.agora();
    const corpo: Registro = { id: idServidor, producerId: s.producerId };
    se(corpo, 'propertyId', s.propertyId);
    corpo.subject = s.subject.trim();
    se(corpo, 'description', limpar(s.description));
    corpo.priority = s.priority;
    this.banco.enfileirarRest({ kind: 'createRequest', targetId: temp, payload: corpo, agora });
    this.banco.gravarRegistro('request', {
      ...corpo,
      id: temp, // depois do corpo: o registro local usa o id temporário até o servidor confirmar
      status: 'NEW',
      scheduledFor: null,
      createdAt: agora,
      updatedAt: agora,
      _created: true,
    });
    return temp;
  }

  /** Só solicitações já criadas no servidor mudam de status (as temporárias esperam o envio). */
  mudarSituacao(atual: Registro, status: string, scheduledFor?: string | null) {
    if (idLocal(atual.id)) throw new ErroDeRegra(T.requestStatusBlocked);
    const payload: Registro = { status };
    se(payload, 'scheduledFor', scheduledFor);
    this.banco.enfileirarRest({ kind: 'requestStatus', targetId: atual.id, payload, agora: this.agora() });
    const novo: Registro = { ...atual, status, _pending: true };
    se(novo, 'scheduledFor', scheduledFor);
    this.banco.gravarRegistro('request', novo);
  }

  mudarPrioridade(atual: Registro, priority: string) {
    if (idLocal(atual.id)) throw new ErroDeRegra(T.requestPriorityBlocked);
    this.banco.enfileirarRest({ kind: 'requestPriority', targetId: atual.id, payload: { priority }, agora: this.agora() });
    this.banco.gravarRegistro('request', { ...atual, priority, _pending: true });
  }
}
