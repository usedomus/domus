<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <MonthCarousel v-model="selectedMonth" full-width />
      <template #actions>
        <PageAddButton
          label="Novo"
          sheet-title="Novo lançamento"
          :items="[
            { label: 'Receita', tone: 'income', action: () => openNewTransaction('income') },
            { label: 'Despesa', tone: 'expense', action: () => openNewTransaction('expense') },
            { label: 'Transferência', tone: 'transfer', action: () => openNewTransaction('transfer') },
          ]"
        />
      </template>
    </PageBreadcrumb>
    
    <PageCard bare>

      <!-- Header: contagem + busca + filtros (o mês fica no PageBreadcrumb) -->
      <div class="mb-4 flex flex-col sm:flex-row gap-3 justify-between sm:items-center">
        <div class="flex items-center gap-3 min-w-0">
          <span class="hidden md:inline text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
            {{ loading ? 'Carregando...' : countLabel }}
          </span>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">
            <!-- Search -->
            <div class="relative w-full sm:max-w-md">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input aria-label="Buscar por nome, conta ou categoria"
                v-model="searchQuery"
                type="text"
                placeholder="Buscar por nome, conta ou categoria..."
                class="h-11 w-full pl-10 pr-10 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
            <button
                v-if="searchQuery"
                @click="searchQuery = ''"
                class="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
            </button>
            </div>

            <button
                type="button"
                :aria-pressed="pendingOnly"
                class="h-11 shrink-0 px-3 rounded-lg border text-sm whitespace-nowrap transition-colors"
                :class="pendingOnly
                  ? 'border-brand-500 bg-brand-500/10 font-semibold text-brand-700 dark:text-brand-300'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'"
                @click="pendingOnly = !pendingOnly"
            >
                Só pendentes
            </button>

            <!-- Abre modal com Categorias/Tags/Conta ou cartão -->
            <button
                type="button"
                @click="openFiltersModal()"
                class="h-11 shrink-0 flex items-center gap-2 px-3 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                :class="{ 'border-brand-500 ring-1 ring-brand-500': activeFiltersCount > 0 }"
            >
                <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 01.8 1.6l-6.3 8.4v5.5a1 1 0 01-1.45.9l-4-2A1 1 0 018 16.5v-3.5L1.7 4.6A1 1 0 013 4z"></path></svg>
                <span class="hidden sm:inline">Filtros</span>
                <span v-if="activeFiltersCount" class="bg-brand-500 text-gray-950 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                    {{ activeFiltersCount }}
                </span>
            </button>

            <!-- IA — menu único agrupando as ações de IA (categorizar/tag pendentes em lote); não é filtro, fica fora do modal de Filtros -->
            <DropdownMenu v-role="'finance'"
              v-if="hasOpenRouterKey !== false"
              root-class="relative shrink-0"
              :buttonClass="AI_TRIGGER_CLASS"
              menuClass="absolute right-0 top-full mt-2 z-40 w-56 p-2 space-y-1 bg-white border border-gray-200 rounded-2xl shadow-lg dark:border-gray-700 dark:bg-gray-800"
            >
              <template #icon>
                <ActionIcon name="ai" />
                <span>IA</span>
                <svg class="w-3 h-3 opacity-60" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path></svg>
              </template>
              <template #menu>
                <button
                  v-if="transactionType !== 'transfer'"
                  :disabled="categorizingPending"
                  @click="handleCategorizePending"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="md-category" class="w-4 h-4 shrink-0 text-gray-400" />
                  {{ categorizingPending ? 'Categorizando...' : 'Categorizar pendentes' }}
                </button>
                <button
                  :disabled="suggestingTagsPending"
                  @click="handleSuggestTagsPending"
                  class="flex items-center gap-2 w-full px-3 py-2 text-sm font-medium text-left text-gray-700 rounded-lg hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  <VIcon name="md-localoffer" class="w-4 h-4 shrink-0 text-gray-400" />
                  {{ suggestingTagsPending ? 'Sugerindo tags...' : 'Sugerir tags' }}
                </button>
              </template>
            </DropdownMenu>
        </div>
      </div>

      <!-- Modal de Filtros — uma tela por filtro (Categorias/Tags/Conta ou
           cartão), em vez de dropdown empilhado dentro do modal (cortava e
           sumia atrás do próprio scroll do modal). -->
      <FiltersModal
        :show="isFiltersModalOpen"
        :sections="filterSections"
        :has-active="activeFiltersCount > 0"
        :initial-section="filterInitialSection"
        @close="isFiltersModalOpen = false"
        @clear="clearAllFilters"
      >
        <template #icon-category>
          <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>
        </template>
        <template #category>
          <CategoryFilterList v-model="selectedCategories" :categories="categoriesInView" />
        </template>

        <template #icon-tags>
          <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"/></svg>
        </template>
        <template #tags>
          <TagFilterList v-model="selectedTags" :tags="tags" />
        </template>

        <template #icon-account>
          <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm0 3h18"/></svg>
        </template>
        <template #account>
          <AccountFilterList v-model="accountCardFilter" :accounts="filterAccounts" />
        </template>
      </FiltersModal>

      <!-- Discreto, não bloqueia — as features de IA funcionam sem chave,
           simplesmente ficam escondidas nessa tela. -->
      <p v-if="hasOpenRouterKey === false" class="mb-6 text-sm text-gray-500 dark:text-gray-400">
        <router-link to="/settings/openrouter" class="font-medium text-brand-600 hover:underline dark:text-brand-400">Configure sua chave de IA</router-link>
        pra categorizar pendentes e sugerir tags.
      </p>

      <!-- Resumo do mês -->
      <MonthSummaryBand
        v-if="summaryKind && !loading && transactions.length"
        class="mb-5"
        :kind="summaryKind"
        :summary="monthSummary"
        :previous-total="previousMonthTotal"
        :month-label="monthName(selectedMonth)"
        :previous-month-label="monthName(previousMonthDate)"
        :selected="selectedCategories"
        @toggle-slice="toggleCategory"
      />

      <!-- Carregando: linhas-esqueleto -->
      <div v-if="loading" class="space-y-3" aria-busy="true" aria-label="Carregando transações">
        <div v-for="n in 6" :key="n" class="grid grid-cols-[2.5rem_1fr_4.5rem] items-center gap-3 py-2">
          <span class="h-10 w-10 rounded-xl bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
          <span class="space-y-2">
            <span class="block h-2.5 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse" :style="{ width: `${45 + (n * 13) % 40}%` }"></span>
            <span class="block h-2 w-1/3 rounded bg-gray-100 dark:bg-white/[0.04]"></span>
          </span>
          <span class="h-2.5 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        </div>
      </div>

      <!-- Mês sem lançamentos -->
      <div v-else-if="transactions.length === 0" class="flex flex-col items-center gap-3 px-4 py-14 text-center">
        <span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-500">
          <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        </span>
        <p class="text-base font-semibold text-gray-900 dark:text-white">{{ emptyTitle }}</p>
        <p class="max-w-sm text-sm text-gray-500 dark:text-gray-400">Use o botão abaixo ou o + para lançar.</p>
        <div class="flex gap-2">
          <button v-role="'finance'" type="button" class="h-10 rounded-lg bg-brand-500 px-4 text-sm font-semibold text-gray-900 hover:bg-brand-600" @click="openNewTransaction(transactionModalType)">
            {{ emptyActionLabel }}
          </button>
        </div>
      </div>

      <!-- Filtros sem resultado -->
      <div v-else-if="groupedTransactions.length === 0" class="flex flex-col items-center gap-2 px-4 py-14 text-center">
        <p class="text-base font-semibold text-gray-900 dark:text-white">Nada com esses filtros em {{ monthName(selectedMonth).toLowerCase() }}</p>
        <p class="text-sm text-gray-500 dark:text-gray-400">{{ countLabel }} no mês ficaram de fora.</p>
        <button type="button" class="inline-flex items-center gap-2 mt-1 h-10 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-brand-600 hover:bg-gray-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-gray-800 justify-center" @click="clearAllFilters"><ActionIcon name="filter" size="sm" />
          Limpar filtros
        </button>
      </div>

      <div v-else class="space-y-5">
        <section v-for="group in groupedTransactions" :key="group.date" :aria-label="formatDateHeader(group.date)">
          <h3 class="flex items-baseline justify-between border-b border-gray-200 px-1 pb-2 dark:border-white/[0.07]">
            <span class="text-sm font-semibold text-gray-700 dark:text-gray-300">{{ formatDateHeader(group.date) }}</span>
            <span class="text-sm tabular-nums text-gray-500 dark:text-gray-400">{{ getGroupTotal(group.items) }}</span>
          </h3>
          <TransactionRow
            v-for="tx in group.items"
            :key="tx.id"
            :icon-color="accentColor(tx)"
            :name="tx.merchant_name || tx.description || (tx.type === 'transfer' ? 'Transferência' : 'Sem descrição')"
            :meta="rowMeta(tx)"
            :tags="(tx.transaction_tags || []).map((tagRel: any) => ({ id: tagRel.tags.id, name: tagRel.tags.name, color: tagRel.tags.color }))"
            :amount-text="rowAmount(tx)"
            :amount-tone="amountTone(tx)"
            :status-text="tx.done ? null : (tx.type === 'income' ? 'a receber' : tx.type === 'transfer' ? 'agendada' : 'pendente')"
            :fees-text="tx.fees && Number(tx.fees) > 0 ? 'c/ taxas' : null"
            :menu-items="GetTransactionActions(tx)"
            @click="openDetailsModal(tx)"
          >
            <template #icon>
              <VIcon v-if="tx.categories?.icon_slug" :name="tx.categories.icon_slug" class="w-5 h-5" />
              <svg v-else-if="tx.type === 'transfer'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>
              <span v-else class="text-[15px] font-semibold">{{ (tx.merchant_name || '?').charAt(0).toUpperCase() }}</span>
            </template>
          </TransactionRow>
        </section>
      </div>

    </PageCard>


    <!-- Transaction Modal -->
    <Teleport to="body">
        <TransactionModal
            :is-open="showTransactionModal"
            :initial-type="transactionModalType"
            :initial-date="initialDateFromQuery ?? undefined"
            :transaction-to-edit="editingTransaction"
            :allowed-methods="['account']"
            @close="handleCloseTransactionModal"
            @save="handleTransactionSaved"
        />
    </Teleport>

    <!-- Details Modal -->
    <TransactionDetailsModal
      :show="isDetailsModalOpen"
      :transaction="selectedTransaction"
      @close="closeToList"
      @edit="handleEdit"
      @delete="handleDelete"
      :show-duplicate="selectedTransaction?.type !== 'transfer'"
      @duplicate="openDuplicateModal"
      allow-convert
      @convert="openConvert"
      @toggle-done="fetchTransactions"
      @switch-transaction="handleSwitchTransaction"
    />

    <!-- Modal de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Transação"
      :message="`Tem certeza que deseja excluir a transação: &quot;${deleteModal.transaction?.merchant_name || deleteModal.transaction?.description || 'Sem descrição'}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="confirmDeleteTransaction"
    />
    <!-- Modal de Duplicar -->
    <ConfirmModal
      :show="duplicateModal.show"
      title="Duplicar Transação"
      variant="default"
      confirm-label="Duplicar"
      confirming-label="Duplicando..."
      :message="`Criar uma cópia de &quot;${duplicateModal.transaction?.merchant_name || duplicateModal.transaction?.description || 'Sem descrição'}&quot;, pendente, na mesma data?`"
      :loading="duplicateModal.loading"
      @cancel="closeDuplicateModal"
      @confirm="confirmDuplicateTransaction"
    />
    <DeleteRecurrenceModal
      :show="!!recurrenceDelete"
      :transaction="recurrenceDelete"
      @close="recurrenceDelete = null"
      @deleted="fetchTransactions()"
    />

    <!-- Alterar Valor (calculadora rápida) -->
    <Calculator
      :show="showValueCalculator"
      :initial-value="valueCalculatorTransaction ? Math.abs(Number(valueCalculatorTransaction.amount)) : 0"
      @close="closeValueCalculator"
      @confirm="confirmValueChange"
    />

    <!-- Mover para cartão: abre o modal de cartão já preenchido -->
    <ConvertTransactionModal :transaction="convertingTransaction" @close="convertingTransaction = null" @save="handleConverted" />

  </AdminLayout>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { useQuickCreate } from '@/composables/useQuickCreate';
