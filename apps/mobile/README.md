# Apps de celular do AgroIntegra (React Native + Expo)

Dois apps Android, com o mesmo visual do painel web:

| Pasta | App | Para quem |
| --- | --- | --- |
| `tecnico/` | **AgroIntegra** | Técnico de campo: agenda, produtores, propriedades, solicitações e visita em 7 etapas (com fotos, GPS e assinatura). Funciona sem internet e envia sozinho quando a internet volta. |
| `agricultor/` | **AgroIntegra Produtor** | Agricultor: pedir visita, acompanhar solicitações, propriedade no mapa, programas, documentos, avisos, agenda, caderno (dinheiro, animais, lavoura) e clima. |
| `comum/` | (base) | Cores, letras, botões, cartões, mapa, textos e nomes de dados usados pelos dois apps. |

Esta pasta fica **fora** dos workspaces da raiz: tem o próprio `package.json` e a própria instalação.
O que a API recebe e devolve está em [API.md](API.md).

## Rodar

```bash
cd apps/mobile
npm ci                      # instala tudo (uma vez)
cd tecnico                  # ou agricultor
npx tsc --noEmit -p .       # confere o código
npx jest                    # testes
EXPO_PUBLIC_DEMO=true npx expo run:android   # abre no celular ou emulador (precisa do Android SDK)
```

## Configuração (na hora de montar o APK)

| Variável | Para quê |
| --- | --- |
| `EXPO_PUBLIC_DEMO=true` | Modo demonstração: entra sem API, com dados de exemplo. |
| `EXPO_PUBLIC_API_URL` | Endereço da API (produção: sempre `https://`). |
| `EXPO_PUBLIC_TESTE_HTTP=true` | Só para teste com a API do PC no Wi-Fi (libera `http://`). |

Nenhuma senha ou chave fica no código. A chave que protege os dados do técnico no celular é criada no próprio aparelho.

## APKs

O GitHub monta os APKs sozinho (`.github/workflows/apks-mobile.yml`) quando algo nesta pasta muda,
e publica na release **mobile-teste**:

- `AgroIntegra-Tecnico.apk` / `AgroIntegra-Agricultor.apk`: para quase todo celular.
- `...-celular-antigo.apk`: para aparelhos mais velhos.

Para apontar o técnico para a API do PC: Actions > "APKs dos apps de celular" > Run workflow, e informe o endereço.

## Demonstração

- Técnico: botão "Entrar na demonstração" (ou `tecnico@agrointegra.demo` / `demo1234`).
- Agricultor: qualquer telefone e o código `1234`.
