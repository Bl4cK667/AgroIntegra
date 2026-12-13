// Ponto de partida no celular: carrega as letras e os dados e abre a tela certa.
import { fontesDoApp } from '@agrointegra/mobile-comum';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useState } from 'react';

import { aparelhoCelular, arquivoDoCelular } from './aparelho-celular';
import { AppAgricultor, montarApp } from './estado';
import { Raiz } from './raiz';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function AppProdutor() {
  const [letras] = useFonts(fontesDoApp);
  const [app, setApp] = useState<AppAgricultor | null>(null);

  useEffect(() => {
    let vivo = true;
    void montarApp(aparelhoCelular, arquivoDoCelular()).then((a) => vivo && setApp(a));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (letras && app) void SplashScreen.hideAsync().catch(() => undefined);
  }, [letras, app]);

  if (!letras || !app) return null;
  return <Raiz app={app} />;
}