import { ref, computed, watch, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from "pinia";
import { useTransactionRowActions, usePendingAiActions, useTagQueryFilter, useRouteDrivenModals } from "@/composables/useTransactionListPage";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import PageAddButton from '@/components/common/PageAddButton.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import Button from '@/components/ui/Button.vue';
import { AI_TRIGGER_CLASS } from '@/components/ui/aiStyles';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import TransactionDetailsModal from '@/components/financial/TransactionDetailsModal.vue';
import ConvertTransactionModal from '@/components/financial/ConvertTransactionModal.vue';
import { conversionTarget } from '@/utils/paymentMethodConversion';
import Calculator from '@/components/common/Calculator.vue';
import AccountFilterList, { type AccountCardFilterValue } from '@/components/financial/AccountFilterList.vue';
import TransactionRow from '@/components/financial/TransactionRow.vue';
import FiltersModal, { type FilterSection } from '@/components/common/FiltersModal.vue';
import TagFilterList from '@/components/common/TagFilterList.vue';
import CategoryFilterList from '@/components/common/CategoryFilterList.vue';
import PageCard from '@/components/ui/PageCard.vue';
import MonthSummaryBand from '@/components/financial/MonthSummaryBand.vue';
import {
  TRANSFER_LEGS_SELECT,
  accentColor,
  amountTone,
  collapseTransferLegs,
  displayValue,
  formatSigned,
  signedValue,
  summarizeMonth,
  transferInfo,
} from '@/utils/transactionDisplay';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import DeleteRecurrenceModal from '@/components/financial/DeleteRecurrenceModal.vue';

const route = useRoute();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);

