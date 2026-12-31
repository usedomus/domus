<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Objetivos">
      <template #actions>
        <PageAddButton label="Novo objetivo" @click="router.push('/goals/new')" />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <!-- Header -->
      <div class="mb-6 space-y-4">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Defina metas de valor com prazo e acompanhe o progresso — por conta vinculada ou por depósitos manuais.
        </p>

        <!-- Status à esquerda, busca à direita (mesmo padrão de Tags/Categorias) -->
        <div class="flex flex-row gap-3 sm:gap-4 items-center justify-between">
          <FilterPillSelector
            v-model="statusTab"
            sheet-title="Status"
            :options="[
              { value: 'progress', label: 'Em andamento', count: inProgressGoals.length },
              { value: 'done', label: 'Realizados', activeColor: 'text-emerald-600 dark:text-emerald-400', count: doneGoals.length },
            ]"
          />

          <div class="relative flex-1 max-w-md w-full">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input aria-label="Buscar objetivos"
              v-model="searchQuery"
              type="text"
              placeholder="Buscar objetivos..."
              class="h-11 w-full pl-10 pr-10 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <button
              v-if="searchQuery"
              @click="searchQuery = ''"
              class="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              title="Limpar busca"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <LoadingSpinner v-if="loading" />

      <EmptyState
        v-else-if="filteredGoals.length === 0"
        :title="searchQuery ? 'Nenhum objetivo encontrado' : (statusTab === 'progress' ? 'Nenhum objetivo em andamento' : 'Nenhum objetivo realizado ainda')"
        :description="searchQuery ? 'Tente buscar por outro termo.' : 'Use o botão &quot;+&quot; pra criar o primeiro.'"
      />

      <CardGrid v-else>
        <ListCard v-for="g in filteredGoals" :key="g.id" class="flex h-full cursor-pointer flex-col" @click="router.push(`/goals/${g.id}`)">
          <div class="flex items-start justify-between mb-3">
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                :style="{ backgroundColor: (g.color || '#6b7280') + '33' }"
              >
                <VIcon :name="g.icon_slug || 'md-flag'" class="w-4.5 h-4.5" :style="{ color: g.color || '#6b7280' }" />
              </div>
              <div class="min-w-0">
                <h4 class="font-medium text-gray-900 dark:text-white truncate">{{ g.name }}</h4>
                <p class="text-xs text-gray-400 truncate">
                  {{ g.mode === 'account' ? `Conta: ${accountName(g.account_id)}` : 'Depósitos manuais' }}
                </p>
                <!-- Linha da categoria sempre ocupa o mesmo espaço (alinha os cartões) -->
                <span v-if="!categoryOf(g.category_id)" class="mt-1 block h-[18px]" aria-hidden="true"></span>
                <span
                  v-else
                  class="inline-flex h-[18px] items-center gap-1 mt-1 px-1.5 rounded text-[10px] font-medium"
                  :style="{ backgroundColor: (categoryOf(g.category_id)!.color || '#8b5cf6') + '22', color: `color-mix(in srgb, ${categoryOf(g.category_id)!.color || '#8b5cf6'} var(--user-color-ink, 100%), black)` }"
                >
                  <VIcon :name="categoryOf(g.category_id)!.icon_slug || 'fa-tag'" class="w-2.5 h-2.5" />
                  {{ categoryOf(g.category_id)!.name }}
                </span>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <IconButton v-role="'finance'" icon="edit" title="Editar" @click="router.push(`/goals/${g.id}/edit`)" />
              <IconButton v-role="'finance'" icon="delete" variant="danger" title="Excluir" @click="confirmDelete(g)" />
            </div>
          </div>

          <p class="text-xs text-gray-500 dark:text-gray-400 mb-2 truncate min-h-4">{{ g.description || '\u00a0' }}</p>

          <!-- Valores, barra e prazo presos no rodapé: ficam na mesma altura em todos os cartões -->
          <div class="mt-auto">
          <div class="grid grid-cols-2 gap-2 text-xs mb-2">
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Atual</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(currentAmount(g)) }}</span>
            </div>
            <div>
              <span class="block text-gray-400 uppercase tracking-wider">Meta</span>
              <span class="font-semibold text-gray-800 dark:text-white">{{ formatCurrency(g.target_amount) }}</span>
            </div>
          </div>

          <ProgressBar :value="percentage(g)" variant="binary" :complete="isDone(g)" label="Atual" />

          <p class="text-xs text-gray-400 mt-2">{{ g.target_date ? `Até ${formatShortDate(g.target_date)}` : 'Sem prazo' }}</p>
          </div>
        </ListCard>
      </CardGrid>
    </PageCard>


    <!-- Modal de Detalhes (Detalhes / Depósitos ou Transações, conforme o modo) -->
    <EntityDetailModal
      requires="finance"
      :show="goalDetailModal.show"
      size="lg"
      :title="goalDetailModal.goal?.name || ''"
      :subtitle="goalDetailModal.goal?.mode === 'account' ? `Conta: ${accountName(goalDetailModal.goal.account_id)}` : 'Depósitos manuais'"
      :icon-slug="goalDetailModal.goal?.icon_slug || 'md-flag'"
      :avatar-color="goalDetailModal.goal?.color"
      :tabs="goalDetailModal.goal?.mode === 'account'
        ? [{ key: 'details', label: 'Detalhes' }, { key: 'transactions', label: 'Transações', count: goalAccountTransactions.length }]
        : [{ key: 'details', label: 'Detalhes' }, { key: 'deposits', label: 'Depósitos', count: goalDeposits.deposits.length }]"
      @close="router.push('/goals')"
      @edit="goalDetailModal.goal && router.push(`/goals/${goalDetailModal.goal.id}/edit`)"
      @delete="deleteFromDetail"
    >
      <template #details>
        <div class="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Atual</span>
            <span class="font-medium text-gray-800 dark:text-white">{{ goalDetailModal.goal ? formatCurrency(currentAmount(goalDetailModal.goal)) : '' }}</span>
          </div>
          <div>
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Meta</span>
            <span class="font-medium text-gray-800 dark:text-white">{{ formatCurrency(goalDetailModal.goal?.target_amount || 0) }}</span>
          </div>
          <div v-if="goalDetailModal.goal?.target_date">
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Até</span>
            <span class="font-medium text-gray-800 dark:text-white">{{ formatShortDate(goalDetailModal.goal.target_date) }}</span>
          </div>
          <div v-if="goalDetailModal.goal && categoryOf(goalDetailModal.goal.category_id)">
            <span class="block text-xs text-gray-400 uppercase tracking-wider">Categoria</span>
            <span class="font-medium text-gray-800 dark:text-white">{{ categoryOf(goalDetailModal.goal.category_id)!.name }}</span>
          </div>
        </div>
        <ProgressBar v-if="goalDetailModal.goal" :value="percentage(goalDetailModal.goal)" variant="binary" :complete="isDone(goalDetailModal.goal)" label="Atual" />
        <p v-if="goalDetailModal.goal?.motivation" class="text-sm text-gray-600 dark:text-gray-300">{{ goalDetailModal.goal.motivation }}</p>
      </template>

      <template #chart>
        <div v-if="goalProgressChartSeries[0].data.some((v: number) => v !== 0)">
          <h4 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Progresso acumulado</h4>
          <apexchart type="line" height="220" :options="goalProgressChartOptions" :series="goalProgressChartSeries" />
        </div>
      </template>

      <template #transactions>
        <TransactionMiniList
          :transactions="goalAccountTransactions"
          :loading="goalAccountTransactionsLoading"
          empty-message="Nenhum lançamento nessa conta ainda."
          @select="openTransactionDetail"
        />
      </template>

      <template #deposits>
        <div class="flex justify-end mb-3">
          <Button v-role="'finance'" variant="outline" size="sm" :on-click="() => goalDetailModal.goal && openDepositModal(goalDetailModal.goal)" icon="plus">+ Novo depósito</Button>
        </div>
        <LoadingSpinner v-if="goalDeposits.loading" size="md" />
        <div v-else-if="goalDeposits.deposits.length === 0" class="text-center py-8 text-sm text-gray-500 dark:text-gray-400">
          Nenhum depósito registrado ainda.
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="d in goalDeposits.deposits"
            :key="d.id"
            class="flex items-center justify-between gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-sm font-semibold" :class="d.is_withdrawal ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'">
                  {{ d.is_withdrawal ? '-' : '+' }}{{ formatCurrency(d.amount) }}
                </span>
                <span class="text-xs text-gray-400">{{ formatShortDate(d.date) }}</span>
              </div>
              <p v-if="d.notes" class="text-xs text-gray-500 dark:text-gray-400 truncate">{{ d.notes }}</p>
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <IconButton v-role="'finance'" icon="edit" title="Editar" @click="goalDetailModal.goal && openEditDepositModal(goalDetailModal.goal, d)" />
              <IconButton v-role="'finance'" icon="delete" variant="danger" title="Excluir" @click="confirmDeleteDeposit(d)" />
            </div>
          </div>
        </div>
      </template>
    </EntityDetailModal>

    <!-- Modal Criar/Editar Objetivo -->
    <BaseModal :show="modal.show" size="xl" :title="modal.isEdit ? 'Editar Objetivo' : 'Novo Objetivo'" @close="closeModal" :footer-close="false">
        <form id="goal-form" @submit.prevent="saveGoal" class="space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4 md:items-start">
            <div class="md:col-span-2">
              <label for="goals-nome" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
              <input id="goals-nome"
                v-model="modal.form.name"
                type="text"
                required
                placeholder="Ex: Viagem, Reserva de emergência..."
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              />
            </div>

            <div>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Como acompanhar o progresso</span>
              <PillTabs
                v-model="modal.form.mode"
                :options="[
                  { value: 'deposits', label: 'Depósitos manuais' },
                  { value: 'account', label: 'Vincular a uma conta' },
                ]"
              />
            </div>

            <IconSelector v-model="modal.form.icon_slug" />

            <div>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Categoria (opcional)</span>
              <CategoryPicker v-model="modal.form.category_id" :categories="categories" type="goal" />
            </div>

            <div v-if="modal.form.mode === 'account'">
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta</span>
              <AccountPicker v-model="modal.form.account_id" :accounts="accounts" />
              <p class="text-xs text-gray-500 mt-1">O progresso é o saldo real dessa conta — todas as transações contam.</p>
            </div>

            <div v-else>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saldo inicial</span>
              <CurrencyInput v-model="modal.form.initial_balance" />
            </div>

            <ColorSwatchPicker v-model="modal.form.color" optional />

            <div>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Meta</span>
              <CurrencyInput v-model="modal.form.target_amount" required />
            </div>

            <div>
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data que espera alcançar</span>
              <DateInput v-model="modal.form.target_date" />
            </div>

            <div class="md:col-span-2">
              <label for="goals-motivacao" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Motivação</label>
              <textarea id="goals-motivacao"
                v-model="modal.form.motivation"
                rows="2"
                placeholder="Por que esse objetivo importa pra você?"
                class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
              ></textarea>
            </div>
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="goal-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : (modal.isEdit ? 'Salvar' : 'Criar Objetivo') }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Modal Depositar -->
    <BaseModal :show="depositModal.show" size="sm" @close="closeDepositModal" :footer-close="false">
      <template #header>
        <div class="min-w-0">
          <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">{{ depositModal.isEdit ? 'Editar depósito' : 'Novo depósito' }}</h3>
          <p class="text-sm text-gray-400 truncate">{{ depositModal.goal?.name }}</p>
        </div>
      </template>

      <form id="deposit-form" @submit.prevent="saveDeposit" class="space-y-4">
        <div>
          <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tipo</span>
          <PillTabs
            :model-value="depositModal.form.is_withdrawal ? 'withdrawal' : 'deposit'"
            @update:model-value="(v) => (depositModal.form.is_withdrawal = v === 'withdrawal')"
            :options="[
              { value: 'deposit', label: 'Entrada', activeColor: 'text-emerald-600' },
              { value: 'withdrawal', label: 'Saída', activeColor: 'text-red-500' },
            ]"
          />
        </div>

        <div>
          <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Valor</span>
          <CurrencyInput v-model="depositModal.form.amount" required />
        </div>

        <div>
          <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Data</span>
          <DateInput v-model="depositModal.form.date" />
        </div>

        <div>
          <label for="goals-observacao" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Observação</label>
          <textarea id="goals-observacao"
            v-model="depositModal.form.notes"
            rows="2"
            class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          ></textarea>
        </div>

      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeDepositModal">Cancelar</Button>
          <Button type="submit" form="deposit-form" variant="primary" size="sm" icon="save" :disabled="depositModal.loading">
            {{ depositModal.loading ? 'Salvando...' : 'Salvar' }}
          </Button>
        </div>
      </template>
    </BaseModal>

    <!-- Modal Confirmação de Exclusão de Depósito -->
    <ConfirmModal
      :show="depositDeleteModal.show"
      title="Excluir Depósito"
      :loading="depositDeleteModal.loading"
      @cancel="depositDeleteModal.show = false"
      @confirm="deleteDeposit"
    >
      <template #extra>
        <p class="text-gray-700 dark:text-gray-300 mb-2">Tem certeza que deseja excluir este depósito:</p>
        <p class="font-semibold text-gray-900 dark:text-white">
          {{ depositDeleteModal.deposit?.is_withdrawal ? '-' : '+' }}{{ formatCurrency(depositDeleteModal.deposit?.amount || 0) }}
          <span class="text-sm text-gray-400 font-normal">— {{ depositDeleteModal.deposit ? formatShortDate(depositDeleteModal.deposit.date) : '' }}</span>
        </p>
      </template>
    </ConfirmModal>

    <!-- Modal Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Objetivo"
      message="Tem certeza que deseja excluir o objetivo:"
      :loading="deleteModal.loading"
      @cancel="deleteModal.show = false"
      @confirm="deleteGoal"
    >
      <template #extra>
        <p class="font-semibold text-gray-900 dark:text-white">"{{ deleteModal.goal?.name }}"</p>
        <p class="text-sm text-red-600 dark:text-red-400 mt-2">Esta ação não pode ser desfeita — os depósitos registrados também serão apagados.</p>
      </template>
    </ConfirmModal>

    <TransactionDetailsModal
      :show="showTransactionDetail"
      :transaction="selectedTransactionDetail"
      readonly
      @close="showTransactionDetail = false"
      @toggle-done="() => goalDetailModal.goal?.account_id && fetchGoalAccountTransactions(goalDetailModal.goal.account_id)"
      @switch-transaction="(tx: any) => selectedTransactionDetail = tx"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import ColorSwatchPicker from "@/components/common/ColorSwatchPicker.vue";
