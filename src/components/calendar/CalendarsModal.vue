<template>
  <BaseModal :show="show" size="lg" title="Agendas e cores" @close="$emit('close')">
    <!-- Abas (fixas no topo, abaixo do título) -->
    <template #subheader>
      <div role="tablist" aria-label="Seção" class="flex gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1 dark:border-white/[0.07] dark:bg-white/[0.03]">
        <button
          v-for="t in TABS"
          :key="t.id"
          type="button"
          role="tab"
          :aria-selected="tab === t.id"
          class="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-sm transition-colors"
          :class="tab === t.id ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-white/[0.1] dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'"
          @click="tab = t.id"
        >
          {{ t.label }}
          <span v-if="t.count" class="rounded-full bg-gray-200 px-1.5 text-[11px] tabular-nums text-gray-600 dark:bg-white/[0.1] dark:text-gray-300">{{ t.count }}</span>
        </button>
      </div>
    </template>

    <div class="flex flex-col gap-4 pb-2 pt-3">
      <!-- ─── Domus ─────────────────────────────────────────────── -->
      <section v-if="tab === 'domus'" class="flex flex-col gap-3" aria-label="Agendas do Domus">
        <p class="text-sm text-gray-500 dark:text-gray-400">Criadas no Domus. Todo mundo do workspace vê e edita.</p>
        <ul class="flex flex-col divide-y divide-gray-100 border-y border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
          <li v-for="cal in localCalendars" :key="cal.id" class="py-2">
            <!-- Editando -->
            <form v-if="editing?.id === cal.id" class="flex flex-col gap-3 py-1" @submit.prevent="save">
              <label class="flex flex-col gap-1.5">
                <span :class="LABEL">Nome</span>
                <input v-model="editing.name" type="text" maxlength="60" required :class="INPUT" />
              </label>
              <ColorSwatchPicker v-model="editingColor" />
              <div class="flex justify-end gap-2">
                <button type="button" :class="GHOST" @click="editing = null"><ActionIcon name="cancel" size="sm" />Cancelar</button>
                <button type="submit" :class="PRIMARY" :disabled="busy"><ActionIcon name="save" size="sm" />Salvar</button>
              </div>
            </form>
            <!-- Confirmando exclusão -->
            <div v-else-if="confirmId === cal.id" class="flex flex-col gap-2 rounded-lg bg-red-50 p-3 dark:bg-red-500/[0.08] sm:flex-row sm:items-center">
              <span class="flex-1 text-sm text-red-700 dark:text-red-300">Excluir <strong>{{ cal.name }}</strong> e os eventos dela? As despesas ligadas ficam.</span>
              <div class="flex justify-end gap-2">
                <button type="button" :class="GHOST" @click="confirmId = null"><ActionIcon name="cancel" size="sm" />Não</button>
                <button type="button" :class="DANGER" :disabled="busy" @click="remove(cal.id)"><ActionIcon name="delete" size="sm" />Excluir</button>
              </div>
            </div>
            <!-- Normal -->
            <div v-else class="flex min-h-11 items-center gap-3">
              <span class="h-4 w-4 shrink-0 rounded" :style="{ background: cal.color }" aria-hidden="true"></span>
              <span class="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 dark:text-gray-100">{{ cal.name }}</span>
              <button
                type="button" :class="[ICON_BUTTON, cal.is_default ? 'text-amber-500 dark:text-amber-400' : '']"
                :disabled="busy || cal.is_default" :aria-label="cal.is_default ? `${cal.name} é a agenda padrão` : `Tornar ${cal.name} a agenda padrão`"
                @click="setDefault(cal.id)"
              >
                <ActionIcon name="star" /><span class="hidden sm:inline">{{ cal.is_default ? 'Padrão' : 'Tornar padrão' }}</span>
              </button>
              <button type="button" :class="ICON_BUTTON" :aria-label="`Editar ${cal.name}`" @click="startEdit(cal)">
                <ActionIcon name="edit" /><span class="hidden sm:inline">Editar</span>
              </button>
              <button v-if="localCalendars.length > 1" type="button" :class="`${ICON_BUTTON} hover:text-red-600 dark:hover:text-red-400`" :aria-label="`Excluir ${cal.name}`" @click="confirmId = cal.id">
                <ActionIcon name="delete" /><span class="hidden sm:inline">Excluir</span>
              </button>
            </div>
          </li>
        </ul>

        <form v-if="creating" class="flex flex-col gap-3 rounded-xl border border-gray-200 p-3 dark:border-white/[0.08]" @submit.prevent="create">
          <label class="flex flex-col gap-1.5">
            <span :class="LABEL">Nome da nova agenda</span>
            <input v-model="draft.name" type="text" maxlength="60" required placeholder="Ex.: Trabalho, Escola das crianças" :class="INPUT" />
          </label>
          <ColorSwatchPicker v-model="draftColor" />
          <div class="flex justify-end gap-2">
            <button type="button" :class="GHOST" @click="creating = false"><ActionIcon name="cancel" size="sm" />Cancelar</button>
            <button type="submit" :class="PRIMARY" :disabled="busy || !draft.name.trim()"><ActionIcon name="plus" size="sm" />Adicionar</button>
          </div>
        </form>
        <button v-else type="button" :class="`${GHOST} self-start`" @click="startCreate"><ActionIcon name="plus" size="sm" />Nova agenda</button>
      </section>

      <!-- ─── Google ────────────────────────────────────────────── -->
      <section v-else-if="tab === 'google'" class="flex flex-col gap-3" aria-label="Google Agenda">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Qualquer conta Google (não precisa ser a do login), quantas quiser. Todo mundo do workspace vê os eventos. Em cada agenda, escolha se ela aparece e se o Domus só lê ou também escreve nela.
        </p>

        <div v-for="account in googleAccounts" :key="account.id" class="overflow-hidden rounded-xl border border-gray-200 dark:border-white/[0.08]">
          <!-- Conta -->
          <div class="flex flex-col gap-2 bg-gray-50 p-3 dark:bg-white/[0.03] sm:flex-row sm:items-center">
            <div class="flex min-w-0 flex-1 items-center gap-3">
              <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-sm font-bold text-blue-500 shadow-sm dark:bg-white/[0.08]" aria-hidden="true">G</span>
              <span class="min-w-0">
                <span class="block truncate text-sm font-semibold text-gray-900 dark:text-white">{{ account.google_email }}</span>
                <span class="block truncate text-xs" :class="account.status === 'error' ? 'text-red-600 dark:text-red-400' : 'text-gray-500 dark:text-gray-400'">
                  {{ account.status === 'error' ? (account.last_error || 'Precisa reconectar') : syncedLabel(account.last_synced_at) }}{{ account.status !== 'error' && !account.can_write ? ' · só leitura' : '' }}
                </span>
              </span>
            </div>
            <div class="flex flex-wrap gap-2">
              <button v-if="account.status === 'error'" type="button" :class="PRIMARY" :disabled="busy || embedded" @click="connect"><ActionIcon name="link" size="sm" />Reconectar</button>
              <button v-else-if="!account.can_write && !embedded" type="button" :class="GHOST" :disabled="busy" @click="connect"><ActionIcon name="link" size="sm" />Permitir edição</button>
              <button v-if="account.status !== 'error'" type="button" :class="GHOST" :disabled="busy" @click="sync(account.id)"><ActionIcon name="sync" size="sm" />Sincronizar</button>
              <button v-if="isAdmin || account.connected_by === user?.id" type="button" :class="`${GHOST} hover:text-red-600 dark:hover:text-red-400`" @click="confirmAccount = account.id"><ActionIcon name="unlink" size="sm" />Desconectar</button>
            </div>
          </div>
          <div v-if="confirmAccount === account.id" class="flex flex-col gap-2 border-t border-red-100 bg-red-50 p-3 dark:border-red-500/[0.15] dark:bg-red-500/[0.08] sm:flex-row sm:items-center">
            <span class="flex-1 text-sm text-red-700 dark:text-red-300">Desconectar remove as agendas e os eventos dessa conta do Domus. No Google nada muda.</span>
            <div class="flex justify-end gap-2">
              <button type="button" :class="GHOST" @click="confirmAccount = null"><ActionIcon name="cancel" size="sm" />Não</button>
              <button type="button" :class="DANGER" :disabled="busy" @click="disconnect(account.id)"><ActionIcon name="unlink" size="sm" />Desconectar</button>
            </div>
          </div>

          <!-- Agendas da conta -->
          <ul class="flex flex-col divide-y divide-gray-100 dark:divide-white/[0.06]">
            <li v-for="cal in calendarsOf(account.id)" :key="cal.id" class="flex flex-col gap-2 p-3">
              <div class="flex min-h-10 items-center gap-3">
                <LayerToggle :model-value="cal.enabled" :label="cal.name" :color="cal.color" class="min-w-0 flex-1" @update:model-value="toggleEnabled(cal, $event)" />
                <!-- Desktop: modo na mesma linha -->
                <div v-if="cal.enabled && canEditRole(cal) && account.can_write" class="hidden sm:block">
                  <div :class="SEGMENTED">
                    <button
                      v-for="mode in WRITE_MODES"
                      :key="String(mode.value)"
                      type="button"
                      :aria-pressed="!!cal.write_enabled === mode.value"
                      :class="segmentClass(!!cal.write_enabled === mode.value)"
                      :disabled="busy"
                      @click="setWritable(cal, mode.value)"
                    >{{ mode.label }}</button>
                  </div>
                </div>
                <button
                  v-if="cal.enabled && cal.write_enabled && account.can_write"
                  type="button" :class="[ICON_BUTTON, cal.is_default ? 'text-amber-500 dark:text-amber-400' : '']"
                  :disabled="busy || cal.is_default" :aria-label="cal.is_default ? `${cal.name} é a agenda padrão` : `Tornar ${cal.name} a agenda padrão`"
                  @click="setDefault(cal.id)"
                >
                  <ActionIcon name="star" /><span class="hidden sm:inline">{{ cal.is_default ? 'Padrão' : 'Tornar padrão' }}</span>
                </button>
                <button type="button" :class="ICON_BUTTON" :aria-label="`Cor de ${cal.name}`" :aria-expanded="openColor === cal.id" @click="openColor = openColor === cal.id ? null : cal.id">
                  <span class="h-4 w-4 rounded" :style="{ background: cal.color }" aria-hidden="true"></span><span class="hidden sm:inline">Cor</span>
                </button>
              </div>
              <!-- Celular: modo embaixo, largura toda -->
              <div v-if="cal.enabled && canEditRole(cal) && account.can_write" class="pl-6 sm:hidden">
                <div :class="`${SEGMENTED} w-full`">
                  <button
                    v-for="mode in WRITE_MODES"
                    :key="String(mode.value)"
                    type="button"
                    :aria-pressed="!!cal.write_enabled === mode.value"
                    :class="`${segmentClass(!!cal.write_enabled === mode.value)} flex-1`"
                    :disabled="busy"
                    @click="setWritable(cal, mode.value)"
                  >{{ mode.label }}</button>
                </div>
              </div>
              <p v-else-if="cal.enabled && !canEditRole(cal)" class="pl-6 text-xs text-gray-400 dark:text-gray-500">Só leitura: você não é dono nem editor dessa agenda no Google.</p>
              <div v-if="openColor === cal.id" class="pl-6 pt-1">
                <ColorSwatchPicker :model-value="cal.color" @update:model-value="setGoogleColor(cal, $event)" />
              </div>
            </li>
            <li v-if="!calendarsOf(account.id).length" class="p-3 text-sm text-gray-500 dark:text-gray-400">Nenhuma agenda encontrada nessa conta.</li>
          </ul>
        </div>

        <p v-if="embedded" class="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/[0.1] dark:text-amber-200">
          O Google não deixa entrar na conta dentro do app. Para conectar, abra o Domus no navegador (celular ou computador). Depois de conectada, a agenda aparece aqui também.
        </p>
        <button v-else type="button" :class="`${PRIMARY} self-start`" :disabled="busy" @click="connect"><ActionIcon name="link" size="sm" />Conectar conta Google</button>
      </section>

      <!-- ─── Financeiro ────────────────────────────────────────── -->
      <section v-else class="flex flex-col gap-3" aria-label="Cores do Financeiro">
        <p class="text-sm text-gray-500 dark:text-gray-400">Cor dos lançamentos no calendário. Vale para todo mundo do workspace.</p>
        <ul class="flex flex-col divide-y divide-gray-100 border-y border-gray-100 dark:divide-white/[0.06] dark:border-white/[0.06]">
          <li v-for="layer in layers" :key="layer.id" class="py-2">
            <div class="flex min-h-11 items-center gap-3">
              <span class="h-4 w-4 shrink-0 rounded" :style="{ background: layerColors[layer.id] }" aria-hidden="true"></span>
              <span class="flex-1 text-sm font-medium text-gray-800 dark:text-gray-100">{{ layer.label }}</span>
              <button type="button" :class="ICON_BUTTON" :aria-label="`Cor de ${layer.label}`" :aria-expanded="openLayer === layer.id" @click="openLayer = openLayer === layer.id ? null : layer.id">
                <ActionIcon name="edit" /><span class="hidden sm:inline">{{ openLayer === layer.id ? 'Fechar' : 'Trocar cor' }}</span>
              </button>
            </div>
            <div v-if="openLayer === layer.id" class="pb-2 pl-7 pt-1">
              <ColorSwatchPicker :model-value="layerColors[layer.id]" @update:model-value="setLayerColor(layer.id, $event)" />
            </div>
          </li>
        </ul>
      </section>

      <p v-if="errorText" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ errorText }}</p>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