// State
const loading = ref(false);
const transactions = ref<any[]>([]);
const searchQuery = ref('');
const isFiltersModalOpen = ref(false);
const selectedMonth = ref(new Date());

const isDetailsModalOpen = ref(false);
const selectedTransaction = ref<any>(null);

const showTransactionModal = ref(false);
const editingTransaction = ref<any>(null);
const fabTransactionType = ref<'income' | 'expense' | 'transfer' | null>(null);
const initialDateFromQuery = ref<string | null>(null);

// Exclusão
const {
  deleteModal, recurrenceDelete, handleDelete, closeDeleteModal, confirmDeleteTransaction,
  duplicateModal, openDuplicateModal, closeDuplicateModal, confirmDuplicateTransaction,
  showValueCalculator, valueCalculatorTransaction, handleChangeValue, closeValueCalculator, confirmValueChange,
} = useTransactionRowActions({ closeToList: () => closeToList(), refresh: () => fetchTransactions() });

// Alterar valor (calculadora rápida)

// Mover para cartão (mesma linha, revisada no modal de cartão)
const convertingTransaction = ref<any>(null);

// Tag Filter State
const selectedTags = ref<string[]>([]);
const filterInitialSection = ref<string | null>(null);
const initialAccountQuery = route.query.account as string | undefined;
const accountCardFilter = ref<AccountCardFilterValue>(
  initialAccountQuery ? { scope: 'account', id: initialAccountQuery }
  : { scope: 'all', id: null }
);