import TransactionDetailsModal from "@/components/financial/TransactionDetailsModal.vue";
import EntityDetailModal from "@/components/common/EntityDetailModal.vue";
import AccountPicker from "@/components/financial/AccountPicker.vue";
import CategoryPicker from "@/components/financial/CategoryPicker.vue";
import TransactionMiniList from "@/components/common/TransactionMiniList.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import PageAddButton from '@/components/common/PageAddButton.vue';
import IconSelector from "@/components/common/IconSelector.vue";
import PageCard from "@/components/ui/PageCard.vue";
import PillTabs from "@/components/ui/PillTabs.vue";
import FilterPillSelector from "@/components/ui/FilterPillSelector.vue";
import LoadingSpinner from "@/components/ui/LoadingSpinner.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import CardGrid from "@/components/ui/CardGrid.vue";
import ListCard from "@/components/ui/ListCard.vue";
import IconButton from "@/components/ui/IconButton.vue";
import ProgressBar from "@/components/ui/ProgressBar.vue";
import BaseModal from "@/components/ui/BaseModal.vue";
import ConfirmModal from "@/components/ui/ConfirmModal.vue";
import CurrencyInput from "@/components/ui/CurrencyInput.vue";
import DateInput from "@/components/ui/DateInput.vue";
import Button from "@/components/ui/Button.vue";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { useNotification } from "@/composables/useNotification";
import { storeToRefs } from "pinia";

