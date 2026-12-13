// Componentes de tela comuns aos dois apps: o mesmo visual do painel web.
// Cartões brancos com borda fina, cantos de 4 px, selos de cor sólida, toques de 48 dp ou mais.
import { MaterialIcons } from '@expo/vector-icons';
import React, { createContext, ReactNode, useContext, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardTypeOptions,
  Modal,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TextProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';

import { iniciais } from './formato';
import { cores, fontes, logoMarca, PROPORCAO_LOGO, simboloMarca, tamanhos } from './tema';
import { textosComuns } from './textos';

export type NomeIcone = React.ComponentProps<typeof MaterialIcons>['name'];

// ---------- texto ----------

export interface TextoProps extends TextProps {
  forte?: boolean;
  tamanho?: number;
  cor?: string;
}

/** Aumento da letra escolhido pela pessoa (1 = normal). Vale para todo `Texto`. */
export const EscalaLetra = createContext(1);

/** Texto na letra IBM Plex Sans. `forte` = seminegrito. */
export function Texto({ forte, tamanho = tamanhos.textoCorpo, cor = cores.texto, style, ...resto }: TextoProps) {
  const escala = useContext(EscalaLetra);
  return (
    <Text
      {...resto}
      style={[{ fontFamily: forte ? fontes.forte : fontes.normal, fontSize: tamanho * escala, color: cor }, style]}
    />
  );
}

export function Icone({ nome, tamanho = 24, cor = cores.texto }: { nome: NomeIcone; tamanho?: number; cor?: string }) {
  return <MaterialIcons name={nome} size={tamanho} color={cor} />;
}

// ---------- blocos ----------

/** Cartão branco com borda fina e cantos de 4 px. */
export function Cartao({
  children,
  onPress,
  style,
  testID,
  rotuloAcessivel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Lido pelo leitor de tela no lugar do conteúdo (ex.: "Abertas: 2"). */
  rotuloAcessivel?: string;
}) {
  if (!onPress) return <View style={[est.cartao, style]} testID={testID}>{children}</View>;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityLabel={rotuloAcessivel}
      accessibilityRole="button"
      style={({ pressed }) => [est.cartao, pressed && est.apertado, style]}
    >
      {children}
    </Pressable>
  );
}

export function TituloSecao({ children }: { children: ReactNode }) {
  return (
    <Texto forte tamanho={15} cor={cores.marca} style={{ marginTop: 16, marginBottom: 8 }} accessibilityRole="header">
      {children}
    </Texto>
  );
}

export function Vazio({ texto }: { texto: string }) {
  return (
    <Texto cor={cores.textoSuave} style={{ paddingVertical: 16 }}>
      {texto}
    </Texto>
  );
}

/** "Rótulo: valor". Some quando o valor está vazio. */
export function LinhaInfo({ rotulo, valor }: { rotulo: string; valor?: string | null }) {
  if (valor == null || String(valor).trim() === '') return null;
  return (
    <Text style={{ marginBottom: 6 }}>
      <Texto tamanho={15} cor={cores.textoSuave}>{rotulo}: </Texto>
      <Texto tamanho={15}>{valor}</Texto>
    </Text>
  );
}

/** Selo de situação: fundo sólido na cor do significado e texto branco. */
export function Selo({ texto, cor = cores.textoSuave }: { texto: string; cor?: string }) {
  return (
    <View style={[est.selo, { backgroundColor: cor }]}>
      <Texto forte tamanho={tamanhos.textoPequeno} cor="#FFFFFF" numberOfLines={1}>
        {texto}
      </Texto>
    </View>
  );
}

export function Divisor() {
  return <View style={est.divisor} />;
}

export function Carregando({ texto }: { texto?: string }) {
  return (
    <View style={est.centro}>
      <ActivityIndicator color={cores.marca} size="large" />
      {texto ? <Texto cor={cores.textoSuave} style={{ marginTop: 12 }}>{texto}</Texto> : null}
    </View>
  );
}

// ---------- botões ----------

export type TipoBotao = 'principal' | 'contorno' | 'texto' | 'perigo';

