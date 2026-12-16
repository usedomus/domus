# Instalação — Domus

Guia completo pra rodar o Domus do zero: ambiente local com Supabase, variáveis de
ambiente, login com Google, secrets das Edge Functions e deploy em produção.

## Sumário

1. [Requisitos](#1-requisitos)
2. [Clonar e instalar dependências](#2-clonar-e-instalar-dependências)
3. [Subir o Supabase local](#3-subir-o-supabase-local)
4. [Variáveis de ambiente do frontend](#4-variáveis-de-ambiente-do-frontend)
5. [Login com Google (OAuth)](#5-login-com-google-oauth)
6. [Banco de dados: migrations e seed](#6-banco-de-dados-migrations-e-seed)
7. [Secrets das Edge Functions](#7-secrets-das-edge-functions)
8. [Rodar o app](#8-rodar-o-app)
9. [Integrações opcionais (configuradas dentro do app)](#9-integrações-opcionais-configuradas-dentro-do-app)
10. [Deploy em produção](#10-deploy-em-produção)
11. [Troubleshooting](#11-troubleshooting)
12. [App Android (Flutter)](#12-app-android-flutter)

---

## 1. Requisitos

| Ferramenta | Versão mínima | Pra quê |
|---|---|---|
| [Node.js](https://nodejs.org) | 20 LTS+ | Frontend (Vite 6, Vue 3.5) |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | qualquer recente | Stack local do Supabase (Postgres, Auth, Storage, Edge Runtime) |
| [Supabase CLI](https://supabase.com/docs/guides/cli) | 2.x | `supabase start`, migrations, deploy de functions |
| npm | vem com o Node | Gerenciador de pacotes do projeto |

Instala a CLI do Supabase (não precisa de conta pra rodar local):

```bash
npm install -g supabase
# ou: brew install supabase/tap/supabase
```

## 2. Clonar e instalar dependências

```bash
git clone <url-do-repo> domus
cd domus
npm install
```

## 3. Subir o Supabase local

O projeto já vem com `supabase/config.toml`, migrations e seed prontos — não precisa
criar nada do zero, só subir a stack:

```bash
supabase start
```

Isso baixa e sobe (via Docker) Postgres, Auth, Storage, Realtime, Studio e o Edge
Runtime, e no final imprime um bloco assim:

```
API URL: http://127.0.0.1:54321
DB URL: postgresql://postgres:postgres@127.0.0.1:54322/postgres
Studio URL: http://127.0.0.1:54323
Inbucket URL: http://127.0.0.1:54324
anon key: eyJ...
service_role key: eyJ...
```

Guarda esses valores — a `anon key` e a `API URL` vão pro `.env.local` do frontend
(passo 4). O Studio (`http://127.0.0.1:54323`) é a UI web pra inspecionar o banco
local, equivalente ao dashboard do Supabase hospedado.

Se já tiver rodado antes e quiser resetar tudo (apaga dados locais e reaplica
migrations + seed):

```bash
supabase db reset
```

## 4. Variáveis de ambiente do frontend

Copia o exemplo e preenche:

```bash
cp .env.example .env.local
```

```bash
# .env.local
VITE_SUPABASE_URL=http://127.0.0.1:54321        # API URL do passo 3
VITE_SUPABASE_ANON_KEY=eyJ...                    # anon key do passo 3

# Opcional — notificações push no navegador. Gera o par com:
#   npx web-push generate-vapid-keys
# Só a pública vai aqui; a privada é secret de Edge Function (seção 7).
VITE_VAPID_PUBLIC_KEY=

# Login com Google — só necessário rodando local (supabase start lê essas
# variáveis do ambiente/.env na raiz pra montar o provider). Ver seção 5.
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=
```

Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app nem inicializa o client do
Supabase (`src/lib/supabase.ts` lança erro direto).

## 5. Login com Google (OAuth)

O app usa `supabase.auth.signInWithOAuth({ provider: 'google' })`
(`src/composables/useAuth.ts`) nas telas de login/cadastro. O provider já vem
habilitado em `supabase/config.toml` (`[auth.external.google]`), falta só criar as
credenciais no Google e apontar pros lugares certos.

### 5.1 Criar as credenciais no Google Cloud

1. Abre o [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
   e cria um projeto (ou usa um existente).
2. **APIs & Services → OAuth consent screen**: configura o consent screen (tipo
   "External" serve pra maioria dos casos), com nome do app e e-mail de suporte.
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**, tipo
   **Web application**.
4. Em **Authorized JavaScript origins**, adiciona a(s) URL(s) de onde o app é
   servido:
   - Local: `https://domus.localhost` (domínio que o `portless` registra — ver
     seção 8) e, por garantia, `http://localhost:5173`/`http://127.0.0.1:5173`
     (portas padrão do Vite, caso rode sem o `portless`)
   - Produção: a URL real do app (ex: `https://seuapp.com`)
5. Em **Authorized redirect URIs**, adiciona a URL de callback do **Supabase Auth**
   (não do frontend!):
   - Local: `http://127.0.0.1:54321/auth/v1/callback`
   - Produção: `https://<seu-project-ref>.supabase.co/auth/v1/callback`
6. Salva e copia o **Client ID** e o **Client Secret**.

### 5.2 Local (via `supabase start`)

Cola o Client ID e Secret no `.env.local` (raiz do projeto, mesmo arquivo do passo 4):

```bash
SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=xxxxx.apps.googleusercontent.com
SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=GOCSPX-xxxxx
```

O `supabase/config.toml` já referencia essas variáveis (`env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)`), então basta reiniciar a stack pra valer:

```bash
supabase stop && supabase start
```

### 5.3 Produção (projeto Supabase hospedado)

O `config.toml` só é lido pela CLI localmente — em produção o provider é configurado
direto no **dashboard do Supabase**, não por env var:

1. [Dashboard do projeto](https://supabase.com/dashboard) → **Authentication →
   Providers → Google**.
2. Habilita, cola o Client ID e Secret (pode ser o mesmo client OAuth do Google, só
   garanta que a **Authorized redirect URI** de produção
   (`https://<project-ref>.supabase.co/auth/v1/callback`) também esteja cadastrada no
   client do Google — passo 5.1.4).
3. **Authentication → URL Configuration**: define `Site URL` como a URL real do app
   em produção, e adiciona ela (com `/**`) em `Redirect URLs` — equivalente ao
   `site_url`/`additional_redirect_urls` do `config.toml` local.

## 6. Banco de dados: migrations e seed

Local, `supabase start` e `supabase db reset` já aplicam as migrations e o
`seed.sql` (categorias e bancos padrão). Para criar os usuários de teste e popular
todas as telas:

```bash
npm run db:reset-seed
```

Usuários, senhas e o que entra em cada tela: [Dados de teste (seed)](./dados-de-teste.md).

Em produção (projeto já linkado — `supabase link --project-ref <ref>`):

```bash
npm run db:push   # supabase db push — aplica migrations pendentes
```

O seed nunca deve rodar em produção.

## 7. Secrets das Edge Functions

Cada Edge Function em `supabase/functions/*` roda em Deno e lê segredos via
`Deno.env.get(...)`. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são injetadas
automaticamente pelo runtime (local e produção) — não precisa configurar. Os demais:

| Secret | Obrigatório? | Usado por | Pra quê |
|---|---|---|---|
| `OPENROUTER_API_KEY` | Opcional | `embed-data` | Fallback global de embeddings; a chave usada pelo Cato/IA em si é configurada **por workspace** dentro do app (ver seção 9) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Opcional | `web-push-notify` | Notificações push no navegador — gerar com `npx web-push generate-vapid-keys` |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_USERNAME` | Opcional | `telegram-webhook`, `channel-pairing`, `telegram-notify` | Bot do Telegram pra conversar com o Cato por lá |
| `TELEGRAM_WEBHOOK_SECRET` / `TELEGRAM_NOTIFY_WEBHOOK_SECRET` | Opcional (junto com os do Telegram) | idem | Valida que o webhook recebido é mesmo do Telegram |
| `EMBED_WEBHOOK_SECRET` | Opcional | `embed-data` | Protege o endpoint de indexação de embeddings |
| `WEB_PUSH_NOTIFY_WEBHOOK_SECRET` | Opcional | `web-push-notify` | Protege o endpoint de disparo de push |
| `STREAMING_INTAKE_SECRET` | Opcional | `streaming-code-intake` | Valida que o código de streaming veio do Worker `domus-streaming-email`; o mesmo valor vai como secret do Worker (seção 10.4) |

Nenhum desses é exigido pro app funcionar (login, financeiro, estoque) — só
desbloqueiam integrações específicas. Sem eles as funções correspondentes retornam
erro/no-op de forma controlada.

**Local**: preenche `supabase/functions/.env` (já existe no repo com as chaves em
branco) — a stack local lê esse arquivo sozinha, sem comando extra.

**Produção**: usa `supabase secrets set`, nunca commita em texto plano:

```bash
supabase secrets set OPENROUTER_API_KEY=sk-or-... VAPID_PRIVATE_KEY=...
```

### 7.1 Secrets que também precisam ir no Supabase Vault

Três desses secrets (`EMBED_WEBHOOK_SECRET`, `TELEGRAM_NOTIFY_WEBHOOK_SECRET`,
`WEB_PUSH_NOTIFY_WEBHOOK_SECRET`) são chamados **de dentro do Postgres** — um
trigger de banco usa `pg_net` pra chamar a Edge Function correspondente quando uma
linha é inserida (nova notificação, novo dado pra indexar, etc). Pra isso funcionar,
o mesmo valor do secret **e** a URL completa da function precisam existir também no
[Supabase Vault](https://supabase.com/docs/guides/database/vault) (não só como env
var da function) — passo manual, feito uma vez via SQL Editor/Studio:

```sql
select vault.create_secret('<mesmo-valor-do-WEB_PUSH_NOTIFY_WEBHOOK_SECRET>', 'web_push_notify_webhook_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/web-push-notify', 'web_push_notify_url');

select vault.create_secret('<mesmo-valor-do-EMBED_WEBHOOK_SECRET>', 'embed_webhook_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/embed-data', 'embed_data_url');

select vault.create_secret('<mesmo-valor-do-TELEGRAM_NOTIFY_WEBHOOK_SECRET>', 'telegram_notify_webhook_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/telegram-notify', 'telegram_notify_url');
```

Local, `http://127.0.0.1:54321/functions/v1/<function>` no lugar da URL de
produção. Sem isso os triggers simplesmente não fazem nada (checam `is null` antes
de chamar) — funcionalidade fica "desligada" de forma silenciosa, não quebra o resto
do app.

## 8. Rodar o app

```bash
npm run dev
```

O script usa [`portless`](https://www.npmjs.com/package/portless) pra registrar um
domínio local com HTTPS válido: acessa em **`https://domus.localhost`** (resolve
sozinho pra `127.0.0.1`, sem editar `/etc/hosts`). Se a porta já estiver em uso por
outra instância, o próprio `portless` avisa.

Type-check + lint, quando precisar rodar isolado:

```bash
npm run type-check
npm run lint
```

## 9. Integrações opcionais (configuradas dentro do app)

Diferente dos secrets da seção 7, estas ficam guardadas por **workspace**, direto no
banco, e são configuradas pela própria UI depois que o app já está rodando — não são
passo de instalação:

- **Chave de IA (OpenRouter)** — necessária pro Cato (chat) e sugestões automáticas
  (categorização, tags, localização de estoque). Tela: Configurações → IA
  (`openrouter-credentials` function, tabela `openrouter_credentials`). Sem isso o
  Cato mostra uma tela pedindo pra configurar, o resto do app funciona normal.
- **Open Banking (Pluggy)** — conectar contas/cartões automaticamente. Tela:
  Configurações → Instituições (`pluggy_credentials`).

## 10. Deploy em produção

Produção usa **Supabase** (banco, Auth, Storage e Edge Functions) e **Cloudflare** (app web, proxy do Supabase e e-mail de streaming). Detalhes de cada Worker em [Cloudflare](./cloudflare.md).

### 10.1 Supabase

1. Crie um projeto em [supabase.com](https://supabase.com/dashboard) e ligue o repositório:
   ```bash
   supabase link --project-ref <ref>
   ```
2. Aplique as migrations e publique as funções:
   ```bash
   npm run db:push            # supabase db push
   npm run functions:deploy   # supabase functions deploy
   # ou os dois: npm run deploy:prod
   ```
3. Configure os secrets da seção 7 que for usar e o provedor Google (seção 5.3).
4. Atualize `site_url` e as redirect URLs (seção 5.3) e, no Google Cloud, as origens e redirect URIs (seção 5.1) para o domínio real.

### 10.2 App web (Worker `domus`)

O `wrangler.jsonc` da raiz publica o `dist/` como SPA (rotas desconhecidas voltam para o `index.html`).

1. Na Cloudflare, crie um API Token com o modelo **Edit Cloudflare Workers**.
2. No GitHub (Settings › Secrets and variables › Actions), crie os secrets `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` e as variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY` e, se usar o proxy, `VITE_SUPABASE_STORAGE_KEY`.
3. Envie uma tag com a versão do `package.json` (`git tag vX.Y.Z && git push origin vX.Y.Z`): o workflow `release` cria e publica o Worker `domus`.
4. Associe o domínio do app (ex.: `my.usedomus.app`) em Workers › domus › Domains & Routes.

Daí em diante, cada tag `vX.Y.Z` publica o app; push na `main` não publica.

### 10.3 Proxy do Supabase (Worker `domus-proxy`, opcional)

Dá ao Supabase um domínio próprio (ex.: `api.seudominio.com`). Não faz parte deste repositório: o app funciona falando direto com `https://<ref>.supabase.co`. O que o proxy faz e como passar o app para ele está em [Cloudflare › domus-proxy](./cloudflare.md#domus-proxy-o-supabase-com-domínio-próprio).

### 10.4 E-mail de streaming (Worker `domus-streaming-email`, opcional)

Necessário só para a função de códigos de streaming. O código fica no repositório [`usedomus/domus-email`](https://github.com/usedomus/domus-email).

```bash
supabase secrets set STREAMING_INTAKE_SECRET=<valor>
git clone https://github.com/usedomus/domus-email.git && cd domus-email
npm install && npm run test:parsers
npx wrangler secret put STREAMING_INTAKE_SECRET --config wrangler.toml --name domus-streaming-email
npm run deploy
```

Depois, no painel da Cloudflare: Email Routing › Routing rules › **Catch-all** › Send to a Worker › `domus-streaming-email`. Passo a passo e adaptação para outro domínio em [Cloudflare › domus-streaming-email](./cloudflare.md#domus-streaming-email-códigos-de-streaming).

### 10.5 Fechar o cadastro de novos usuários

O parâmetro `signups_enabled` da tabela `public.app_settings` abre ou fecha o cadastro. Fechado, ninguém cria conta nova (nem por e-mail nem pelo Google). Quem já tem conta continua entrando normalmente, e o **convite para um espaço** (Configurações › Membros) continua funcionando.

Quem barra é o hook **Before User Created** do Supabase Auth (`public.hook_before_user_created`). Local, ele já vem ligado no `supabase/config.toml`. Em produção, ligue uma vez no painel: Authentication › Hooks › **Before User Created** › Postgres › schema `public`, função `hook_before_user_created`.

No SQL Editor:

```sql
-- fechar
update public.app_settings set value = 'false' where key = 'signups_enabled';
-- abrir
update public.app_settings set value = 'true' where key = 'signups_enabled';
```

Com o cadastro fechado, a tela de login esconde o "Cadastrar", a de cadastro mostra o aviso, e a API responde 403 "Novos cadastros estão fechados no momento." A tabela não é lida pelo app: o front só chama a função `signups_open()`, que devolve verdadeiro ou falso.

## 11. Troubleshooting

- **App não sobe / erro "supabaseUrl is required"**: falta `.env.local` (seção 4) ou
  o dev server não foi reiniciado depois de criá-lo — variáveis `VITE_*` só são lidas
  no boot do Vite.
- **Login com Google dá erro de `redirect_uri_mismatch`**: a Authorized redirect URI
  cadastrada no Google (seção 5.1.5) não bate com a URL de callback do Supabase Auth
  que está sendo usado (local `54321` vs produção `*.supabase.co`) — confere qual
  ambiente o app tá apontando (`VITE_SUPABASE_URL`) e garante que o Google tem a URI
  de callback **desse** ambiente cadastrada.
- **`supabase start` trava ou porta ocupada**: outra instância do Supabase local já
  tá rodando (`docker ps | grep supabase`) — usa `supabase stop` nela antes, ou roda
  esse projeto com `--workdir` apontando pra ele se tiver múltiplos projetos Supabase
  locais na máquina.
- **Cato não responde / pede chave de IA**: normal sem `OPENROUTER_API_KEY`
  configurada por workspace — ver seção 9, não é bug nem depende de secret de
  instalação.

## 12. App Android (Flutter)

O app Android fica no repositório separado [`domus-app`](https://github.com/usedomus/domus-app): Flutter com cabeçalho, navegação e login nativos, carregando as telas deste app web dentro de um WebView. Como funciona, os recursos nativos e como rodar e distribuir estão na seção [App Android](./app/visao-geral.md).

O APK oficial só funciona com `my.usedomus.app`. Para usar o app com a sua instalação, compile o app com o endereço do seu servidor, como explica [Usar com o seu próprio servidor](./app/desenvolvimento.md#usar-com-o-seu-próprio-servidor).
