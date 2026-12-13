// O app do agricultor montado: escolhe a tela de acesso conforme a entrada
// (telefone, digital, privacidade, primeiros passos) e depois mostra as telas pelo endereço.
import { DefRota, Navegacao, ProvedorAvisos, Tela, useAvisos, Vazio } from '@agrointegra/mobile-comum';
import React, { useCallback } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppAgricultor, ProvedorApp, textoItensEnviados, useLoja, useRede, useSessao } from './estado';
import { Loja, SessaoApp } from './dados/loja';
import { TelaAgenda, TelaAvisos } from './telas/avisos';
import { TelaCaderno } from './telas/caderno';
import { TelaClima } from './telas/clima';
import { TelaDesbloquear, TelaEntrar, TelaPrivacidade, TelaTutorial } from './telas/entrada';
import { TelaInicio } from './telas/inicio';
import { TelaAjuda, TelaConfiguracoes, TelaDemonstracao, TelaMais, TelaMeusDados, TelaSobre } from './telas/mais';
import { Topo } from './telas/partes';
import { TelaDocumentos, TelaPrograma, TelaProgramas } from './telas/programas';
import { TelaHistorico, TelaPropriedade, TelaPropriedades } from './telas/propriedade';
import { TelaNovaSolicitacao, TelaSolicitacao, TelaSolicitacoes } from './telas/solicitacoes';

/** Rotas fixas ("/nova") vêm antes das rotas com ":id". */
export const ROTAS: DefRota[] = [
  { padrao: '/', tela: () => <TelaInicio /> },
  { padrao: '/solicitacoes', tela: () => <TelaSolicitacoes /> },
  { padrao: '/solicitacoes/nova', tela: (e) => <TelaNovaSolicitacao assuntoInicial={e.busca.assunto} /> },
  { padrao: '/solicitacoes/:id', tela: (e) => <TelaSolicitacao id={e.params.id} /> },
  { padrao: '/propriedade', tela: () => <TelaPropriedades /> },
  { padrao: '/propriedade/:id', tela: (e) => <TelaPropriedade id={e.params.id} /> },
  { padrao: '/historico', tela: () => <TelaHistorico /> },
  { padrao: '/programas', tela: () => <TelaProgramas /> },
  { padrao: '/programas/:id', tela: (e) => <TelaPrograma id={e.params.id} /> },
  { padrao: '/documentos', tela: () => <TelaDocumentos /> },
  { padrao: '/avisos', tela: () => <TelaAvisos /> },
  { padrao: '/agenda', tela: () => <TelaAgenda /> },
  { padrao: '/caderno', tela: () => <TelaCaderno /> },
  { padrao: '/clima', tela: () => <TelaClima /> },
  { padrao: '/mais', tela: () => <TelaMais /> },
  { padrao: '/ajuda', tela: () => <TelaAjuda /> },
  { padrao: '/configuracoes', tela: () => <TelaConfiguracoes /> },
  { padrao: '/meus-dados', tela: () => <TelaMeusDados /> },
  { padrao: '/sobre', tela: () => <TelaSobre /> },
  { padrao: '/demonstracao', tela: () => <TelaDemonstracao /> },
];

export type Acesso = 'entrar' | 'desbloquear' | 'privacidade' | 'tutorial' | null;

/** Para onde levar a pessoa conforme a entrada (login, digital, privacidade, tutorial). */
export function acessoPendente(loja: Loja, sessao: SessaoApp): Acesso {
  if (!loja.config('logged', false)) return 'entrar';
  if (loja.config('biometric', false) && !sessao.desbloqueado) return 'desbloquear';
  if (loja.config<string | null>('consentAt', null) == null) return 'privacidade';
  if (!loja.config('tutorial', false)) return 'tutorial';
  return null;
}

/** Fora do Início, o "voltar" do Android leva para o Início em vez de fechar o app. */
const voltarNaRaiz = (caminho: string, ir: (c: string) => void) => {
  if (caminho === '/') return false;
  ir('/');
  return true;
};

function NaoEncontrada() {
  return (
    <Tela cabecalho={<Topo titulo="AgroIntegra" />}>
      <Vazio texto="Tela não encontrada." />
    </Tela>
  );
}

function Conteudo({ inicial }: { inicial: string }) {
  const loja = useLoja();
  const sessao = useSessao();
  const { mostrar } = useAvisos();
  const aoVoltar = useCallback((n: number) => mostrar(textoItensEnviados(n)), [mostrar]);
  useRede(aoVoltar);
  switch (acessoPendente(loja, sessao)) {
    case 'entrar':
      return <TelaEntrar key={`entrar-${sessao.pularBiometria}`} />;
    case 'desbloquear':
      return <TelaDesbloquear />;
    case 'privacidade':
      return <TelaPrivacidade />;
    case 'tutorial':
      return <TelaTutorial />;
    default:
      return <Navegacao rotas={ROTAS} inicial={inicial} naoEncontrada={<NaoEncontrada />} aoVoltarNaRaiz={voltarNaRaiz} />;
  }
}

export function Raiz({ app, inicial = '/' }: { app: AppAgricultor; inicial?: string }) {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <ProvedorApp app={app}>
        <ProvedorAvisos>
          <Conteudo inicial={inicial} />
        </ProvedorAvisos>
      </ProvedorApp>
    </SafeAreaProvider>
  );
}
