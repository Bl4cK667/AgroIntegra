// Produtores: lista com busca sem acento, ficha (dados, propriedades, visitas, solicitações) e formulário.
import {
  Avatar,
  Botao,
  BotaoFlutuante,
  BotaoIcone,
  Cabecalho,
  Caixa,
  Campo,
  Cartao,
  cores,
  Icone,
  LinhaCheia,
  LinhaInfo,
  LinhaLista,
  PainelLista,
  Selo,
  Tela,
  Texto,
  TituloSecao,
  Vazio,
  tamanhos,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';

import { cpfValido, mostrarDia, normalizarBusca } from '../dados/texto';
import { acharPorId, useApp, useGravacao, useRegistros } from '../estado';
import { T } from '../textos';
import { MenuPrincipal } from './partes';

export function TelaProdutores() {
  const { abrir } = useNavegador();
  const produtores = useRegistros('producer');
  const propriedades = useRegistros('property');
  const [busca, setBusca] = useState('');

  const contagem = useMemo(() => {
    const c = new Map<string, number>();
    for (const p of propriedades) if (p.producerId) c.set(p.producerId, (c.get(p.producerId) ?? 0) + 1);
    return c;
  }, [propriedades]);

  const termo = normalizarBusca(busca.trim());
  const visiveis = produtores
    .filter((r) => !termo || normalizarBusca(`${r.name ?? ''} ${r.community ?? ''}`).includes(termo))
    .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'pt-BR'));

  return (
    <Tela
      cabecalho={<Cabecalho marca titulo={T.producersTitle} />}
      menu={<MenuPrincipal atual="produtores" />}
      rolar={false}
      flutuante={<BotaoFlutuante texto={T.producerNew} icone="person-add-alt-1" onPress={() => abrir('/produtores/novo')} testID="novo-produtor" />}
    >
      <View style={{ backgroundColor: cores.superficie, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: cores.linha }}>
        <Campo
          semRotulo
          rotulo={T.producersSearch}
          dica={T.producersSearch}
          valor={busca}
          aoMudar={setBusca}
          icone="search"
          testID="busca"
          direita={busca ? <BotaoIcone icone="close" rotulo={T.clearSearch} onPress={() => setBusca('')} /> : undefined}
        />
      </View>
      {visiveis.length === 0 ? (
        <View style={{ padding: 16 }}>
          <Vazio texto={T.producersEmpty} />
        </View>
      ) : (
        <FlatList
          data={visiveis}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 96 }}
          ListHeaderComponent={
            <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave} style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
              {`${visiveis.length} ${T.producersCount}`}
            </Texto>
          }
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: cores.linha }} />}
          renderItem={({ item: p }) => {
            const props = contagem.get(p.id) ?? 0;
            const apoio = [p.community ?? '', props > 0 ? `${props} ${T.propertiesCountSuffix}` : ''].filter(Boolean).join(' · ');
            return (
              <LinhaCheia onPress={() => abrir(`/produtores/${p.id}`)} testID={`produtor-${p.id}`}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Avatar nome={p.name ?? ''} />
                  <View style={{ flex: 1 }}>
                    <Texto forte tamanho={tamanhos.textoDestaque}>{p.name ?? ''}</Texto>
                    <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: 2 }}>{apoio}</Texto>
                  </View>
                  {p._created || p._pending ? (
                    <Selo texto={T.waitingSend} cor={cores.atencao} />
                  ) : (
                    <Icone nome="chevron-right" cor={cores.linhaForte} />
                  )}
                </View>
              </LinhaCheia>
            );
          }}
        />
      )}
    </Tela>
  );
}

