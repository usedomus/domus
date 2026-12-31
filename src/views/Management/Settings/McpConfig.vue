<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="min-w-0 flex-1 basis-72 text-sm text-gray-500 dark:text-gray-400">Quem acessa o Domus de fora do app, e o que cada um pode fazer.</p>
        <Button variant="primary" size="sm" icon="plus" class="h-11" :on-click="openCreate">Novo token</Button>
      </div>

      <!-- Acessos: apps OAuth e tokens numa lista só -->
      <PageCard>
        <template #header>
          <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Acessos ativos</h3>
          <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">A mudança de permissão vale já na próxima chamada, sem reconectar.</p>
        </template>

        <LoadingSpinner v-if="loading || oauthLoading" size="md" />
        <p v-else-if="!accesses.length" class="text-sm text-gray-600 dark:text-gray-300">Nenhum acesso ainda. Veja abaixo como conectar o Claude, o n8n ou outro cliente MCP.</p>
        <ul v-else class="divide-y divide-gray-200 dark:divide-gray-800">
          <li v-for="a in accesses" :key="a.key" class="space-y-3 py-4 first:pt-0 last:pb-0">
            <div class="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div class="min-w-0 flex-1 basis-72">
                <p class="flex flex-wrap items-baseline gap-x-2.5">
                  <span class="break-words text-sm font-semibold text-gray-800 dark:text-white/90">{{ a.name }}</span>
                  <span class="text-xs text-gray-500 dark:text-gray-400">{{ a.kind === 'app' ? 'App conectado' : 'Token' }}</span>
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ a.meta }}</p>
              </div>
              <div class="flex gap-1 rounded-xl bg-gray-100 p-1 dark:bg-white/[0.06]" role="group" :aria-label="`Permissão de ${a.name}`">
                <button
                  type="button"
                  :aria-pressed="!a.canWrite"
                  :disabled="savingKey === a.key"
                  class="h-11 whitespace-nowrap rounded-lg px-3.5 text-sm font-medium disabled:opacity-60"
                  :class="a.canWrite ? 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200' : 'bg-white text-gray-900 shadow-theme-xs dark:bg-gray-700 dark:text-white'"
                  @click="a.canWrite ? setAccess(a, false) : (askingKey = null)"
                >Só leitura</button>
                <button
                  type="button"
                  :aria-pressed="a.canWrite"
                  :disabled="savingKey === a.key"
                  class="h-11 whitespace-nowrap rounded-lg px-3.5 text-sm font-medium disabled:opacity-60"
                  :class="a.canWrite ? 'bg-brand-100 text-brand-900 dark:bg-brand-500/25 dark:text-brand-200' : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'"
                  @click="askingKey = a.canWrite ? null : a.key"
                >Leitura e escrita</button>
              </div>
              <button
                type="button"
                class="h-11 min-w-28 rounded-lg border border-red-300 px-3 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10"
                :aria-label="`${a.kind === 'app' ? 'Desconectar' : 'Revogar'} ${a.name}`"
                @click="askRevoke(a)"
              >{{ a.kind === 'app' ? 'Desconectar' : 'Revogar' }}</button>
            </div>
            <div v-if="askingKey === a.key" role="alert" class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-500/10 px-4 py-3">
              <p class="min-w-0 flex-1 basis-72 text-sm text-gray-800 dark:text-brand-100">{{ a.name }} vai poder criar, editar e apagar dados do espaço {{ a.workspace }} na hora, sem confirmação do Domus.</p>
              <div class="flex gap-2">
                <Button variant="outline" size="sm" class="h-11" :on-click="() => { askingKey = null }">Cancelar</Button>
                <Button variant="primary" size="sm" class="h-11" :disabled="savingKey === a.key" :on-click="() => setAccess(a, true)">Liberar escrita</Button>
              </div>
            </div>
          </li>
        </ul>

        <div v-if="revokedTokens.length" class="mt-4 border-t border-gray-200 pt-2 dark:border-gray-800">
          <DisclosureButton :open="showRevoked" :label="`Tokens revogados (${revokedTokens.length})`" controls="mcp-revoked" @toggle="showRevoked = !showRevoked" />
          <ul v-if="showRevoked" id="mcp-revoked" class="space-y-1 px-1 pb-1 text-sm text-gray-500 dark:text-gray-400">
            <li v-for="t in revokedTokens" :key="t.id">{{ t.name }} · {{ t.token_prefix }}… · revogado em {{ formatDate(t.revoked_at!) }}</li>
          </ul>
        </div>
        <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">Tokens: só os seus, deste espaço. Apps conectados: de todos os seus espaços. Se você sair de um espaço, o acesso a ele para de funcionar.</p>
      </PageCard>

      <div class="grid items-start gap-5 xl:grid-cols-[3fr_2fr]">
        <!-- Conectar -->
        <PageCard bare>
          <div class="space-y-4">
            <div>
              <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Conectar um cliente</h3>
              <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Escolha onde você vai usar o Domus.</p>
            </div>
            <McpClientTabs v-model="helpClient" :clients="HELP_CLIENTS" />
            <div class="space-y-1.5">
              <label for="mcp-url" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Endereço do servidor</label>
              <div class="flex flex-col gap-2 sm:flex-row">
                <input
                  id="mcp-url"
                  :value="serverUrl"
                  readonly
                  class="h-11 w-full min-w-0 flex-1 rounded-lg border border-gray-300 bg-gray-50 px-3 font-mono text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
                  @focus="($event.target as HTMLInputElement).select()"
                />
                <Button variant="outline" size="sm" class="h-11" :on-click="() => copy(serverUrl, 'Endereço copiado.')">Copiar</Button>
              </div>
            </div>
            <ol v-if="helpClient === 'claude'" class="list-decimal space-y-2 ps-5 text-sm text-gray-600 dark:text-gray-300">
              <li v-for="step in OAUTH_STEPS" :key="step">{{ step }}</li>
            </ol>
            <template v-else>
              <p class="text-sm text-gray-600 dark:text-gray-300">Crie um token e troque {{ MCP_TOKEN_PLACEHOLDER }} por ele. O token só aparece uma vez, na criação.</p>
              <pre class="overflow-x-auto whitespace-pre-wrap break-all rounded-xl border border-gray-200 bg-gray-50 p-4 font-mono text-xs leading-relaxed text-gray-800 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200">{{ helpSnippet }}</pre>
              <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p class="text-xs text-gray-500 dark:text-gray-400">{{ MCP_CLIENT_HINT[helpClient] }}</p>
                <Button variant="outline" size="sm" :on-click="() => copy(helpSnippet, 'Copiado.')">Copiar</Button>
              </div>
            </template>
          </div>
        </PageCard>

        <!-- Permissões -->
        <PageCard bare>
          <div class="space-y-5 text-sm text-gray-600 dark:text-gray-300">
            <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">O que cada permissão libera</h3>
            <div class="space-y-1">
              <h4 class="font-semibold text-gray-800 dark:text-white/90">Só leitura</h4>
              <p>Consulta saldos, lançamentos, faturas, A pagar, orçamentos, agenda, compras e receitas. Não muda nada.</p>
            </div>
            <div class="space-y-1">
              <h4 class="font-semibold text-gray-800 dark:text-white/90">Leitura e escrita</h4>
              <p>Também cria, edita e apaga, dentro do seu papel no espaço. Grava na hora: quem pede confirmação é o cliente, não o Domus. Lançamentos feitos por aqui aparecem com origem <strong>Integração (MCP)</strong>.</p>
            </div>
            <div class="space-y-2 border-t border-gray-200 pt-4 dark:border-gray-800">
              <h4 class="font-semibold text-gray-800 dark:text-white/90">Se o agente tentar gravar sem permissão</h4>
              <p>Nada é gravado e ele recebe um erro dizendo que o acesso é só de leitura e que você pode mudar a permissão aqui.</p>
            </div>
          </div>
        </PageCard>
      </div>
    </div>

    <!-- Novo token -->
    <BaseModal :show="createModal.show && !created" size="md" title="Novo token" :footer-close="false" @close="closeCreate">
      <form class="space-y-5" @submit.prevent="submitCreate">
        <label class="block space-y-1.5">
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Nome</span>
          <input
            ref="nameInput"
            v-model="createModal.name"
            maxlength="60"
            required
            placeholder="Ex.: Claude Code — notebook"
            class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90"
          />
          <span class="block text-xs text-gray-500 dark:text-gray-400">Pra você saber depois qual cliente usa esse token.</span>
        </label>
        <div class="space-y-2">
          <span class="text-xs text-gray-500 dark:text-gray-400">Sugestões</span>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="s in NAME_SUGGESTIONS"
              :key="s"
              type="button"
              class="h-9 rounded-full border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
              @click="createModal.name = s"
            >{{ s }}</button>
          </div>
        </div>
        <McpPermissionPicker
          v-model="createModal.canWrite"
          legend="Permissão"
          read-desc="Consulta tudo que você vê. Se tentar gravar, recebe um erro."
          write-desc="Também cria, edita e apaga, na hora e sem confirmação do Domus. Use só com cliente em que você confia."
        />
        <div class="space-y-2 rounded-xl bg-gray-50 p-4 text-sm dark:bg-white/[0.03]">
          <p class="text-gray-700 dark:text-gray-200"><strong>Espaço:</strong> {{ currentWorkspace?.name }} <span class="text-gray-500 dark:text-gray-400">— o token só enxerga este espaço</span></p>
          <p class="text-gray-500 dark:text-gray-400">O token aparece uma única vez, logo depois de criar. Guarde num lugar seguro.</p>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button variant="outline" size="sm" icon="cancel" :on-click="closeCreate">Cancelar</Button>
          <Button variant="primary" size="sm" icon="save" :disabled="createModal.saving || !createModal.name.trim()" :on-click="submitCreate">
            {{ createModal.saving ? 'Criando...' : 'Criar token' }}
          </Button>
        </div>
      </template>
    </BaseModal>

    <!-- Token criado -->
    <BaseModal :show="!!created" size="lg" :title="created ? `Token criado — ${created.name}` : ''" :footer-close="false" @close="finishCreated">
      <div v-if="created" class="space-y-5">
        <div class="space-y-2">
          <p class="rounded-lg border border-brand-500/40 bg-brand-500/10 px-3 py-2.5 text-sm text-brand-700 dark:text-brand-300">
            Copie agora: depois de fechar esta janela o token não aparece de novo.
          </p>
          <div class="flex flex-col gap-2 sm:flex-row">
            <label class="min-w-0 flex-1">
              <span class="sr-only">Token</span>
              <input
                :value="created.token"
                readonly
                class="h-12 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 font-mono text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                @focus="($event.target as HTMLInputElement).select()"
              />
            </label>
            <Button variant="primary" size="sm" class="h-12" :on-click="() => copy(created!.token, 'Token copiado.')">Copiar token</Button>
          </div>
        </div>
        <div class="space-y-3">
          <p class="text-sm font-semibold text-gray-800 dark:text-white/90">Conectar — já com o token</p>
          <McpClientTabs v-model="createdClient" :clients="MCP_CLIENTS" />
          <pre class="overflow-x-auto whitespace-pre-wrap break-all rounded-xl border border-gray-200 bg-gray-50 p-4 font-mono text-xs leading-relaxed text-gray-800 dark:border-gray-800 dark:bg-gray-950 dark:text-gray-200">{{ createdSnippet }}</pre>
          <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p class="text-xs text-gray-500 dark:text-gray-400">{{ MCP_CLIENT_HINT[createdClient] }}</p>
            <Button variant="outline" size="sm" :on-click="() => copy(createdSnippet, 'Copiado.')">Copiar</Button>
          </div>
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end">
          <Button variant="primary" size="sm" :on-click="finishCreated">Já copiei, fechar</Button>
        </div>
      </template>
    </BaseModal>

    <ConfirmModal
      :show="!!revokeTarget"
      title="Revogar token?"
      :message="revokeTarget ? `${revokeTarget.name} (${revokeTarget.token_prefix}…) perde o acesso na hora. Lançamentos já feitos por ele continuam no Domus. Pra reconectar, crie um token novo.` : ''"
      confirm-label="Revogar"
      confirming-label="Revogando..."
      :loading="revoking"
      @cancel="revokeTarget = null"
      @confirm="confirmRevoke"
    />

    <ConfirmModal
      :show="!!oauthRevokeTarget"
      title="Desconectar app?"
      :message="oauthRevokeTarget ? `${oauthRevokeTarget.client_name || 'O app'} perde o acesso ao Domus. Lançamentos já feitos por ele continuam. Pra voltar, conecte de novo pelo Claude.` : ''"
      confirm-label="Desconectar"
      confirming-label="Desconectando..."
      :loading="oauthRevoking"
      @cancel="oauthRevokeTarget = null"
      @confirm="confirmOAuthRevoke"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Configurações › Integrações (MCP) — mockup "Domus — Integrações MCP".
