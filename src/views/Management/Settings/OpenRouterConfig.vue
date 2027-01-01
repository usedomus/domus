<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle" />

    <LoadingSpinner v-if="loadingStatus" size="md" />

    <div v-else class="space-y-6">
      <!-- ─── Provedor ─── -->
      <PageCard title="Provedor">
        <p class="-mt-2 mb-4 text-sm text-gray-500 dark:text-gray-400">Por onde passam as funções de IA do Domus (Cato, categorização, análises).</p>
        <div class="grid grid-cols-1 gap-4" :class="router.allowed ? 'lg:grid-cols-2' : ''">
          <!-- OpenRouter -->
          <div
            class="flex flex-col gap-3 rounded-xl border p-4"
            :class="provider === 'openrouter' ? 'border-2 border-brand-500 bg-brand-500/5' : 'border-gray-200 dark:border-gray-700'"
          >
            <label class="flex items-center gap-3" :class="canManage ? 'cursor-pointer' : ''">
              <input v-if="router.allowed" v-model="provider" type="radio" value="openrouter" :disabled="!canManage" class="h-4 w-4 accent-brand-500" />
              <span class="text-base font-semibold text-gray-900 dark:text-white">OpenRouter</span>
              <span class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">Padrão do Domus</span>
            </label>
            <p class="text-sm text-gray-500 dark:text-gray-400">Modelos escolhidos pelo Domus, com reservas automáticas. Custo cobrado na sua conta OpenRouter.</p>

            <div v-if="openRouter.configured && !editingKey" class="flex flex-wrap items-center justify-between gap-2">
              <span class="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                ✓ Chave configurada{{ openRouter.updatedAt ? ` desde ${formatDate(openRouter.updatedAt)}` : '' }}
              </span>
              <div v-if="canManage" class="flex gap-2">
                <Button variant="outline" size="sm" :on-click="() => (editingKey = true)" icon="edit">Trocar chave</Button>
                <Button variant="outline" size="sm" :on-click="() => (confirmRemoveKey = true)" icon="delete">Remover</Button>
              </div>
            </div>
            <form v-else-if="canManage" class="space-y-3" @submit.prevent="saveKey">
              <label for="or-key" class="block text-sm font-medium text-gray-700 dark:text-gray-300">Chave da OpenRouter</label>
              <div class="relative">
                <input
                  id="or-key"
                  v-model="keyForm"
                  :type="showKey ? 'text' : 'password'"
                  required
                  placeholder="sk-or-v1-..."
                  class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 pr-20 text-sm focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                />
                <button type="button" class="absolute inset-y-0 right-0 px-3 text-sm text-gray-400 hover:text-gray-600 dark:hover:text-gray-300" @click="showKey = !showKey">
                  {{ showKey ? 'Ocultar' : 'Mostrar' }}
                </button>
              </div>
              <div class="flex justify-end gap-2">
                <Button v-if="openRouter.configured" type="button" variant="outline" size="sm" icon="cancel" :on-click="() => (editingKey = false)">Cancelar</Button>
                <Button type="submit" variant="primary" size="sm" icon="save" :disabled="savingKey">{{ savingKey ? 'Validando…' : 'Salvar chave' }}</Button>
              </div>
            </form>
            <p v-else class="text-sm text-gray-500 dark:text-gray-400">Sem chave. Só owner/admin do workspace pode cadastrar.</p>
          </div>

          <!-- 9Router: só nos espaços liberados (ROUTER_WORKSPACE_IDS) -->
          <div
            v-if="router.allowed"
            class="flex flex-col gap-3 rounded-xl border p-4"
            :class="provider === '9router' ? 'border-2 border-brand-500 bg-brand-500/5' : router.configured ? 'border-gray-200 dark:border-gray-700' : 'border-dashed border-gray-300 dark:border-gray-700'"
          >
            <label class="flex items-center gap-3" :class="canManage && router.configured ? 'cursor-pointer' : ''">
              <input v-model="provider" type="radio" value="9router" :disabled="!canManage || !router.configured" class="h-4 w-4 accent-brand-500" />
              <span class="text-base font-semibold text-gray-900 dark:text-white">9Router</span>
              <span class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">{{ router.configured ? 'Seu servidor' : 'Não configurado' }}</span>
            </label>
            <p class="text-sm text-gray-500 dark:text-gray-400">
              Use o seu próprio <a href="https://github.com/decolua/9router" target="_blank" rel="noopener noreferrer" class="text-brand-600 hover:underline dark:text-brand-400">9Router</a>
              para escolher o modelo de cada tarefa — inclusive modelos grátis, da sua assinatura ou do próprio OpenRouter.
            </p>
            <template v-if="router.configured">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  ✓ {{ modelOptions.length }} modelos · {{ comboOptions.length }} combos
                </span>
                <div v-if="canManage" class="flex gap-2">
                  <Button variant="outline" size="sm" :on-click="() => (showConnect = true)" icon="edit">Editar conexão</Button>
                  <Button variant="outline" size="sm" :on-click="() => (confirmRemoveRouter = true)" icon="unlink">Desconectar</Button>
                </div>
              </div>
              <p class="truncate text-xs text-gray-400">{{ router.baseUrl }}<template v-if="router.checkedAt"> · lista de {{ formatDateTime(router.checkedAt) }}</template></p>
            </template>
            <Button v-else-if="canManage" variant="outline" size="sm" class="self-start" :on-click="() => (showConnect = true)" icon="link">Conectar meu 9Router</Button>
          </div>
        </div>
      </PageCard>

      <!-- ─── Modelo por tarefa ─── -->
      <PageCard title="Modelo por tarefa">
        <p class="-mt-2 mb-4 text-sm text-gray-500 dark:text-gray-400">
          <template v-if="usingRouter">Cada tarefa exige recursos diferentes — use "Testar" para confirmar que o modelo dá conta.</template>
          <template v-else>Com o OpenRouter, o Domus usa os modelos abaixo com reservas automáticas.<template v-if="router.allowed"> Para escolher, conecte um 9Router.</template></template>
        </p>

        <div class="space-y-3">
          <div
            v-for="task in TASKS"
            :key="task.key"
            class="grid grid-cols-1 items-center gap-3 rounded-xl border p-3.5 md:grid-cols-[1fr_1.4fr_1.2fr]"
            :class="missingModel(task.key) ? 'border-amber-500/50' : 'border-gray-200 dark:border-gray-800'"
          >
            <div>
              <p class="text-sm font-semibold text-gray-900 dark:text-white">{{ task.label }}</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">{{ task.description }}</p>
              <div class="mt-1.5 flex flex-wrap gap-1">
                <span v-for="req in task.requires" :key="req" class="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500 dark:bg-gray-800 dark:text-gray-400">{{ req }}</span>
              </div>
            </div>

            <div v-if="routerTask(task.key)">
              <label :for="`model-${task.key}`" class="sr-only">Modelo para {{ task.label }}</label>
              <select
                :id="`model-${task.key}`"
                v-model="taskModels[task.key]"
                :disabled="!canManage"
                class="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              >
                <option :value="null">Padrão do Domus (OpenRouter: {{ shortModels(defaults[task.key]) }})</option>
                <option v-if="missingModel(task.key)" :value="taskModels[task.key]">{{ taskModels[task.key] }} (indisponível)</option>
                <optgroup v-if="comboOptions.length" label="Combos do seu 9Router (reservas automáticas)">
                  <option v-for="combo in comboOptions" :key="combo" :value="combo">combo · {{ combo }}</option>
                </optgroup>
                <optgroup v-for="group in modelGroups" :key="group.provider" :label="`Modelos · ${group.provider}`">
                  <option v-for="model in group.models" :key="model" :value="model">{{ model }}</option>
                </optgroup>
              </select>
              <p v-if="missingModel(task.key)" class="mt-1 text-xs text-amber-600 dark:text-amber-400">
                Este modelo não aparece mais no seu 9Router{{ fallbackToOpenRouter ? ' — o Plano B usa o Padrão do Domus' : '' }}.
              </p>
            </div>
            <div v-else>
              <p class="text-sm text-gray-600 dark:text-gray-300">{{ shortModels(defaults[task.key], ' → ') }}</p>
              <p v-if="usingRouter" class="mt-1 text-xs text-gray-500 dark:text-gray-400">Com o Google Agenda conectado, o Cato usa só o OpenRouter.</p>
            </div>

            <div class="flex items-center gap-3">
              <Button v-if="canManage && (routerTask(task.key) || openRouter.configured)" variant="outline" size="sm" :disabled="testing[task.key]" :on-click="() => testTask(task.key)">
                {{ testing[task.key] ? 'Testando…' : 'Testar' }}
              </Button>
              <div v-if="testResults[task.key]" class="min-w-0 text-xs leading-relaxed">
                <p v-for="check in testResults[task.key]!.checks" :key="check.name" :class="check.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'">
                  {{ check.ok ? '✓' : '✗' }} {{ check.name }}<span v-if="check.detail" class="text-gray-500 dark:text-gray-400"> — {{ check.detail }}</span>
                </p>
                <p class="text-gray-400">{{ (testResults[task.key]!.latencyMs / 1000).toFixed(1) }} s</p>
              </div>
            </div>
          </div>

          <p class="flex items-start gap-2 rounded-xl bg-gray-50 p-3 text-sm text-gray-500 dark:bg-gray-800/50 dark:text-gray-400">
            <svg class="mt-0.5 h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            <span><strong class="text-gray-700 dark:text-gray-300">Busca por significado (embeddings)</strong> fica sempre no OpenRouter — trocar o modelo exigiria recalcular os vetores de todas as transações.</span>
          </p>
        </div>
      </PageCard>

      <!-- ─── Plano B ─── -->
      <PageCard v-if="usingRouter" title="Plano B">
        <label class="flex items-center justify-between gap-4" :class="canManage ? 'cursor-pointer' : ''">
          <span class="text-sm text-gray-600 dark:text-gray-300">
            Se o seu 9Router não responder, usar o OpenRouter (Padrão do Domus) para não parar o Cato e as análises.
            <span v-if="!openRouter.configured" class="block text-xs text-amber-600 dark:text-amber-400">Precisa da chave do OpenRouter configurada.</span>
          </span>
          <input v-model="fallbackToOpenRouter" type="checkbox" :disabled="!canManage" class="h-5 w-5 shrink-0 accent-brand-500" />
        </label>
      </PageCard>

      <div v-if="canManage && dirty" class="flex justify-end gap-3">
        <Button variant="outline" size="sm" icon="cancel" :on-click="resetForm">Descartar</Button>
        <Button variant="primary" size="sm" icon="save" :disabled="savingSettings" :on-click="saveSettings">{{ savingSettings ? 'Salvando…' : 'Salvar configuração' }}</Button>
      </div>

      <PageCard v-if="openRouter.configured || router.configured" title="Uso e custos">
        <p class="-mt-2 mb-4 text-sm text-gray-500 dark:text-gray-400">OpenRouter em US$ (custo real).<template v-if="router.allowed"> 9Router em tokens — o custo fica no painel do seu 9Router.</template></p>
        <AiUsagePanel :workspace-id="currentWorkspace?.id" :show-router="router.allowed" />
      </PageCard>

      <PageCard title="Como obter a chave do OpenRouter">
        <ol class="space-y-4">
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-gray-950">1</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Crie uma conta na OpenRouter</strong> em
              <a href="https://openrouter.ai" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">openrouter.ai</a>.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-gray-950">2</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Adicione créditos (recomendado)</strong> em
              <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">Settings → Credits</a> — libera limites maiores.
            </p>
          </li>
          <li class="flex gap-3">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-gray-950">3</span>
            <p class="text-sm text-gray-600 dark:text-gray-300">
              <strong>Crie uma chave</strong> em
              <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer" class="font-medium text-brand-500 hover:underline">openrouter.ai/keys</a> e cole no cartão OpenRouter acima.
            </p>
          </li>
        </ol>
      </PageCard>
    </div>

    <RouterConnectModal
      v-if="router.allowed"
      :show="showConnect"
      :workspace-id="currentWorkspace?.id ?? null"
      :initial-base-url="router.baseUrl"
      :has-saved-key="router.configured"
      :current-settings="{ provider: savedState.provider, taskModels: savedState.taskModels, fallbackToOpenRouter: savedState.fallbackToOpenRouter }"
      @close="showConnect = false"
      @saved="onRouterSaved"
    />

    <ConfirmModal
      :show="confirmRemoveKey"
      title="Remover chave do OpenRouter"
      message="Tarefas no Padrão do Domus e o Plano B ficam sem IA até cadastrar uma chave nova."
      confirm-label="Remover"
      confirming-label="Removendo..."
      :loading="removing"
      @cancel="confirmRemoveKey = false"
      @confirm="removeKey"
    />
    <ConfirmModal
      :show="confirmRemoveRouter"
      title="Desconectar 9Router"
      message="O Domus volta a usar o OpenRouter em todas as tarefas e a chave do 9Router é apagada do cofre."
      confirm-label="Desconectar"
      confirming-label="Desconectando..."
      :loading="removing"
      @cancel="confirmRemoveRouter = false"
      @confirm="removeRouter"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// Configurações → IA: provedor (OpenRouter padrão ou 9Router do usuário),
