// Regras do técnico sem tela: senha/PIN, CPF, banco, escrita offline, envio e entrada.
import { inflateSync } from 'zlib';

import {
  casar,
  corSituacao,
  cores,
  dinheiro,
  fLonga,
  lerNumero,
  mascaraTelefone,
  paraHex,
  pbkdf2,
  relativo,
  resolver,
  rotuloInscricao,
  rotuloSituacao,
  semAcento,
  sha256,
  utf8,
  deUtf8,
  paraBase64,
  deBase64,
} from '@agrointegra/mobile-comum';

import { assinaturaEmPng, pngPretoEBranco } from '../src/dados/assinatura';
import { Banco, DiscoNaMemoria } from '../src/dados/banco';
import { RemotoDemo, sementeDemo } from '../src/dados/demo';
import { ErroDeRegra, Escrita, idLocal } from '../src/dados/escrita';
import { cpfValido, mascararCpf, mesCurto, mostrarDia, numeroDoDia } from '../src/dados/texto';
import { conferirConfig } from '../src/config';
import { CofreSessao, validadeDoToken } from '../src/entrada/sessao';
import { espera, Motor, RelogioSync } from '../src/envio/motor';
import { ErroHttp, Remoto, SemConexao } from '../src/envio/remoto';
import { faseDe } from '../src/envio/controle';
import { T } from '../src/textos';
import { appDeTeste, CofreNaMemoria, DiscoInstavel, idFalso } from './apoio';