// Category Filter State
const selectedCategories = ref<string[]>([]);

// IA — categorizar/tag pendentes em lote + busca em linguagem natural
const { categorizingPending, suggestingTagsPending, handleCategorizePending, handleSuggestTagsPending } = usePendingAiActions(() => fetchTransactions());
// Computed Logic
// Todas as tags do workspace (não só as que aparecem nas transações já
// carregadas) — senão um filtro passado por parâmetro (?tag=/?category=) de
// uma tag/categoria sem lançamento no mês atual nunca é encontrado e o
// filtro não aplica.
const allTags = ref<any[]>([]);
const allCategories = ref<any[]>([]);

const tags = computed(() => allTags.value);

const transactionType = computed(() => {
  const path = route.path;
  if (path.includes('/income')) return 'income';
  if (path.includes('/expense')) return 'expense';
  if (path.includes('/transfer')) return 'transfer';
  return 'all';
});

// Categorias do tipo certo pra essa página (Receitas só mostra categorias de
// receita, Despesas só as de despesa) — lista completa do workspace, não só
// as que já têm lançamento no mês (ver comentário de `allTags` acima).
const categoriesInView = computed(() => {
  if (transactionType.value === 'income') return allCategories.value.filter(c => c.type === 'income' || c.type === 'both');
  if (transactionType.value === 'expense') return allCategories.value.filter(c => c.type === 'expense' || c.type === 'both');
  return allCategories.value;
});

const transactionModalType = computed<'income' | 'expense' | 'transfer'>(() => {
  if (editingTransaction.value) return editingTransaction.value.type;
  if (fabTransactionType.value) return fabTransactionType.value;
  return transactionType.value === 'all' ? 'expense' : transactionType.value;
});

const currentPageTitle = computed(() => {
  switch (transactionType.value) {
    case 'income': return 'Receitas';
    case 'expense': return 'Despesas';
    case 'transfer': return 'Transferências';
    default: return 'Transações';
  }
});