// modelo por tarefa, plano B e uso. Backend: edge function ai-provider-settings
// (+ openrouter-credentials para a chave do OpenRouter).
import { computed, onMounted, reactive, ref } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import AiUsagePanel from '@/components/settings/AiUsagePanel.vue';
import RouterConnectModal from '@/components/settings/RouterConnectModal.vue';
import { useNotification } from '@/composables/useNotification';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { useWorkspaceStore } from '@/stores/workspace';

type TaskKey = 'classification' | 'short_text' | 'chat' | 'search' | 'transcription' | 'monthly_report';

interface TestResult { ok: boolean; checks: { name: string; ok: boolean; detail?: string }[]; latencyMs: number }
interface ModelEntry { id: string; combo: boolean }
interface StatusResponse {
  canManage: boolean;
  provider: 'openrouter' | '9router';
  openrouter: { configured: boolean; updated_at: string | null };
  router: { allowed: boolean; configured: boolean; baseUrl: string | null; models: ModelEntry[]; checkedAt: string | null; chatBlocked: boolean };
  taskModels: Record<string, string | null>;
  fallbackToOpenRouter: boolean;
  defaults: Record<TaskKey, string[]>;
}

const TASKS: { key: TaskKey; label: string; description: string; requires: string[] }[] = [
  { key: 'classification', label: 'Classificação', description: 'Categorias, tags, estoque, insights do Dashboard', requires: ['JSON estruturado'] },
  { key: 'short_text', label: 'Textos curtos', description: 'Comentário do Cato na transação, instruções de categoria/tag', requires: ['texto'] },
  { key: 'chat', label: 'Cato', description: 'Chat e Telegram', requires: ['funções', 'imagem'] },
  { key: 'search', label: 'Busca e memória', description: 'Busca em linguagem natural, memória do Cato', requires: ['funções', 'JSON'] },
  { key: 'transcription', label: 'Transcrição de áudio', description: 'Mensagens de voz no Telegram (até 40 s)', requires: ['áudio'] },
  { key: 'monthly_report', label: 'Relatórios mensais', description: 'Relatório de gastos fixos do mês', requires: ['JSON estruturado', 'texto longo'] },
];

