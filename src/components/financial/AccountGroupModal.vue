<template>
  <BaseModal :show="show" size="lg" :title="group ? 'Editar grupo' : 'Novo grupo de contas'" :footer-close="false" @close="emit('close')">
    <form id="account-group-form" class="space-y-5" @submit.prevent="save">
      <p class="text-sm text-gray-500 dark:text-gray-400">
        O grupo só organiza a lista. Saldos, extratos e lançamentos de cada conta não mudam.
      </p>
      <div>
        <label for="account-group-name" class="mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300">Nome do grupo</label>
        <input
          id="account-group-name"
          v-model="name"
          type="text"
          required
          maxlength="60"
          placeholder="Ex.: Mercado Pago"
          class="h-11 w-full rounded-lg border border-gray-300 px-3 focus:border-brand-500 focus:ring-2 focus:ring-brand-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
        />
      </div>
      <fieldset class="min-w-0">
        <legend class="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">Contas do grupo</legend>
        <div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 dark:divide-white/[0.05] dark:border-gray-700">
          <label
            v-for="account in accounts"
            :key="account.id"
            class="flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-1.5"
            :class="selected.includes(account.id) ? 'bg-brand-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/[0.03]'"
          >
            <input v-model="selected" type="checkbox" :value="account.id" class="size-5 shrink-0 accent-brand-500" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-[15px] font-medium text-gray-900 dark:text-white">{{ account.name }}</span>
              <span v-if="otherGroup(account)" class="block truncate text-xs text-gray-500 dark:text-gray-400">
                {{ selected.includes(account.id) ? 'Sai do grupo' : 'Já está no grupo' }} {{ otherGroup(account) }}
              </span>
            </span>
            <span class="whitespace-nowrap text-sm tabular-nums text-gray-700 dark:text-gray-200">{{ money(balances[account.id] ?? 0) }}</span>
          </label>
        </div>
      </fieldset>
    </form>
    <template #footer>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div aria-live="polite">
          <p class="text-xs text-gray-500 dark:text-gray-400">{{ picked.length ? `Saldo somado · ${groupSubtitle(picked, picked.length)}` : 'Escolha as contas' }}</p>
          <p class="text-lg font-semibold tabular-nums text-gray-900 dark:text-white">{{ money(total) }}</p>
        </div>
        <div class="flex gap-3">
          <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="() => emit('close')">Cancelar</Button>
          <Button type="submit" form="account-group-form" variant="primary" size="sm" icon="save" :disabled="saving || !name.trim() || !picked.length">
            {{ saving ? 'Salvando...' : group ? 'Salvar' : 'Criar grupo' }}
          </Button>
        </div>
      </div>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import Button from '@/components/ui/Button.vue';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import { useToast } from '@/composables/useToast';
import { supabase } from '@/lib/supabase';
import { accountsInGroupTotal, groupSubtitle, type AccountGroup, type GroupableAccount } from '@/utils/accountGroups';
import { formatCurrency } from '@/utils/chartTheme';

const props = defineProps<{
  show: boolean;
  /** null = criar. */
  group: AccountGroup | null;
  groups: AccountGroup[];
  accounts: GroupableAccount[];
  balances: Record<string, number>;
  workspaceId: string;
}>();
const emit = defineEmits<{ close: []; saved: [id: string] }>();

const { showBalances } = useBalanceVisibility();
const { error: showError } = useToast();

const name = ref('');
const selected = ref<string[]>([]);
const saving = ref(false);

watch(() => props.show, (show) => {
  if (!show) return;
  const { group, accounts } = props;
  name.value = group?.name ?? '';
  selected.value = group ? accounts.filter(a => a.group_id === group.id).map(a => a.id) : [];
}, { immediate: true });

const picked = computed(() => props.accounts.filter(a => selected.value.includes(a.id)));
const total = computed(() => accountsInGroupTotal(picked.value).reduce((sum, a) => sum + (props.balances[a.id] ?? 0), 0));
const money = (value: number) => (showBalances.value ? formatCurrency(value) : '••••••');
const otherGroup = (account: GroupableAccount) =>
  account.group_id && account.group_id !== props.group?.id ? props.groups.find(g => g.id === account.group_id)?.name : undefined;

const save = async () => {
  if (saving.value || !name.value.trim() || !picked.value.length) return;
  saving.value = true;
  try {
    const { data, error } = await supabase.rpc('save_account_group', {
      p_id: props.group?.id ?? null,
      p_workspace_id: props.workspaceId,
      p_name: name.value,
      p_account_ids: picked.value.map(a => a.id),
    });
    if (error) throw error;
    emit('saved', data as string);
  } catch (err) {
    console.error('Erro ao salvar grupo de contas:', err);
    showError('Erro ao salvar grupo. Tente novamente.');
  } finally {
    saving.value = false;
  }
};
</script>
