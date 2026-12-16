// Agenda: saudação, resumo do dia, situação do envio, atalhos e visitas agendadas
// (atrasadas, hoje e próximas). Pendências: o que ainda não subiu.
import {
  Botao,
  Cabecalho,
  corPrioridade,
  cores,
  FaixaStatus,
  fLonga,
  Icone,
  LinhaCheia,
  PainelLista,
  rotuloPrioridade,
  Selo,
  Tela,
  Texto,
  TipoStatus,
  tamanhos,
  useAvisos,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { dia } from '../dados/escrita';
import { mesCurto, numeroDoDia } from '../dados/texto';
import { expirou } from '../entrada/sessao';
import { SituacaoEnvio } from '../envio/controle';
import { useApp, useEntrada, useEnvio, useFila, useOutrosDonos, useProblemaBanco, useRegistros } from '../estado';
import { Registro } from '../dados/banco';
import { T } from '../textos';
import { MenuPrincipal } from './partes';

export function TelaAgenda() {
  const { banco, entrada, envio } = useApp();
  const estado = useEntrada();
  const problemaBanco = useProblemaBanco();
  const outrosDonos = useOutrosDonos();
  const avisos = useAvisos();
  const { abrir, ir } = useNavegador();
  const solicitacoes = useRegistros('request');
  const produtores = useRegistros('producer');
  const propriedades = useRegistros('property');
  const situacao = useEnvio();
  const [puxando, setPuxando] = useState(false);

  const nomeProdutor = new Map(produtores.map((p) => [p.id, p.name ?? '']));
  const nomePropriedade = new Map(propriedades.map((p) => [p.id, p.name ?? '']));
  const agora = new Date();
  const hoje = dia(agora);
  const agendadas = solicitacoes
    .filter((r) => r.status === 'SCHEDULED' && r.scheduledFor)
    .sort((a, b) => String(a.scheduledFor).localeCompare(String(b.scheduledFor)));
  const atrasadas = agendadas.filter((r) => String(r.scheduledFor).slice(0, 10) < hoje);
  const deHoje = agendadas.filter((r) => String(r.scheduledFor).slice(0, 10) === hoje);
  const proximas = agendadas.filter((r) => String(r.scheduledFor).slice(0, 10) > hoje);
  const abertas = solicitacoes.filter((r) => r.status === 'NEW' || r.status === 'IN_REVIEW').length;
  const sessao = estado.sessao;
  const primeiroNome = (sessao?.name ?? '').trim().split(' ')[0];
  const org = sessao?.organizations.find((o) => o.id === sessao.organizationId)?.name ?? '';

  const sair = async () => {
    // Com itens não enviados, deixa claro que eles esperam este técnico voltar.
    const naoEnviados = banco.pendentesDoDono();
    const texto = naoEnviados ? T.logoutPendingBody(naoEnviados) : T.logoutConfirmBody;
    const ok = await avisos.confirmar({ titulo: T.logoutConfirmTitle, texto, sim: T.logout });
    if (ok) await entrada.sair();
  };

  const puxar = async () => {
    setPuxando(true);
    await envio.enviarAgora();
    setPuxando(false);
  };

  const grupo = (titulo: string, itens: Registro[], vazio: string, destaque?: string, atrasada = false) => (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20, marginBottom: 8 }}>
        <Texto forte tamanho={tamanhos.textoDestaque} cor={itens.length && destaque ? destaque : cores.texto} accessibilityRole="header">
          {titulo}
        </Texto>
        {itens.length ? <Selo texto={String(itens.length)} cor={destaque ?? cores.textoSuave} /> : null}
      </View>
      {itens.length === 0 ? (
        // Grupo vazio: uma linha discreta, para a tela não "pular".
        <View style={{ backgroundColor: cores.superficie2, borderWidth: 1, borderColor: cores.linha, borderRadius: 4, padding: 14 }}>
          <Texto tamanho={15} cor={cores.textoSuave}>{vazio}</Texto>
        </View>
      ) : (
        <PainelLista>
          {itens.map((r) => (
            <LinhaAgenda
              key={r.id}
              solicitacao={r}
              produtor={nomeProdutor.get(r.producerId) ?? ''}
              propriedade={nomePropriedade.get(r.propertyId) ?? ''}
              atrasada={atrasada}
              aoTocar={() => abrir(`/solicitacoes/${r.id}`)}
            />
          ))}
        </PainelLista>
      )}
    </View>
  );

  return (
    <Tela
      cabecalho={<Cabecalho marca titulo={T.agendaTitle} acoes={<Botao tipo="texto" texto={T.logout} onPress={() => void sair()} testID="sair" />} />}
      menu={<MenuPrincipal atual="agenda" />}
      aoPuxar={() => void puxar()}
      puxando={puxando}
    >
      <Texto tamanho={tamanhos.textoTituloTela}>{primeiroNome ? `${T.homeHello}, ${primeiroNome}` : T.homeHello}</Texto>
      <Texto cor={cores.textoSuave} style={{ marginTop: 2 }}>{fLonga(agora)}</Texto>
      {org ? <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{org}</Texto> : null}
      <View style={{ height: 16 }} />
      {problemaBanco.gravacao ? (
        <View style={{ marginBottom: 12 }}>
          <FaixaStatus tipo="error" detalhe={T.deviceStorageBanner} />
        </View>
      ) : null}
      {outrosDonos.map((o) => (
        <View key={o.nome} style={{ marginBottom: 12 }}>
          <FaixaStatus tipo="waiting" detalhe={T.otherOwnerBanner(o.nome, o.quantidade)} />
        </View>
      ))}
      {problemaBanco.danificadas ? (
        <View style={{ marginBottom: 12 }}>
          <FaixaStatus tipo="error" detalhe={T.damagedTablesBanner} />
        </View>
      ) : null}
      {sessao && expirou(sessao) ? (
        <View style={{ marginBottom: 12 }}>
          <FaixaStatus tipo="waiting" detalhe={T.sessionExpiredBanner} />
        </View>
      ) : null}
      {/* Resumo: os números que o técnico olha primeiro. */}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Numero valor={deHoje.length} rotulo={T.homeStatToday} cor={cores.marca} />
        <Numero valor={atrasadas.length} rotulo={T.homeStatLate} cor={cores.erro} />
        <Numero valor={abertas} rotulo={T.homeStatOpen} cor={cores.atencao} aoTocar={() => ir('/solicitacoes?status=NEW')} />
      </View>
      <View style={{ height: 12 }} />
      <CartaoEnvio situacao={situacao} aoEnviar={() => void envio.enviarAgora()} />
      <View style={{ height: 12 }} />
      {/* Atalhos para o que mais se faz no campo. */}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Botao tipo="contorno" icone="person-add-alt-1" texto={T.producerNew} style={{ flex: 1, minHeight: 52 }} onPress={() => abrir('/produtores/novo')} testID="atalho-produtor" />
        <Botao tipo="contorno" icone="post-add" texto={T.newRequest} style={{ flex: 1, minHeight: 52 }} onPress={() => abrir('/solicitacoes/nova')} testID="atalho-solicitacao" />
      </View>
      {grupo(T.requestAgendaLate, atrasadas, T.requestAgendaNoneLate, cores.erro, true)}
      {grupo(T.requestAgendaToday, deHoje, T.requestAgendaNoneToday, cores.marca)}
      {grupo(T.requestAgendaUpcoming, proximas, T.requestAgendaNoneUpcoming)}
    </Tela>
  );
}