const currentPageTitle = ref('Inteligência Artificial');
const { success, error: notifyError } = useNotification();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);

const loadingStatus = ref(true);
const canManage = ref(false);
const openRouter = reactive({ configured: false, updatedAt: null as string | null });
const router = reactive({ allowed: false, chatBlocked: false, configured: false, baseUrl: null as string | null, checkedAt: null as string | null, models: [] as ModelEntry[] });
const defaults = ref<Record<TaskKey, string[]>>({ classification: [], short_text: [], chat: [], search: [], transcription: [], monthly_report: [] });

// Estado editável + último salvo (para "Descartar" e detectar mudança).
const provider = ref<'openrouter' | '9router'>('openrouter');
const taskModels = reactive<Record<TaskKey, string | null>>({ classification: null, short_text: null, chat: null, search: null, transcription: null, monthly_report: null });
const fallbackToOpenRouter = ref(true);
const savedState = reactive({ provider: 'openrouter', taskModels: {} as Record<string, string | null>, fallbackToOpenRouter: true });

const editingKey = ref(false);
const keyForm = ref('');
const showKey = ref(false);
const savingKey = ref(false);
const savingSettings = ref(false);
const removing = ref(false);
const confirmRemoveKey = ref(false);
const confirmRemoveRouter = ref(false);
const showConnect = ref(false);
const testing = reactive<Record<TaskKey, boolean>>({ classification: false, short_text: false, chat: false, search: false, transcription: false, monthly_report: false });
const testResults = reactive<Record<TaskKey, TestResult | null>>({ classification: null, short_text: null, chat: null, search: null, transcription: null, monthly_report: null });