// ─── Resumo do mês ───────────────────────────────────────────────────────────
const pendingOnly = ref(false);
const previousMonthTotal = ref<number | null>(null);

const previousMonthDate = computed(() => {
  const d = new Date(selectedMonth.value);
  return new Date(d.getFullYear(), d.getMonth() - 1, 1);
});

const monthName = (date: Date) => {
  const name = new Date(date).toLocaleString('pt-BR', { month: 'long' });
  return name.charAt(0).toUpperCase() + name.slice(1);
};

const summaryKind = computed(() => (transactionType.value === 'all' ? null : transactionType.value));

const todayIso = () => new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-');

const monthSummary = computed(() => summarizeMonth(displayTransactions.value, summaryKind.value ?? 'expense', todayIso()));

const NOUNS: Record<string, [string, string]> = {
  income: ['receita', 'receitas'],
  expense: ['despesa', 'despesas'],
  transfer: ['transferência', 'transferências'],
  all: ['transação', 'transações'],
};
const countLabel = computed(() => {
  const count = displayTransactions.value.length;
  const [one, many] = NOUNS[transactionType.value];
  return `${count} ${count === 1 ? one : many}`;
});
const emptyTitle = computed(() => `Nenhuma ${NOUNS[transactionType.value][0]} em ${monthName(selectedMonth.value).toLowerCase()} ainda`);
const emptyActionLabel = computed(() => ({
  income: 'Lançar receita',
  expense: 'Lançar despesa',
  transfer: 'Nova transferência',
  all: 'Nova transação',
}[transactionType.value]));

// Categoria clicada no resumo entra/sai do filtro de categorias.
const toggleCategory = (key: string) => {
  const current = selectedCategories.value;
  selectedCategories.value = current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
};

// Total do mês anterior (mesmo tipo e mesmo filtro de conta) para a comparação.
const fetchPreviousMonthTotal = async () => {
  if (!currentWorkspace.value || transactionType.value === 'all') {
    previousMonthTotal.value = null;
    return;
  }
  const { startDate, endDate } = computeMonthRange(previousMonthDate.value);
  let query = supabase
    .from('transactions')
    .select('amount, fees, type')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('type', transactionType.value)
    .is('credit_card_id', null)
    .gte('date', startDate)
    .lte('date', endDate);
  if (accountCardFilter.value.scope === 'account') query = query.eq('account_id', accountCardFilter.value.id);
  // Transferência: só a perna de saída (uma por transferência).
  if (transactionType.value === 'transfer' && accountCardFilter.value.scope !== 'account') query = query.lt('amount', 0);
  const { data, error } = await query;
  if (error) {
    console.error('Erro ao buscar o mês anterior:', error);
    previousMonthTotal.value = null;
    return;
  }
  const total = (data || []).reduce((sum, tx) => sum + displayValue(tx), 0);
  previousMonthTotal.value = total > 0 ? total : null;
};

// Grouping Logic
// Transferências: uma linha por transferência (origem → destino).
const displayTransactions = computed(() =>
  transactionType.value === 'transfer' ? collapseTransferLegs(transactions.value) : transactions.value
);

const groupedTransactions = computed(() => {
  let filtered = displayTransactions.value;

  if (pendingOnly.value) {
    filtered = filtered.filter(tx => !tx.done);
  }

  // Search filter
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase();
    filtered = filtered.filter(tx => 
      (tx.merchant_name && tx.merchant_name.toLowerCase().includes(q)) ||
      (tx.description && tx.description.toLowerCase().includes(q)) ||
      (tx.category?.name && tx.category.name.toLowerCase().includes(q)) ||
      (tx.accounts?.name && tx.accounts.name.toLowerCase().includes(q))
    );
  }

  // Tag filter (OR logic)
  if (selectedTags.value.length > 0) {
      filtered = filtered.filter(tx => {
          if (!tx.transaction_tags || !tx.transaction_tags.length) return false;
          // Check if any of the tx tags is in selectedTags
          return tx.transaction_tags.some((t: any) => selectedTags.value.includes(t.tags.id));
      });
  }

  // Category filter (OR logic)
  if (selectedCategories.value.length > 0) {
      filtered = filtered.filter(tx => selectedCategories.value.includes(tx.categories?.id ?? 'none'));
  }

  // Group by Date
  const groups: Record<string, any[]> = {};
  
  filtered.forEach(tx => {
    // tx.date is ISO string (UTC). Convert to local YYYY-MM-DD for grouping.
    const d = new Date(tx.date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dateKey = `${year}-${month}-${day}`;
    if (!groups[dateKey]) {
      groups[dateKey] = [];
    }
    groups[dateKey].push(tx);
  });

  // Sort groups by date descending
  return Object.keys(groups)
    .sort((a, b) => b.localeCompare(a)) // Descending
    .map(date => ({
      date,
      items: groups[date] // Items inside are already sorted by fetch order (date desc)
    }));
});

