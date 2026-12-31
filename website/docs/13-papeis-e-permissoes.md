# Papéis e permissões

Quatro papéis por espaço (`workspace_members.role`): **Proprietário** (`owner`, quem criou ou recebeu a propriedade), **Administrador** (`admin`), **Membro** (`member`) e **Visualizador** (`viewer`).

## Matriz

| Área | Proprietário | Admin | Membro | Visualizador |
|---|---|---|---|---|
| **Finanças** — lançamentos (de qualquer pessoa), contas, cartões, faturas, categorias de despesa/receita, tags (renomear/apagar), regras, orçamentos, assinaturas, objetivos, instituições | ✏️ | ✏️ | ✏️ | 👁 |
| **A conferir** (notificações do celular: lançar, ignorar) | ✏️ | ✏️ | ✏️ | 👁 |
| **Casa** — lista de compras, receitas (Cozinha), estoque completo, seções (categorias de estoque), criar tag, agenda (eventos **sem custo**) | ✏️ | ✏️ | ✏️ | ✏️ |
| **Memória do Cato** (tela) | ✏️ | ✏️ | ✏️ | 👁 (o Cato grava as dele) |
| **Cato / Telegram / MCP** | tudo | tudo | tudo | consultas + casa + memória; pedido financeiro é recusado com explicação |
| **Integrações pessoais** — próprio Telegram, próprio token MCP, própria Google Agenda | ✅ | ✅ | ✅ | ✅ (herdam o papel) |
| **Configurações do espaço** — nome, modo do Cato, objetivos financeiros | ✏️ | ✏️ | 👁 | 👁 |
| **Membros** — convidar, mudar papel, remover, banir | todos | só membros e visualizadores | — | — |
| **Tornar alguém administrador** | ✅ | — | — | — |
| **Chave de IA** (credenciais) | ✅ | — | — | — |
| **Excluir o espaço / transferir a propriedade** | ✅ | — | — | — |

Notas:
- O proprietário não é alterado, removido nem sai do espaço — antes, **transfere a propriedade** para um administrador (Configurações › Membros › detalhes do admin). O antigo dono vira administrador.
- Qualquer papel exceto o proprietário pode **sair do espaço**.
- Notificações e preferências são de cada pessoa (não do espaço).

## Regra para funcionalidades novas

Todo recurso novo nasce em uma faixa, com teste de papel em `tests/sql/roles_simulation.sql`:

| Faixa | Quem grava | Como aplicar |
|---|---|---|
| **Dados financeiros** | Membro+ | RLS: leitura `is_workspace_member`, escrita `can_write_finance`; RPC SECURITY DEFINER checa `can_write_finance`; front `v-role="'finance'"`; Cato: fora de `VIEWER_TOOLS` |
| **Casa** | todos | RLS `is_workspace_member`; ferramenta do Cato em `VIEWER_TOOLS` |
| **Configuração / integração do espaço** | Admin+ | `is_workspace_admin`; rota `meta.requires: 'admin'` |
| **Custo ou acesso a banco** | Proprietário | `is_workspace_owner`; rota `meta.requires: 'owner'` |

A lista do Visualizador no Cato (`_shared/cato-roles.ts`) é de **permitidos**: ferramenta nova fica bloqueada pra ele até ser classificada.

## Onde está aplicado

**Banco** (migration `20260929040000_workspace_roles.sql`) — a garantia real:
- Funções `workspace_role`, `can_write_finance`, `is_workspace_admin`, `is_workspace_owner`.
- RLS das tabelas financeiras: leitura para membros, escrita para Membro+. `categories` do tipo `estoque` e criação de `tags` ficam livres (casa).
- `workspaces`: editar Admin+, excluir proprietário.
- RPCs SECURITY DEFINER de finanças (regras, A conferir, contas, cartões) trocam `is_workspace_member` por `can_write_finance`. As SECURITY INVOKER herdam a RLS.
- `transfer_workspace_ownership(workspace, novo_dono)`.

**Edge functions**:
- `chat`, `telegram-webhook`, `mcp`: ferramentas, executores e confirmações filtrados pelo papel (`_shared/cato-roles.ts`); o Visualizador recebe no prompt o que pode fazer. Evento com custo é finanças; apagar evento pelo Visualizador não apaga a despesa ligada.
- `categorize-pending-transactions`, `suggest-tags-pending-transactions`, `import-transactions`: Membro+.
- `google-calendar`: custo de evento é Membro+ (o Visualizador edita o evento sem mexer na despesa); desconectar uma conta é de quem conectou ou Admin+.
- `ai-provider-settings`, `openrouter-credentials`: proprietário.
- `manage-members`: regra `memberManagementError` (`_shared/tenant-guard.ts`).

**Front**:
- `useWorkspaceStore().currentRole` (lido do banco) e `useWorkspaceRole()`.
- Diretiva `v-role="'finance' | 'admin' | 'owner'"` esconde ações; `EntityDetailModal` recebe `requires`.
- Rotas com `meta.requires` (criar/editar finanças, editar espaço, telas do proprietário) redirecionam com aviso.
- `PageAddButton` some nas telas de finanças pro Visualizador; aviso "só leitura" no topo dessas telas.
- Erro de permissão do banco vira "Seu papel neste espaço não permite essa alteração" (`src/lib/supabase.ts`).

## Testes

- `tests/sql/roles_simulation.sql` — proprietário, admin, membro e visualizador em cada faixa (75 cenários).
- `supabase/functions/_shared/cato-roles.test.ts` — ferramentas e confirmações por papel.
- `supabase/functions/_shared/tenant-guard.test.ts` — quem gerencia quem.