const usingRouter = computed(() => provider.value === '9router' && router.configured);
// Com o Google Agenda conectado, o servidor manda o chat só pelo OpenRouter.
const routerTask = (task: TaskKey) => usingRouter.value && !(task === 'chat' && router.chatBlocked);
const comboOptions = computed(() => router.models.filter((m) => m.combo).map((m) => m.id));
const modelOptions = computed(() => router.models.filter((m) => !m.combo).map((m) => m.id));
// Agrupa por prefixo de provedor do 9Router ("kr/claude…" → "kr").
const modelGroups = computed(() => {
  const groups = new Map<string, string[]>();
  for (const id of modelOptions.value) {
    const prefix = id.split('/')[0];
    groups.set(prefix, [...(groups.get(prefix) || []), id]);
  }
  return [...groups.entries()].map(([groupProvider, models]) => ({ provider: groupProvider, models }));
});

const missingModel = (task: TaskKey) => {
  const selected = taskModels[task];
  return !!selected && routerTask(task) && !router.models.some((m) => m.id === selected);
};

const dirty = computed(() =>
  provider.value !== savedState.provider ||
  fallbackToOpenRouter.value !== savedState.fallbackToOpenRouter ||
  TASKS.some((t) => (taskModels[t.key] ?? null) !== (savedState.taskModels[t.key] ?? null)),
);