const router = useRouter();
const route = useRoute();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success, error } = useNotification();

interface Goal {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon_slug: string | null;
  mode: "account" | "deposits";
  account_id: string | null;
  category_id: string | null;
  initial_balance: number;
  target_amount: number;
  motivation: string | null;
  target_date: string | null;
}

interface CategoryOption {
  id: string;
  name: string;
  type: "goal";
  color: string | null;
  icon_slug: string | null;
  parent_id: string | null;
}

interface AccountOption {
  id: string;
  name: string;
  archived?: boolean;
  institutions?: { logo_base64?: string | null } | null;
}

interface GoalDeposit {
  id: string;
  amount: number;
  is_withdrawal: boolean;
  date: string;
  notes: string | null;
}

const loading = ref(false);
const goals = ref<Goal[]>([]);
const accounts = ref<AccountOption[]>([]);
const categories = ref<CategoryOption[]>([]);
const accountBalances = ref<Record<string, number>>({});
const depositTotals = ref<Record<string, number>>({});
const statusTab = ref<"progress" | "done">("progress");

const todayIso = () => new Date().toLocaleDateString("pt-BR").split("/").reverse().join("-");

const currentAmount = (g: Goal) => {
  if (g.mode === "account") return g.account_id ? accountBalances.value[g.account_id] || 0 : 0;
  return Number(g.initial_balance || 0) + (depositTotals.value[g.id] || 0);
};