// Agendas e cores, em abas: Domus (criar, renomear, cor, excluir; sempre
// sobra uma), Google (contas, quais agendas aparecem, só leitura ou ler e
// escrever, cor) e Financeiro (cor das camadas). Celular: tela cheia (padrão
// do BaseModal), botões só com ícone e o modo da agenda embaixo do nome.
import { ref, reactive, computed } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ColorSwatchPicker from '@/components/common/ColorSwatchPicker.vue';
import LayerToggle from '@/components/calendar/LayerToggle.vue';
import { PRESET_COLORS } from '@/utils/colors';
import type { CalendarRow, GoogleAccountRow } from '@/utils/calendarEvents';
import type { TimelineLayer } from '@/composables/useFinanceTimeline';
import { useAuth } from '@/composables/useAuth';
import { useWorkspaceRole } from '@/composables/useWorkspaceRole';

type Tab = 'domus' | 'google' | 'financeiro';

const LABEL = 'text-xs font-medium text-gray-500 dark:text-gray-400';
const BUTTON_BASE = 'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm transition-colors disabled:opacity-50';
const GHOST = `${BUTTON_BASE} border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-white/[0.12] dark:text-gray-200 dark:hover:bg-white/[0.04]`;
const PRIMARY = `${BUTTON_BASE} bg-brand-500 font-semibold text-gray-900 hover:bg-brand-600`;
const DANGER = `${BUTTON_BASE} bg-red-600 font-semibold text-white hover:bg-red-700`;
// Celular: só o ícone (40px de toque); desktop: ícone + texto.
const ICON_BUTTON = 'inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-lg px-2 text-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/[0.05] dark:hover:text-gray-100 sm:px-3';
const SEGMENTED = 'flex gap-1 rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-white/[0.07] dark:bg-white/[0.03]';
const segmentClass = (active: boolean) => `h-8 rounded-md px-2.5 text-xs transition-colors ${active ? 'bg-white font-semibold text-gray-900 shadow-sm dark:bg-white/[0.1] dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'}`;