// Quem acessa o servidor MCP (supabase/functions/mcp): apps OAuth e tokens
// pessoais, cada um só leitura ou leitura e escrita; instruções por cliente.
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import DisclosureButton from '@/components/ui/DisclosureButton.vue';
import McpClientTabs from '@/components/settings/McpClientTabs.vue';
import McpPermissionPicker from '@/components/settings/McpPermissionPicker.vue';
import { useNotification } from '@/composables/useNotification';
import { useWorkspaceStore } from '@/stores/workspace';
import {
  createMcpToken,
  listMcpTokens,
  MCP_CLIENT_HINT,
  MCP_CLIENTS,
  MCP_TOKEN_PLACEHOLDER,
  mcpClientSnippet,
  mcpServerUrl,
  relativeTime,
  revokeMcpToken,
  setMcpTokenAccess,
  type McpClient,
  type McpToken,
} from '@/composables/useMcpTokens';
import { listMcpOAuthApps, revokeMcpOAuthApp, setMcpOAuthAccess, type McpOAuthApp } from '@/composables/useMcpOAuthApps';

const currentPageTitle = ref('Integrações (MCP)');
const { success, error: notifyError } = useNotification();
const { currentWorkspace } = storeToRefs(useWorkspaceStore());

const NAME_SUGGESTIONS = ['Claude Code', 'Claude Desktop', 'n8n'];
const serverUrl = mcpServerUrl();
const tokens = ref<McpToken[]>([]);
const loading = ref(true);

