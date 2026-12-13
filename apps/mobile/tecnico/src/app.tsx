// Ponto de partida no celular: carrega as letras, monta as peças e abre a tela certa.
import { fontesDoApp } from '@agrointegra/mobile-comum';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useState } from 'react';

import { config, conferirConfig } from './config';
import { App, montarApp } from './estado';
import { ligarSegundoPlano, registrarAppAberto } from './envio/segundo-plano';
import { plataformaCelular } from './plataforma-celular';
import { Raiz } from './raiz';
import { TelaAbertura } from './telas/entrada';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function AppTecnico() {
  const [letras] = useFonts(fontesDoApp);
  const [app, setApp] = useState<App | null>(null);

  useEffect(() => {
    conferirConfig(config, !__DEV__);
    let vivo = true;
    void (async () => {
      const a = await montarApp(plataformaCelular, config);
      if (!vivo) return;
      registrarAppAberto(a);
      setApp(a);
      void a.entrada.restaurar();
      void ligarSegundoPlano();
    })();
    return () => {
      vivo = false;
      registrarAppAberto(null);
    };
  }, []);

  useEffect(() => {
    if (letras) void SplashScreen.hideAsync().catch(() => undefined);
  }, [letras]);

  if (!letras) return null;
  if (!app) return <TelaAbertura />;
  return <Raiz app={app} />;
}