const percentage = (g: Goal) => (g.target_amount > 0 ? (currentAmount(g) / g.target_amount) * 100 : 0);
const isDone = (g: Goal) => g.target_amount > 0 && currentAmount(g) >= g.target_amount;

const inProgressGoals = computed(() => goals.value.filter(g => !isDone(g)));
const doneGoals = computed(() => goals.value.filter(g => isDone(g)));
// Busca por nome do objetivo, conta vinculada ou categoria — dentro da aba de status.
const searchQuery = ref("");
const filteredGoals = computed(() => {
  const list = statusTab.value === "progress" ? inProgressGoals.value : doneGoals.value;
  const term = searchQuery.value.trim().toLowerCase();
  if (!term) return list;
  return list.filter(g =>
    [g.name, g.mode === "account" ? accountName(g.account_id) : "", categoryOf(g.category_id)?.name || ""]
      .some(text => text.toLowerCase().includes(term)),
  );
});

const accountName = (accountId: string | null) => accounts.value.find(a => a.id === accountId)?.name || "—";
const categoryOf = (categoryId: string | null) => categories.value.find(c => c.id === categoryId) || null;

const formatCurrency = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value || 0);
const formatShortDate = (dateStr: string) => new Date(dateStr + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from("accounts").select("id, name, archived, institutions(logo_base64)").eq("workspace_id", currentWorkspace.value.id).eq("archived", false);
  accounts.value = (data || []).map((a: any) => ({ ...a, institutions: Array.isArray(a.institutions) ? a.institutions[0] : a.institutions }));
};

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase
    .from("categories_resolved")
    .select("id, name, type, color, icon_slug, parent_id")
    .eq("type", "goal")
    .eq("workspace_id", currentWorkspace.value.id)
    .order("name", { ascending: true });
  categories.value = data || [];
};