export function Botao({
  texto,
  onPress,
  tipo = 'principal',
  icone,
  desativado,
  carregando,
  cor,
  style,
  testID,
  rotuloAcessivel,
}: {
  texto: string;
  onPress?: () => void;
  tipo?: TipoBotao;
  icone?: NomeIcone;
  desativado?: boolean;
  carregando?: boolean;
  cor?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  rotuloAcessivel?: string;
}) {
  const parado = desativado || carregando || !onPress;
  const principal = tipo === 'principal' || tipo === 'perigo';
  const fundo = principal ? (parado ? cores.linha : tipo === 'perigo' ? cores.erro : cores.marca) : tipo === 'contorno' ? cores.superficie : 'transparent';
  const corTexto = principal
    ? parado ? cores.textoSuave : '#FFFFFF'
    : parado ? cores.linhaForte : cor ?? cores.marca;
  return (
    <Pressable
      testID={testID}
      onPress={parado ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={rotuloAcessivel ?? texto}
      accessibilityState={{ disabled: !!parado, busy: !!carregando }}
      style={({ pressed }) => [
        est.botao,
        {
          backgroundColor: fundo,
          minHeight: principal ? tamanhos.toqueBotao : tamanhos.toqueMinimo,
          borderWidth: tipo === 'contorno' ? 1 : 0,
          borderColor: cores.linhaForte,
          paddingHorizontal: tipo === 'texto' ? 8 : 14,
        },
        pressed && !parado && est.apertado,
        style,
      ]}
    >
      {carregando ? (
        <ActivityIndicator color={principal ? '#FFFFFF' : cores.marca} />
      ) : (
        <>
          {icone ? <Icone nome={icone} tamanho={22} cor={corTexto} /> : null}
          <Texto forte cor={corTexto} numberOfLines={2} style={{ textAlign: 'center', flexShrink: 1 }}>
            {texto}
          </Texto>
        </>
      )}
    </Pressable>
  );
}

/** Botão redondo de ícone (ex.: limpar busca, remover foto). */
export function BotaoIcone({
  icone,
  rotulo,
  onPress,
  cor = cores.textoSuave,
  testID,
}: {
  icone: NomeIcone;
  rotulo: string;
  onPress: () => void;
  cor?: string;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      hitSlop={8}
      style={({ pressed }) => [est.botaoIcone, pressed && est.apertado]}
    >
      <Icone nome={icone} cor={cor} />
    </Pressable>
  );
}

/** Botão flutuante com texto (ação principal das listas). */
export function BotaoFlutuante({ texto, icone, onPress, testID }: { texto: string; icone: NomeIcone; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={texto}
      style={({ pressed }) => [est.flutuante, pressed && { backgroundColor: cores.marcaEscura }]}
    >
      <Icone nome={icone} cor="#FFFFFF" />
      <Texto forte cor="#FFFFFF">{texto}</Texto>
    </Pressable>
  );
}

// ---------- campos ----------

export function Campo({
  rotulo,
  valor,
  aoMudar,
  dica,
  erro,
  teclado,
  max,
  linhas = 1,
  editavel = true,
  senha,
  aoEnviar,
  autoFoco,
  testID,
  icone,
  direita,
  semRotulo,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  dica?: string;
  erro?: string | null;
  teclado?: KeyboardTypeOptions;
  max?: number;
  linhas?: number;
  editavel?: boolean;
  senha?: boolean;
  aoEnviar?: () => void;
  autoFoco?: boolean;
  testID?: string;
  icone?: NomeIcone;
  direita?: ReactNode;
  semRotulo?: boolean;
}) {
  const [foco, setFoco] = useState(false);
  const borda = erro ? cores.erro : foco ? cores.marca : editavel ? cores.linhaForte : cores.linha;
  return (
    <View style={{ marginBottom: 4 }}>
      {semRotulo ? null : (
        <Texto tamanho={15} cor={erro ? cores.erro : foco ? cores.marca : cores.textoSuave} style={{ marginBottom: 4 }}>
          {rotulo}
        </Texto>
      )}
      <View
        style={[
          est.campo,
          { borderColor: borda, borderWidth: foco || erro ? 2 : 1, backgroundColor: editavel ? cores.superficie : cores.superficie2 },
          linhas > 1 && { alignItems: 'flex-start' },
        ]}
      >
        {icone ? <View style={{ paddingLeft: 10 }}><Icone nome={icone} cor={cores.textoSuave} /></View> : null}
        <TextInput
          testID={testID}
          accessibilityLabel={rotulo}
          value={valor}
          onChangeText={aoMudar}
          placeholder={dica}
          placeholderTextColor={cores.linhaForte}
          keyboardType={teclado}
          maxLength={max}
          multiline={linhas > 1}
          numberOfLines={linhas}
          editable={editavel}
          secureTextEntry={senha}
          autoCapitalize={senha || teclado === 'email-address' ? 'none' : 'sentences'}
          autoCorrect={!senha && teclado !== 'email-address'}
          autoFocus={autoFoco}
          onSubmitEditing={aoEnviar}
          onFocus={() => setFoco(true)}
          onBlur={() => setFoco(false)}
          style={[
            est.entrada,
            linhas > 1 && { minHeight: 24 * linhas, textAlignVertical: 'top', paddingTop: 12 },
            { color: editavel ? cores.texto : cores.textoSuave },
          ]}
        />
        {direita}
      </View>
      {erro ? (
        <Texto tamanho={14} cor={cores.erro} style={{ marginTop: 4 }} accessibilityLiveRegion="polite">
          {erro}
        </Texto>
      ) : null}
    </View>
  );
}

/** Caixa de marcar com o texto ao lado (o texto inteiro é tocável). */
export function Caixa({ marcado, aoMudar, texto, testID }: { marcado: boolean; aoMudar: (v: boolean) => void; texto: string; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={() => aoMudar(!marcado)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: marcado }}
      accessibilityLabel={texto}
      style={est.linhaMarcar}
    >
      <View style={[est.caixa, marcado && { backgroundColor: cores.marca, borderColor: cores.marca }]}>
        {marcado ? <Icone nome="check" tamanho={18} cor="#FFFFFF" /> : null}
      </View>
      <Texto style={{ flex: 1 }}>{texto}</Texto>
    </Pressable>
  );
}