const INPUT = 'h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white';

const props = defineProps<{
  show: boolean;
  calendars: CalendarRow[];
  saveCalendar: (calendar: { id?: string; name: string; color: string }) => Promise<void>;
  deleteCalendar: (id: string) => Promise<void>;
  layers: { id: TimelineLayer; label: string }[];
  layerColors: Record<TimelineLayer, string>;
  googleAccounts: GoogleAccountRow[];
  /** Dentro do app Android: o Google bloqueia login em WebView. */
  embedded: boolean;
  connectGoogle: () => Promise<void>;
  syncGoogle: (accountId: string) => Promise<void>;
  disconnectGoogle: (accountId: string) => Promise<void>;
  setCalendarEnabled: (calendarId: string, enabled: boolean) => Promise<void>;
  setCalendarWritable: (calendarId: string, writable: boolean) => Promise<void>;
  setDefaultCalendar: (calendarId: string) => Promise<void>;
}>();

const WRITE_MODES = [
  { value: false, label: 'Só leitura' },
  { value: true, label: 'Ler e escrever' },
];
const canEditRole = (cal: CalendarRow) => ['owner', 'writer'].includes(cal.access_role || '');
const setWritable = (cal: CalendarRow, writable: boolean) => run(() => props.setCalendarWritable(cal.id, writable));

