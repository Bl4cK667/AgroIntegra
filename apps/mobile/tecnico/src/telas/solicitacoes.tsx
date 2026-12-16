// Solicitações: lista com filtro, ficha (situação, prioridade, registrar visita) e formulário.
import {
  Botao,
  BotaoFlutuante,
  Cabecalho,
  Campo,
  Cartao,
  corPrioridade,
  corSituacao,
  cores,
  Escolhas,
  LinhaCheia,
  LinhaInfo,
  prioridades,
  rotuloPrioridade,
  rotuloSituacao,
  Selo,
  Seletor,
  Tela,
  Texto,
  TituloSecao,
  Vazio,
  useAvisos,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { FlatList, View } from 'react-native';

import { ErroGravacao } from '../dados/banco';
import { dia, ErroDeRegra, idLocal } from '../dados/escrita';
import { mostrarDia } from '../dados/texto';
import { acharPorId, useApp, useGravacao, useRegistros } from '../estado';
import { T } from '../textos';
import { MenuPrincipal } from './partes';
import { NaoEncontrado } from './produtores';

const FILTROS: (string | null)[] = [null, 'NEW', 'IN_REVIEW', 'SCHEDULED', 'DONE'];

export function TelaSolicitacoes({ filtroInicial }: { filtroInicial?: string }) {
  const { abrir } = useNavegador();
  const [filtro, setFiltro] = useState<string | null>(FILTROS.includes(filtroInicial ?? null) ? filtroInicial ?? null : null);
  const solicitacoes = useRegistros('request');
  const nomes = new Map(useRegistros('producer').map((p) => [p.id, p.name ?? '']));
  const visiveis = solicitacoes
    .filter((r) => filtro == null || r.status === filtro)
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));

  return (
    <Tela
      cabecalho={<Cabecalho marca titulo={T.requestsTitle} />}
      menu={<MenuPrincipal atual="solicitacoes" />}
      rolar={false}
      flutuante={<BotaoFlutuante texto={T.newRequest} icone="post-add" onPress={() => abrir('/solicitacoes/nova')} testID="nova-solicitacao" />}
    >
      <View style={{ height: 60 }}>
        <Escolhas<string | null>
          rolar
          valor={filtro}
          aoEscolher={setFiltro}
          opcoes={FILTROS.map((f) => ({ valor: f, rotulo: f == null ? T.requestsAll : rotuloSituacao(f) }))}
        />
      </View>
      {visiveis.length === 0 ? (
        <View style={{ padding: 16 }}>
          <Vazio texto={T.requestsEmpty} />
        </View>
      ) : (
        <FlatList
          data={visiveis}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ paddingTop: 4, paddingBottom: 96 }}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: cores.linha }} />}
          renderItem={({ item: r }) => {
            const p = r.priority ?? 'MEDIUM';
            const apoio = [nomes.get(r.producerId) ?? '', r.scheduledFor ? `${T.requestScheduledShort}: ${mostrarDia(r.scheduledFor)}` : '']
              .filter(Boolean)
              .join(' · ');
            return (
              <LinhaCheia onPress={() => abrir(`/solicitacoes/${r.id}`)} testID={`solicitacao-${r.id}`}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Texto forte tamanho={17} style={{ flex: 1 }}>{r.subject ?? ''}</Texto>
                  <Selo texto={rotuloSituacao(r.status ?? '')} cor={corSituacao(r.status ?? '')} />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <Selo texto={rotuloPrioridade(p)} cor={corPrioridade(p)} />
                  <Texto tamanho={15} cor={cores.textoSuave} style={{ flex: 1 }}>{apoio}</Texto>
                </View>
                {idLocal(r.id) ? (
                  <View style={{ marginTop: 6 }}>
                    <Selo texto={T.waitingSend} cor={cores.atencao} />
                  </View>
                ) : null}
              </LinhaCheia>
            );
          }}
        />
      )}
    </Tela>
  );
}

