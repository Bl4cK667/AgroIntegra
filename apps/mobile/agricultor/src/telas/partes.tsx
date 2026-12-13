// Peças usadas por várias telas do agricultor (mesmo padrão do app do técnico).
import {
  Botao,
  BotaoIcone,
  Cabecalho,
  cores,
  FaixaStatus,
  fData,
  Icone,
  lerData,
  diaIso,
  MenuDeBaixo,
  NomeIcone,
  Selo,
  tamanhos,
  Texto,
  textosComuns,
  useAvisos,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Col, Registro } from '../dados/loja';
import { useApp, useLoja } from '../estado';

// ---------- menu e cabeçalho ----------

export type Aba = 'inicio' | 'solicitacoes' | 'propriedade' | 'mais';
export const ROTA_DA_ABA: Record<Aba, string> = { inicio: '/', solicitacoes: '/solicitacoes', propriedade: '/propriedade', mais: '/mais' };

export const avisosNaoLidos = (l: Registro[]) => l.filter((n) => n.readAt == null).length;

/** As quatro áreas do app, sempre no menu de baixo. "Mais" mostra quantos avisos não foram lidos. */
export function MenuPrincipal({ atual }: { atual: Aba }) {
  const { ir } = useNavegador();
  const naoLidos = avisosNaoLidos(useLoja().todos(Col.notifications));
  return (
    <MenuDeBaixo
      atual={atual}
      aoEscolher={(c) => ir(ROTA_DA_ABA[c as Aba])}
      itens={[
        { chave: 'inicio', rotulo: 'Início', icone: 'home' },
        { chave: 'solicitacoes', rotulo: 'Solicitações', icone: 'assignment' },
        { chave: 'propriedade', rotulo: 'Propriedade', icone: 'map' },
        { chave: 'mais', rotulo: 'Mais', icone: 'menu', selo: naoLidos || undefined },
      ]}
    />
  );
}

/** Cabeçalho com o símbolo oficial; a seta de voltar aparece quando há tela embaixo. */
export function Topo({ titulo, acoes }: { titulo: string; acoes?: ReactNode }) {
  const nav = useNavegador();
  return <Cabecalho titulo={titulo} marca voltar={nav.profundidade > 1 ? nav.voltar : undefined} acoes={acoes} />;
}

/** Botão do cabeçalho "Avisos (3)". */
export function BotaoAvisos() {
  const { abrir } = useNavegador();
  const n = avisosNaoLidos(useLoja().todos(Col.notifications));
  return <Botao tipo="texto" texto={n > 0 ? `Avisos (${n})` : 'Avisos'} onPress={() => abrir('/avisos')} testID="botao-avisos" />;
}

// ---------- textos ----------

/** Texto de apoio abaixo do cabeçalho (cinza, 16). */
export function Intro({ texto }: { texto: string }) {
  return <Texto cor={cores.textoSuave} style={{ marginBottom: tamanhos.espaco3 }}>{texto}</Texto>;
}

/** Rótulo acima de um grupo de campos. */
export function Rotulo({ texto }: { texto: string }) {
  return <Texto forte style={{ marginTop: tamanhos.espaco3, marginBottom: tamanhos.espaco2 }}>{texto}</Texto>;
}

/** Linha "rótulo .... valor" (resumos). */
export function ChaveValor({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={{ flexDirection: 'row', paddingVertical: 6, gap: 12 }}>
      <Texto cor={cores.textoSuave}>{rotulo}</Texto>
      <Texto forte style={{ flex: 1, textAlign: 'right' }}>{valor}</Texto>
    </View>
  );
}

export function MensagemErro({ texto }: { texto?: string | null }) {
  if (!texto) return null;
  return (
    <Texto forte cor={cores.erro} style={{ marginTop: 8 }} accessibilityLiveRegion="polite">
      {texto}
    </Texto>
  );
}

/** Selo de "Aguardando envio" quando o registro ainda não subiu. */
export function seloAguardando(r: Registro): ReactNode | null {
  return r.syncStatus === 'pending' ? <Selo texto={textosComuns.statusWaiting} cor={cores.atencao} /> : null;
}

// ---------- janela que sobe do rodapé ----------

/** Formulários curtos e confirmações (como o "bottom sheet" do app antigo). */
export function Janela({ visivel, titulo, aoFechar, children }: { visivel: boolean; titulo: string; aoFechar: () => void; children: ReactNode }) {
  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={aoFechar}>
      <KeyboardAvoidingView behavior="height" style={est.veu}>
        <Pressable style={{ flex: 1 }} onPress={aoFechar} accessibilityLabel={textosComuns.fechar} />
        <View style={est.folha} accessibilityViewIsModal>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Texto forte tamanho={tamanhos.textoTitulo} style={{ flex: 1 }} accessibilityRole="header">{titulo}</Texto>
            <BotaoIcone icone="close" rotulo={textosComuns.fechar} onPress={aoFechar} testID="fechar-janela" />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 8, paddingBottom: 24 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Campo de data que abre o calendário. */
export function CampoData({ valor, aoMudar }: { valor: string; aoMudar: (d: string) => void }) {
  const { escolherData } = useAvisos();
  return (
    <Botao
      tipo="contorno"
      icone="calendar-today"
      texto={`Data: ${fData(valor)}`}
      cor={cores.texto}
      testID="campo-data"
      onPress={async () => {
        const d = await escolherData({ inicial: lerData(valor), min: new Date(2020, 0, 1), max: new Date(2035, 11, 31) });
        if (d) aoMudar(diaIso(d));
      }}
    />
  );
}

// ---------- voz, fotos e áudio ----------

/** "Ouvir": lê o texto em voz alta (some se a voz estiver desligada nas Configurações). */
export function BotaoOuvir({ texto }: { texto: string }) {
  const { aparelho } = useApp();
  const ligado = useLoja().config('voice', true);
  if (!ligado) return null;
  return (
    <View style={{ alignSelf: 'flex-start' }}>
      <Botao tipo="texto" icone="volume-up" texto="Ouvir" onPress={() => void aparelho.falar(texto)} rotuloAcessivel="Ouvir em voz alta" />
    </View>
  );
}

/** Foto guardada no celular (ou espaço vazio, se não houver). */
export function Miniatura({ caminho, tamanho = 64, icone = 'image' }: { caminho?: string | null; tamanho?: number; icone?: NomeIcone }) {
  const [falhou, setFalhou] = useState(false);
  if (!caminho || falhou) {
    return (
      <View style={{ width: tamanho, height: tamanho, backgroundColor: cores.superficie2, alignItems: 'center', justifyContent: 'center', borderRadius: tamanhos.raio }}>
        <Icone nome={icone} cor={cores.textoSuave} tamanho={tamanho * 0.45} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: caminho }}
      onError={() => setFalhou(true)}
      style={{ width: tamanho, height: tamanho, borderRadius: tamanhos.raio }}
      accessibilityLabel="Foto"
    />
  );
}

