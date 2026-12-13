// Mais: perfil, atalhos, ajuda e contato, configurações, meus dados (LGPD), sobre e demonstração.
import {
  Avatar,
  Botao,
  Cartao,
  Chave,
  cores,
  diaIso,
  Escolhas,
  fData,
  Icone,
  LinhaLista,
  Logo,
  PainelLista,
  Selo,
  Tela,
  tamanhos,
  Texto,
  TituloSecao,
  useAvisos,
  useNavegador,
} from '@agrointegra/mobile-comum';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { TipoBiometria, textoBotaoBiometria } from '../aparelho';
import { DemoProducer, montarDemo, Secretaria } from '../dados/demo';
import { Col, nomesDasListas } from '../dados/loja';
import { eu, linkMapa, linkWhatsapp, prepararLoja, simularAndamento } from '../dados/regras';
import { textoItensEnviados, useApp, useLoja } from '../estado';
import { avisosNaoLidos, MenuPrincipal, Topo } from './partes';
import { logoProdutor, PROPORCAO_LOGO_PRODUTOR } from './entrada';

export const VERSAO = '2.0.0';

export function TelaMais() {
  const loja = useLoja();
  const { sessao } = useApp();
  const { abrir } = useNavegador();
  const { confirmar } = useAvisos();
  const p = eu(loja);
  const naoLidos = avisosNaoLidos(loja.todos(Col.notifications));
  const linha = (titulo: string, caminho: string, sub?: string, direita?: React.ReactNode) => (
    <LinhaLista
      key={caminho}
      titulo={titulo}
      subtitulo={sub}
      direita={direita ?? <Icone nome="chevron-right" />}
      onPress={() => abrir(caminho)}
      testID={`mais-${caminho.slice(1)}`}
    />
  );
  return (
    <Tela cabecalho={<Topo titulo="Mais" />} menu={<MenuPrincipal atual="mais" />}>
      <Cartao>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar nome={p.name} tamanho={52} />
          <View style={{ flex: 1 }}>
            <Texto forte tamanho={tamanhos.textoDestaque}>{p.name}</Texto>
            <Texto cor={cores.textoSuave}>{`${p.community} · ${p.city ?? ''}`}</Texto>
          </View>
        </View>
      </Cartao>
      <TituloSecao>Meu atendimento</TituloSecao>
      <PainelLista>
        {linha('Avisos da secretaria', '/avisos', undefined, naoLidos > 0 ? <Selo texto={String(naoLidos)} cor={cores.marca} /> : undefined)}
        {linha('Agenda', '/agenda')}
        {linha('Histórico de visitas', '/historico')}
        {linha('Programas e benefícios', '/programas')}
        {linha('Meus documentos', '/documentos')}
        {linha('Caderno do produtor', '/caderno')}
        {linha('Clima', '/clima')}
      </PainelLista>
      <TituloSecao>App</TituloSecao>
      <PainelLista>
        {linha('Ajuda e contato', '/ajuda', 'Ligar, WhatsApp, perguntas')}
        {linha('Configurações', '/configuracoes', 'Tamanho da letra, voz, entrada rápida')}
        {linha('Meus dados', '/meus-dados', 'Ver, exportar ou apagar')}
        {linha('Sobre o app', '/sobre')}
        {linha('Demonstração', '/demonstracao', 'Restaurar exemplos, simular andamento')}
      </PainelLista>
      <Botao
        tipo="contorno"
        cor={cores.erro}
        texto="Sair"
        style={{ marginTop: 16, borderColor: cores.erro }}
        testID="sair"
        onPress={async () => {
          const ok = await confirmar({
            titulo: 'Sair do app?',
            texto: 'Seus dados continuam guardados neste celular. Para entrar de novo, use seu telefone.',
            sim: 'Sair',
            nao: 'Ficar',
          });
          if (!ok) return;
          sessao.setDesbloqueado(false);
          loja.setConfig('logged', false);
        }}
      />
    </Tela>
  );
}

export const perguntas: [string, string][] = [
  ['Quanto custa a visita do técnico?', 'Nada. A assistência técnica da prefeitura é gratuita para o produtor do município.'],
  ['Funciona sem internet?', 'Sim. Tudo fica salvo no celular. Quando a internet voltar, o app envia sozinho o que ficou guardado.'],
  ['Quanto tempo demora para o técnico vir?', 'Solicitações urgentes são vistas em até 2 dias úteis. As outras entram na agenda da semana.'],
  ['Como sei que minha solicitação chegou?', 'Em Solicitações, o selo muda para "Nova". Depois aparece "Agendada" com a data da visita.'],
  ['Posso mandar áudio em vez de escrever?', 'Pode. Ao pedir a visita, toque em "Gravar áudio" e fale por até 1 minuto.'],
  ['Como entro num programa da prefeitura?', 'Vá em Programas, escolha o programa e toque em "Quero participar". Depois envie as fotos dos documentos.'],
  ['A área da minha terra está errada. E agora?', 'Em Propriedade, abra a propriedade e toque em "Corrigir dados da propriedade".'],
  ['Meus dados estão seguros?', 'Sim. Só a secretaria de agricultura vê seus dados. Você pode exportar ou apagar tudo em Meus dados.'],
];