// Formatting
const formatDateHeader = (dateStr: string) => {
  if (!dateStr) return '';
  
  let cleanDate = dateStr;

  // If ISO string (has T), convert to local date first
  if (dateStr.includes('T')) {
      const d = new Date(dateStr);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      cleanDate = `${year}-${month}-${day}`;
  }

  const date = new Date(cleanDate + 'T12:00:00'); // Force noon to avoid TZ issues
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';

  // Format: "Seg, 30 de Dezembro"
  const weekday = date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const day = date.getDate();
  const month = date.toLocaleDateString('pt-BR', { month: 'long' });
  
  // Capitalize weekday
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  
  return `${weekdayCap}, ${day} de ${month}`;
};

// Total do dia no mesmo formato das linhas (despesa com −, receita com +,
// transferência sem sinal).
const getGroupTotal = (items: any[]) => {
    if (transactionType.value === 'transfer') {
        return formatSigned(items.reduce((sum, tx) => sum + displayValue(tx), 0), true);
    }
    return formatSigned(items.reduce((sum, tx) => sum + signedValue(tx), 0));
};

const rowAmount = (tx: any) => (tx.type === 'transfer' ? formatSigned(displayValue(tx), true) : formatSigned(signedValue(tx)));

// "Categoria · Conta · ↻ 3/5" (transferência: "Origem → Destino · ↻ fixa").
const rowMeta = (tx: any) => {
    const parts: string[] = [];
    const transfer = transferInfo(tx);
    if (transfer) {
        parts.push(`${transfer.from} → ${transfer.to}`);
    } else {
        parts.push(tx.categories?.name || 'Sem categoria');
        parts.push(tx.accounts?.name || 'Conta');
    }
    if (tx.recurrence_id || tx.installment_number) {
        parts.push(tx.installment_total ? `↻ ${tx.installment_number}/${tx.installment_total}` : '↻ fixa');
    }
    return parts.join(' · ');
};

const GetTransactionActions = (tx: any) => [
  {
    label: 'Editar',
    icon: 'md-edit',
    onClick: () => handleEdit(tx)
  },
  {
    label: 'Duplicar',
    icon: 'md-contentcopy',
    onClick: () => openDuplicateModal(tx)
  },
  {
    label: 'Alterar Valor',
    icon: 'md-attachmoney',
    onClick: () => handleChangeValue(tx)
  },
  // Lançamento avulso de conta pode ir pro cartão (revisa no modal antes).
  ...(conversionTarget(tx) === 'card' ? [{
    label: 'Mover para cartão',
    icon: 'md-creditcard',
    onClick: () => openConvert(tx)
  }] : []),
  {
    label: 'Excluir',
    icon: 'md-delete',
    onClick: () => handleDelete(tx)
  }
];

// Fecha o modal de detalhe voltando a URL pra lista (sem :id) — só navega se
// a rota atual realmente tem o :id (evita push redundante quando a origem
// foi o FAB "Nova Transação", que nunca muda a rota).
const closeToList = () => {
  if (route.params.id) void router.push({ path: `/transactions/${transactionType.value}`, query: route.query });
};

const handleEdit = (tx: any) => {
  void router.push({ path: `/transactions/${transactionType.value}/${tx.id}/edit`, query: route.query });
};

// Troca pra outra perna de uma transferência sem depender dela estar na lista
// carregada (pode estar em outra conta filtrada) — modal já traz o objeto
// completo buscado direto no banco.
const handleSwitchTransaction = (tx: any) => {
  selectedTransaction.value = tx;
  void router.replace({ path: `/transactions/transfer/${tx.id}`, query: route.query });
};




const openConvert = (tx: any) => {
  closeToList();
  convertingTransaction.value = tx;
};

const handleConverted = () => {
  convertingTransaction.value = null;
  void fetchTransactions();
};