// Progresso do modo "conta" usa a mesma RPC do resto do app (Dashboard,
// Calendário) — saldo real da conta, sem filtro de data (todas as
// transações contam, conforme pedido).
const fetchAccountBalances = async () => {
  if (!currentWorkspace.value) return;
  const now = new Date();
  const monthDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const { data } = await supabase.rpc("get_balances_for_month", { p_month: monthDate, p_workspace_id: currentWorkspace.value.id });
  const map: Record<string, number> = {};
  (data || []).forEach((r: any) => { map[r.account_id] = Number(r.saldo_atual) || 0; });
  accountBalances.value = map;
};

const fetchDepositTotals = async (goalIds: string[]) => {
  if (!goalIds.length) { depositTotals.value = {}; return; }
  const { data } = await supabase.from("goal_deposits").select("goal_id, amount, is_withdrawal").in("goal_id", goalIds);
  const totals: Record<string, number> = {};
  (data || []).forEach((d: any) => {
    const signed = d.is_withdrawal ? -Number(d.amount) : Number(d.amount);
    totals[d.goal_id] = (totals[d.goal_id] || 0) + signed;
  });
  depositTotals.value = totals;
};

const fetchGoals = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const { data } = await supabase.from("goals").select("*").eq("workspace_id", currentWorkspace.value.id).order("created_at", { ascending: false });
    goals.value = data || [];
    const depositGoalIds = goals.value.filter(g => g.mode === "deposits").map(g => g.id);
    await Promise.all([fetchAccountBalances(), fetchDepositTotals(depositGoalIds)]);
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os objetivos.");
  } finally {
    loading.value = false;
  }
};