/** Número grande com o nome embaixo; a barra colorida em cima diz o significado. */
function Numero({ valor, rotulo, cor, aoTocar }: { valor: number; rotulo: string; cor: string; aoTocar?: () => void }) {
  const mostrada = valor === 0 ? cores.linhaForte : cor;
  return (
    <Pressable
      onPress={aoTocar}
      disabled={!aoTocar}
      accessibilityRole={aoTocar ? 'button' : 'text'}
      accessibilityLabel={`${rotulo}: ${valor}`}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 84,
        paddingHorizontal: 12,
        paddingVertical: 10,
        justifyContent: 'center',
        backgroundColor: cores.superficie,
        borderWidth: 1,
        borderColor: cores.linha,
        borderTopWidth: 4,
        borderTopColor: mostrada,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Texto forte tamanho={28} cor={valor === 0 ? cores.textoSuave : cor}>{String(valor)}</Texto>
      <Texto tamanho={tamanhos.textoPequeno} numberOfLines={1} style={{ marginTop: 4 }}>{rotulo}</Texto>
    </Pressable>
  );
}

/** Visita agendada: data em destaque à esquerda (como uma folhinha), assunto, produtor e propriedade. */
function LinhaAgenda({
  solicitacao,
  produtor,
  propriedade,
  atrasada,
  aoTocar,
}: {
  solicitacao: Registro;
  produtor: string;
  propriedade: string;
  atrasada: boolean;
  aoTocar: () => void;
}) {
  const d = solicitacao.scheduledFor as string;
  const p = (solicitacao.priority as string) ?? 'MEDIUM';
  const cor = atrasada ? cores.erro : cores.marca;
  const apoio = [produtor, propriedade].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      style={({ pressed }) => ({
        minHeight: 64,
        paddingHorizontal: 12,
        paddingVertical: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: cores.superficie,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <View
        style={{
          width: 52,
          paddingVertical: 6,
          alignItems: 'center',
          borderRadius: 4,
          borderWidth: 1,
          borderColor: atrasada ? 'rgba(161,42,27,0.4)' : 'rgba(31,90,61,0.4)',
          backgroundColor: atrasada ? 'rgba(161,42,27,0.08)' : 'rgba(31,90,61,0.08)',
        }}
      >
        <Texto forte tamanho={20} cor={cor}>{numeroDoDia(d)}</Texto>
        <Texto tamanho={12} cor={cor}>{mesCurto(d)}</Texto>
      </View>
      <View style={{ flex: 1 }}>
        <Texto forte tamanho={tamanhos.textoDestaque}>{solicitacao.subject ?? ''}</Texto>
        {apoio ? <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: 2 }}>{apoio}</Texto> : null}
      </View>
      <Selo texto={rotuloPrioridade(p)} cor={corPrioridade(p)} />
    </Pressable>
  );
}

