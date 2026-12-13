// Telas de acesso: abertura, login, organização, criar PIN e desbloquear.
import {
  Botao,
  Cabecalho,
  Campo,
  Carregando,
  Chave,
  cores,
  Logo,
  Tela,
  Texto,
} from '@agrointegra/mobile-comum';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Demo } from '../dados/demo';
import { useApp, useEntrada } from '../estado';
import type { TipoBiometria } from '../plataforma';
import { T } from '../textos';
import { BotaoBiometria, IconeBiometria, textoBiometria } from './partes';

/** Mesma abertura do Android: fundo branco e logo oficial, sem animação decorativa. */
export function TelaAbertura() {
  return (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
      <Logo altura={150} />
      <View style={{ height: 32 }} />
      <ActivityIndicator color={cores.marca} />
    </View>
  );
}

export function TelaLogin() {
  const { entrada, cofreSessao, plataforma, cfg } = useApp();
  const estado = useEntrada();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erros, setErros] = useState<{ email?: string; senha?: string }>({});
  const [biometria, setBiometria] = useState<TipoBiometria>('none');

  // Se o técnico ativou a biometria neste celular, mostra o botão e já pede a digital/rosto.
  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!(await cofreSessao.temLoginBiometria())) return;
      const tipo = await plataforma.biometria.tipo();
      if (!vivo || tipo === 'none') return;
      setBiometria(tipo);
      await entrada.entrarComBiometria(true);
    })();
    return () => {
      vivo = false;
    };
  }, [cofreSessao, plataforma, entrada]);

  const enviar = (e = email, s = senha) => {
    const novos = {
      email: e.trim() ? undefined : T.loginEmailRequired,
      senha: s ? undefined : T.loginPasswordRequired,
    };
    setErros(novos);
    if (novos.email || novos.senha) return;
    void entrada.entrar(e, s);
  };

  return (
    <Tela fundo={cores.superficie} conteudo={{ paddingHorizontal: 24, paddingVertical: 32, flexGrow: 1, justifyContent: 'center' }}>
      <View style={{ maxWidth: 420, width: '100%', alignSelf: 'center', padding: 8 }}>
        {/* Logo oficial em destaque, como no login do painel web. */}
        <Logo altura={150} />
        <Texto tamanho={22} style={{ marginTop: 28, marginBottom: 16 }} accessibilityRole="header">
          {T.loginTitle}
        </Texto>
        <Campo rotulo={T.loginEmail} valor={email} aoMudar={setEmail} teclado="email-address" erro={erros.email} testID="email" />
        <View style={{ height: 12 }} />
        <Campo rotulo={T.loginPassword} valor={senha} aoMudar={setSenha} senha erro={erros.senha} aoEnviar={() => enviar()} testID="senha" />
        {estado.erro ? <Texto cor={cores.erro} style={{ marginTop: 12 }}>{estado.erro}</Texto> : null}
        {cfg.demo ? <Texto cor={cores.textoSuave} style={{ marginTop: 12 }}>{T.demoNotice}</Texto> : null}
        <View style={{ height: 20 }} />
        <Botao texto={T.loginButton} onPress={() => enviar()} carregando={estado.ocupado} testID="entrar" />
        {cfg.demo ? (
          <Botao
            tipo="contorno"
            texto={T.demoButton}
            style={{ marginTop: 12 }}
            desativado={estado.ocupado}
            onPress={() => {
              setEmail(Demo.email);
              setSenha(Demo.senha);
              enviar(Demo.email, Demo.senha);
            }}
            testID="entrar-demo"
          />
        ) : null}
        {biometria !== 'none' ? (
          <>
            <Texto cor={cores.textoSuave} style={{ textAlign: 'center', marginVertical: 12 }}>{T.biometricOr}</Texto>
            <BotaoBiometria tipo={biometria} desativado={estado.ocupado} onPress={() => void entrada.entrarComBiometria()} />
          </>
        ) : null}
      </View>
    </Tela>
  );
}