// Modal Criar/Editar
const emptyForm = () => ({
  name: "",
  description: "",
  color: "#f59e0b",
  icon_slug: "",
  mode: "deposits" as "account" | "deposits",
  account_id: "",
  category_id: null as string | null,
  initial_balance: 0,
  target_amount: 0,
  motivation: "",
  target_date: "",
});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  goal: null as Goal | null,
  form: emptyForm(),
});

const openCreateModal = () => {
  modal.value = { show: true, loading: false, isEdit: false, goal: null, form: emptyForm() };
};

const openEditModal = (g: Goal) => {
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    goal: g,
    form: {
      name: g.name,
      description: g.description || "",
      color: g.color || "#f59e0b",
      icon_slug: g.icon_slug || "",
      mode: g.mode,
      account_id: g.account_id || "",
      category_id: g.category_id || null,
      initial_balance: g.initial_balance || 0,
      target_amount: g.target_amount,
      motivation: g.motivation || "",
      target_date: g.target_date || "",
    },
  };
};

const closeModal = () => {
  if (route.path.includes('/edit') || route.path === '/goals/new') void router.push('/goals');
  modal.value.show = false;
};

const saveGoal = async () => {
  if (!currentWorkspace.value) return;
  modal.value.loading = true;
  try {
    const f = modal.value.form;
    const payload = {
      workspace_id: currentWorkspace.value.id,
      name: f.name,
      description: f.description || null,
      color: f.color || null,
      icon_slug: f.icon_slug || null,
      mode: f.mode,
      account_id: f.mode === "account" ? f.account_id || null : null,
      category_id: f.category_id || null,
      initial_balance: f.mode === "deposits" ? Number(f.initial_balance) || 0 : 0,
      target_amount: Number(f.target_amount),
      motivation: f.motivation || null,
      target_date: f.target_date || null,
    };

    if (modal.value.isEdit && modal.value.goal) {
      const { error: err } = await supabase.from("goals").update(payload).eq("id", modal.value.goal.id);
      if (err) throw err;
      success("Sucesso", "Objetivo atualizado.");
    } else {
      const { error: err } = await supabase.from("goals").insert(payload);
      if (err) throw err;
      success("Sucesso", "Objetivo criado.");
    }
    closeModal();
    await fetchGoals();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra salvar o objetivo.");
  } finally {
    modal.value.loading = false;
  }
};

// Modal Depositar
const depositModal = ref({
  show: false,
  loading: false,
  isEdit: false,
  depositId: null as string | null,
  goal: null as Goal | null,
  form: { amount: 0, is_withdrawal: false, date: todayIso(), notes: "" },
});

const openDepositModal = (g: Goal) => {
  depositModal.value = { show: true, loading: false, isEdit: false, depositId: null, goal: g, form: { amount: 0, is_withdrawal: false, date: todayIso(), notes: "" } };
};

const openEditDepositModal = (g: Goal, d: GoalDeposit) => {
  depositModal.value = {
    show: true,
    loading: false,
    isEdit: true,
    depositId: d.id,
    goal: g,
    form: { amount: Number(d.amount), is_withdrawal: d.is_withdrawal, date: d.date, notes: d.notes || "" },
  };
};

const closeDepositModal = () => { depositModal.value.show = false; };

// Depósitos do objetivo em modo "deposits" — exibidos na aba Depósitos do
// modal de detalhes (sem modal solto próprio).
const goalDeposits = ref({
  loading: false,
  deposits: [] as GoalDeposit[],
});

const fetchGoalDeposits = async (goalId: string) => {
  goalDeposits.value.loading = true;
  try {
    const { data, error: err } = await supabase
      .from("goal_deposits")
      .select("id, amount, is_withdrawal, date, notes")
      .eq("goal_id", goalId)
      .order("date", { ascending: false });
    if (err) throw err;
    goalDeposits.value.deposits = data || [];
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os depósitos.");
  } finally {
    goalDeposits.value.loading = false;
  }
};

const refreshDepositsListIfOpen = async () => {
  if (goalDetailModal.value.show && goalDetailModal.value.goal?.mode === "deposits") {
    await fetchGoalDeposits(goalDetailModal.value.goal.id);
  }
};

