// Modo demonstração (APK de teste sem API): usuário e dados de exemplo, e um "servidor"
// que responde como a API sem rede. Mesmo município e mesmo produtor do app do agricultor.
// Os registros têm o mesmo formato do /sync/pull (apps/api/src/sync/sync-views.ts).
import type { OperacaoEnvio, PaginaRecebida, ResultadoEnvio } from '@agrointegra/mobile-comum';

import { paraBase64, utf8 } from '@agrointegra/mobile-comum';
import { Sessao } from '../entrada/sessao';
import type { Remoto } from '../envio/remoto';
import { Registro } from './banco';
import { dia } from './escrita';
import { isoUtc, mascararCpf } from './texto';

export const Demo = {
  email: 'tecnico@agrointegra.demo',
  senha: 'demo1234',
  userId: 'demo-usuario-tecnico',
  nome: 'Ana Técnica',
  orgId: 'demo-org-terra-nova',
  orgNome: 'Secretaria de Agricultura de Terra Nova do Norte',
  papel: 'TECHNICIAN',
};

/** E-mail sem espaços e sem diferença de maiúsculas; senha exata. */
export const credenciaisDemo = (email: string, senha: string): boolean =>
  email.trim().toLowerCase() === Demo.email && senha === Demo.senha;

const b64url = (o: unknown) => paraBase64(utf8(JSON.stringify(o))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** Sessão de demonstração: um ano de validade e a organização já escolhida. */
export function sessaoDemo(agora: Date): Sessao {
  const expira = new Date(agora.getTime() + 365 * 86400000);
  // Token no formato JWT só para o app ler a validade (não vai a lugar nenhum).
  const token = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: Demo.userId, exp: Math.floor(expira.getTime() / 1000) })}.demo`;
  return {
    accessToken: token,
    expiresAt: expira.toISOString(),
    userId: Demo.userId,
    name: Demo.nome,
    email: Demo.email,
    organizations: [{ id: Demo.orgId, name: Demo.orgNome, role: Demo.papel }],
    organizationId: Demo.orgId,
    role: Demo.papel,
  };
}

/** Registros iniciais, por coleção do pull. */
export function sementeDemo(agora: Date): Record<string, Registro[]> {
  const carimbo = isoUtc(agora);
  // Dia no fuso do celular: a Agenda compara com a data local.
  const diaDaqui = (n: number) => dia(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + n, 12));
  const ha = (dias: number) => isoUtc(new Date(agora.getTime() - dias * 86400000));
  const produtor = (id: string, name: string, cpf: string, phone: string, community: string) => ({
    id, name, cpf: mascararCpf(cpf), phone, community, consentAt: ha(120), createdAt: ha(120), updatedAt: carimbo, deletedAt: null,
  });
  const propriedade = (id: string, producerId: string, name: string, areaHa: number, locality: string, mainActivity: string, lat: number, lon: number) => ({
    id, producerId, name, areaHa, calculatedAreaHa: null, calculatedPerimeterM: null, locality, mainActivity,
    address: null, city: 'Terra Nova do Norte', state: 'MT', coordinates: { latitude: lat, longitude: lon },
    createdAt: ha(110), updatedAt: carimbo, deletedAt: null,
  });
  const solicitacao = (
    id: string, producerId: string, propertyId: string | null, subject: string, description: string,
    priority: string, status: string, o: { scheduledFor?: string; criadaHa?: number } = {},
  ) => ({
    id, producerId, propertyId, subject, description, priority, status,
    scheduledFor: o.scheduledFor ?? null,
    completedAt: status === 'DONE' ? ha(1) : null,
    createdAt: ha(o.criadaHa ?? 3), updatedAt: carimbo, deletedAt: null,
  });
  return {
    producers: [
      produtor('demo-prod-jose', 'José da Silva', '52998224725', '(66) 99876-5432', 'Comunidade Vila Nova'),
      produtor('demo-prod-maria', 'Maria das Graças Souza', '11144477735', '(66) 99912-3344', 'Linha Seis'),
      produtor('demo-prod-joao', 'João Ferreira Lima', '39053344705', '(66) 99655-7788', 'Comunidade Vila Nova'),
      produtor('demo-prod-antonia', 'Antônia Pereira', '15350946056', '(66) 99701-2211', 'Assentamento Esperança'),
    ],
    properties: [
      propriedade('demo-prop-boa-esperanca', 'demo-prod-jose', 'Sítio Boa Esperança', 12.5, 'Comunidade Vila Nova', 'Gado de leite e roça', -10.5291, -55.2268),
      propriedade('demo-prop-recanto', 'demo-prod-jose', 'Chácara Recanto do Sol', 4.2, 'Linha Seis', 'Horta e galinhas', -10.5412, -55.2105),
      propriedade('demo-prop-sao-jose', 'demo-prod-maria', 'Sítio São José', 18.0, 'Linha Seis', 'Gado de leite', -10.5568, -55.2431),
      propriedade('demo-prop-ipe', 'demo-prod-joao', 'Fazendinha Ipê Amarelo', 25.0, 'Comunidade Vila Nova', 'Milho e feijão', -10.5103, -55.2552),
      propriedade('demo-prop-esperanca', 'demo-prod-antonia', 'Lote 14 do Assentamento', 9.8, 'Assentamento Esperança', 'Mandioca e frutas', -10.4887, -55.1979),
    ],
    requests: [
      solicitacao('demo-sol-1', 'demo-prod-maria', 'demo-prop-sao-jose', 'Bezerra com diarreia',
        'Bezerra de 2 meses com diarreia há três dias, comendo pouco.', 'HIGH', 'NEW', { criadaHa: 1 }),
      solicitacao('demo-sol-2', 'demo-prod-joao', 'demo-prop-ipe', 'Análise de solo',
        'Quer saber quanto calcário colocar antes do plantio do milho.', 'MEDIUM', 'IN_REVIEW', { criadaHa: 4 }),
      solicitacao('demo-sol-3', 'demo-prod-jose', 'demo-prop-boa-esperanca', 'Lagarta no milho',
        'Folhas do milho comidas, lagarta verde no cartucho.', 'HIGH', 'SCHEDULED', { scheduledFor: diaDaqui(0), criadaHa: 2 }),
      solicitacao('demo-sol-4', 'demo-prod-antonia', 'demo-prop-esperanca', 'Muda de frutas',
        'Pedido de orientação para plantar mudas de cupuaçu e açaí.', 'LOW', 'SCHEDULED', { scheduledFor: diaDaqui(2), criadaHa: 6 }),
      solicitacao('demo-sol-5', 'demo-prod-jose', 'demo-prop-recanto', 'Galinhas com gogo',
        'Galinhas espirrando e com o bico aberto.', 'MEDIUM', 'DONE', { criadaHa: 12 }),
    ],
    visits: [
      {
        id: 'demo-visita-1',
        producerId: 'demo-prod-jose',
        propertyId: 'demo-prop-recanto',
        requestId: 'demo-sol-5',
        technicianId: Demo.userId,
        visitedOn: diaDaqui(-1),
        diagnosis: 'Coriza nas galinhas, por causa do frio da madrugada e do galinheiro úmido.',
        actionPlan: 'Separar as doentes, secar e cobrir o galinheiro, vitamina na água por 7 dias.',
        returnOn: diaDaqui(14),
        impact: 'Evitar perda do lote de 40 galinhas.',
        location: { latitude: -10.5412, longitude: -55.2105, accuracy: 8.0 },
        photos: [],
        createdAt: ha(1),
        updatedAt: carimbo,
        deletedAt: null,
      },
    ],
    features: [],
  };
}

/** Tira as marcas locais (`_created`, `_pending`) que o servidor nunca manda. */
function semMarcas(r: Registro | null): Registro {
  if (!r) return {};
  return Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_')));
}

/** "Servidor" do modo demonstração: os dados ficam no banco do próprio aparelho. */
export class RemotoDemo implements Remoto {
  private pendentes: Registro[] = [];
  private contador = 0;

  constructor(private procurar: (entidade: string, id: string) => Registro | null, private agora: () => Date = () => new Date()) {}

  async receber(desde: string | null): Promise<PaginaRecebida> {
    const agora = this.agora();
    const changes: Record<string, Registro[]> = !desde ? sementeDemo(agora) : {};
    if (this.pendentes.length) {
      changes.requests = [...(changes.requests ?? []), ...this.pendentes];
      this.pendentes = [];
    }
    return { cursor: 'demo', hasMore: false, serverTime: isoUtc(agora), changes };
  }

  async enviar(ops: OperacaoEnvio[]): Promise<ResultadoEnvio[]> {
    return ops.map((op, index) => ({ index, status: 'applied', record: this.registroDoServidor(op, this.procurar(op.entity, op.id)) }));
  }

  private registroDoServidor(op: OperacaoEnvio, atual: Registro | null): Registro {
    const carimbo = isoUtc(this.agora());
    if (op.op === 'delete') return { id: op.id, updatedAt: carimbo, deletedAt: carimbo };
    const dados: Registro = { ...(op.data ?? {}) };
    const r: Registro = { ...semMarcas(atual) };
    if (op.entity === 'producer') {
      if (typeof dados.cpf === 'string') r.cpf = mascararCpf(dados.cpf.replace(/\D/g, ''));
      delete dados.cpf;
      if ('consent' in dados) {
        r.consentAt = dados.consent === true ? r.consentAt ?? carimbo : null;
        delete dados.consent;
      }
    }
    if (op.entity === 'visit') {
      r.technicianId = Demo.userId;
      r.photos = r.photos ?? [];
    }
    Object.assign(r, dados);
    r.id = op.id;
    r.createdAt = r.createdAt ?? carimbo;
    r.updatedAt = carimbo;
    r.deletedAt = null;
    return r;
  }

  async rest(metodo: string, caminho: string, corpo: Record<string, any> = {}): Promise<Record<string, any>> {
    const carimbo = isoUtc(this.agora());
    if (metodo === 'POST' && caminho === '/requests') {
      const r: Registro = {
        id: corpo.id ?? `demo-sol-${this.agora().getTime()}-${this.contador++}`,
        producerId: corpo.producerId,
        propertyId: corpo.propertyId ?? null,
        subject: corpo.subject,
        description: corpo.description ?? null,
        priority: corpo.priority ?? 'MEDIUM',
        status: 'NEW',
        scheduledFor: null,
        completedAt: null,
        createdAt: carimbo,
        updatedAt: carimbo,
        deletedAt: null,
      };
      this.pendentes.push(r);
      return r;
    }
    const m = /^\/requests\/([^/]+)\/(status|priority)$/.exec(caminho);
    if (metodo === 'PATCH' && m) {
      const id = m[1];
      const r: Registro = { ...semMarcas(this.procurar('request', id)), id };
      if (m[2] === 'status') {
        const status = corpo.status ?? 'NEW';
        r.status = status;
        if (corpo.scheduledFor != null) r.scheduledFor = corpo.scheduledFor;
        r.completedAt = status === 'DONE' ? r.completedAt ?? carimbo : null;
      } else {
        r.priority = corpo.priority ?? r.priority;
      }
      r.updatedAt = carimbo;
      r.deletedAt = null;
      this.pendentes.push(r);
      return r;
    }
    // Nenhuma outra rota é usada pelo app; responde vazio em vez de falhar.
    return {};
  }

  async enviarFoto(): Promise<void> {
    // Na demonstração, as fotos ficam só no aparelho.
  }
}
