// Solicitações do agricultor: lista, pedido de visita em 4 passos e detalhe com andamento.
import {
  Botao,
  BotaoFlutuante,
  Cartao,
  Campo,
  corSituacao,
  cores,
  Escolhas,
  FaixaStatus,
  fData,
  fHora,
  fLonga,
  fluxoSolicitacao,
  Icone,
  LinhaLista,
  NomeIcone,
  NotaGps,
  PainelLista,
  RequestStatus,
  rotuloSituacao,
  Selo,
  solicitacaoFechada,
  Tela,
  tamanhos,
  Texto,
  TituloSecao,
  useAvisos,
  useNavegador,
  Vazio,
} from '@agrointegra/mobile-comum';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { LeituraGps } from '../aparelho';
import { DemoProducer, Secretaria } from '../dados/demo';
import { agora, Col, Registro } from '../dados/loja';
import {
  assuntos,
  cancelarSolicitacao,
  criarSolicitacao,
  linkWhatsapp,
  passoAtual,
  podeCancelar,
  rotuloUrgencia,
  urgencias,
} from '../dados/regras';
import { useApp, useLoja } from '../estado';
import { BotaoAvisos, CaixaAudio, ChaveValor, GradeFotos, BotoesFoto, MenuPrincipal, Rotulo, seloAguardando, Topo } from './partes';

/** Selo da solicitação: "Aguardando envio" enquanto não subiu; depois, a situação. */
export const seloSolicitacao = (r: Registro) => seloAguardando(r) ?? <Selo texto={rotuloSituacao(r.status)} cor={corSituacao(r.status)} />;

export function TelaSolicitacoes() {
  const loja = useLoja();
  const { abrir } = useNavegador();
  const [abertas, setAbertas] = useState<'sim' | 'nao'>('sim');
  const lista = loja
    .todos(Col.requests)
    .filter((r) => solicitacaoFechada(r.status) !== (abertas === 'sim'))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Tela
      cabecalho={<Topo titulo="Solicitações" acoes={<BotaoAvisos />} />}
      menu={<MenuPrincipal atual="solicitacoes" />}
      flutuante={<BotaoFlutuante texto="Pedir visita técnica" icone="add" onPress={() => abrir('/solicitacoes/nova')} testID="nova-solicitacao" />}
    >
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>Pedidos de visita e de ajuda</Texto>
      <Escolhas
        valor={abertas}
        aoEscolher={setAbertas}
        opcoes={[
          { valor: 'sim', rotulo: 'Em andamento' },
          { valor: 'nao', rotulo: 'Concluídas' },
        ]}
      />
      <View style={{ height: 12 }} />
      {lista.length === 0 ? (
        <Vazio texto={abertas === 'sim' ? 'Nenhuma solicitação em andamento.' : 'Nenhuma solicitação concluída.'} />
      ) : (
        <PainelLista>
          {lista.map((r) => (
            <LinhaLista
              key={r.id}
              titulo={r.subject}
              subtitulo={`${fData(r.createdAt)} · ${r.protocol}`}
              direita={seloSolicitacao(r)}
              onPress={() => abrir(`/solicitacoes/${r.id}`)}
              testID={`solicitacao-${r.id}`}
            />
          ))}
        </PainelLista>
      )}
    </Tela>
  );
}

const titulosPassos = ['Qual o assunto?', 'Conte o que está acontecendo', 'Fotos e local', 'Urgência e revisão'];