const saveDeposit = async () => {
  if (!currentWorkspace.value || !depositModal.value.goal) return;
  depositModal.value.loading = true;
  try {
    const f = depositModal.value.form;
    const payload = {
      amount: Number(f.amount),
      is_withdrawal: f.is_withdrawal,
      date: f.date,
      notes: f.notes || null,
    };
    if (depositModal.value.isEdit && depositModal.value.depositId) {
      const { error: err } = await supabase.from("goal_deposits").update(payload).eq("id", depositModal.value.depositId);
      if (err) throw err;
      success("Sucesso", "Depósito atualizado.");
    } else {
      const { error: err } = await supabase.from("goal_deposits").insert({
        goal_id: depositModal.value.goal.id,
        workspace_id: currentWorkspace.value.id,
        ...payload,
      });
      if (err) throw err;
      success("Sucesso", "Movimentação registrada.");
    }
    closeDepositModal();
    await fetchGoals();
    await refreshDepositsListIfOpen();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra salvar o depósito.");
  } finally {
    depositModal.value.loading = false;
  }
};

// Excluir Depósito
const depositDeleteModal = ref({ show: false, loading: false, deposit: null as GoalDeposit | null });

const confirmDeleteDeposit = (d: GoalDeposit) => { depositDeleteModal.value = { show: true, loading: false, deposit: d }; };

const deleteDeposit = async () => {
  if (!depositDeleteModal.value.deposit) return;
  depositDeleteModal.value.loading = true;
  try {
    const { error: err } = await supabase.from("goal_deposits").delete().eq("id", depositDeleteModal.value.deposit.id);
    if (err) throw err;
    success("Sucesso", "Depósito excluído.");
    depositDeleteModal.value.show = false;
    await fetchGoals();
    await refreshDepositsListIfOpen();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra excluir o depósito.");
  } finally {
    depositDeleteModal.value.loading = false;
  }
};

// Excluir
const deleteModal = ref({ show: false, loading: false, goal: null as Goal | null });

const confirmDelete = (g: Goal) => { deleteModal.value = { show: true, loading: false, goal: g }; };

const deleteFromDetail = () => {
  const g = goalDetailModal.value.goal;
  if (!g) return;
  void router.push('/goals');
  confirmDelete(g);
};

const deleteGoal = async () => {
  if (!deleteModal.value.goal) return;
  deleteModal.value.loading = true;
  try {
    const { error: err } = await supabase.from("goals").delete().eq("id", deleteModal.value.goal.id);
    if (err) throw err;
    success("Sucesso", "Objetivo excluído.");
    deleteModal.value.show = false;
    await fetchGoals();
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra excluir o objetivo.");
  } finally {
    deleteModal.value.loading = false;
  }
};

watch(currentWorkspace, () => {
  void fetchAccounts();
  void fetchCategories();
  void fetchGoals();
}, { immediate: true });

// Modal de Detalhes (Detalhes / Transações ou Depósitos, conforme o modo) —
// sincronizado com /goals/:id (edição em /goals/:id/edit).
const goalDetailModal = ref<{ show: boolean; goal: Goal | null }>({ show: false, goal: null });
const goalAccountTransactions = ref<any[]>([]);
const goalAccountTransactionsLoading = ref(false);

const selectedTransactionDetail = ref<any>(null);
const showTransactionDetail = ref(false);

const openTransactionDetail = async (txId: string) => {
  showTransactionDetail.value = true;
  selectedTransactionDetail.value = null;
  const { data } = await supabase
    .from("transactions")
    .select(`
      *,
      categories:category_resolved(id, name, color, icon_slug),
      accounts:accounts!transactions_account_id_fkey (id, name),
      credit_cards (id, name, brand, last_4_digits),
      invoices (id, month, year, status),
      transaction_tags ( tags (id, name, color) )
    `)
    .eq("id", txId)
    .maybeSingle();
  selectedTransactionDetail.value = data;
};