export function TelaOrganizacao() {
  const { entrada } = useApp();
  const estado = useEntrada();
  const orgs = estado.sessao?.organizations ?? [];
  return (
    <Tela
      cabecalho={
        <Cabecalho titulo={T.organizationTitle} acoes={<Botao tipo="texto" texto={T.logout} onPress={() => void entrada.sair()} />} />
      }
    >
      <Logo altura={96} />
      <Texto cor={cores.textoSuave} style={{ marginTop: 24, marginBottom: 16 }}>{T.organizationHint}</Texto>
      {orgs.map((o) => (
        <Botao
          key={o.id}
          tipo="contorno"
          texto={o.name}
          cor={cores.texto}
          style={{ marginBottom: 12, minHeight: 56, justifyContent: 'flex-start' }}
          onPress={() => void entrada.escolherOrganizacao(o.id)}
        />
      ))}
    </Tela>
  );
}

export function TelaCriarPin() {
  const { entrada, plataforma } = useApp();
  const [pin, setPin] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [biometria, setBiometria] = useState<TipoBiometria>('none');
  const [usarBiometria, setUsarBiometria] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    void plataforma.biometria.tipo().then(setBiometria);
  }, [plataforma]);

  const salvar = async () => {
    setSalvando(true);
    const e = await entrada.criarPin(pin, confirmacao, biometria === 'none' ? null : usarBiometria);
    setErro(e);
    setSalvando(false);
  };

  return (
    <Tela cabecalho={<Cabecalho titulo={T.createPinTitle} />}>
      <Logo altura={96} />
      <Texto cor={cores.textoSuave} style={{ marginTop: 24, marginBottom: 16 }}>{T.createPinHint}</Texto>
      <Campo rotulo={T.pinLabel} valor={pin} aoMudar={setPin} teclado="number-pad" senha max={6} testID="pin" />
      <View style={{ height: 12 }} />
      <Campo rotulo={T.pinConfirmLabel} valor={confirmacao} aoMudar={setConfirmacao} teclado="number-pad" senha max={6} testID="pin-confirmar" />
      {biometria !== 'none' ? (
        <View style={{ marginTop: 12 }}>
          <Chave
            ligado={usarBiometria}
            aoMudar={setUsarBiometria}
            titulo={textoBiometria(biometria)}
            subtitulo={T.biometricOptionHint}
            esquerda={<IconeBiometria tipo={biometria} tamanho={28} />}
          />
        </View>
      ) : null}
      {erro ? <Texto cor={cores.erro} style={{ marginTop: 12 }}>{erro}</Texto> : null}
      <Botao texto={T.pinSave} onPress={() => void salvar()} carregando={salvando} style={{ marginTop: 20 }} testID="salvar-pin" />
    </Tela>
  );
}

export function TelaDesbloquear() {
  const { entrada, plataforma } = useApp();
  const estado = useEntrada();
  const [pin, setPin] = useState('');
  const [biometria, setBiometria] = useState<TipoBiometria>('none');
  const [conferindo, setConferindo] = useState(false);

  // Mostra o botão certo (digital/rosto) e já abre a janela da biometria.
  useEffect(() => {
    let vivo = true;
    (async () => {
      const tipo = await plataforma.biometria.tipo();
      if (!vivo) return;
      setBiometria(tipo);
      if (tipo !== 'none') await entrada.desbloquearComBiometria(true);
    })();
    return () => {
      vivo = false;
    };
  }, [plataforma, entrada]);

  const desbloquear = async () => {
    setConferindo(true);
    await entrada.desbloquearComPin(pin);
    setConferindo(false);
  };

  return (
    <Tela cabecalho={<Cabecalho titulo={T.unlockTitle} />}>
      <Logo altura={96} />
      <Texto cor={cores.textoSuave} style={{ marginTop: 24, marginBottom: 16 }}>
        {estado.sessao ? `${estado.sessao.name}. ${T.unlockHint}` : T.unlockHint}
      </Texto>
      <Campo rotulo={T.pinLabel} valor={pin} aoMudar={setPin} teclado="number-pad" senha max={6} autoFoco aoEnviar={() => void desbloquear()} testID="pin" />
      {estado.erro ? <Texto cor={cores.erro} style={{ marginTop: 12 }}>{estado.erro}</Texto> : null}
      <Botao texto={T.unlockButton} onPress={() => void desbloquear()} carregando={conferindo} style={{ marginTop: 20 }} testID="desbloquear" />
      {biometria !== 'none' ? (
        <View style={{ marginTop: 12 }}>
          <BotaoBiometria tipo={biometria} onPress={() => void entrada.desbloquearComBiometria()} />
        </View>
      ) : null}
      <Botao tipo="texto" texto={T.unlockWithPassword} onPress={() => void entrada.sair()} style={{ marginTop: 12 }} />
    </Tela>
  );
}

export { Carregando };