describe('cripto', () => {
  test('SHA-256 confere com o valor conhecido', () => {
    expect(paraHex(sha256(utf8('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(paraHex(sha256(utf8('')))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
  test('PBKDF2-HMAC-SHA256 confere com os valores oficiais', () => {
    expect(paraHex(pbkdf2(utf8('password'), utf8('salt'), 1))).toBe('120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');
    expect(paraHex(pbkdf2(utf8('password'), utf8('salt'), 2))).toBe('ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43');
    expect(paraHex(pbkdf2(utf8('password'), utf8('salt'), 4096))).toBe('c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a');
  });
  test('base64 e UTF-8 vão e voltam', () => {
    const b = utf8('Ação técnica ✓');
    expect(deUtf8(deBase64(paraBase64(b)))).toBe('Ação técnica ✓');
    expect(paraBase64(utf8('ab'))).toBe(Buffer.from('ab').toString('base64'));
  });
});

describe('textos e formatos', () => {
  test('CPF', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(mascararCpf('52998224725')).toBe('***.982.247-**');
    expect(mascararCpf('123')).toBe('***.***.***-**');
  });
  test('datas', () => {
    expect(mostrarDia('2026-11-20')).toBe('20/11/2026');
    expect(mostrarDia(null)).toBe('');
    expect(numeroDoDia('2026-11-05')).toBe('5');
    expect(mesCurto('2026-11-05')).toBe('nov');
    expect(fLonga('2026-11-29')).toBe('Domingo, 29 de novembro');
    expect(relativo('2026-12-14', new Date(2026, 11, 13, 9))).toBe('amanhã');
  });
  test('números, dinheiro, telefone e busca', () => {
    expect(lerNumero('1.234,50')).toBe(1234.5);
    expect(lerNumero('12.5')).toBe(12.5);
    expect(lerNumero('abc')).toBeNull();
    expect(dinheiro(1234.5)).toBe('R$ 1.234,50');
    expect(mascaraTelefone('66998765432')).toBe('(66) 99876-5432');
    expect(semAcento('João Ação')).toBe('joao acao');
  });
  test('situações com o mesmo nome e cor do painel', () => {
    expect(rotuloSituacao('SCHEDULED')).toBe('Agendada');
    expect(rotuloSituacao('IN_REVIEW')).toBe('Em análise');
    expect(corSituacao('DONE')).toBe(cores.sucesso);
    expect(rotuloInscricao(null)).toBe('Posso pedir');
  });
  test('endereços das telas', () => {
    expect(casar('/produtores/:id', '/produtores/abc')).toEqual({ id: 'abc' });
    expect(casar('/produtores/novo', '/produtores/abc')).toBeNull();
    const r = resolver([{ padrao: '/visitas/nova', tela: () => null }], '/visitas/nova?producerId=p1&requestId=r1');
    expect(r?.e.busca).toEqual({ producerId: 'p1', requestId: 'r1' });
  });
  test('APK de produção não aceita endereço sem HTTPS', () => {
    expect(() => conferirConfig({ api: 'http://x', demo: false, testeHttp: false }, true)).toThrow();
    expect(() => conferirConfig({ api: 'https://x', demo: false, testeHttp: false }, true)).not.toThrow();
    expect(() => conferirConfig({ api: 'http://x', demo: true, testeHttp: false }, true)).not.toThrow();
  });
});

describe('assinatura em PNG', () => {
  test('gera um PNG válido que a API aceita', () => {
    const url = assinaturaEmPng([[{ x: 10, y: 10 }, { x: 100, y: 50 }]], 200, 80)!;
    expect(url.startsWith('data:image/png;base64,')).toBe(true);
    const png = Buffer.from(url.split(',')[1], 'base64');
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBe(200);
    expect(png.readUInt32BE(20)).toBe(80);
    // Os dados da imagem abrem com o zlib de verdade.
    const idatTam = png.readUInt32BE(33);
    const bruto = inflateSync(png.subarray(41, 41 + idatTam));
    expect(bruto.length).toBe(80 * (Math.ceil(200 / 8) + 1));
    expect(png.length).toBeLessThan(2 * 1024 * 1024);
  });
  test('sem traço não há assinatura', () => {
    expect(assinaturaEmPng([], 200, 80)).toBeNull();
  });
  test('PNG grande usa vários blocos', () => {
    const png = Buffer.from(pngPretoEBranco(2000, 300, () => false));
    expect(inflateSync(png.subarray(41, 41 + png.readUInt32BE(33))).length).toBe(300 * 251);
  });
});

describe('banco do aparelho', () => {
  test('grava e lê de novo depois de fechar', async () => {
    const disco = new DiscoNaMemoria();
    const b = new Banco(disco, idFalso);
    await b.abrir();
    b.gravarRegistro('producer', { id: 'p1', name: 'José' });
    b.enfileirar({ entity: 'producer', entityId: 'p1', op: 'upsert', payload: { name: 'José' }, updatedAt: '2026-01-01T00:00:00.000Z' });
    b.setMeta('sync.cursor', 'c1');
    await b.esperarGravacao();
    const outro = new Banco(disco, idFalso);
    await outro.abrir();
    expect(outro.registro('producer', 'p1')?.name).toBe('José');
    expect(outro.operacoes()).toHaveLength(1);
    expect(outro.meta('sync.cursor')).toBe('c1');
  });
  test('registro e fila do mesmo clique vão juntos ao disco, numa gravação só', async () => {
    const disco = new DiscoInstavel();
    const b = new Banco(disco, idFalso);
    await b.abrir();
    b.enfileirar({ entity: 'producer', entityId: 'p1', op: 'upsert', payload: { name: 'José' }, updatedAt: '2026-01-01T00:00:00.000Z' });
    b.gravarRegistro('producer', { id: 'p1', name: 'José' });
    await b.esperarGravacao();
    expect(disco.gravacoes).toHaveLength(1);
    expect(disco.gravacoes[0]).toEqual(expect.arrayContaining(['agrointegra.v1.fila', 'agrointegra.v1.registros', 'agrointegra.v1.seq']));
  });
  test('falha ao gravar não é engolida: avisa, e grava tudo quando o disco volta', async () => {
    const disco = new DiscoInstavel();
    const b = new Banco(disco, idFalso);
    await b.abrir();
    disco.falhar = true;
    b.enfileirar({ entity: 'producer', entityId: 'p1', op: 'upsert', payload: {}, updatedAt: 'x' });
    b.gravarRegistro('producer', { id: 'p1', name: 'José' });
    await expect(b.esperarGravacao()).rejects.toThrow();
    expect(b.problemaGravacao).toBeTruthy();
    disco.falhar = false;
    await b.esperarGravacao();
    expect(b.problemaGravacao).toBeNull();
    const outro = new Banco(disco, idFalso);
    await outro.abrir();
    expect(outro.registro('producer', 'p1')?.name).toBe('José');
    expect(outro.operacoes()).toHaveLength(1);
  });
  test('falha numa gravação não some atrás de uma gravação seguinte que deu certo', async () => {
    const disco = new DiscoInstavel();
    const b = new Banco(disco, idFalso);
    await b.abrir();
    disco.falhar = true;
    b.enfileirar({ entity: 'producer', entityId: 'p1', op: 'upsert', payload: {}, updatedAt: 'x' });
    const primeira = b.esperarGravacao().catch(() => 'falhou');
    await primeira;
    disco.falhar = false;
    b.setMeta('sync.cursor', 'c1');
    await b.esperarGravacao();
    const outro = new Banco(disco, idFalso);
    await outro.abrir();
    expect(outro.operacoes()).toHaveLength(1);
  });
  test('tabela danificada é guardada à parte, avisada e nunca sobrescrita', async () => {
    const disco = new DiscoInstavel();
    disco.dados.set('agrointegra.v1.fila', '[{"seq":1,"entity":"produ');
    const b = new Banco(disco, idFalso);
    await b.abrir();
    expect(b.tabelasDanificadas).toEqual(['fila']);
    const copias = [...disco.dados.entries()].filter(([k]) => k.startsWith('agrointegra.v1.danificada.fila.'));
    expect(copias).toHaveLength(1);
    expect(copias[0][1]).toBe('[{"seq":1,"entity":"produ');
    b.enfileirar({ entity: 'producer', entityId: 'p2', op: 'upsert', payload: {}, updatedAt: 'x' });
    await b.esperarGravacao();
    expect(disco.dados.get(copias[0][0])).toBe('[{"seq":1,"entity":"produ');
  });
  test('fotos só ficam prontas depois que a visita sobe', async () => {
    const b = new Banco(new DiscoNaMemoria(), idFalso);
    b.definirDono(ANA); // só o técnico logado envia
    b.enfileirar({ entity: 'visit', entityId: 'v1', op: 'upsert', payload: {}, updatedAt: 'x' });
    b.enfileirarFoto({ photoId: 'f1', visitId: 'v1', filePath: 'a.jpg' });
    expect(b.fotosProntas('9999')).toHaveLength(0);
    b.removerOperacao(b.operacoes()[0].seq);
    expect(b.fotosProntas('9999')).toHaveLength(1);
  });
  test('operação reagendada só volta na hora marcada', () => {
    const b = new Banco(new DiscoNaMemoria(), idFalso);
    b.definirDono(ANA); // só o técnico logado envia
    b.enfileirar({ entity: 'producer', entityId: 'p', op: 'upsert', payload: {}, updatedAt: 'x' });
    const seq = b.operacoes()[0].seq;
    b.atualizarOperacao(seq, { status: 'pending', attempts: 1, nextAttemptAt: '2026-01-02' });
    expect(b.operacoesProntas('2026-01-01')).toHaveLength(0);
    expect(b.operacoesProntas('2026-01-03')).toHaveLength(1);
  });
});

describe('escrita sem internet', () => {
  const nova = () => {
    const b = new Banco(new DiscoNaMemoria(), idFalso);
    const e = new Escrita(b, { agora: () => new Date('2026-12-13T12:00:00Z') }, idFalso);
    return { b, e };
  };
  test('produtor novo vai para a fila com o CPF só em dígitos e aparece mascarado', () => {
    const { b, e } = nova();
    const id = e.criarProdutor({ name: ' José ', cpf: '529.982.247-25', phone: '', community: 'Vila', consent: true });
    const op = b.operacoes()[0];
    expect(op.payload).toEqual({ name: 'José', cpf: '52998224725', community: 'Vila', consent: true });
    expect(b.registro('producer', id)).toMatchObject({ cpf: '***.982.247-**', _created: true, consentAt: '2026-12-13T12:00:00.000Z' });
  });
  test('edição manda só o que mudou, com a versão do servidor', () => {
    const { b, e } = nova();
    e.editarProdutor({ id: 'p1', name: 'A', updatedAt: 'v1' }, { name: 'B' });
    expect(b.operacoes()[0]).toMatchObject({ payload: { name: 'B' }, baseUpdatedAt: 'v1' });
    expect(b.registro('producer', 'p1')?._pending).toBe(true);
  });
  test('propriedade com GPS guarda só latitude e longitude', () => {
    const { b, e } = nova();
    e.criarPropriedade({ producerId: 'p1', name: 'Sítio', areaHa: 2, locality: 'X', latitude: -10, longitude: -55, state: 'MT' });
    expect(b.operacoes()[0].payload).toEqual({ producerId: 'p1', name: 'Sítio', areaHa: 2, locality: 'X', state: 'MT', coordinates: { latitude: -10, longitude: -55 } });
  });
  test('visita com fotos e local', () => {
    const { b, e } = nova();
    e.criarVisita({ producerId: 'p1', visitedOn: '2026-12-13', diagnosis: 'd', actionPlan: 'a', latitude: 1, longitude: 2, accuracy: 5, photoPaths: ['f1', 'f2'] });
    expect(b.operacoes()[0].payload.location).toEqual({ latitude: 1, longitude: 2, accuracy: 5 });
    expect(b.fotos()).toHaveLength(2);
  });
  test('contorno novo vai para a fila como perímetro em GeoJSON, com a área calculada no aparelho', () => {
    const { b, e } = nova();
    const pontos: [number, number][] = [[-10.53, -55.22], [-10.53, -55.2191], [-10.5291, -55.2191], [-10.5291, -55.22]];
    const id = e.salvarContorno({ id: 'p1' }, pontos);
    const op = b.operacoes()[0];
    expect(op).toMatchObject({ entity: 'feature', entityId: id, op: 'upsert', baseUpdatedAt: null });
    expect(op.payload).toEqual({ propertyId: 'p1', type: 'PERIMETER', geometry: expect.objectContaining({ type: 'Polygon' }) });
    expect(op.payload.geometry.coordinates[0]).toHaveLength(5);
    const local = b.registro('feature', id)!;
    expect(local).toMatchObject({ propertyId: 'p1', type: 'PERIMETER', _created: true });
    expect(local.areaHa).toBeCloseTo(0.980684, 4);
  });
  test('editar o contorno salvo manda só a geometria, com a versão do servidor', () => {
    const { b, e } = nova();
    b.gravarRegistro('feature', {
      id: 'f1',
      propertyId: 'p1',
      type: 'PERIMETER',
      updatedAt: 'v1',
      geometry: { type: 'MultiPolygon', coordinates: [[[[-55.22, -10.53], [-55.21, -10.53], [-55.21, -10.52], [-55.22, -10.53]]]] },
    });
    const id = e.salvarContorno({ id: 'p1' }, [[-10.53, -55.22], [-10.53, -55.2191], [-10.5291, -55.2191]]);
    expect(id).toBe('f1');
    const op = b.operacoes()[0];
    expect(op).toMatchObject({ entity: 'feature', entityId: 'f1', baseUpdatedAt: 'v1' });
    expect(Object.keys(op.payload)).toEqual(['geometry']);
    expect(b.registro('feature', 'f1')).toMatchObject({ _pending: true });
  });
  test('contorno inválido não é salvo', () => {
    const { b, e } = nova();
    expect(() => e.salvarContorno({ id: 'p1' }, [[0, 0], [0, 1], [1, 0], [1, 1]])).toThrow(ErroDeRegra);
    expect(() => e.salvarContorno({ id: 'p1' }, [[0, 0], [0, 1]])).toThrow(ErroDeRegra);
    expect(b.operacoes()).toHaveLength(0);
  });
  test('solicitação ganha id temporário e não muda de situação antes de subir', () => {
    const { b, e } = nova();
    const id = e.criarSolicitacao({ producerId: 'p1', subject: 'Praga', priority: 'HIGH' });
    expect(idLocal(id)).toBe(true);
    expect(b.rest()[0]).toMatchObject({ kind: 'createRequest', payload: { producerId: 'p1', subject: 'Praga', priority: 'HIGH' } });
    // O id que vai ao servidor é gerado aqui, uma vez só, e fica guardado na fila.
    expect(b.rest()[0].payload.id).toBeTruthy();
    expect(id).toBe(`local-${b.rest()[0].payload.id}`);
    expect(() => e.mudarSituacao(b.registro('request', id)!, 'DONE')).toThrow(T.requestStatusBlocked);
    e.mudarSituacao({ id: 's1', status: 'NEW' }, 'SCHEDULED', '2026-12-20');
    expect(b.registro('request', 's1')).toMatchObject({ status: 'SCHEDULED', scheduledFor: '2026-12-20' });
  });
});

/** Servidor de mentira: responde o que cada teste mandar. */
class RemotoFalso implements Remoto {
  enviados: any[] = [];
  rests: [string, string][] = [];
  corpos: any[] = [];
  /** Simula a rede caindo depois de o servidor gravar: guarda o corpo e falha sem resposta. */
  perderResposta = false;
  fotos: string[] = [];
  respostaEnvio: (ops: any[]) => any[] = (ops) => ops.map((o, index) => ({ index, status: 'applied', record: { id: o.id, updatedAt: 'srv' } }));
  erroRest: Error | null = null;
  pagina: any = { cursor: 'c1', hasMore: false, serverTime: new Date().toISOString(), changes: {} };
  erroGeral: Error | null = null;
  async enviar(ops: any[]) {
    if (this.erroGeral) throw this.erroGeral;
    this.enviados.push(...ops);
    return this.respostaEnvio(ops);
  }
  async receber() {
    if (this.erroGeral) throw this.erroGeral;
    return this.pagina;
  }
  async rest(m: string, c: string, corpo?: any) {
    if (this.erroRest) throw this.erroRest;
    this.corpos.push(corpo);
    if (this.perderResposta) throw new SemConexao();
    this.rests.push([m, c]);
    return { id: corpo?.id ?? 'srv-1' };
  }
  async enviarFoto(_v: string, p: string) {
    this.fotos.push(p);
  }
}

const ANA = { id: 'u-ana', nome: 'Ana Souza' };
const BRUNO = { id: 'u-bruno', nome: 'Bruno Lima' };

describe('fila de cada técnico (dois técnicos no mesmo celular)', () => {
  const montar = () => {
    const b = new Banco(new DiscoNaMemoria(), idFalso);
    const r = new RemotoFalso();
    const m = new Motor(r, b, new RelogioSync(), () => true, async () => 'data:image/jpeg;base64,AA', () => 0);
    return { b, r, m, e: new Escrita(b, { agora: () => new Date() }, idFalso) };
  };
  test('cada item fica com quem salvou; só o dono envia, mesmo com outro logado', async () => {
    const { b, r, m, e } = montar();
    b.definirDono(ANA);
    const daAna = e.criarProdutor({ name: 'Da Ana', cpf: '52998224725', community: 'c', consent: true });
    e.criarSolicitacao({ producerId: 'ja-no-servidor', subject: 'Da Ana', priority: 'LOW' });
    b.definirDono(BRUNO);
    const doBruno = e.criarProdutor({ name: 'Do Bruno', cpf: '52998224725', community: 'c', consent: true });
    await m.rodar();
    expect(r.enviados.map((o) => o.id)).toEqual([doBruno]);
    const solicitacoes = () => r.corpos.filter((c) => c?.subject);
    expect(solicitacoes()).toHaveLength(0); // a solicitação da Ana também espera
    expect(b.operacoes().map((o) => o.entityId)).toEqual([daAna]);
    expect(b.outrosDonos()).toEqual([{ id: 'u-ana', nome: 'Ana Souza', quantidade: 2 }]);
    expect(b.pendentesDoDono()).toBe(0);
    b.definirDono(ANA);
    expect(b.pendentesDoDono()).toBe(2);
    await m.rodar();
    expect(r.enviados.map((o) => o.id)).toEqual([doBruno, daAna]);
    expect(solicitacoes()).toHaveLength(1);
    expect(b.operacoes()).toHaveLength(0);
    expect(b.outrosDonos()).toEqual([]);
  });
  test('item que depende de um cadastro de outro técnico espera ele subir', async () => {
    const { b, r, m, e } = montar();
    b.definirDono(ANA);
    const produtor = e.criarProdutor({ name: 'Da Ana', cpf: '52998224725', community: 'c', consent: true });
    b.definirDono(BRUNO);
    const prop = e.criarPropriedade({ producerId: produtor, name: 'Sítio', areaHa: 2, locality: 'L' });
    e.criarSolicitacao({ producerId: produtor, subject: 'Do Bruno', priority: 'LOW' });
    await m.rodar();
    expect(r.enviados).toHaveLength(0);
    expect(r.corpos.filter((c) => c?.subject)).toHaveLength(0);
    b.definirDono(ANA);
    await m.rodar();
    expect(r.enviados.map((o) => o.id)).toEqual([produtor]);
    b.definirDono(BRUNO);
    await m.rodar();
    expect(r.enviados.map((o) => o.id)).toEqual([produtor, prop]);
  });
  test('com internet, avisa o servidor dos itens parados de outro técnico (1 vez por dia)', async () => {
    const { b, r, m, e } = montar();
    b.definirDono(ANA);
    e.criarProdutor({ name: 'Da Ana', cpf: '52998224725', community: 'c', consent: true });
    e.criarProdutor({ name: 'Da Ana 2', cpf: '52998224725', community: 'c', consent: true });
    b.definirDono(BRUNO);
    await m.rodar();
    expect(r.rests).toEqual([['POST', '/aparelho/pendencias']]);
    expect(r.corpos).toEqual([{ owners: [{ userId: 'u-ana', count: 2 }] }]);
    await m.rodar();
    expect(r.rests).toHaveLength(1); // já avisou hoje
  });
  test('sem internet para o aviso, tenta de novo na próxima vez, sem atrapalhar o envio', async () => {
    const { b, r, m, e } = montar();
    b.definirDono(ANA);
    e.criarProdutor({ name: 'Da Ana', cpf: '52998224725', community: 'c', consent: true });
    b.definirDono(BRUNO);
    r.perderResposta = true;
    const rel = await m.rodar();
    expect(rel.semConexao).toBeFalsy();
    expect(rel.erro).toBeFalsy();
    r.perderResposta = false;
    await m.rodar();
    expect(r.rests).toEqual([['POST', '/aparelho/pendencias']]);
  });
  test('sem itens de outros técnicos, não avisa nada', async () => {
    const { b, r, m, e } = montar();
    b.definirDono(BRUNO);
    e.criarProdutor({ name: 'Do Bruno', cpf: '52998224725', community: 'c', consent: true });
    await m.rodar();
    expect(r.rests).toHaveLength(0);
  });
  test('itens de antes desta versão (sem dono) ficam com quem estava logado ao abrir', async () => {
    const disco = new DiscoNaMemoria();
    disco.dados.set(
      'agrointegra.v1.fila',
      JSON.stringify([{ seq: 1, opId: 'o1', entity: 'producer', entityId: 'p1', op: 'upsert', payload: {}, updatedAt: 'x', baseUpdatedAt: null, status: 'pending', attempts: 0, lastError: null, nextAttemptAt: null }]),
    );
    const b = new Banco(disco, idFalso);
    await b.abrir();
    b.definirDono(ANA);
    expect(b.operacoes()[0].dono).toEqual(ANA);
    b.definirDono(BRUNO);
    expect(b.operacoes()[0].dono).toEqual(ANA); // não troca de dono depois
  });
});

describe('envio', () => {
  const montar = (podeEnviar = true) => {
    const b = new Banco(new DiscoNaMemoria(), idFalso);
    b.definirDono(ANA);
    const r = new RemotoFalso();
    const m = new Motor(r, b, new RelogioSync(), () => podeEnviar, async () => 'data:image/jpeg;base64,AA', () => 0);
    return { b, r, m, e: new Escrita(b, { agora: () => new Date() }, idFalso) };
  };
  test('envia, recebe e esvazia a fila', async () => {
    const { b, r, m, e } = montar();
    e.criarProdutor({ name: 'A', cpf: '52998224725', community: 'c', consent: true });
    r.pagina.changes = { producers: [{ id: 'x', name: 'Do servidor', updatedAt: 'u' }] };
    const rel = await m.rodar();
    expect(rel).toMatchObject({ aplicadas: 1, recebidos: 1 });
    expect(b.operacoes()).toHaveLength(0);
    expect(b.registro('producer', 'x')?.name).toBe('Do servidor');
    expect(b.meta('sync.cursor')).toBe('c1');
  });
  test('versão mais nova no servidor: descarta a do aparelho e avisa', async () => {
    const { b, r, m, e } = montar();
    e.criarProdutor({ name: 'A', cpf: '52998224725', community: 'c', consent: true });
    r.respostaEnvio = (ops) => ops.map((o, index) => ({ index, status: 'rejected', message: 'Servidor mais novo', record: { id: o.id, name: 'S', updatedAt: 'u' } }));
    const rel = await m.rodar();
    expect(rel.descartadas).toEqual(['Servidor mais novo']);
    expect(b.operacoes()).toHaveLength(0);
  });
  test('erro definitivo fica marcado para o técnico ver; erro passageiro tenta depois', async () => {
    const { b, r, m, e } = montar();
    e.criarProdutor({ name: 'A', cpf: '52998224725', community: 'c', consent: true });
    e.criarProdutor({ name: 'B', cpf: '52998224725', community: 'c', consent: true });
    r.respostaEnvio = (ops) => [
      { index: 0, status: 'error', message: 'CPF já cadastrado', retry: false },
      { index: 1, status: 'error', message: 'Tente depois', retry: true },
    ];
    const rel = await m.rodar();
    expect(rel.falhas).toBe(2);
    const [a, c] = b.operacoes();
    expect(a).toMatchObject({ status: 'failed', lastError: 'CPF já cadastrado' });
    expect(c).toMatchObject({ status: 'pending', attempts: 1 });
    expect(c.nextAttemptAt! > new Date().toISOString()).toBe(true);
  });
  test('sem internet e sessão vencida', async () => {
    const { r, m } = montar();
    r.erroGeral = new SemConexao();
    expect((await m.rodar()).semConexao).toBe(true);
    r.erroGeral = new ErroHttp(401, 'x', false);
    expect((await m.rodar()).precisaEntrar).toBe(true);
    expect((await montar(false).m.rodar()).precisaEntrar).toBe(true);
  });
  test('solicitação espera o produtor subir e depois troca o id temporário', async () => {
    const { b, r, m, e } = montar();
    const produtor = e.criarProdutor({ name: 'A', cpf: '52998224725', community: 'c', consent: true });
    const sol = e.criarSolicitacao({ producerId: produtor, subject: 'X', priority: 'LOW' });
    r.respostaEnvio = () => [];
    await m.rodar();
    expect(b.rest()[0].lastError).toBe('Aguardando o produtor ser enviado.');
    const { b: b2, r: r2, m: m2, e: e2 } = montar();
    const sol2 = e2.criarSolicitacao({ producerId: 'ja-no-servidor', subject: 'X', priority: 'LOW' });
    await m2.rodar();
    expect(r2.rests).toEqual([['POST', '/requests']]);
    expect(b2.registro('request', sol2)).toBeNull();
    expect(sol).toBeTruthy();
  });
  test('rede cai depois de o servidor gravar a solicitação: o reenvio leva o mesmo id', async () => {
    const { b, r, m, e } = montar();
    const sol = e.criarSolicitacao({ producerId: 'ja-no-servidor', subject: 'X', priority: 'LOW' });
    r.perderResposta = true;
    expect((await m.rodar()).semConexao).toBe(true);
    expect(b.rest()).toHaveLength(1); // continua na fila
    r.perderResposta = false;
    await m.rodar();
    expect(r.corpos).toHaveLength(2);
    expect(r.corpos[0].id).toBeTruthy();
    expect(r.corpos[1].id).toBe(r.corpos[0].id);
    expect(b.rest()).toHaveLength(0);
    expect(b.registro('request', sol)).toBeNull(); // o temporário sai; a versão do servidor chega no recebimento
  });
  test('fotos sobem depois da visita', async () => {
    const { r, m, e } = montar();
    e.criarVisita({ producerId: 'p', visitedOn: '2026-12-13', diagnosis: 'd', actionPlan: 'a', photoPaths: ['f1'] });
    const rel = await m.rodar();
    expect(rel.fotos).toBe(1);
    expect(r.fotos).toHaveLength(1);
  });
  test('espera entre tentativas: 5 s, 10 s... até 15 min', () => {
    expect(espera(1, () => 0)).toBe(5000);
    expect(espera(2, () => 0)).toBe(10000);
    expect(espera(20, () => 0)).toBe(15 * 60 * 1000);
    expect(espera(1, () => 1)).toBe(6000);
  });
  test('fase mostrada na tela', () => {
    const base = { aplicadas: 0, descartadas: [], falhas: 0, fotos: 0, recebidos: 0, solicitacoes: 0 };
    expect(faseDe(base, 0)).toBe('upToDate');
    expect(faseDe(base, 2)).toBe('pending');
    expect(faseDe({ ...base, semConexao: true }, 0)).toBe('offline');
  });
});

describe('demonstração', () => {
  test('dados de exemplo no formato da API', () => {
    const s = sementeDemo(new Date());
    expect(s.producers).toHaveLength(4);
    expect(s.requests.find((r) => r.id === 'demo-sol-3')?.status).toBe('SCHEDULED');
  });
  test('servidor de mentira cria e muda solicitações', async () => {
    const reg: Record<string, any> = { 'demo-sol-1': { id: 'demo-sol-1', status: 'NEW', priority: 'HIGH', _pending: true } };
    const r = new RemotoDemo((_e, id) => reg[id] ?? null);
    await r.receber(null);
    const nova = await r.rest('POST', '/requests', { producerId: 'p', subject: 'S' });
    expect(nova.status).toBe('NEW');
    const mudada = await r.rest('PATCH', '/requests/demo-sol-1/status', { status: 'DONE' });
    expect(mudada).toMatchObject({ status: 'DONE' });
    expect(mudada._pending).toBeUndefined();
    const pag = await r.receber('demo');
    expect(pag.changes.requests).toHaveLength(2);
  });
});

describe('entrada', () => {
  test('PIN errado 5 vezes apaga o PIN e pede a senha', async () => {
    const c = new CofreSessao(new CofreNaMemoria(), (n) => new Uint8Array(n), 2);
    await c.salvarPin('1234');
    expect(await c.conferirPin('1234')).toEqual({ ok: true });
    for (let i = 4; i >= 1; i--) expect(await c.conferirPin('0000')).toEqual({ ok: false, restantes: i });
    expect(await c.conferirPin('0000')).toEqual({ bloqueado: true });
    expect(await c.temPin()).toBe(false);
  });
  test('o PIN nunca é guardado como foi digitado', async () => {
    const cofre = new CofreNaMemoria();
    await new CofreSessao(cofre, (n) => new Uint8Array(n), 2).salvarPin('123456');
    expect([...cofre.dados.values()].join()).not.toContain('123456');
  });
  test('validade do token', () => {
    const exp = Math.floor(Date.UTC(2030, 0, 1) / 1000);
    const corpo = Buffer.from(JSON.stringify({ exp })).toString('base64url');
    expect(validadeDoToken(`a.${corpo}.c`)?.toISOString()).toBe('2030-01-01T00:00:00.000Z');
    expect(validadeDoToken('x')).toBeNull();
  });
  test('demonstração: login, PIN, bloqueio e desbloqueio', async () => {
    const { app } = await appDeTeste();
    await app.entrada.restaurar();
    expect(app.entrada.estado.situacao).toBe('signedOut');
    await app.entrada.entrar('errado@x', 'x');
    expect(app.entrada.estado.erro).toBe(T.demoInvalidCredentials);
    await app.entrada.entrar(' Tecnico@AgroIntegra.demo ', 'demo1234');
    expect(app.entrada.estado.situacao).toBe('createPin');
    expect(await app.entrada.criarPin('12', '12', null)).toBe(T.pinInvalid);
    expect(await app.entrada.criarPin('1234', '1235', null)).toBe(T.pinMismatch);
    expect(await app.entrada.criarPin('1234', '1234', null)).toBeNull();
    expect(app.entrada.estado.situacao).toBe('unlocked');
    await app.entrada.restaurar();
    expect(app.entrada.estado.situacao).toBe('locked');
    await app.entrada.desbloquearComPin('9999');
    expect(app.entrada.estado.erro).toBe(T.pinWrong(4));
    await app.entrada.desbloquearComPin('1234');
    expect(app.entrada.estado.situacao).toBe('unlocked');
    await app.entrada.sair();
    expect(app.entrada.estado.situacao).toBe('signedOut');
    app.desligar();
  });
  test('biometria: liga na criação do PIN e entra sem senha depois', async () => {
    const { app, f } = await appDeTeste();
    f.biometria = 'fingerprint';
    await app.entrada.restaurar();
    await app.entrada.entrar('tecnico@agrointegra.demo', 'demo1234');
    await app.entrada.criarPin('1234', '1234', true);
    expect(await app.cofreSessao.temLoginBiometria()).toBe(true);
    await app.entrada.sair();
    await app.entrada.entrarComBiometria();
    expect(app.entrada.estado.situacao).toBe('createPin');
    f.biometriaConfirma = false;
    await app.entrada.desbloquearComBiometria();
    expect(app.entrada.estado.erro).toBe(T.biometricFailed);
    app.desligar();
  });
  test('ao desbloquear, recebe os dados da demonstração', async () => {
    const { app } = await appDeTeste();
    await app.entrada.restaurar();
    await app.entrada.entrar('tecnico@agrointegra.demo', 'demo1234');
    await app.entrada.criarPin('1234', '1234', null);
    await new Promise((r) => setTimeout(r, 0));
    await app.envio.enviarAgora();
    expect(app.banco.registros('producer')).toHaveLength(4);
    expect(app.envio.situacao.fase).toBe('upToDate');
    app.desligar();
  });
});