const shortModels = (models: string[] | undefined, sep = ' → ') => (models || []).map((m) => m.split('/').pop()).join(sep);
const formatDate = (value: string) => new Date(value).toLocaleDateString('pt-BR');
const formatDateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const callSettings = <T = unknown>(body: Record<string, unknown>) =>
  callEdgeFunction<T>('ai-provider-settings', { ...body, workspaceId: currentWorkspace.value?.id });

const resetForm = () => {
  provider.value = savedState.provider as 'openrouter' | '9router';
  fallbackToOpenRouter.value = savedState.fallbackToOpenRouter;
  for (const t of TASKS) taskModels[t.key] = savedState.taskModels[t.key] ?? null;
};

const fetchStatus = async () => {
  if (!currentWorkspace.value) return;
  try {
    const status = await callSettings<StatusResponse>({ action: 'status' });
    canManage.value = !!status.canManage;
    openRouter.configured = !!status.openrouter?.configured;
    openRouter.updatedAt = status.openrouter?.updated_at ?? null;
    router.allowed = !!status.router?.allowed;
    router.chatBlocked = !!status.router?.chatBlocked;
    router.configured = !!status.router?.configured;
    router.baseUrl = status.router?.baseUrl ?? null;
    router.checkedAt = status.router?.checkedAt ?? null;
    router.models = status.router?.models ?? [];
    defaults.value = status.defaults ?? defaults.value;
    savedState.provider = status.provider ?? 'openrouter';
    savedState.taskModels = status.taskModels ?? {};
    savedState.fallbackToOpenRouter = status.fallbackToOpenRouter !== false;
    editingKey.value = !openRouter.configured;
    resetForm();
  } catch (err) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível carregar a configuração de IA.');
  } finally {
    loadingStatus.value = false;
  }
};

