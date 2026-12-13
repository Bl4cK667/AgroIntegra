// Configuração por ambiente, lida na hora de montar o APK (variáveis EXPO_PUBLIC_*).
//   EXPO_PUBLIC_API_URL    endereço da API (produção: sempre HTTPS)
//   EXPO_PUBLIC_DEMO=true  modo demonstração: funciona sem API, com dados de exemplo
//   EXPO_PUBLIC_TESTE_HTTP=true  só para teste com a API do PC na rede Wi-Fi

export interface Config {
  api: string;
  demo: boolean;
  testeHttp: boolean;
}

export const config: Config = {
  api: process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:3001',
  demo: process.env.EXPO_PUBLIC_DEMO === 'true',
  testeHttp: process.env.EXPO_PUBLIC_TESTE_HTTP === 'true',
};

/** Falha cedo, antes de qualquer tela, se um APK de produção apontar para HTTP. */
export function conferirConfig(c: Config, producao: boolean) {
  if (producao && !c.demo && !c.testeHttp && !c.api.startsWith('https://')) {
    throw new Error('EXPO_PUBLIC_API_URL deve usar HTTPS em builds de produção.');
  }
}