/** Interruptor com título e explicação. */
export function Chave({
  ligado,
  aoMudar,
  titulo,
  subtitulo,
  esquerda,
  testID,
}: {
  ligado: boolean;
  aoMudar: (v: boolean) => void;
  titulo: string;
  subtitulo?: string;
  esquerda?: ReactNode;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={() => aoMudar(!ligado)}
      accessibilityRole="switch"
      accessibilityState={{ checked: ligado }}
      accessibilityLabel={titulo}
      style={est.linhaMarcar}
    >
      {esquerda}
      <View style={{ flex: 1 }}>
        <Texto>{titulo}</Texto>
        {subtitulo ? <Texto tamanho={14} cor={cores.textoSuave}>{subtitulo}</Texto> : null}
      </View>
      <Switch
        testID={testID}
        value={ligado}
        onValueChange={aoMudar}
        trackColor={{ true: cores.marca, false: cores.linhaForte }}
        thumbColor="#FFFFFF"
      />
    </Pressable>
  );
}

export interface Opcao<T extends string | null> {
  valor: T;
  rotulo: string;
}

/** Botões de escolha única (os "chips" do painel). */
export function Escolhas<T extends string | null>({
  opcoes,
  valor,
  aoEscolher,
  desativado,
  rolar,
}: {
  opcoes: Opcao<T>[];
  valor: T;
  aoEscolher: (v: T) => void;
  desativado?: boolean;
  rolar?: boolean;
}) {
  const itens = opcoes.map((o) => {
    const ativo = o.valor === valor;
    return (
      <Pressable
        key={String(o.valor)}
        onPress={desativado ? undefined : () => aoEscolher(o.valor)}
        accessibilityRole="radio"
        accessibilityState={{ selected: ativo, disabled: !!desativado }}
        accessibilityLabel={o.rotulo}
        style={[
          est.escolha,
          ativo && { backgroundColor: cores.marca, borderColor: cores.marca },
          desativado && !ativo && { borderColor: cores.linha },
        ]}
      >
        <Texto tamanho={15} cor={ativo ? '#FFFFFF' : desativado ? cores.linhaForte : cores.texto}>
          {o.rotulo}
        </Texto>
      </Pressable>
    );
  });
  if (rolar) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
        {itens}
      </ScrollView>
    );
  }
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{itens}</View>;
}