/** Pedir visita técnica em 4 passos. */
export function TelaNovaSolicitacao({ assuntoInicial }: { assuntoInicial?: string }) {
  const loja = useLoja();
  const { aparelho } = useApp();
  const { mostrar } = useAvisos();
  const { ir } = useNavegador();
  const props = loja.todos(Col.properties);
  const [passo, setPasso] = useState(1);
  const [assunto, setAssunto] = useState(assuntoInicial ?? '');
  const [descricao, setDescricao] = useState('');
  const [audio, setAudio] = useState<string | null>(null);
  const [fotos, setFotos] = useState<string[]>([]);
  const [local, setLocal] = useState<LeituraGps | null>(null);
  const [procurando, setProcurando] = useState(false);
  const [prioridade, setPrioridade] = useState('MEDIUM');
  const [propriedade, setPropriedade] = useState<string | null>(props[0]?.id ?? null);

  const podeSeguir = passo === 1 ? assunto !== '' : passo === 2 ? descricao.trim() !== '' || audio != null : true;
  const nomeProp = (id: string | null) => loja.porId(Col.properties, id)?.name ?? '—';

  const usarLocal = async () => {
    setProcurando(true);
    const g = await aparelho.lerGps();
    setProcurando(false);
    setLocal(g);
    if (!g) mostrar('Não foi possível achar sua localização. Libere o GPS e tente em lugar aberto.');
  };

  const enviar = () => {
    const r = criarSolicitacao(loja, {
      subject: assunto,
      description: descricao.trim(),
      propertyId: propriedade,
      priority: prioridade,
      photos: [...fotos],
      audio,
      location: local ? { latitude: local.latitude, longitude: local.longitude, accuracy: Math.round(local.accuracy) } : null,
    });
    mostrar(
      loja.online()
        ? 'Enviado. A secretaria recebeu sua solicitação.'
        : 'Sem conexão: solicitação salva no celular. Ela será enviada quando a internet voltar.',
    );
    ir('/solicitacoes', `/solicitacoes/${r.id}`);
  };

  let conteudo: React.ReactNode;
  if (passo === 1) {
    conteudo = (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {assuntos.map((a) => {
          const sel = assunto === a.texto;
          return (
            <Pressable
              key={a.texto}
              onPress={() => {
                setAssunto(a.texto);
                setPasso(2);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={a.texto}
              style={({ pressed }) => ({
                width: '48.5%',
                aspectRatio: 1.15,
                padding: 10,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: cores.superficie,
                borderRadius: tamanhos.raio,
                borderWidth: sel ? 2 : 1,
                borderColor: sel ? cores.marca : cores.linha,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <Icone nome={a.icone as NomeIcone} tamanho={32} cor={cores.marca} />
              <Texto forte style={{ textAlign: 'center', marginTop: 6 }}>{a.texto}</Texto>
            </Pressable>
          );
        })}
      </View>
    );
  } else if (passo === 2) {
    conteudo = (
      <View>
        <Campo
          rotulo="Escreva com suas palavras"
          valor={descricao}
          aoMudar={setDescricao}
          dica="Ex.: As folhas do milho estão furadas e com bichinho dentro."
          linhas={5}
          max={500}
          testID="descricao"
        />
        <Rotulo texto="Ou grave um áudio" />
        <CaixaAudio caminho={audio} aoMudar={setAudio} />
        {props.length > 1 ? (
          <>
            <Rotulo texto="Em qual propriedade?" />
            <Escolhas valor={propriedade} aoEscolher={setPropriedade} opcoes={props.map((p) => ({ valor: p.id as string | null, rotulo: p.name }))} />
          </>
        ) : null}
        {!podeSeguir ? <Texto cor={cores.textoSuave} style={{ marginTop: 12 }}>Escreva ou grave um áudio para continuar.</Texto> : null}
      </View>
    );
  } else if (passo === 3) {
    conteudo = (
      <View>
        <Rotulo texto={`Fotos (${fotos.length} de 4)`} />
        <BotoesFoto ativo={fotos.length < 4} aoEscolher={(c) => setFotos((f) => (f.length < 4 ? [...f, c] : f))} />
        <GradeFotos caminhos={fotos} aoTirar={(c) => setFotos((f) => f.filter((x) => x !== c))} />
        <Rotulo texto="Local do problema" />
        {local == null ? (
          <Botao
            tipo="contorno"
            icone="my-location"
            texto={procurando ? 'Procurando sinal do GPS…' : 'Usar minha localização'}
            desativado={procurando}
            onPress={() => void usarLocal()}
            testID="usar-local"
          />
        ) : (
          <Cartao>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Texto forte>Localização marcada</Texto>
                <Texto cor={cores.textoSuave}>{`${local.latitude.toFixed(5)}, ${local.longitude.toFixed(5)}`}</Texto>
                <NotaGps precisao={local.accuracy} />
              </View>
              <Botao tipo="texto" texto="Tirar" onPress={() => setLocal(null)} rotuloAcessivel="Tirar localização" />
            </View>
          </Cartao>
        )}
        <Texto cor={cores.textoSuave} style={{ marginTop: 12 }}>Fotos e local ajudam o técnico, mas não são obrigatórios.</Texto>
      </View>
    );
  } else {
    conteudo = (
      <View>
        <Rotulo texto="Quando precisa?" />
        <Escolhas valor={prioridade} aoEscolher={setPrioridade} opcoes={urgencias} />
        <TituloSecao>Resumo da solicitação</TituloSecao>
        <Cartao>
          <ChaveValor rotulo="Assunto" valor={assunto} />
          <ChaveValor rotulo="Propriedade" valor={nomeProp(propriedade)} />
          {descricao.trim() ? <ChaveValor rotulo="Descrição" valor={descricao.trim()} /> : null}
          <ChaveValor rotulo="Áudio" valor={audio ? 'Gravado' : 'Sem áudio'} />
          <ChaveValor rotulo="Fotos" valor={fotos.length ? `${fotos.length} foto(s)` : 'Sem fotos'} />
          <ChaveValor rotulo="Local" valor={local ? `Marcado (±${Math.round(local.accuracy)} m)` : 'Não marcado'} />
          <ChaveValor rotulo="Urgência" valor={rotuloUrgencia(prioridade)} />
        </Cartao>
        {!loja.online() ? (
          <View style={{ marginTop: 12 }}>
            <FaixaStatus tipo="offline" detalhe="A solicitação fica salva no celular e é enviada sozinha quando a internet voltar." />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Tela cabecalho={<Topo titulo="Pedir visita técnica" />}>
        <Texto forte tamanho={tamanhos.textoDestaque}>{`Passo ${passo} de 4 · ${titulosPassos[passo - 1]}`}</Texto>
        <View style={{ flexDirection: 'row', gap: 4, marginTop: 8, marginBottom: 16 }} accessible accessibilityLabel={`Passo ${passo} de 4`}>
          {[1, 2, 3, 4].map((n) => (
            <View key={n} style={{ flex: 1, height: 6, backgroundColor: n <= passo ? cores.marca : cores.linha }} />
          ))}
        </View>
        {conteudo}
      </Tela>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: cores.superficie, borderTopWidth: 1, borderTopColor: cores.linha }}>
        <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
          {passo > 1 ? <Botao tipo="contorno" texto="Voltar" onPress={() => setPasso(passo - 1)} style={{ flex: 1 }} testID="passo-anterior" /> : null}
          {passo < 4 ? (
            <Botao texto="Continuar" desativado={!podeSeguir} onPress={() => setPasso(passo + 1)} style={{ flex: 2 }} testID="continuar" />
          ) : (
            <Botao texto="Enviar solicitação" onPress={enviar} style={{ flex: 2 }} testID="enviar-solicitacao" />
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const rostos: { nota: number; rotulo: string; icone: NomeIcone }[] = [
  { nota: 1, rotulo: 'Ruim', icone: 'sentiment-dissatisfied' },
  { nota: 2, rotulo: 'Mais ou menos', icone: 'sentiment-neutral' },
  { nota: 3, rotulo: 'Bom', icone: 'sentiment-satisfied' },
];

/** Avaliação do atendimento depois da visita (vai junto da solicitação, campo `rating`). */
function Avaliacao({ r }: { r: Registro }) {
  const loja = useLoja();
  const { mostrar } = useAvisos();
  const enviada = r.rating != null;
  const [nota, setNota] = useState<number>(r.rating?.score ?? 0);
  const [comentario, setComentario] = useState<string>(r.rating?.comment ?? '');
  return (
    <Cartao>
      <Texto cor={cores.textoSuave}>{enviada ? 'Obrigado pela sua avaliação!' : 'Sua opinião ajuda a melhorar.'}</Texto>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
        {rostos.map((f) => (
          <Pressable
            key={f.nota}
            disabled={enviada}
            onPress={() => setNota(f.nota)}
            accessibilityRole="radio"
            accessibilityState={{ selected: nota === f.nota, disabled: enviada }}
            accessibilityLabel={f.rotulo}
            style={{
              flex: 1,
              alignItems: 'center',
              paddingVertical: 10,
              borderRadius: tamanhos.raio,
              borderWidth: nota === f.nota ? 2 : 1,
              borderColor: nota === f.nota ? cores.marca : cores.linha,
            }}
          >
            <Icone nome={f.icone} tamanho={32} cor={enviada && nota !== f.nota ? cores.linhaForte : cores.marca} />
            <Texto tamanho={13} style={{ textAlign: 'center' }}>{f.rotulo}</Texto>
          </Pressable>
        ))}
      </View>
      <View style={{ height: 12 }} />
      <Campo rotulo="Comentário" valor={comentario} aoMudar={setComentario} dica="Se quiser, conte mais." linhas={2} editavel={!enviada} testID="comentario" />
      {!enviada ? (
        <Botao
          texto="Enviar avaliação"
          desativado={nota === 0}
          style={{ marginTop: 12 }}
          testID="enviar-avaliacao"
          onPress={() => {
            loja.atualizar(Col.requests, r.id, { rating: { score: nota, comment: comentario.trim(), at: agora() } });
            mostrar('Avaliação enviada. Obrigado!');
          }}
        />
      ) : null}
    </Cartao>
  );
}

/** Andamento: Nova → Agendada → Técnico a caminho → Concluída, com data de cada passo. */
function Andamento({ status, historico, aguardando }: { status: string; historico: Registro[]; aguardando: boolean }) {
  const atual = passoAtual(status);
  return (
    <View>
      {aguardando ? (
        <View style={{ marginBottom: 8 }}>
          <FaixaStatus tipo="waiting" detalhe="Salva no celular. Será enviada quando a internet voltar." />
        </View>
      ) : null}
      {fluxoSolicitacao.map((s, i) => {
        const feito = i <= atual;
        const h = [...historico].reverse().find((x) => x.status === s);
        return (
          <View key={s} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 12 }} accessible>
            <Icone nome={feito ? 'check-circle' : 'radio-button-unchecked'} cor={feito ? cores.sucesso : cores.linhaForte} />
            <View style={{ flex: 1 }}>
              <Texto forte={i === atual} cor={feito ? cores.texto : cores.textoSuave}>{rotuloSituacao(s)}</Texto>
              {h ? <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave}>{`${fData(h.at)} às ${fHora(h.at)}`}</Texto> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function TelaSolicitacao({ id }: { id: string }) {
  const loja = useLoja();
  const { aparelho } = useApp();
  const { confirmar, mostrar } = useAvisos();
  const r = loja.porId(Col.requests, id);
  if (!r || r.deletedAt != null) {
    return (
      <Tela cabecalho={<Topo titulo="Solicitação" />}>
        <Vazio texto="Solicitação não encontrada." />
      </Tela>
    );
  }
  const status: string = r.status;
  const local = r.location;
  const zap = `Olá! Sou ${DemoProducer.name}, da ${DemoProducer.community}. Quero falar sobre o pedido ${r.protocol} (${r.subject}).`;
  return (
    <Tela cabecalho={<Topo titulo="Solicitação" />}>
      <Texto forte tamanho={tamanhos.textoTitulo}>{r.subject}</Texto>
      <Texto cor={cores.textoSuave}>{`Protocolo ${r.protocol}`}</Texto>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
        {seloSolicitacao(r)}
        <Texto cor={cores.textoSuave}>{`Pedida em ${fData(r.createdAt)} · ${rotuloUrgencia(r.priority)}`}</Texto>
      </View>
      {r.scheduledFor && !solicitacaoFechada(status) ? (
        <View style={{ marginTop: 12 }}>
          <FaixaStatus
            tipo="info"
            detalhe={`Visita marcada: ${fLonga(r.scheduledFor)} às ${r.scheduledTime ?? ''}\nTécnico: ${r.technicianName ?? 'a definir'}`}
          />
        </View>
      ) : null}
      <TituloSecao>Andamento</TituloSecao>
      <Cartao>
        {status === RequestStatus.canceled ? (
          <Texto>{`Esta solicitação foi cancelada em ${fData(r.updatedAt)}.`}</Texto>
        ) : (
          <Andamento status={status} historico={r.history ?? []} aguardando={r.syncStatus === 'pending'} />
        )}
      </Cartao>
      {r.technicianMessage ? (
        <>
          <TituloSecao>Mensagem do técnico</TituloSecao>
          <Cartao>
            <Texto>{r.technicianMessage}</Texto>
          </Cartao>
        </>
      ) : null}
      <TituloSecao>O que você enviou</TituloSecao>
      <Cartao>
        <Texto cor={r.description ? cores.texto : cores.textoSuave}>{r.description || 'Sem texto.'}</Texto>
        {r.audio ? (
          <Botao tipo="contorno" icone="play-arrow" texto="Ouvir áudio" style={{ marginTop: 8 }} onPress={() => void aparelho.tocar(r.audio)} />
        ) : null}
        <GradeFotos caminhos={r.photos ?? []} />
        {local ? (
          <Texto cor={cores.textoSuave} style={{ marginTop: 8 }}>
            {`Local: ${Number(local.latitude).toFixed(5)}, ${Number(local.longitude).toFixed(5)} (±${local.accuracy != null ? Math.round(local.accuracy) : '?'} m)`}
          </Texto>
        ) : null}
      </Cartao>
      {status === RequestStatus.done ? (
        <>
          <TituloSecao>Como foi o atendimento?</TituloSecao>
          <Avaliacao r={r} />
        </>
      ) : null}
      <Botao
        texto="Falar com a secretaria pelo WhatsApp"
        style={{ marginTop: 16 }}
        onPress={() => void aparelho.abrirLink(linkWhatsapp(Secretaria.whatsapp, zap))}
        testID="whatsapp"
      />
      {podeCancelar(status) ? (
        <Botao
          tipo="contorno"
          cor={cores.erro}
          texto="Cancelar solicitação"
          style={{ marginTop: 12, borderColor: cores.erro }}
          testID="cancelar-solicitacao"
          onPress={async () => {
            const ok = await confirmar({
              titulo: 'Cancelar solicitação?',
              texto: 'A secretaria vai saber que você não precisa mais desta visita.',
              sim: 'Cancelar solicitação',
              nao: 'Voltar',
              perigo: true,
            });
            if (!ok) return;
            cancelarSolicitacao(loja, r);
            mostrar('Solicitação cancelada.');
          }}
        />
      ) : null}
    </Tela>
  );
}