/** Botões "Tirar foto" e "Da galeria". */
export function BotoesFoto({ aoEscolher, ativo = true, textoCamera = 'Tirar foto' }: { aoEscolher: (c: string) => void; ativo?: boolean; textoCamera?: string }) {
  const { aparelho } = useApp();
  const pegar = async (camera: boolean) => {
    const c = await aparelho.escolherFoto(camera);
    if (c) aoEscolher(c);
  };
  return (
    <View style={{ flexDirection: 'row', gap: tamanhos.espaco2 }}>
      <Botao tipo="contorno" texto={textoCamera} desativado={!ativo} onPress={() => void pegar(true)} style={{ flex: 1 }} testID="foto-camera" />
      <Botao tipo="contorno" texto="Da galeria" desativado={!ativo} onPress={() => void pegar(false)} style={{ flex: 1 }} testID="foto-galeria" />
    </View>
  );
}

/** Grade de fotos com "Tirar" em cada uma. */
export function GradeFotos({ caminhos, aoTirar }: { caminhos: string[]; aoTirar?: (c: string) => void }) {
  if (!caminhos.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tamanhos.espaco2, marginTop: tamanhos.espaco2 }}>
      {caminhos.map((c) => (
        <View key={c} style={{ alignItems: 'center' }}>
          <Miniatura caminho={c} tamanho={96} />
          {aoTirar ? <Botao tipo="texto" texto="Tirar" onPress={() => aoTirar(c)} rotuloAcessivel="Tirar foto" /> : null}
        </View>
      ))}
    </View>
  );
}

/** Gravar e ouvir o áudio da solicitação (até 1 minuto). */
export function CaixaAudio({ caminho, aoMudar }: { caminho: string | null; aoMudar: (c: string | null) => void }) {
  const { aparelho } = useApp();
  const { mostrar } = useAvisos();
  const [gravando, setGravando] = useState(false);
  const limite = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vivo = useRef(true);
  useEffect(() => () => {
    vivo.current = false;
    if (limite.current) clearTimeout(limite.current);
  }, []);

  const parar = async () => {
    if (limite.current) clearTimeout(limite.current);
    const c = await aparelho.pararGravacao();
    if (!vivo.current) return;
    setGravando(false);
    aoMudar(c);
  };
  const comecar = async () => {
    const ok = await aparelho.comecarGravacao();
    if (!vivo.current) return;
    if (!ok) {
      mostrar('Sem permissão do microfone. Libere nas configurações do celular.');
      return;
    }
    setGravando(true);
    limite.current = setTimeout(() => void parar(), 60000);
  };

  if (gravando) {
    return (
      <View style={{ gap: tamanhos.espaco2 }}>
        <FaixaStatus tipo="info" detalhe="Gravando… fale perto do celular." />
        <Botao texto="Parar gravação" onPress={() => void parar()} testID="parar-gravacao" />
      </View>
    );
  }
  if (caminho) {
    return (
      <View style={{ flexDirection: 'row', gap: tamanhos.espaco2, alignItems: 'center' }}>
        <Botao tipo="contorno" icone="play-arrow" texto="Ouvir áudio" onPress={() => void aparelho.tocar(caminho)} style={{ flex: 1 }} />
        <Botao tipo="texto" texto="Apagar" onPress={() => aoMudar(null)} rotuloAcessivel="Apagar áudio" />
      </View>
    );
  }
  return <Botao tipo="contorno" icone="mic-none" texto="Gravar áudio" onPress={() => void comecar()} testID="gravar-audio" />;
}

/** Cartão com borda colorida à esquerda (agenda e avisos). */
export function CartaoFaixa({ cor, children, largura = 4 }: { cor: string; children: ReactNode; largura?: number }) {
  return (
    <View
      style={{
        backgroundColor: cores.superficie,
        borderWidth: 1,
        borderColor: cores.linha,
        borderLeftWidth: largura,
        borderLeftColor: cor,
        borderRadius: tamanhos.raio,
      }}
    >
      {children}
    </View>
  );
}

const est = StyleSheet.create({
  veu: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  folha: {
    backgroundColor: cores.superficie,
    borderTopLeftRadius: tamanhos.raio,
    borderTopRightRadius: tamanhos.raio,
    paddingHorizontal: 16,
    paddingTop: 12,
    maxHeight: '90%',
  },
});