const emit = defineEmits<{ close: []; 'update:layerColors': [colors: Record<TimelineLayer, string>] }>();

const editing = ref<{ id: string; name: string } | null>(null);
const editingColor = ref<string | null>(null);
const confirmId = ref<string | null>(null);
const creating = ref(false);
const draft = reactive({ name: '' });
const draftColor = ref<string | null>(null);
const openLayer = ref<TimelineLayer | null>(null);
const busy = ref(false);
const errorText = ref('');

const localCalendars = computed(() => props.calendars.filter((c) => c.source === 'local'));
const tab = ref<Tab>('domus');
const TABS = computed(() => [
  { id: 'domus' as const, label: 'Domus', count: localCalendars.value.length },
  { id: 'google' as const, label: 'Google', count: props.googleAccounts.length },
  { id: 'financeiro' as const, label: 'Financeiro', count: 0 },
]);
const calendarsOf = (accountId: string) => props.calendars.filter((c) => c.google_account_id === accountId);
const confirmAccount = ref<string | null>(null);
const openColor = ref<string | null>(null);
// Desconectar: quem conectou ou administrador (a function google-calendar confere).
const { user } = useAuth();
const { isAdmin } = useWorkspaceRole();

const syncedLabel = (iso: string | null) => {
  if (!iso) return 'Ainda não sincronizada';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'Sincronizada agora';
  if (minutes < 60) return `Sincronizada há ${minutes} min`;
  return `Sincronizada em ${new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
};

const connect = () => run(props.connectGoogle);
const sync = (accountId: string) => run(() => props.syncGoogle(accountId));
const disconnect = (accountId: string) => run(async () => {
  await props.disconnectGoogle(accountId);
  confirmAccount.value = null;
});
const toggleEnabled = (cal: CalendarRow, enabled: boolean) => run(async () => {
  await props.setCalendarEnabled(cal.id, enabled);
  if (cal.google_account_id) await props.syncGoogle(cal.google_account_id);
});
const setGoogleColor = (cal: CalendarRow, color: string | null) => {
  if (!color) return;
  void run(() => props.saveCalendar({ id: cal.id, name: cal.name, color }));
};

const setDefault = (calendarId: string) => run(() => props.setDefaultCalendar(calendarId));

// Próxima cor da paleta ainda não usada por outra agenda.
const nextColor = () => PRESET_COLORS.find((c) => !props.calendars.some((cal) => cal.color.toLowerCase() === c)) || PRESET_COLORS[0];

const run = async (action: () => Promise<void>) => {
  busy.value = true;
  errorText.value = '';
  try {
    await action();
  } catch (err: any) {
    errorText.value = err?.message || 'Não foi possível salvar a agenda.';
  } finally {
    busy.value = false;
  }
};

const startEdit = (cal: CalendarRow) => {
  editing.value = { id: cal.id, name: cal.name };
  editingColor.value = cal.color;
  confirmId.value = null;
};

const startCreate = () => {
  draft.name = '';
  draftColor.value = nextColor();
  creating.value = true;
};

const save = () => run(async () => {
  if (!editing.value?.name.trim()) throw new Error('Dê um nome à agenda.');
  await props.saveCalendar({ id: editing.value.id, name: editing.value.name, color: editingColor.value || nextColor() });
  editing.value = null;
});

const create = () => run(async () => {
  await props.saveCalendar({ name: draft.name, color: draftColor.value || nextColor() });
  creating.value = false;
});

const remove = (id: string) => run(async () => {
  await props.deleteCalendar(id);
  confirmId.value = null;
});

const setLayerColor = (layer: TimelineLayer, color: string | null) => {
  if (!color) return;
  emit('update:layerColors', { ...props.layerColors, [layer]: color });
};
</script>
