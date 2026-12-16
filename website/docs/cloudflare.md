---
title: Cloudflare
---

# Cloudflare

Em produção, o Domus usa três Workers da Cloudflare, todos na zona `usedomus.app`. Cada um tem a própria configuração e o próprio deploy. Só o `domus` fica neste repositório.

| Worker | Código | Endereço | Para quê | Deploy |
|---|---|---|---|---|
| `domus` | raiz (`wrangler.jsonc`) | `my.usedomus.app` | Serve o app web (o `dist/` do Vite) | Por tag `vX.Y.Z` (GitHub Actions) |
| `domus-proxy` | repositório privado (opcional) | `api.usedomus.app` | Repassa as chamadas do app para o Supabase | Automático, por push na `main` |
| `domus-streaming-email` | [`usedomus/domus-email`](https://github.com/usedomus/domus-email) | e-mails `<código>@usedomus.app` | Lê os e-mails de código de streaming e manda para o Supabase | Automático, por push na `main` |

```mermaid
flowchart LR
  U[Navegador / app Android] -->|my.usedomus.app| W[Worker domus<br/>app web estático]
  U -->|api.usedomus.app| P[Worker domus-proxy]
  P --> S[(Supabase<br/>REST, Auth, Storage,<br/>Functions, Realtime)]
  E[Netflix, Disney+,<br/>Prime, HBO Max] -->|e-mail encaminhado<br/>slug@usedomus.app| R[Email Routing<br/>catch-all]
  R --> M[Worker<br/>domus-streaming-email]
  M -->|streaming-code-intake| S
```

## `domus`: o app web

`wrangler.jsonc` na raiz publica o `dist/` como assets estáticos, com `not_found_handling: single-page-application`: qualquer rota desconhecida devolve o `index.html`, e o Vue Router resolve (sem isso, abrir `/chat` direto daria 404).

O deploy em produção sai por **tag**: o workflow `.github/workflows/release.yml` roda quando uma tag `vX.Y.Z` é enviada, confere se ela bate com a versão do `package.json`, faz o build e publica com `wrangler deploy --config wrangler.jsonc --name domus`.

```bash
npm version X.Y.Z --no-git-tag-version   # commit e push na main não publicam
git tag vX.Y.Z && git push origin vX.Y.Z  # publica
```

A integração Git da Cloudflare (Workers › domus › Settings › Build) continua ligada, mas com o deploy command `npx wrangler versions upload`: cada push na `main` gera uma versão sem colocá-la no ar.

O workflow usa os secrets `CLOUDFLARE_API_TOKEN` (modelo "Edit Cloudflare Workers") e `CLOUDFLARE_ACCOUNT_ID` e as variables `VITE_*` do repositório no GitHub:

| Variável | Valor em produção |
|---|---|
| `VITE_SUPABASE_URL` | `https://api.usedomus.app` (proxy) ou `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Chave anon do projeto Supabase |
| `VITE_SUPABASE_STORAGE_KEY` | `sb-<ref>-auth-token`. Obrigatória com o proxy (ver abaixo) |
| `VITE_VAPID_PUBLIC_KEY` | Chave pública do Web Push |

## `domus-proxy`: o Supabase com domínio próprio

O plano Free do Supabase não tem domínio personalizado. O proxy recebe tudo em `https://api.usedomus.app` e repassa, sem alterar, para `<ref>.supabase.co`, inclusive o WebSocket do Realtime usado pela lista de compras.

- Só passam `/auth/v1`, `/rest/v1`, `/storage/v1`, `/functions/v1`, `/realtime/v1` e `/graphql/v1`. O resto responde 404.
- `/__health` responde 200 sem chamar o Supabase.
- O IP real do usuário vai em `x-forwarded-for`, para os limites por IP do Auth não tratarem todo mundo como uma pessoa só.
- **Não é camada de segurança:** a chave anon continua pública, e quem protege os dados é a RLS.
- O domínio `api.usedomus.app` é criado pelo próprio deploy (`custom_domain = true`), com DNS e certificado.

### Código

O proxy fica num repositório privado, à parte: quem instala o Domus não precisa dele, porque o app fala direto com `https://<ref>.supabase.co`. Para ter um, basta um Worker que repasse esses caminhos para o Supabase, com domínio próprio (`custom_domain = true` no `wrangler.toml`).

### Passar o app para o proxy

1. Teste com `curl https://<proxy>/auth/v1/health` (401 do Supabase = funcionando) e com o app Android apontando para o proxy (`SUPABASE_URL` no `.env` do repositório `domus-app`).
2. No Worker `domus`, troque `VITE_SUPABASE_URL` para `https://api.usedomus.app` **e** defina `VITE_SUPABASE_STORAGE_KEY=sb-<ref>-auth-token`. A sessão fica no navegador numa chave derivada do host; sem fixar a chave antiga, todo mundo é deslogado na troca.
3. Supabase Auth e Google continuam com as URLs do app; só mude se algum redirect usar o endereço do Supabase.
4. Webhooks que chamam o Supabase direto (Telegram, Web Push, o worker de e-mail) **não precisam** passar pelo proxy.

Para reverter, volte `VITE_SUPABASE_URL` (e o `SUPABASE_URL` do app) para `https://<ref>.supabase.co`.

### Limite

O plano gratuito do Workers permite 100 mil requisições por dia no total. Todo acesso ao Supabase passa pelo proxy; se estourar, o app para. Acompanhe em Workers › domus-proxy › Metrics.

## `domus-streaming-email`: códigos de streaming

Recebe os e-mails de código de login (Netflix, Disney+, Prime Video, HBO Max) e grava o código no espaço certo. É a infraestrutura por trás de [Casa › Streaming](./funcionalidades/casa/streaming.md) e [Configurações › Compartilhar streaming](./funcionalidades/configuracoes/streaming.md).

### Como funciona

1. Cada espaço tem um **endereço de encaminhamento** `<slug>@usedomus.app`, gerado em Configurações › Compartilhar streaming. O `slug` identifica o espaço.
2. O dono da assinatura cria no Gmail um filtro que encaminha os e-mails do serviço para esse endereço.
3. O **Email Routing** da Cloudflare recebe o e-mail (regra catch-all) e entrega ao Worker.
4. O Worker lê o e-mail (`postal-mime`), descobre o serviço pelo remetente (`src/parsers.ts`) e extrai o código ou o link. Se o e-mail veio por encaminhamento manual, ele procura o remetente original no corpo.
5. O Worker chama a edge function `streaming-code-intake` com o cabeçalho `X-Streaming-Intake-Secret`. A função acha o espaço pelo `slug` e grava o código.
6. A tela Casa › Streaming e o link público (`streaming-code-public`, sem login) mostram o código mais recente de cada serviço recebido nos últimos 30 minutos.

E-mails com código, mas de remetente desconhecido (como a confirmação de encaminhamento do próprio Gmail, ou um serviço novo), são gravados como "outro" e aparecem só para o dono, em **Confirmações pendentes** na tela de configuração. Nunca aparecem no link público.

### Configurar

1. **Secret:** gere um valor aleatório e use o mesmo nos dois lados:
   ```bash
   supabase secrets set STREAMING_INTAKE_SECRET=<valor>
   # no repositório domus-email
   npx wrangler secret put STREAMING_INTAKE_SECRET --config wrangler.toml --name domus-streaming-email
   ```
2. **URL da função:** `STREAMING_INTAKE_URL` no `wrangler.toml` do [`domus-email`](https://github.com/usedomus/domus-email) aponta para `https://<ref>.supabase.co/functions/v1/streaming-code-intake`. Não é segredo.
3. **Publicar:**
   ```bash
   git clone https://github.com/usedomus/domus-email.git && cd domus-email
   npm install
   npm run test:parsers
   npm run deploy
   ```
4. **Email Routing** (painel da Cloudflare, não é código): na zona do domínio, Email › Email Routing › Routing rules › **Catch-all** › Ativo › **Send to a Worker** › `domus-streaming-email`. Regras específicas já existentes no domínio continuam valendo, porque sempre vencem o catch-all.

### Adaptar para outro domínio

O domínio do endereço de encaminhamento está fixo como `usedomus.app` em `src/views/Management/Settings/StreamingShare.vue` (`inboundAddress`). Ao instalar em outro domínio, troque ali e configure o Email Routing nessa zona.

### Serviço novo

Os remetentes conhecidos ficam em `SERVICE_DOMAINS`, em `src/parsers.ts` do [`domus-email`](https://github.com/usedomus/domus-email). Para um serviço novo, inclua o domínio do remetente, ajuste a extração do código se precisar e rode `npm run test:parsers`.

## Regras de segurança da zona

Uma regra de WAF que bloqueie países (por exemplo, só América do Sul) vale para todo host com proxy laranja da zona, inclusive os Workers com domínio próprio. Serviços chamados por servidores de fora do Brasil precisam de exceção na regra: as edge functions do Supabase saem pela Europa, e o webhook do Telegram e o Email Routing também vêm de fora. Sem exceção, eles tomam 403. O mesmo vale para um provedor de IA próprio atrás da Cloudflare. Ver [Provedores de IA](./ia/provedores.md#bloqueio-no-cloudflare).