const openDetailsModal = (tx: any) => {
    void router.push({ path: `/transactions/${transactionType.value}/${tx.id}`, query: route.query });
};




const clearAllFilters = () => {
    pendingOnly.value = false;
    selectedTags.value = [];
    selectedCategories.value = [];
    accountCardFilter.value = { scope: 'all', id: null };
    searchQuery.value = '';
};

const activeFiltersCount = computed(() => {
    let count = selectedCategories.value.length + selectedTags.value.length;
    if (accountCardFilter.value.scope !== 'all') count += 1;
    return count;
});

const openFiltersModal = () => {
  filterInitialSection.value = null;
  isFiltersModalOpen.value = true;
};

const filterSections = computed<FilterSection[]>(() => {
  const nCat = selectedCategories.value.length;
  const nTag = selectedTags.value.length;
  const accountName = accountCardFilter.value.scope === 'account'
    ? filterAccounts.value.find((a) => a.id === accountCardFilter.value.id)?.name
    : null;
  return [
    { id: 'category', label: 'Categorias', summary: nCat === 0 ? 'Todas' : `${nCat} ${nCat === 1 ? 'selecionada' : 'selecionadas'}` },
    { id: 'tags', label: 'Tags', summary: nTag === 0 ? 'Todas' : `${nTag} ${nTag === 1 ? 'selecionada' : 'selecionadas'}` },
    { id: 'account', label: 'Conta ou cartão', summary: accountName || 'Todos' },
  ];
});


// Todas as tags/categorias do workspace (independente do mês) — usadas pelos
// filtros e pela validação de ?tag=/?category= vindo por URL.
const filterAccounts = ref<{ id: string; name: string }[]>([]);

const fetchFilterOptions = async () => {
  if (!currentWorkspace.value) return;
  const workspaceId = currentWorkspace.value.id;
  try {
    const [tagsRes, categoriesRes, accountsRes] = await Promise.all([
      supabase.from('tags').select('*').eq('workspace_id', workspaceId).order('name', { ascending: true }),
      supabase.from('categories_resolved').select('id, name, color, icon_slug, type, parent_id').eq('workspace_id', workspaceId).order('name', { ascending: true }),
      supabase.from('accounts').select('id, name, is_default').eq('workspace_id', workspaceId).eq('archived', false).order('is_default', { ascending: false }).order('name'),
    ]);
    allTags.value = tagsRes.data || [];
    allCategories.value = categoriesRes.data || [];
    filterAccounts.value = accountsRes.data || [];
  } catch (err) {
    console.error('Erro ao buscar tags/categorias/contas para filtro:', err);
  }
};

// Início/fim do mês selecionado no MonthCarousel.
const computeMonthRange = (month: Date) => {
  const year = month.getFullYear();
  const monthNum = month.getMonth() + 1;
  const startDate = `${year}-${String(monthNum).padStart(2, '0')}-01`;
  const lastDay = new Date(year, monthNum, 0).getDate();
  const endDate = `${year}-${String(monthNum).padStart(2, '0')}-${lastDay} 23:59:59`;
  return { startDate, endDate };
};