const fetchGoalAccountTransactions = async (accountId: string) => {
  goalAccountTransactionsLoading.value = true;
  try {
    const { data, error: err } = await supabase
      .from("transactions")
      .select(`
        id, date, merchant_name, amount, type, account_id, credit_card_id,
        categories:category_resolved(id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (name),
        credit_cards (name),
        transaction_tags ( tags (id, name, color) )
      `)
      .eq("account_id", accountId)
      .order("date", { ascending: false })
      .limit(200);
    if (err) throw err;
    goalAccountTransactions.value = data || [];
  } catch (err: any) {
    error("Erro", err?.message || "Não deu pra carregar os lançamentos.");
  } finally {
    goalAccountTransactionsLoading.value = false;
  }
};

const goToGoalDetail = async (g: Goal) => {
  goalDetailModal.value = { show: true, goal: g };
  if (g.mode === "account" && g.account_id) {
    await fetchGoalAccountTransactions(g.account_id);
  } else {
    await fetchGoalDeposits(g.id);
  }
};

// Progresso acumulado — depósitos: saldo inicial + soma corrida dos
// depósitos/saques ao longo do tempo; conta: total corrido dos lançamentos
// da conta nos últimos 6 meses (mesmo padrão de gráfico das outras telas).
const goalProgressChartSeries = computed(() => {
  const g = goalDetailModal.value.goal;
  if (!g) return [{ name: "Progresso", data: [] as number[] }];

  if (g.mode === "deposits") {
    const sorted = [...goalDeposits.value.deposits].sort((a, b) => a.date.localeCompare(b.date));
    let running = Number(g.initial_balance || 0);
    const points = sorted.map(d => {
      running += d.is_withdrawal ? -Number(d.amount) : Number(d.amount);
      return running;
    });
    return [{ name: "Saldo acumulado", data: points }];
  }

  const months: string[] = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  const totals: Record<string, number> = Object.fromEntries(months.map(m => [m, 0]));
  goalAccountTransactions.value.forEach((tx: any) => {
    const key = tx.date?.slice(0, 7);
    if (key in totals) totals[key] += tx.type === "expense" ? -(Number(tx.amount) || 0) : Number(tx.amount) || 0;
  });
  return [{ name: "Movimentação", data: months.map(m => totals[m]) }];
});

const goalProgressChartOptions = computed(() => {
  const g = goalDetailModal.value.goal;
  const isDeposits = g?.mode === "deposits";
  const labels = isDeposits
    ? [...goalDeposits.value.deposits].sort((a, b) => a.date.localeCompare(b.date)).map(d => formatShortDate(d.date))
    : (() => {
        const now = new Date();
        const l: string[] = [];
        for (let i = 5; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          l.push(d.toLocaleDateString("pt-BR", { month: "short" }));
        }
        return l;
      })();
  return {
    chart: { toolbar: { show: false }, fontFamily: "inherit" },
    stroke: { curve: "smooth", width: 3 },
    colors: [g?.color || "#f59e0b"],
    dataLabels: { enabled: false },
    xaxis: { categories: labels },
    yaxis: { labels: { formatter: (v: number) => formatCurrency(v) } },
    grid: { strokeDashArray: 4 },
    tooltip: { y: { formatter: (v: number) => formatCurrency(v) } },
  };
});

const goalDetailIdFromPath = (path: string): string | null => {
  const m = path.match(/^\/goals\/([^/]+)$/);
  return m ? m[1] : null;
};

watch(() => route.path, (newPath) => {
  goalDetailModal.value.show = false;
  if (newPath === "/goals/new") {
    openCreateModal();
    return;
  }
  const editMatch = newPath.match(/^\/goals\/([^/]+)\/edit$/);
  if (editMatch) {
    const g = goals.value.find(x => x.id === editMatch[1]);
    if (g) openEditModal(g);
  } else {
    modal.value.show = false;
    const id = goalDetailIdFromPath(newPath);
    if (id) {
      const g = goals.value.find(x => x.id === id);
      if (g) void goToGoalDetail(g);
    }
  }
}, { immediate: true });

watch(goals, () => {
  const editMatch = route.path.match(/^\/goals\/([^/]+)\/edit$/);
  if (editMatch && !modal.value.show) {
    const g = goals.value.find(x => x.id === editMatch[1]);
    if (g) openEditModal(g);
    return;
  }
  const id = goalDetailIdFromPath(route.path);
  if (id && !goalDetailModal.value.show) {
    const g = goals.value.find(x => x.id === id);
    if (g) void goToGoalDetail(g);
  }
});
</script>