function Pergunta({ p, r }: { p: string; r: string }) {
  const [aberta, setAberta] = useState(false);
  return (
    <View>
      <Pressable
        onPress={() => setAberta(!aberta)}
        accessibilityRole="button"
        accessibilityState={{ expanded: aberta }}
        style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, minHeight: 56, paddingVertical: 10 }}
      >
        <Texto forte style={{ flex: 1 }}>{p}</Texto>
        <Icone nome={aberta ? 'expand-less' : 'expand-more'} cor={cores.textoSuave} />
      </Pressable>
      {aberta ? <Texto style={{ paddingHorizontal: 16, paddingBottom: 12 }}>{r}</Texto> : null}
    </View>
  );
}

export function TelaAjuda() {
  const { aparelho, loja } = useApp();
  return (
    <Tela cabecalho={<Topo titulo="Ajuda e contato" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>Secretaria de Agricultura</Texto>
      <Botao texto="Ligar para a secretaria" onPress={() => void aparelho.abrirLink(`tel:+${Secretaria.phone}`)} testID="ligar" />
      <Botao
        tipo="contorno"
        texto="Falar pelo WhatsApp"
        style={{ marginTop: 8 }}
        onPress={() => void aparelho.abrirLink(linkWhatsapp(Secretaria.whatsapp, `Olá! Sou ${DemoProducer.name}, da ${DemoProducer.community}. Preciso de ajuda.`))}
      />
      <Botao
        tipo="contorno"
        texto="Como chegar"
        style={{ marginTop: 8 }}
        onPress={() => void aparelho.abrirLink(linkMapa(Secretaria.lat, Secretaria.lon, 'Secretaria de Agricultura'))}
      />
      <Cartao style={{ marginTop: 12 }}>
        <Texto forte>Horário de atendimento</Texto>
        <Texto>{Secretaria.hours}</Texto>
        <Texto cor={cores.textoSuave}>{`${Secretaria.address} · ${Secretaria.phoneShown}`}</Texto>
      </Cartao>
      <TituloSecao>Perguntas frequentes</TituloSecao>
      <PainelLista>
        {perguntas.map(([p, r]) => (
          <Pergunta key={p} p={p} r={r} />
        ))}
      </PainelLista>
      <Botao tipo="contorno" texto="Ver o tutorial de novo" style={{ marginTop: 16 }} onPress={() => loja.setConfig('tutorial', false)} testID="ver-tutorial" />
    </Tela>
  );
}

export function TelaConfiguracoes() {
  const loja = useLoja();
  const { aparelho } = useApp();
  const { mostrar } = useAvisos();
  const [tipo, setTipo] = useState<TipoBiometria>('none');
  const vivo = useRef(true);
  useEffect(() => {
    void aparelho.tipoBiometria().then((t) => vivo.current && setTipo(t));
    return () => void (vivo.current = false);
  }, [aparelho]);
  const biometria = loja.config('biometric', false);
  return (
    <Tela cabecalho={<Topo titulo="Configurações" />}>
      <TituloSecao>Tamanho da letra</TituloSecao>
      <Cartao>
        <Escolhas
          valor={loja.config('fontSize', 'normal')}
          aoEscolher={(v) => loja.setConfig('fontSize', v)}
          opcoes={[
            { valor: 'normal', rotulo: 'Normal' },
            { valor: 'grande', rotulo: 'Grande' },
            { valor: 'muito', rotulo: 'Muito grande' },
          ]}
        />
        <Texto cor={cores.textoSuave} style={{ marginTop: 8 }}>Assim fica o texto do app.</Texto>
      </Cartao>
      <View style={{ height: 12 }} />
      <PainelLista>
        <Chave
          titulo="Ler as telas em voz alta"
          subtitulo='Mostra os botões "Ouvir"'
          ligado={loja.config('voice', true)}
          testID="chave-voz"
          aoMudar={(v) => {
            if (!v) void aparelho.pararDeFalar();
            loja.setConfig('voice', v);
          }}
        />
        {tipo !== 'none' ? (
          <Chave
            titulo={textoBotaoBiometria(tipo)}
            subtitulo="Abre o app sem precisar de código"
            ligado={biometria}
            testID="chave-biometria"
            aoMudar={async (v) => {
              if (!v) {
                loja.setConfig('biometric', false);
                return;
              }
              const ok = await aparelho.confirmar('Ativar entrada rápida');
              if (ok) loja.setConfig('biometric', true);
              else mostrar('Não foi possível confirmar. Tente de novo.');
            }}
          />
        ) : null}
        <LinhaLista titulo="Idioma" subtitulo="Português (Brasil)" />
      </PainelLista>
    </Tela>
  );
}

export function TelaMeusDados() {
  const loja = useLoja();
  const { aparelho, sessao } = useApp();
  const { confirmar, mostrar } = useAvisos();
  const total = nomesDasListas.reduce((s, [c]) => s + loja.todos(c).length, 0);
  const exportar = async () => {
    const d = new Date();
    const texto = [
      'MEUS DADOS NO APP AGROINTEGRA',
      `Produtor: ${DemoProducer.name} (${DemoProducer.community})`,
      `Exportado em: ${fData(diaIso(d))} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      '',
      ...nomesDasListas.map(([c, n]) => `${n}: ${loja.todos(c).length}`),
      '',
      'DADOS COMPLETOS (formato JSON):',
      JSON.stringify(loja.exportar(), null, 2),
    ].join('\n');
    try {
      await aparelho.compartilharArquivo(`agrointegra-meus-dados-${diaIso()}.txt`, texto);
    } catch {
      mostrar('Não foi possível exportar.');
    }
  };
  const apagar = async () => {
    const ok = await confirmar({
      titulo: 'Apagar tudo?',
      texto:
        'Isso apaga deste celular todas as solicitações, fotos, áudios e anotações. Não dá para desfazer. O que já foi enviado para a secretaria continua lá.',
      sim: 'Apagar tudo',
      perigo: true,
    });
    if (!ok) return;
    sessao.setDesbloqueado(false);
    await loja.limpar();
    // Igual ao app antigo: volta ao começo, com os dados de exemplo da demonstração.
    prepararLoja(loja);
  };
  return (
    <Tela cabecalho={<Topo titulo="Meus dados" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>{`${total} registros guardados neste celular`}</Texto>
      <TituloSecao>O que o app guarda</TituloSecao>
      <PainelLista>
        {nomesDasListas.map(([c, n]) => (
          <LinhaLista key={c} titulo={n} direita={<Texto forte>{String(loja.todos(c).length)}</Texto>} />
        ))}
        <LinhaLista titulo="Fotos e áudios" direita={<Texto forte>no celular</Texto>} />
      </PainelLista>
      <Botao texto="Exportar meus dados" style={{ marginTop: 16 }} onPress={() => void exportar()} testID="exportar" />
      <Botao
        tipo="contorno"
        cor={cores.erro}
        texto="Apagar tudo do aparelho"
        style={{ marginTop: 12, borderColor: cores.erro }}
        onPress={() => void apagar()}
        testID="apagar-tudo"
      />
    </Tela>
  );
}

export function TelaSobre() {
  return (
    <Tela cabecalho={<Topo titulo="Sobre o app" />}>
      <Cartao style={{ alignItems: 'center' }}>
        <Logo altura={150} fonte={logoProdutor} proporcao={PROPORCAO_LOGO_PRODUTOR} />
        <Texto forte style={{ marginTop: 12 }}>{`App do Produtor · versão ${VERSAO}`}</Texto>
      </Cartao>
      <Cartao style={{ marginTop: 12 }}>
        <Texto>Aplicativo para o produtor rural pedir assistência técnica, acompanhar visitas e participar de programas.</Texto>
        <Texto cor={cores.textoSuave} style={{ marginTop: 8 }}>Versão de demonstração com dados fictícios.</Texto>
        <Texto forte cor={cores.marca} style={{ marginTop: 8 }}>Desenvolvido pela Integra Tech</Texto>
      </Cartao>
      <Texto tamanho={tamanhos.textoPequeno} cor={cores.textoSuave} style={{ textAlign: 'center', marginTop: 12 }}>
        Mapas: imagens de satélite © Esri. Previsão do tempo: Open-Meteo.
      </Texto>
    </Tela>
  );
}

/** Ferramentas para apresentar o app (não existem no app de verdade). */
export function TelaDemonstracao() {
  const loja = useLoja();
  const { enviar } = useApp();
  const { mostrar } = useAvisos();
  return (
    <Tela cabecalho={<Topo titulo="Demonstração" />}>
      <Texto cor={cores.textoSuave} style={{ marginBottom: 12 }}>Ferramentas para apresentar o app</Texto>
      <PainelLista>
        <LinhaLista
          titulo="Simular andamento"
          subtitulo="Nova → Agendada → Técnico a caminho → Concluída"
          direita={<Icone nome="fast-forward" />}
          testID="simular-andamento"
          onPress={() => {
            const n = simularAndamento(loja);
            mostrar(n > 0 ? `${n} solicitação(ões) avançaram um passo.` : 'Nenhuma solicitação em andamento.');
          }}
        />
        <Chave
          titulo="Simular sem internet"
          subtitulo="Para mostrar o modo offline sem desligar o Wi-Fi"
          ligado={loja.config('simOffline', false)}
          testID="simular-offline"
          aoMudar={async (v) => {
            loja.setConfig('simOffline', v);
            if (!v) {
              const n = await enviar();
              if (n > 0) mostrar(textoItensEnviados(n));
            }
          }}
        />
        <LinhaLista
          titulo="Restaurar dados de exemplo"
          subtitulo="Volta tudo como no começo da demonstração"
          direita={<Icone nome="restore" />}
          testID="restaurar"
          onPress={() => {
            loja.trocarTudo(montarDemo(loja.novoId));
            mostrar('Dados de exemplo restaurados.');
          }}
        />
      </PainelLista>
    </Tela>
  );
}
