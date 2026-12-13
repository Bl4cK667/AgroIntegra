// Telas de acesso do agricultor: telefone + código, digital/rosto, privacidade e primeiros passos.
import {
  Botao,
  Cartao,
  Campo,
  cores,
  FaixaStatus,
  Logo,
  mascaraTelefone,
  tamanhos,
  Texto,
  TituloMarca,
  useAvisos,
} from '@agrointegra/mobile-comum';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { nomeBiometria, TipoBiometria, textoBotaoBiometria } from '../aparelho';
import { agora } from '../dados/loja';
import { DemoProducer } from '../dados/demo';
import { useApp } from '../estado';
import { MensagemErro } from './partes';

export const PROPORCAO_LOGO_PRODUTOR = 560 / 591;
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const logoProdutor = require('../../assets/logo.png');

/** Código da demonstração (nenhum SMS é enviado). */
export const CODIGO_DEMO = '1234';
/** Aceita o código com espaços ou letras perdidas do teclado: só os dígitos contam. */
export const codigoValido = (t: string) => t.replace(/\D/g, '') === CODIGO_DEMO;

/** Faixa branca com o logo oficial em cima e o conteúdo embaixo. */
export function MolduraEntrada({ children, alturaLogo = 150 }: { children: ReactNode; alturaLogo?: number }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.fundo }}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: cores.superficie, borderBottomWidth: 1, borderBottomColor: cores.linha, paddingTop: 32, paddingBottom: 24, paddingHorizontal: 24 }}>
          <Logo altura={alturaLogo} fonte={logoProdutor} proporcao={PROPORCAO_LOGO_PRODUTOR} />
        </View>
        <View style={{ paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32, gap: 0 }}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

function TituloEntrada({ titulo, sub }: { titulo: string; sub: string }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Texto tamanho={tamanhos.textoTituloTela} accessibilityRole="header">{titulo}</Texto>
      <Texto cor={cores.textoSuave} style={{ marginTop: 4 }}>{sub}</Texto>
    </View>
  );
}

export function TelaAbertura() {
  return (
    <MolduraEntrada>
      <Texto cor={cores.textoSuave} style={{ textAlign: 'center' }}>Abrindo…</Texto>
    </MolduraEntrada>
  );
}