// Data Fetching
const fetchTransactions = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    // Busca NL com range livre (ex: "últimos 3 meses") sobrepõe o mês do
    // carousel — limpo ao trocar de mês manualmente ou em "Limpar Filtros".
    const { startDate, endDate } = computeMonthRange(selectedMonth.value);

    let query = supabase
      .from('transactions')
      .select(`
        *,
        categories:category_resolved(id, name, color, icon_slug),
        accounts:accounts!transactions_account_id_fkey (id, name),
        credit_cards (id, name, brand, last_4_digits),
        invoices (id, month, year, status),
        ${TRANSFER_LEGS_SELECT},
        transaction_tags (
          tags (
            id,
            name,
            color
          )
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .gte('date', startDate)
      .lte('date', endDate)
      .order('date', { ascending: false });

    // Apply Type Filter
    if (transactionType.value !== 'all') {
      query = query.eq('type', transactionType.value);
    }

    // Cartão fica de fora dessas telas por enquanto (parte de cartão ainda
    // não pronta pra Receitas/Despesas/Transferências/Extrato) — só conta.
    query = query.is('credit_card_id', null);
    if (accountCardFilter.value.scope === 'account') {
      query = query.eq('account_id', accountCardFilter.value.id);
    }

    const { data, error } = await query;

    if (error) throw error;
    transactions.value = data || [];
    void fetchPreviousMonthTotal();

  } catch (err) {
    console.error('Erro ao buscar transações:', err);
  } finally {
    loading.value = false;
  }
};


const openNewTransaction = (type: 'income' | 'expense' | 'transfer') => {
  editingTransaction.value = null;
  fabTransactionType.value = type;
  showTransactionModal.value = true;
};

const handleCloseTransactionModal = () => {
  forgetRouteModal();
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  initialDateFromQuery.value = null;
  closeToList();
};

const handleTransactionSaved = () => {
  forgetRouteModal();
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  closeToList();
  void fetchTransactions();
};

// Watches
watch([currentWorkspace, selectedMonth, transactionType, accountCardFilter], () => {
    void fetchTransactions();
}, { immediate: true, deep: true });

// Sincroniza os modais de detalhe/edição com a URL (/transactions/<tipo>/:id
// e /:id/edit) — permite compartilhar link direto pra uma transação e faz o
// botão voltar do navegador fechar o modal em vez de sair da página. Só abre
// se a transação já estiver na lista carregada (mês atual); um link direto
// pra uma transação de outro mês não abre sozinho (limitação conhecida).
// /:id abre o detalhe e /:id/edit a edição, depois que a lista carrega.
const { forgetRouteModal } = useRouteDrivenModals({
  transactionId: () => route.params.id as string | undefined,
  transactions,
  selectedTransaction,
  isDetailsModalOpen,
  editingTransaction,
  showTransactionModal,
});

watch(currentWorkspace, (w) => {
    if (w) void fetchFilterOptions();
}, { immediate: true });

// Reset filters when changing views (transaction type) — a menos que a
// navegação já traga um filtro de conta/cartão explícito na URL (ex: atalho
// "Receita"/"Despesa" no dropdown de ações de uma conta específica).
watch([transactionType, () => route.query.account], ([, accountQuery]) => {
    searchQuery.value = '';
    selectedTags.value = [];
    selectedCategories.value = [];
    if (accountQuery) {
        accountCardFilter.value = { scope: 'account', id: accountQuery as string };
    } else {
        accountCardFilter.value = { scope: 'all', id: null };
    }
});

// ?tag= na URL (ex.: link de uma tag) seleciona e abre os filtros.
useTagQueryFilter({
  tags,
  selectedTags,
  onApplied: () => {
    isFiltersModalOpen.value = true;
    filterInitialSection.value = 'tags';
  },
});

// Handle URL Category Parameter (ex: link "Ver lançamentos" de um orçamento)
const lastProcessedCategory = ref<string | null>(null);
watch([() => route.query.category, categoriesInView], ([newCategoryQuery, currentCategories]) => {
    const newQueryStr = newCategoryQuery ? (Array.isArray(newCategoryQuery) ? newCategoryQuery.join(',') : String(newCategoryQuery)) : null;

    if (newCategoryQuery && currentCategories.length) {
        if (newQueryStr === lastProcessedCategory.value) {
            return;
        }

        const categoryIds = Array.isArray(newCategoryQuery) ? newCategoryQuery : [newCategoryQuery];
        const validIds: string[] = categoryIds.filter((id: any) => typeof id === 'string' && currentCategories.some(c => c.id === id)) as string[];

        const sortedIds = (ids: string[]) => [...ids].sort((a, b) => a.localeCompare(b));
        if (validIds.length > 0 && JSON.stringify(sortedIds(validIds)) !== JSON.stringify(sortedIds(selectedCategories.value))) {
            selectedCategories.value = validIds;
        }

        lastProcessedCategory.value = newQueryStr;
    } else if (!newCategoryQuery) {
        lastProcessedCategory.value = null;
    }
}, { immediate: true });

onMounted(() => {
    // Initial fetch handled by watch immediate

    // Vindo do calendário (?date=YYYY-MM-DD) — abre o modal já com a data
    // do dia clicado, em vez do usuário ter que digitar de novo.
    const dateQuery = route.query.date as string | undefined;
    if (dateQuery) {
        initialDateFromQuery.value = dateQuery;
        openNewTransaction(transactionType.value === 'all' ? 'expense' : transactionType.value);
    }
});

// "+" do menu (Nova despesa/receita/transferência): abre o formulário do tipo da tela.
useQuickCreate(() => openNewTransaction(transactionType.value as 'income' | 'expense' | 'transfer'));
</script>