export function TelaSolicitacao({ id }: { id: string }) {
  const { banco, escrita, envio } = useApp();
  const { abrir, voltar } = useNavegador();
  const avisos = useAvisos();
  const r = acharPorId(useRegistros('request'), id);
  const produtor = acharPorId(useRegistros('producer'), r?.producerId);
  const propriedade = acharPorId(useRegistros('property'), r?.propertyId);
  if (!r) return <NaoEncontrado />;
  const local = idLocal(id);
  const status = r.status ?? 'NEW';

  const rodar = async (acao: () => void) => {
    try {
      acao();
    } catch (e) {
      if (e instanceof ErroDeRegra) avisos.mostrar(e.message);
      else throw e;
      return;
    }
    try {
      await banco.esperarGravacao();
    } catch (e) {
      // A mudança fica na memória e é gravada na próxima tentativa; o técnico precisa saber.
      if (e instanceof ErroGravacao) avisos.mostrar(T.saveDeviceError);
      else throw e;
      return;
    }
    void envio.enviarAgora();
  };

  const agendar = async () => {
    const hoje = new Date();
    const d = await avisos.escolherData({
      titulo: T.requestScheduleWhen,
      inicial: hoje,
      min: new Date(hoje.getTime() - 365 * 86400000),
      max: new Date(hoje.getTime() + 365 * 86400000),
    });
    if (d) void rodar(() => escrita.mudarSituacao(r, 'SCHEDULED', dia(d)));
  };

  return (
    <Tela cabecalho={<Cabecalho titulo={T.requestDetail} voltar={voltar} />}>
      <Cartao>
        <Texto forte tamanho={19}>{r.subject ?? ''}</Texto>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 12 }}>
          <Selo texto={rotuloSituacao(status)} cor={corSituacao(status)} />
          <Selo texto={rotuloPrioridade(r.priority ?? 'MEDIUM')} />
          {local ? <Selo texto={T.waitingSend} cor={cores.atencao} /> : null}
        </View>
        <LinhaInfo rotulo={T.requestProducer} valor={produtor?.name} />
        <LinhaInfo rotulo={T.requestProperty} valor={propriedade?.name} />
        <LinhaInfo rotulo={T.requestScheduledLabel} valor={mostrarDia(r.scheduledFor)} />
        <LinhaInfo rotulo={T.requestDescription} valor={r.description} />
      </Cartao>
      {local ? <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: 12 }}>{T.requestTempBlocked}</Texto> : null}
      <TituloSecao>{T.requestChangeStatus}</TituloSecao>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Botao tipo="contorno" texto={T.requestMarkInReview} desativado={local} onPress={() => void rodar(() => escrita.mudarSituacao(r, 'IN_REVIEW'))} testID="em-analise" />
        <Botao tipo="contorno" texto={T.requestSchedule} desativado={local} onPress={() => void agendar()} testID="agendar" />
        <Botao tipo="contorno" texto={T.requestMarkDone} desativado={local} onPress={() => void rodar(() => escrita.mudarSituacao(r, 'DONE'))} testID="concluir" />
      </View>
      <TituloSecao>{T.requestPriority}</TituloSecao>
      <Escolhas
        valor={r.priority ?? null}
        desativado={local}
        aoEscolher={(p) => p && void rodar(() => escrita.mudarPrioridade(r, p))}
        opcoes={prioridades.map((p) => ({ valor: p as string | null, rotulo: rotuloPrioridade(p) }))}
      />
      <Botao
        texto={T.requestOpenVisit}
        desativado={local}
        style={{ marginTop: 20 }}
        testID="registrar-visita"
        onPress={() =>
          abrir(`/visitas/nova?producerId=${r.producerId}&requestId=${id}${r.propertyId ? `&propertyId=${r.propertyId}` : ''}`)
        }
      />
    </Tela>
  );
}

/** Nova solicitação. Fica na fila e só vai para o servidor quando houver conexão. */
export function TelaFormSolicitacao({ produtorId }: { produtorId?: string }) {
  const { escrita, envio } = useApp();
  const { voltar } = useNavegador();
  const produtores = useRegistros('producer');
  const propriedades = useRegistros('property');
  const [produtor, setProdutor] = useState<string | null>(produtorId ?? null);
  const [propriedade, setPropriedade] = useState<string | null>(null);
  const [assunto, setAssunto] = useState('');
  const [descricao, setDescricao] = useState('');
  const [prioridade, setPrioridade] = useState<string | null>('MEDIUM');
  const [erroAssunto, setErroAssunto] = useState<string | undefined>();
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const gravar = useGravacao();
  const salvar = async () => {
    const e = assunto.trim() ? undefined : T.requestSubjectRequired;
    setErroAssunto(e);
    if (e) return;
    if (!produtor) {
      setErro(T.requestPickProducer);
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const falha = await gravar(() =>
        escrita.criarSolicitacao({ producerId: produtor, propertyId: propriedade, subject: assunto, description: descricao, priority: prioridade ?? 'MEDIUM' }),
      );
      if (falha) {
        setSalvando(false);
        setErro(falha);
        return;
      }
      void envio.enviarAgora();
      voltar();
    } catch {
      setSalvando(false);
      setErro(T.saveError);
    }
  };

  return (
    <Tela cabecalho={<Cabecalho titulo={T.newRequest} voltar={voltar} />}>
      <Seletor<string | null>
        rotulo={T.requestProducer}
        valor={produtor}
        opcoes={produtores.map((p) => ({ valor: p.id as string | null, rotulo: p.name ?? '' }))}
        aoEscolher={(v) => {
          setProdutor(v);
          setPropriedade(null);
        }}
        testID="produtor"
      />
      <View style={{ height: 12 }} />
      <Seletor<string | null>
        rotulo={T.requestProperty}
        valor={propriedade}
        opcoes={[
          { valor: null, rotulo: T.noneOption },
          ...propriedades.filter((p) => p.producerId === produtor).map((p) => ({ valor: p.id as string | null, rotulo: p.name ?? '' })),
        ]}
        aoEscolher={setPropriedade}
        testID="propriedade"
      />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.requestSubject} valor={assunto} aoMudar={setAssunto} max={160} erro={erroAssunto} testID="assunto" />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.requestDescription} valor={descricao} aoMudar={setDescricao} linhas={3} max={1000} testID="descricao" />
      <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: 12, marginBottom: 6 }}>{T.requestPriority}</Texto>
      <Escolhas valor={prioridade} aoEscolher={setPrioridade} opcoes={prioridades.map((p) => ({ valor: p as string | null, rotulo: rotuloPrioridade(p) }))} />
      {erro ? <Texto cor={cores.erro} style={{ marginTop: 12 }}>{erro}</Texto> : null}
      <Botao texto={T.requestSave} onPress={() => void salvar()} desativado={salvando} style={{ marginTop: 20 }} testID="salvar" />
    </Tela>
  );
}