/** Entrada: telefone, código, confirmação do cadastro e a oferta da digital/rosto. */
export function TelaEntrar() {
  const { loja, sessao, aparelho } = useApp();
  const { mostrar } = useAvisos();
  const comBiometria = loja.config('biometric', false) && loja.config('phone', '') !== '' && !sessao.pularBiometria;
  const [passo, setPasso] = useState(comBiometria ? 0 : 1);
  const [telefone, setTelefone] = useState('');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoBiometria>('none');
  const vivo = useRef(true);
  useEffect(() => () => void (vivo.current = false), []);

  useEffect(() => {
    if (comBiometria) void aparelho.tipoBiometria().then((t) => vivo.current && setTipo(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const entrar = () => {
    sessao.setDesbloqueado(true);
    if (telefone) loja.setConfig('phone', telefone);
    loja.setConfig('logged', true);
    mostrar(`Bem-vindo, ${DemoProducer.nickname}!`);
  };

  const escolher = async () => {
    let t: TipoBiometria = 'none';
    try {
      t = await aparelho.tipoBiometria();
    } catch {
      t = 'none';
    }
    if (!vivo.current) return;
    if (t !== 'none' && !loja.config('biometric', false)) {
      setTipo(t);
      setPasso(4);
    } else entrar();
  };

  const ativar = async () => {
    setErro(null);
    const ok = await aparelho.confirmar('Ativar entrada rápida');
    if (!vivo.current) return;
    if (ok) {
      loja.setConfig('biometric', true);
      entrar();
    } else setErro('Não foi possível confirmar. Tente de novo ou toque em "Agora não".');
  };

  const entrarComBiometria = async () => {
    setErro(null);
    const ok = await aparelho.confirmar('Entrar no AgroIntegra');
    if (!vivo.current) return;
    if (ok) entrar();
    else setErro('Não foi possível confirmar. Toque no botão para tentar de novo ou entre pelo código.');
  };

  if (passo === 0) {
    return (
      <MolduraEntrada>
        <TituloEntrada titulo={`Olá, ${DemoProducer.nickname}!`} sub="Entre com a digital ou o rosto cadastrado no seu celular." />
        <Botao texto={textoBotaoBiometria(tipo)} onPress={() => void entrarComBiometria()} testID="entrar-biometria" />
        <MensagemErro texto={erro} />
        <Botao
          tipo="texto"
          texto="Entrar com código pelo telefone"
          style={{ marginTop: 8 }}
          onPress={() => {
            setErro(null);
            setPasso(1);
          }}
          testID="entrar-com-codigo"
        />
      </MolduraEntrada>
    );
  }
  if (passo === 1) {
    return (
      <MolduraEntrada>
        <TituloEntrada titulo="Entrar" sub="Use o número do seu celular. Vamos mandar um código." />
        <Campo
          rotulo="Telefone com DDD"
          valor={telefone}
          aoMudar={(v) => setTelefone(mascaraTelefone(v))}
          dica="(66) 99876-5432"
          teclado="phone-pad"
          testID="telefone"
        />
        <MensagemErro texto={erro} />
        <Botao
          texto="Receber código"
          style={{ marginTop: 20 }}
          testID="receber-codigo"
          onPress={() => {
            if (telefone.replace(/\D/g, '').length < 10) {
              setErro('Digite o telefone com DDD. Exemplo: (66) 99876-5432');
              return;
            }
            setErro(null);
            setPasso(2);
          }}
        />
        <Texto cor={cores.textoSuave} style={{ textAlign: 'center', marginTop: 16 }}>Demonstração: nenhum SMS é enviado.</Texto>
      </MolduraEntrada>
    );
  }
  if (passo === 2) {
    return (
      <MolduraEntrada>
        <TituloEntrada titulo="Digite o código" sub={`Enviado para ${telefone}.`} />
        <FaixaStatus tipo="info" detalhe={`Código de demonstração: ${CODIGO_DEMO}`} />
        <View style={{ height: 16 }} />
        <Campo rotulo="Código" valor={codigo} aoMudar={setCodigo} teclado="number-pad" max={8} testID="codigo" />
        <MensagemErro texto={erro} />
        <Botao
          texto="Confirmar"
          style={{ marginTop: 20 }}
          testID="confirmar-codigo"
          onPress={() => {
            if (!codigoValido(codigo)) {
              setErro(`Código errado. Na demonstração, o código é ${CODIGO_DEMO}.`);
              return;
            }
            setErro(null);
            setPasso(3);
          }}
        />
        <Botao
          tipo="texto"
          texto="Usar o código de demonstração"
          testID="usar-codigo-demo"
          onPress={() => {
            setErro(null);
            setPasso(3);
          }}
        />
        <Botao tipo="texto" texto="Trocar número" onPress={() => setPasso(1)} />
      </MolduraEntrada>
    );
  }
  if (passo === 3) {
    return (
      <MolduraEntrada>
        <TituloEntrada titulo="Quem está entrando?" sub="Encontramos este cadastro na secretaria." />
        <Cartao onPress={() => void escolher()} testID="entrar-como">
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Texto cor={cores.textoSuave}>Entrar como:</Texto>
              <Texto forte tamanho={tamanhos.textoDestaque}>{DemoProducer.name}</Texto>
              <Texto cor={cores.textoSuave}>({DemoProducer.community})</Texto>
            </View>
            <Texto forte cor={cores.marca}>Entrar</Texto>
          </View>
        </Cartao>
      </MolduraEntrada>
    );
  }
  return (
    <MolduraEntrada>
      <TituloEntrada
        titulo="Entrar mais rápido"
        sub={`Da próxima vez, entre com ${nomeBiometria(tipo)}, sem esperar código. O app não guarda sua digital nem foto do rosto: quem confere é o próprio celular.`}
      />
      <Botao
        texto={tipo === 'fingerprint' ? 'Usar a digital' : tipo === 'face' ? 'Usar o rosto' : 'Usar digital ou rosto'}
        onPress={() => void ativar()}
        testID="ativar-biometria"
      />
      <MensagemErro texto={erro} />
      <Botao tipo="texto" texto="Agora não" onPress={entrar} testID="agora-nao" />
    </MolduraEntrada>
  );
}

/** Com a entrada rápida ligada, o app abre trancado até o celular confirmar a digital ou o rosto. */
export function TelaDesbloquear() {
  const { loja, sessao, aparelho } = useApp();
  const [tipo, setTipo] = useState<TipoBiometria>('both');
  const [erro, setErro] = useState<string | null>(null);
  const [esperando, setEsperando] = useState(false);
  const vivo = useRef(true);
  const ocupado = useRef(false);

  const tentar = async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setErro(null);
    setEsperando(true);
    const ok = await aparelho.confirmar('Entrar no AgroIntegra');
    ocupado.current = false;
    if (!vivo.current) return;
    setEsperando(false);
    if (ok) sessao.setDesbloqueado(true);
    else setErro('Não foi possível confirmar. Toque no botão para tentar de novo ou entre pelo código.');
  };

  useEffect(() => {
    void (async () => {
      const t = await aparelho.tipoBiometria();
      if (!vivo.current) return;
      if (t === 'none') {
        // Biometria removida do celular: volta para o código.
        loja.setConfig('biometric', false);
        return;
      }
      setTipo(t);
      await tentar();
    })();
    return () => void (vivo.current = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <MolduraEntrada>
      <TituloEntrada titulo={`Olá, ${DemoProducer.nickname}!`} sub={`Para entrar, use ${nomeBiometria(tipo)} cadastrado no seu celular.`} />
      <Botao texto={textoBotaoBiometria(tipo)} desativado={esperando} onPress={() => void tentar()} testID="desbloquear" />
      <MensagemErro texto={erro} />
      <Botao
        tipo="texto"
        texto="Entrar com código pelo telefone"
        style={{ marginTop: 8 }}
        testID="entrar-com-codigo"
        onPress={() => {
          // Entrar pelo código: sai e volta para a tela do telefone.
          sessao.pularBiometria = true;
          loja.setConfig('logged', false);
          sessao.setDesbloqueado(true);
        }}
      />
    </MolduraEntrada>
  );
}

export const itensPrivacidade = [
  'Guardamos seu nome, telefone, suas propriedades, solicitações, fotos e anotações.',
  'Usamos só para a secretaria de agricultura atender você e para os programas da prefeitura.',
  'Não vendemos e não passamos seus dados para empresas.',
  'Tudo fica salvo primeiro no seu celular. Você pode ver, exportar ou apagar seus dados em Mais › Meus dados.',
  'Seguimos a Lei Geral de Proteção de Dados (LGPD).',
];

/** Como cuidamos dos dados (LGPD). Grava `consentAt`, o mesmo campo do cadastro do produtor na API. */
export function TelaPrivacidade() {
  const { loja } = useApp();
  return (
    <MolduraEntrada alturaLogo={96}>
      <Texto tamanho={tamanhos.textoTituloTela} accessibilityRole="header">Como cuidamos dos seus dados</Texto>
      <View style={{ height: 12 }} />
      {itensPrivacidade.map((i) => (
        <Texto key={i} style={{ marginBottom: 10 }}>{`•  ${i}`}</Texto>
      ))}
      <Botao texto="Aceitar" style={{ marginTop: 20 }} onPress={() => loja.setConfig('consentAt', agora())} testID="aceitar" />
    </MolduraEntrada>
  );
}

export const passosTutorial: [string, string][] = [
  ['Peça visita do técnico', 'Conte o problema, mande foto ou áudio. O técnico da prefeitura recebe e agenda.'],
  ['Veja sua propriedade', 'Mapa da propriedade, área em hectares e tudo o que o técnico recomendou.'],
  ['Anote e acompanhe', 'Anote gastos, vendas, animais e lavoura no caderno. Funciona mesmo sem internet.'],
];

/** Três passos rápidos na primeira vez (dá para pular). */
export function TelaTutorial() {
  const { loja } = useApp();
  const [i, setI] = useState(0);
  const terminar = () => loja.setConfig('tutorial', true);
  const [titulo, texto] = passosTutorial[i];
  const ultimo = i === passosTutorial.length - 1;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: cores.superficie }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: tamanhos.cabecalhoAltura, borderBottomWidth: 1, borderBottomColor: cores.linha, paddingLeft: 16 }}>
        <View style={{ flex: 1 }}>
          <TituloMarca titulo="Primeiros passos" />
        </View>
        <Botao tipo="texto" texto="Pular" onPress={terminar} testID="pular" />
      </View>
      <View style={{ flex: 1, padding: 24, backgroundColor: cores.fundo }}>
        <View style={{ flex: 1 }} />
        <Texto forte cor={cores.textoSuave}>{`Passo ${i + 1} de ${passosTutorial.length}`}</Texto>
        <Texto tamanho={26} style={{ marginTop: 8 }} accessibilityRole="header">{titulo}</Texto>
        <Texto tamanho={tamanhos.textoDestaque} style={{ marginTop: 12 }}>{texto}</Texto>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }} importantForAccessibility="no-hide-descendants">
          {passosTutorial.map((_, k) => (
            <View key={k} style={{ width: 32, height: 6, backgroundColor: k === i ? cores.marca : cores.linha }} />
          ))}
        </View>
        <Botao texto={ultimo ? 'Começar' : 'Próximo'} style={{ marginTop: 24 }} onPress={ultimo ? terminar : () => setI(i + 1)} testID="proximo" />
      </View>
    </SafeAreaView>
  );
}