const saveSettings = async () => {
  savingSettings.value = true;
  try {
    await callSettings({
      action: 'save',
      provider: provider.value,
      taskModels: { ...taskModels },
      fallbackToOpenRouter: fallbackToOpenRouter.value,
    });
    success('Salvo!', 'Configuração de IA atualizada.');
    await fetchStatus();
    await workspaceStore.refreshOpenRouterKeyStatus();
  } catch (err) {
    notifyError('Erro ao salvar', err instanceof Error ? err.message : 'Não foi possível salvar.');
  } finally {
    savingSettings.value = false;
  }
};

const testTask = async (task: TaskKey) => {
  testing[task] = true;
  testResults[task] = null;
  try {
    testResults[task] = await callSettings<TestResult>({
      action: 'test-task',
      task,
      model: routerTask(task) ? taskModels[task] : null,
    });
  } catch (err) {
    testResults[task] = { ok: false, checks: [{ name: 'Teste', ok: false, detail: err instanceof Error ? err.message : 'Falhou' }], latencyMs: 0 };
  } finally {
    testing[task] = false;
  }
};

const saveKey = async () => {
  savingKey.value = true;
  try {
    await callEdgeFunction('openrouter-credentials', { action: 'save', apiKey: keyForm.value, workspaceId: currentWorkspace.value?.id });
    success('Salvo!', 'Chave do OpenRouter validada e salva.');
    keyForm.value = '';
    await fetchStatus();
    await workspaceStore.refreshOpenRouterKeyStatus();
  } catch (err) {
    notifyError('Erro ao salvar', err instanceof Error ? err.message : 'Não foi possível salvar a chave.');
  } finally {
    savingKey.value = false;
  }
};

const removeKey = async () => {
  removing.value = true;
  try {
    await callEdgeFunction('openrouter-credentials', { action: 'delete', workspaceId: currentWorkspace.value?.id });
    success('Removida', 'Chave do OpenRouter removida.');
    confirmRemoveKey.value = false;
    await fetchStatus();
    await workspaceStore.refreshOpenRouterKeyStatus();
  } catch (err) {
    notifyError('Erro ao remover', err instanceof Error ? err.message : 'Não foi possível remover a chave.');
  } finally {
    removing.value = false;
  }
};

const removeRouter = async () => {
  removing.value = true;
  try {
    await callSettings({ action: 'remove-router' });
    success('Desconectado', '9Router removido. Todas as tarefas voltam ao OpenRouter.');
    confirmRemoveRouter.value = false;
    await fetchStatus();
    await workspaceStore.refreshOpenRouterKeyStatus();
  } catch (err) {
    notifyError('Erro', err instanceof Error ? err.message : 'Não foi possível desconectar.');
  } finally {
    removing.value = false;
  }
};

const onRouterSaved = async () => {
  showConnect.value = false;
  await fetchStatus();
  await workspaceStore.refreshOpenRouterKeyStatus();
};

onMounted(fetchStatus);
</script>