/** Lista de escolha (como um campo): abre uma janela com as opções. */
export function Seletor<T extends string | null>({
  rotulo,
  valor,
  opcoes,
  aoEscolher,
  testID,
}: {
  rotulo: string;
  valor: T;
  opcoes: Opcao<T>[];
  aoEscolher: (v: T) => void;
  testID?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const atual = opcoes.find((o) => o.valor === valor);
  return (
    <View style={{ marginBottom: 4 }}>
      <Texto tamanho={15} cor={cores.textoSuave} style={{ marginBottom: 4 }}>{rotulo}</Texto>
      <Pressable
        testID={testID}
        onPress={() => setAberto(true)}
        accessibilityRole="button"
        accessibilityLabel={`${rotulo}: ${atual?.rotulo ?? ''}`}
        style={[est.campo, { borderColor: cores.linhaForte, borderWidth: 1, paddingHorizontal: 12 }]}
      >
        <Texto style={{ flex: 1 }} cor={atual ? cores.texto : cores.linhaForte}>{atual?.rotulo ?? ''}</Texto>
        <Icone nome="arrow-drop-down" cor={cores.textoSuave} />
      </Pressable>
      <Modal visible={aberto} transparent animationType="fade" onRequestClose={() => setAberto(false)}>
        <Pressable style={est.veu} onPress={() => setAberto(false)} accessibilityLabel={textosComuns.fechar}>
          <View style={est.janela} onStartShouldSetResponder={() => true}>
            <Texto forte tamanho={tamanhos.textoTitulo} style={{ marginBottom: 8 }}>{rotulo}</Texto>
            <ScrollView style={{ maxHeight: 420 }}>
              {opcoes.map((o) => (
                <Pressable
                  key={String(o.valor)}
                  onPress={() => {
                    setAberto(false);
                    aoEscolher(o.valor);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: o.valor === valor }}
                  style={({ pressed }) => [est.opcao, pressed && est.apertado]}
                >
                  <Icone nome={o.valor === valor ? 'radio-button-checked' : 'radio-button-unchecked'} cor={cores.marca} />
                  <Texto style={{ flex: 1 }}>{o.rotulo}</Texto>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

// ---------- marca ----------

/** Logo oficial completo (login e telas de acesso). Só redimensionado. */
export function Logo({ altura = 140, fonte = logoMarca, proporcao = PROPORCAO_LOGO }: { altura?: number; fonte?: number; proporcao?: number }) {
  return (
    <Image
      source={fonte}
      style={{ height: altura, width: altura * proporcao, alignSelf: 'center' }}
      resizeMode="contain"
      accessibilityLabel={textosComuns.appName}
    />
  );
}

/** Título do cabeçalho das telas principais: símbolo oficial + nome da tela. */
export function TituloMarca({ titulo }: { titulo: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: tamanhos.espaco3, flexShrink: 1 }}>
      <Image
        source={simboloMarca}
        style={{ width: tamanhos.cabecalhoLogo, height: tamanhos.cabecalhoLogo }}
        resizeMode="contain"
        accessibilityLabel={textosComuns.appName}
      />
      <Texto forte tamanho={tamanhos.textoTitulo} numberOfLines={1} accessibilityRole="header" style={{ flexShrink: 1 }}>
        {titulo}
      </Texto>
    </View>
  );
}

/** Cabeçalho claro com linha embaixo. Com `voltar`, mostra a seta. */
export function Cabecalho({
  titulo,
  marca,
  voltar,
  acoes,
}: {
  titulo: string;
  marca?: boolean;
  voltar?: () => void;
  acoes?: ReactNode;
}) {
  return (
    <View style={est.cabecalho}>
      {voltar ? <BotaoIcone icone="arrow-back" rotulo={textosComuns.voltar} onPress={voltar} cor={cores.texto} testID="voltar" /> : null}
      <View style={{ flex: 1, paddingLeft: voltar ? 4 : 16 }}>
        {marca ? (
          <TituloMarca titulo={titulo} />
        ) : (
          <Texto forte tamanho={tamanhos.textoTitulo} numberOfLines={1} accessibilityRole="header">
            {titulo}
          </Texto>
        )}
      </View>
      {acoes ? <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 4 }}>{acoes}</View> : null}
    </View>
  );
}

// ---------- situação ----------

export type TipoStatus = 'offline' | 'waiting' | 'sent' | 'error' | 'gpsLow' | 'info';

export function rotuloStatus(t: TipoStatus): string {
  switch (t) {
    case 'offline': return textosComuns.statusOffline;
    case 'waiting': return textosComuns.statusWaiting;
    case 'sent': return textosComuns.statusSent;
    case 'error': return textosComuns.statusError;
    case 'gpsLow': return textosComuns.statusGpsLow;
    default: return textosComuns.statusInfo;
  }
}

export function corStatus(t: TipoStatus): string {
  switch (t) {
    case 'offline': return cores.textoSuave;
    case 'waiting':
    case 'gpsLow': return cores.atencao;
    case 'sent': return cores.sucesso;
    case 'error': return cores.erro;
    default: return cores.info;
  }
}

/** Faixa de situação: borda à esquerda na cor do estado, nome em negrito e explicação. */
export function FaixaStatus({ tipo, detalhe, acao }: { tipo: TipoStatus; detalhe?: string | null; acao?: ReactNode }) {
  const c = corStatus(tipo);
  return (
    <View style={[est.faixa, { borderLeftColor: c }]} accessibilityLiveRegion="polite">
      <View style={{ flex: 1 }}>
        <Texto forte cor={c}>{rotuloStatus(tipo)}</Texto>
        {detalhe ? <Texto tamanho={15} style={{ marginTop: 2 }}>{detalhe}</Texto> : null}
      </View>
      {acao}
    </View>
  );
}

/** Precisão do GPS. Acima do limite, mostra "Precisão do GPS baixa". */
export function NotaGps({ precisao }: { precisao?: number | null }) {
  if (precisao == null || precisao <= 0) return null;
  const metros = String(Math.round(precisao));
  if (gpsBaixo(precisao)) {
    return (
      <View style={{ marginTop: tamanhos.espaco2 }}>
        <FaixaStatus tipo="gpsLow" detalhe={textosComuns.gpsLowDetail(metros)} />
      </View>
    );
  }
  return (
    <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: tamanhos.espaco1 }}>
      {textosComuns.gpsAccuracy(metros)}
    </Texto>
  );
}