// Claude no navegador/celular entra por OAuth, sem token; os outros usam token.
const HELP_CLIENTS: { value: 'claude' | McpClient; label: string }[] = [{ value: 'claude', label: 'Claude' }, ...MCP_CLIENTS];
const helpClient = ref<'claude' | McpClient>('claude');
const helpSnippet = computed(() => (helpClient.value === 'claude' ? '' : mcpClientSnippet(helpClient.value, serverUrl, MCP_TOKEN_PLACEHOLDER)));

const createModal = ref({ show: false, name: '', canWrite: false, saving: false });
const nameInput = ref<HTMLInputElement | null>(null);
const created = ref<{ name: string; token: string } | null>(null);
const createdClient = ref<McpClient>('claude-code');
const createdSnippet = computed(() => (created.value ? mcpClientSnippet(createdClient.value, serverUrl, created.value.token) : ''));

const revokeTarget = ref<McpToken | null>(null);
const revoking = ref(false);

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const usage = (a: { last_used_at: string | null; use_count: number }) =>
  `${a.last_used_at ? 'usado ' : ''}${relativeTime(a.last_used_at)}${a.use_count ? ` · ${a.use_count} ${a.use_count === 1 ? 'chamada' : 'chamadas'}` : ''}`;

const copy = async (value: string, message: string) => {
  try {
    await navigator.clipboard.writeText(value);
    success('Copiado', message);
  } catch {
    notifyError('Erro', 'Não deu pra copiar — selecione o texto e copie manualmente.');
  }
};