export function TelaProdutor({ id }: { id: string }) {
  const { abrir, voltar } = useNavegador();
  const p = acharPorId(useRegistros('producer'), id);
  const propriedades = useRegistros('property').filter((r) => r.producerId === id);
  const visitas = useRegistros('visit')
    .filter((r) => r.producerId === id)
    .sort((a, b) => String(b.visitedOn ?? '').localeCompare(String(a.visitedOn ?? '')));
  const solicitacoes = useRegistros('request').filter((r) => r.producerId === id);

  if (!p) return <NaoEncontrado />;
  return (
    <Tela
      cabecalho={
        <Cabecalho
          titulo={p.name ?? T.producerDetail}
          voltar={voltar}
          acoes={<Botao tipo="texto" texto={T.edit} onPress={() => abrir(`/produtores/${id}/editar`)} testID="editar" />}
        />
      }
    >
      <Cartao>
        <LinhaInfo rotulo={T.producerCpf} valor={p.cpf} />
        <LinhaInfo rotulo={T.producerCommunity} valor={p.community} />
        <LinhaInfo rotulo={T.producerPhone} valor={p.phone} />
        <LinhaInfo rotulo={T.producerConsentDate} valor={mostrarDia(p.consentAt)} />
      </Cartao>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Botao tipo="contorno" texto={T.newProperty} style={{ flex: 1 }} onPress={() => abrir(`/propriedades/nova?producerId=${id}`)} testID="nova-propriedade" />
        <Botao tipo="contorno" texto={T.newRequest} style={{ flex: 1 }} onPress={() => abrir(`/solicitacoes/nova?producerId=${id}`)} testID="nova-solicitacao" />
      </View>
      <Botao texto={T.newVisit} style={{ marginTop: 8 }} onPress={() => abrir(`/visitas/nova?producerId=${id}`)} testID="nova-visita" />

      <TituloSecao>{T.producerProperties}</TituloSecao>
      {propriedades.length === 0 ? (
        <Vazio texto={T.producerNoProperties} />
      ) : (
        <PainelLista>
          {propriedades.map((pr) => (
            <LinhaLista
              key={pr.id}
              titulo={pr.name ?? ''}
              subtitulo={`${pr.areaHa ?? '-'} ha · ${pr.locality ?? ''}`}
              onPress={() => abrir(`/propriedades/${pr.id}`)}
            />
          ))}
        </PainelLista>
      )}

      <TituloSecao>{T.producerVisits}</TituloSecao>
      {visitas.length === 0 ? (
        <Vazio texto={T.producerNoVisits} />
      ) : (
        <PainelLista>
          {visitas.map((v) => (
            <LinhaLista
              key={v.id}
              titulo={mostrarDia(v.visitedOn)}
              subtitulo={v.diagnosis ?? ''}
              direita={v._created ? <Selo texto={T.waitingSend} cor={cores.atencao} /> : undefined}
              onPress={() => abrir(`/visitas/${v.id}`)}
            />
          ))}
        </PainelLista>
      )}

      <TituloSecao>{T.producerRequests}</TituloSecao>
      {solicitacoes.length === 0 ? (
        <Vazio texto={T.producerNoRequests} />
      ) : (
        <PainelLista>
          {solicitacoes.map((r) => (
            <LinhaLista key={r.id} titulo={r.subject ?? ''} onPress={() => abrir(`/solicitacoes/${r.id}`)} />
          ))}
        </PainelLista>
      )}
    </Tela>
  );
}

/** Cadastro (sem id) ou edição (com id). O CPF só no cadastro. */
export function TelaFormProdutor({ id }: { id?: string }) {
  const { escrita, envio } = useApp();
  const { voltar } = useNavegador();
  const atual = acharPorId(useRegistros('producer'), id);
  const novo = id == null;
  const [nome, setNome] = useState<string>(atual?.name ?? '');
  const [cpf, setCpf] = useState<string>(atual?.cpf ?? '');
  const [telefone, setTelefone] = useState<string>(atual?.phone ?? '');
  const [comunidade, setComunidade] = useState<string>(atual?.community ?? '');
  const [consentimento, setConsentimento] = useState<boolean>(atual ? atual.consentAt != null : false);
  const [erros, setErros] = useState<Record<string, string | undefined>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const gravar = useGravacao();
  const salvar = async () => {
    const e = {
      nome: nome.trim() ? undefined : T.producerNameRequired,
      cpf: novo && !cpfValido(cpf) ? T.producerCpfInvalid : undefined,
      comunidade: comunidade.trim() ? undefined : T.producerCommunityRequired,
    };
    setErros(e);
    if (e.nome || e.cpf || e.comunidade) return;
    if (!consentimento) {
      setErro(T.producerConsentRequired);
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const falha = await gravar(() => {
        if (novo) escrita.criarProdutor({ name: nome, cpf, phone: telefone, community: comunidade, consent: consentimento });
        else if (atual) escrita.editarProdutor(atual, { name: nome, phone: telefone, community: comunidade, consent: consentimento });
      });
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
    <Tela cabecalho={<Cabecalho titulo={novo ? T.producerNew : T.producerEdit} voltar={voltar} />}>
      <Campo rotulo={T.producerName} valor={nome} aoMudar={setNome} max={120} erro={erros.nome} testID="nome" />
      <View style={{ height: 12 }} />
      <Campo
        rotulo={T.producerCpf}
        dica={T.producerCpfHint}
        valor={cpf}
        aoMudar={(v) => setCpf(v.replace(/[^0-9.-]/g, ''))}
        teclado="number-pad"
        max={14}
        editavel={novo}
        erro={erros.cpf}
        testID="cpf"
      />
      {!novo ? <Texto tamanho={14} cor={cores.textoSuave} style={{ marginTop: 4 }}>{T.producerCpfLocked}</Texto> : null}
      <View style={{ height: 12 }} />
      <Campo rotulo={T.producerPhone} valor={telefone} aoMudar={setTelefone} teclado="phone-pad" max={30} testID="telefone" />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.producerCommunity} valor={comunidade} aoMudar={setComunidade} max={80} erro={erros.comunidade} testID="comunidade" />
      <View style={{ height: 8 }} />
      <Caixa marcado={consentimento} aoMudar={setConsentimento} texto={T.producerConsent} testID="consentimento" />
      {erro ? <Texto cor={cores.erro} style={{ marginTop: 8 }}>{erro}</Texto> : null}
      <Botao texto={T.save} onPress={() => void salvar()} desativado={salvando || (!novo && !atual)} style={{ marginTop: 20 }} testID="salvar" />
    </Tela>
  );
}

export function NaoEncontrado() {
  const { voltar, profundidade } = useNavegador();
  return (
    <Tela cabecalho={<Cabecalho titulo={T.appName} voltar={profundidade > 1 ? voltar : undefined} />}>
      <Texto style={{ textAlign: 'center', marginTop: 48 }}>{T.notFound}</Texto>
    </Tela>
  );
}