/** Situação do envio, com os estados comuns aos apps. */
function CartaoEnvio({ situacao, aoEnviar }: { situacao: SituacaoEnvio; aoEnviar: () => void }) {
  const [tipo, detalhe]: [TipoStatus, string] = (() => {
    switch (situacao.fase) {
      case 'syncing': return ['waiting', T.syncSyncing];
      case 'upToDate': return ['sent', T.syncUpToDate];
      case 'pending': return ['waiting', `${situacao.pendentes} ${T.syncPending}`];
      case 'offline': return ['offline', T.syncOffline];
      case 'needsLogin': return ['waiting', T.syncNeedsLogin];
      case 'error': return ['error', T.syncError];
      default: return ['info', T.syncIdle];
    }
  })();
  return (
    <FaixaStatus
      tipo={tipo}
      detalhe={detalhe}
      acao={<Botao tipo="texto" texto={T.syncNow} desativado={situacao.fase === 'syncing'} onPress={aoEnviar} testID="enviar-agora" />}
    />
  );
}

const NOME_ENTIDADE: Record<string, string> = {
  producer: T.pendingEntityProducer,
  property: T.pendingEntityProperty,
  visit: T.pendingEntityVisit,
  feature: T.pendingEntityFeature,
  request: T.pendingEntityRequest,
};

/** Pendências: o que ainda não subiu e o que precisa de atenção. */
export function TelaPendencias() {
  const { envio } = useApp();
  const fila = useFila();
  const situacao = useEnvio();
  return (
    <Tela cabecalho={<Cabecalho marca titulo={T.pendingTitle} />} menu={<MenuPrincipal atual="pendencias" />} rolar={false}>
      <View style={{ flex: 1 }}>
        {fila.length === 0 ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <Texto tamanho={17} cor={cores.textoSuave} style={{ textAlign: 'center' }}>{T.pendingEmpty}</Texto>
          </View>
        ) : (
          <FlatList
            data={fila}
            keyExtractor={(i) => String(i.seq)}
            ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: cores.linha }} />}
            contentContainerStyle={{ paddingVertical: 4 }}
            renderItem={({ item }) => {
              const falhou = item.status === 'failed';
              return (
                <LinhaCheia>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Texto forte tamanho={17}>{NOME_ENTIDADE[item.entity] ?? item.entity}</Texto>
                      {falhou && item.lastError ? <Texto tamanho={15} cor={cores.erro} style={{ marginTop: 2 }}>{item.lastError}</Texto> : null}
                    </View>
                    <Selo texto={falhou ? T.statusError : T.statusWaiting} cor={falhou ? cores.erro : cores.atencao} />
                  </View>
                </LinhaCheia>
              );
            }}
          />
        )}
      </View>
      {situacao.mensagem ? (
        <View style={{ paddingHorizontal: 16 }}>
          <FaixaStatus tipo={situacao.fase === 'offline' ? 'offline' : 'error'} detalhe={situacao.mensagem} />
        </View>
      ) : null}
      <View style={{ padding: 16 }}>
        <Botao
          texto={situacao.fase === 'syncing' ? T.syncSyncing : T.syncNow}
          desativado={situacao.fase === 'syncing'}
          onPress={() => void envio.enviarAgora()}
          testID="enviar-pendencias"
        />
      </View>
    </Tela>
  );
}

export { Icone };