const fetchTokens = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    tokens.value = await listMcpTokens(currentWorkspace.value.id);
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar os tokens.');
  } finally {
    loading.value = false;
  }
};

const openCreate = async () => {
  createModal.value = { show: true, name: '', canWrite: false, saving: false };
  await nextTick();
  nameInput.value?.focus();
};
const closeCreate = () => { createModal.value.show = false; };

const submitCreate = async () => {
  if (!currentWorkspace.value || !createModal.value.name.trim() || createModal.value.saving) return;
  createModal.value.saving = true;
  try {
    const name = createModal.value.name.trim();
    const result = await createMcpToken(currentWorkspace.value.id, name, createModal.value.canWrite);
    created.value = { name, token: result.token };
    createdClient.value = name.toLowerCase().includes('desktop') ? 'claude-desktop' : name.toLowerCase().includes('n8n') ? 'other' : 'claude-code';
    createModal.value.show = false;
    await fetchTokens();
  } catch (err: unknown) {
    notifyError('Erro', (err as { message?: string })?.message || 'Não foi possível criar o token.');
  } finally {
    createModal.value.saving = false;
  }
};

// O texto do token some da memória ao fechar.
const finishCreated = () => { created.value = null; };

const confirmRevoke = async () => {
  if (!revokeTarget.value) return;
  revoking.value = true;
  try {
    await revokeMcpToken(revokeTarget.value.id);
    success('Revogado', `${revokeTarget.value.name} perdeu o acesso.`);
    revokeTarget.value = null;
    await fetchTokens();
  } catch (err: unknown) {
    notifyError('Erro', (err as { message?: string })?.message || 'Não foi possível revogar.');
  } finally {
    revoking.value = false;
  }
};