export const gpsBaixo = (m?: number | null): boolean => m != null && m > tamanhos.gpsPrecisaoBaixaMetros;

// ---------- listas ----------

/** Painel de lista: fundo branco, borda fina e linhas separadas por traço. */
export function PainelLista({ children }: { children: ReactNode }) {
  const filhos = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={est.painel}>
      {filhos.map((f, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <Divisor /> : null}
          {f}
        </React.Fragment>
      ))}
    </View>
  );
}

/** Linha de lista: título, linha de apoio e selo opcional à direita. */
export function LinhaLista({
  titulo,
  subtitulo,
  direita,
  onPress,
  testID,
}: {
  titulo: string;
  subtitulo?: string | null;
  direita?: ReactNode;
  onPress?: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [est.linhaLista, pressed && est.apertado]}
    >
      <View style={{ flex: 1 }}>
        <Texto forte tamanho={tamanhos.textoDestaque}>{titulo}</Texto>
        {subtitulo ? <Texto tamanho={15} cor={cores.textoSuave} style={{ marginTop: 2 }}>{subtitulo}</Texto> : null}
      </View>
      {direita}
    </Pressable>
  );
}

/** Linha de lista em tela cheia (sem cartão). */
export function LinhaCheia({ children, onPress, testID }: { children: ReactNode; onPress?: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [est.linhaCheia, pressed && est.apertado]}
    >
      {children}
    </Pressable>
  );
}

/** Avatar redondo com as iniciais. */
export function Avatar({ nome, tamanho = 44 }: { nome: string; tamanho?: number }) {
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        backgroundColor: 'rgba(31, 90, 61, 0.10)',
        borderWidth: 1,
        borderColor: 'rgba(31, 90, 61, 0.25)',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Texto forte tamanho={tamanho * 0.36} cor={cores.marca}>{iniciais(nome)}</Texto>
    </View>
  );
}

// ---------- menu de baixo ----------

export interface ItemMenu {
  chave: string;
  rotulo: string;
  icone: NomeIcone;
  selo?: number;
}