// OAuth (claude.ai): apps conectados de todos os espaços da pessoa.
const OAUTH_STEPS = [
  'No Claude: Configurações › Conectores › Adicionar conector personalizado.',
  'Use o nome "Domus" e o endereço acima. Não precisa de token.',
  'Clique em Conectar, entre no Domus e escolha o espaço e a permissão.',
];
const oauthApps = ref<McpOAuthApp[]>([]);
const oauthLoading = ref(true);
const oauthRevokeTarget = ref<McpOAuthApp | null>(null);
const oauthRevoking = ref(false);

const fetchOAuthApps = async () => {
  oauthLoading.value = true;
  try {
    oauthApps.value = await listMcpOAuthApps();
  } catch (err: unknown) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar os apps conectados.');
  } finally {
    oauthLoading.value = false;
  }
};

const confirmOAuthRevoke = async () => {
  if (!oauthRevokeTarget.value) return;
  oauthRevoking.value = true;
  try {
    await revokeMcpOAuthApp(oauthRevokeTarget.value.client_id);
    success('Desconectado', `${oauthRevokeTarget.value.client_name || 'O app'} perdeu o acesso.`);
    oauthRevokeTarget.value = null;
    await fetchOAuthApps();
  } catch (err: unknown) {
    notifyError('Erro', (err as { message?: string })?.message || 'Não foi possível desconectar.');
  } finally {
    oauthRevoking.value = false;
  }
};

interface McpAccess { key: string; kind: 'app' | 'token'; id: string; name: string; workspace: string; meta: string; canWrite: boolean }

const accesses = computed<McpAccess[]>(() => {
  const workspace = currentWorkspace.value?.name ?? '—';
  return [
    ...oauthApps.value.map((app): McpAccess => ({
      key: `app:${app.client_id}`, kind: 'app', id: app.client_id, name: app.client_name || 'App conectado', workspace: app.workspace_name ?? '—', canWrite: app.can_write,
      meta: `Espaço ${app.workspace_name ?? '—'} · conectado em ${formatDate(app.created_at)} · ${usage(app)}`,
    })),
    ...tokens.value.filter((t) => !t.revoked_at).map((t): McpAccess => ({
      key: `token:${t.id}`, kind: 'token', id: t.id, name: t.name, workspace, canWrite: t.can_write,
      meta: `Espaço ${workspace} · ${t.token_prefix}… · criado em ${formatDate(t.created_at)} · ${usage(t)}`,
    })),
  ];
});
const revokedTokens = computed(() => tokens.value.filter((t) => t.revoked_at));
const showRevoked = ref(false);
const askingKey = ref<string | null>(null);
const savingKey = ref<string | null>(null);

const setAccess = async (access: McpAccess, canWrite: boolean) => {
  if (savingKey.value) return;
  savingKey.value = access.key;
  try {
    if (access.kind === 'app') {
      await setMcpOAuthAccess(access.id, canWrite);
      oauthApps.value = oauthApps.value.map((a) => (a.client_id === access.id ? { ...a, can_write: canWrite } : a));
    } else {
      await setMcpTokenAccess(access.id, canWrite);
      tokens.value = tokens.value.map((t) => (t.id === access.id ? { ...t, can_write: canWrite } : t));
    }
    askingKey.value = null;
    success('Permissão alterada', `${access.name}: ${canWrite ? 'leitura e escrita' : 'só leitura'}.`);
  } catch (err: unknown) {
    notifyError('Erro', (err as { message?: string })?.message || 'Não foi possível mudar a permissão.');
  } finally {
    savingKey.value = null;
  }
};

const askRevoke = (access: McpAccess) => {
  if (access.kind === 'app') oauthRevokeTarget.value = oauthApps.value.find((a) => a.client_id === access.id) ?? null;
  else revokeTarget.value = tokens.value.find((t) => t.id === access.id) ?? null;
};

watch(() => currentWorkspace.value?.id, fetchTokens);
onMounted(() => {
  void fetchTokens();
  void fetchOAuthApps();
});
</script>