/** Menu de baixo: ícone com o nome embaixo; o item ativo fica na cor da marca. */
export function MenuDeBaixo({ itens, atual, aoEscolher }: { itens: ItemMenu[]; atual: string; aoEscolher: (chave: string) => void }) {
  return (
    <View style={est.menu} accessibilityRole="tablist">
      {itens.map((i) => {
        const ativo = i.chave === atual;
        const cor = ativo ? cores.marca : cores.textoSuave;
        return (
          <Pressable
            key={i.chave}
            testID={`menu-${i.chave}`}
            onPress={() => !ativo && aoEscolher(i.chave)}
            accessibilityRole="tab"
            accessibilityState={{ selected: ativo }}
            accessibilityLabel={i.selo ? `${i.rotulo}: ${i.selo}` : i.rotulo}
            style={est.itemMenu}
          >
            <View style={[est.indicador, ativo && { backgroundColor: cores.marcaClara }]}>
              <Icone nome={i.icone} cor={cor} />
              {i.selo ? (
                <View style={est.contador}>
                  <Texto forte tamanho={11} cor="#FFFFFF">{i.selo > 99 ? '99+' : String(i.selo)}</Texto>
                </View>
              ) : null}
            </View>
            <Texto forte={ativo} tamanho={13} cor={cor} numberOfLines={1}>{i.rotulo}</Texto>
          </Pressable>
        );
      })}
    </View>
  );
}

export const estilos = StyleSheet.create({
  conteudo: { padding: 16, paddingBottom: 32 },
  linha: { flexDirection: 'row', alignItems: 'center' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});

const est = StyleSheet.create({
  cartao: {
    backgroundColor: cores.superficie,
    borderWidth: 1,
    borderColor: cores.linha,
    borderRadius: tamanhos.raio,
    padding: 14,
  },
  apertado: { opacity: 0.75 },
  selo: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: tamanhos.raioPequeno, alignSelf: 'flex-start' },
  divisor: { height: 1, backgroundColor: cores.linha },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  botao: {
    borderRadius: tamanhos.raio,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  botaoIcone: { width: tamanhos.toqueMinimo, height: tamanhos.toqueMinimo, alignItems: 'center', justifyContent: 'center' },
  flutuante: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    minHeight: 56,
    paddingHorizontal: 18,
    borderRadius: tamanhos.raio,
    backgroundColor: cores.marca,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  campo: {
    minHeight: tamanhos.toqueCampo,
    borderRadius: tamanhos.raio,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: cores.superficie,
  },
  entrada: {
    flex: 1,
    fontFamily: fontes.normal,
    fontSize: tamanhos.textoCorpo,
    paddingHorizontal: tamanhos.espaco3,
    paddingVertical: 12,
  },
  linhaMarcar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 },
  caixa: {
    width: 24,
    height: 24,
    borderRadius: tamanhos.raioPequeno,
    borderWidth: 1.5,
    borderColor: cores.linhaForte,
    alignItems: 'center',
    justifyContent: 'center',
  },
  escolha: {
    minHeight: 40,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: tamanhos.raio,
    borderWidth: 1,
    borderColor: cores.linhaForte,
    backgroundColor: cores.superficie,
  },
  veu: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  janela: {
    backgroundColor: cores.superficie,
    borderRadius: tamanhos.raio,
    borderWidth: 1,
    borderColor: cores.linha,
    padding: 20,
  },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  cabecalho: {
    height: tamanhos.cabecalhoAltura,
    backgroundColor: cores.superficie,
    borderBottomWidth: 1,
    borderBottomColor: cores.linha,
    flexDirection: 'row',
    alignItems: 'center',
  },
  faixa: {
    backgroundColor: cores.superficie,
    borderWidth: 1,
    borderColor: cores.linha,
    borderLeftWidth: 4,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  painel: {
    backgroundColor: cores.superficie,
    borderWidth: 1,
    borderColor: cores.linha,
    borderRadius: tamanhos.raio,
    overflow: 'hidden',
  },
  linhaLista: {
    minHeight: 56,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: cores.superficie,
  },
  linhaCheia: {
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: cores.superficie,
    justifyContent: 'center',
  },
  menu: {
    flexDirection: 'row',
    backgroundColor: cores.superficie,
    borderTopWidth: 1,
    borderTopColor: cores.linha,
    height: 68,
  },
  itemMenu: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  indicador: { width: 56, height: 30, borderRadius: tamanhos.raio, alignItems: 'center', justifyContent: 'center' },
  contador: {
    position: 'absolute',
    top: -2,
    right: 6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: cores.atencao,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const estiloTexto = (forte?: boolean, tamanho = tamanhos.textoCorpo, cor: string = cores.texto): TextStyle => ({
  fontFamily: forte ? fontes.forte : fontes.normal,
  fontSize: tamanho,
  color: cor,
});
