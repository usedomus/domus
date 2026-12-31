<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="A pagar">
      <template #actions>
        <ArchivedToggle v-if="!loading" :active="showArchived" :count="archivedCards.length" @toggle="toggleArchived" />
        <PageAddButton v-role="'finance'" label="Novo a pagar" @click="openForm(null)" />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <div class="space-y-5">
        <p class="text-sm text-gray-500 dark:text-gray-400">
          Dívidas e compromissos (IPTU, financiamento, empréstimo, acordo). Cada dívida escolhe se entra no fluxo de caixa; cada pagamento vira despesa, vincula um lançamento que já existe ou sai do FGTS.
        </p>

        <LoadingSpinner v-if="loading" />

        <EmptyState
          v-else-if="showArchived && !archivedCards.length"
          title="Nada arquivado"
          description="Dívidas encerradas ou quitadas aparecem aqui."
        />

        <EmptyState
          v-else-if="!showArchived && !cards.length"
          title="Nada a pagar"
          :description="archivedCards.length ? 'Tudo quitado ou encerrado. As dívidas antigas estão em Arquivados.' : 'Use Novo a pagar para registrar uma dívida: impostos em cotas, financiamento, empréstimo, acordo ou o que você deve a alguém.'"
        />

        <template v-else>
          <h2 v-if="showArchived" class="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Arquivados — encerrados e quitados</h2>
          <div v-if="!showArchived" class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Falta pagar</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(totals.remaining) }}</p>
              <p v-if="totals.financingBalance > 0" class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">inclui {{ formatBRL(totals.financingBalance) }} de saldo devedor de financiamento</p>
            </div>
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Vencido</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums" :class="totals.overdue > 0.005 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-white'">{{ formatBRL(totals.overdue) }}</p>
              <p v-if="totals.charges > 0.005" class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">+ {{ formatBRL(totals.charges) }} de multa e juros (estimado)</p>
            </div>
            <div class="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <p class="text-sm text-gray-500 dark:text-gray-400">Próximos 30 dias</p>
              <p class="mt-1 text-2xl font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(totals.next30) }}</p>
            </div>
          </div>

          <ChartCard
            v-if="!showArchived"
            title="Evolução das dívidas por tipo"
            :subtitle="`hoje ${formatBRL(totals.remaining)}`"
            :empty="!chartPayables.length"
            empty-message="Sem dados para o gráfico."
          >
            <DebtEvolutionChart :payables="chartPayables" :today="todayIso()" />
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Previsão considera os itens pagos em dia daqui para frente; os já vencidos continuam em aberto. Financiamento aparece a partir da data do saldo informado.</p>
          </ChartCard>

          <!-- Filtro por tipo -->
          <div v-if="kindFilters.length > 1" class="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
            <button
              v-for="f in [{ value: 'all', label: 'Todas', count: listCards.length }, ...kindFilters]"
              :key="f.value"
              type="button"
              :aria-pressed="kindFilter === f.value"
              class="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm"
              :class="kindFilter === f.value
                ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-400 dark:bg-brand-500/10 dark:text-brand-300'
                : 'border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800'"
              @click="kindFilter = f.value"
            >{{ f.label }} <span class="text-xs opacity-70">{{ f.count }}</span></button>
          </div>

          <article
            v-for="card in filteredCards"
            :key="card.id"
            class="space-y-4 rounded-2xl border border-gray-200 p-5 dark:border-gray-800"
            :class="card.archived ? 'bg-white/70 dark:bg-gray-900/70' : 'bg-white dark:bg-gray-900'"
          >
            <div class="flex items-start gap-3">
              <span
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                :class="card.archived ? 'bg-gray-200 text-gray-600 dark:bg-gray-800 dark:text-gray-300' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'"
                aria-hidden="true"
              >
                <VIcon :name="kindInfo(card.kind).icon" class="h-5 w-5" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-base font-semibold text-gray-900 dark:text-white">
                  {{ card.creditor }}
                  <span class="ml-1 rounded-full bg-gray-100 px-2 py-0.5 align-middle text-xs font-normal text-gray-600 dark:bg-gray-800 dark:text-gray-300">{{ kindInfo(card.kind).label }}</span>
                  <span v-if="card.archived" class="ml-1 rounded-full bg-emerald-500/10 px-2 py-0.5 align-middle text-xs font-semibold text-emerald-600 dark:text-emerald-400">{{ card.raw.closed_at ? `encerrado em ${formatDateBR(card.raw.closed_at.slice(0, 10))}` : 'quitado' }}</span>
                  <span v-if="card.raw.in_cashflow && !card.archived" class="ml-1 rounded-full bg-sky-100 px-2 py-0.5 align-middle text-xs font-normal text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" title="Itens em aberto entram na projeção de saldo">no fluxo</span>
                </p>
                <p class="truncate text-sm text-gray-500 dark:text-gray-400">{{ card.subtitle }}</p>
                <p v-if="hasCharges(card.rule)" class="truncate text-xs text-gray-500 dark:text-gray-400">Atraso: {{ ruleLabel(card.rule) }}</p>
                <p v-if="card.raw.notes" class="mt-1 whitespace-pre-line text-xs text-gray-600 dark:text-gray-300">{{ card.raw.notes }}</p>
              </div>
              <div class="text-right">
                <template v-if="card.financing">
                  <p class="text-lg font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(card.financing.balance ?? 0) }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">saldo devedor</p>
                </template>
                <template v-else>
                  <p class="text-lg font-semibold tabular-nums text-gray-900 dark:text-white">{{ formatBRL(card.summary.total) }}</p>
                  <p class="text-xs text-gray-500 dark:text-gray-400">falta {{ formatBRL(card.summary.remaining) }}</p>
                </template>
              </div>
            </div>

            <!-- Financiamento: prazo e quitação -->
            <div v-if="card.financing" class="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3 text-sm sm:grid-cols-4 dark:bg-gray-800/60">
              <div>
                <p class="text-xs text-gray-500 dark:text-gray-400">Parcelas restantes</p>
                <p class="font-semibold tabular-nums text-gray-900 dark:text-white">{{ card.financing.remaining }}</p>
              </div>
              <div>
                <p class="text-xs text-gray-500 dark:text-gray-400">Quitação prevista</p>
                <p class="font-semibold text-gray-900 dark:text-white">{{ card.financing.lastDue ? monthYear(card.financing.lastDue) : '—' }}</p>
              </div>
              <div>
                <p class="text-xs text-gray-500 dark:text-gray-400">Próxima parcela</p>
                <p class="font-semibold tabular-nums text-gray-900 dark:text-white">{{ card.summary.next || card.summary.overdueCount ? formatBRL((card.summary.items.find((i) => i.status !== 'paid')?.remaining) ?? 0) : '—' }}</p>
              </div>
              <div>
                <p class="text-xs text-gray-500 dark:text-gray-400">Contrato</p>
                <p class="truncate text-gray-900 dark:text-white">{{ financingLabel(card) }}</p>
              </div>
            </div>
            <div v-else class="space-y-1.5">
              <div class="h-2.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800" role="img" :aria-label="`${card.pct}% pago`">
                <div class="h-full rounded-full bg-emerald-500" :style="{ width: `${card.pct}%` }"></div>
              </div>
              <div class="flex flex-wrap justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span>{{ card.summary.paidCount }} de {{ card.summary.items.length }} {{ card.summary.items.length === 1 ? 'item pago' : 'itens pagos' }} · {{ formatBRL(card.summary.paid) }} pago</span>
                <span v-if="card.summary.overdueCount" class="text-red-600 dark:text-red-400">{{ card.summary.overdueCount }} {{ card.summary.overdueCount === 1 ? 'vencido' : 'vencidos' }} · {{ formatBRL(card.summary.overdue) }}</span>
                <span v-else-if="card.summary.next?.due_date">próximo {{ formatBRL(card.summary.next.remaining) }} em {{ formatDateBR(card.summary.next.due_date) }}</span>
              </div>
            </div>

            <p
              v-if="card.reimbursement.count"
              class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-500/10 dark:text-sky-200"
            >
              <span class="font-medium">Reembolso{{ card.reimbursement.payers.length ? ` · ${card.reimbursement.payers.join(', ')}` : '' }}:</span>
              <span>pedido {{ formatBRL(card.reimbursement.requested) }} · recebido {{ formatBRL(card.reimbursement.received) }}</span>
              <span v-if="card.reimbursement.writtenOff > 0.005">· não pago {{ formatBRL(card.reimbursement.writtenOff) }}</span>
              <span v-if="card.reimbursement.openCount">· {{ card.reimbursement.openCount }} {{ card.reimbursement.openCount === 1 ? 'pedido em aberto' : 'pedidos em aberto' }}</span>
              <span v-if="card.summary.paid > 0.005" class="basis-full" title="Pago à dívida menos o que o reembolso já devolveu">Custo líquido até agora: {{ formatBRL(Math.max(0, card.summary.paid - card.reimbursement.received)) }}</span>
              <router-link to="/transactions/receivables" class="ml-auto font-medium underline-offset-2 hover:underline">Ver no A receber</router-link>
            </p>

            <DisclosureButton
              :open="itemsOpen.has(card.id)"
              :label="`${card.financing ? 'Parcelas' : 'Itens'} (${card.summary.items.length})`"
              :controls="`payable-items-${card.id}`"
              @toggle="toggleItems(card.id)"
            />
            <div v-if="itemsOpen.has(card.id)" :id="`payable-items-${card.id}`" class="-mt-2 divide-y divide-gray-100 text-sm dark:divide-gray-800">
              <div v-for="row in card.visibleItems" :key="row.id" class="grid grid-cols-[1fr_auto_6.5rem] items-center gap-3 py-2">
                <span class="min-w-0 truncate text-gray-600 dark:text-gray-300">
                  {{ row.due_date ? formatDateBR(row.due_date) : 'Sem vencimento' }}<template v-if="row.description"> · {{ row.description }}</template>
                  <span v-if="card.requestedItemIds.has(row.id)" class="ml-1 rounded-full bg-sky-100 px-1.5 py-0.5 text-[11px] text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" title="Este item já está num pedido de reembolso">reembolso pedido</span>
                </span>
                <span class="tabular-nums text-gray-900 dark:text-white">
                  {{ formatBRL(row.amount) }}
                  <span v-if="row.paid > 0.005 && row.status !== 'paid'" class="block text-right text-xs text-gray-500 dark:text-gray-400">falta {{ formatBRL(row.remaining) }}</span>
                  <span v-if="card.chargesToday[row.id]" class="block text-right text-xs text-red-600 dark:text-red-400" title="Estimativa de multa e juros se pagar hoje">hoje ~{{ formatBRL(row.remaining + card.chargesToday[row.id]) }}</span>
                </span>
                <span class="text-right text-xs" :class="STATUS_CLASSES[row.status]">{{ statusLabel(card, row.status) }}</span>
              </div>
              <button
                v-if="card.hiddenCount"
                type="button"
                class="w-full py-2 text-left text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
                @click="toggleExpanded(card.id)"
              >{{ expanded.has(card.id) ? 'Mostrar menos' : `Mostrar mais ${card.hiddenCount}` }}</button>
            </div>

            <FinanceAttachments
              v-if="attachmentsOpen.has(card.id) && currentWorkspace"
              :workspace-id="currentWorkspace.id"
              :owner="{ payableId: card.id }"
              :items="attachmentItemOptions(card)"
              title="Anexos (nota fiscal, contrato, boleto)"
              @changed="(n) => setAttachmentCount(card.id, n)"
            />

            <div class="flex flex-wrap gap-2">
              <Button v-if="!card.archived" v-role="'finance'" size="sm" variant="primary" icon="pay" :disabled="card.summary.remaining <= 0.005" :on-click="() => (paying = card)">Registrar pagamento</Button>
              <Button v-if="card.financing && !card.archived" v-role="'finance'" size="sm" variant="outline" icon="next" :on-click="() => (amortizing = card)">Amortização extra</Button>
              <Button size="sm" variant="outline" icon="view" :on-click="() => (summaryCard = card)">Resumo do ano</Button>
              <Button
                v-if="!card.financing && !card.raw.closed_at"
                v-role="'finance'"
                size="sm"
                variant="outline"
                icon="sync"
                :disabled="card.requestedItemIds.size >= card.summary.items.length"
                :on-click="() => (requesting = card)"
              >Pedir reembolso</Button>
              <Button
                size="sm"
                variant="outline"
                icon="attach"
                :aria-expanded="attachmentsOpen.has(card.id)"
                :on-click="() => toggleAttachments(card.id)"
              >Anexos<template v-if="attachmentCount(card)"> ({{ attachmentCount(card) }})</template></Button>
              <Button v-if="!card.raw.closed_at" v-role="'finance'" size="sm" variant="outline" icon="edit" :on-click="() => openForm(card)">Editar</Button>
              <button
                v-if="!card.raw.closed_at"
                v-role="'finance'"
                type="button"
                class="inline-flex h-11 items-center rounded-lg px-3 text-sm text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                @click="toClose = card"
              >Encerrar</button>
              <button
                v-else
                v-role="'finance'"
                type="button"
                class="inline-flex h-11 items-center rounded-lg px-3 text-sm text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-800"
                :disabled="saving"
                @click="reopenPayable(card)"
              >Reabrir</button>
              <button
                v-role="'finance'"
                type="button"
                class="ml-auto inline-flex h-11 items-center rounded-lg px-3 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                @click="toDelete = card"
              >Excluir</button>
            </div>
          </article>
        </template>
      </div>
    </PageCard>

    <PayableFormModal
      v-if="currentWorkspace"
      :show="formOpen"
      :payable="editing"
      :workspace-id="currentWorkspace.id"
      :accounts="accounts"
      :category-options="categoryOptions"
      :known-creditors="knownCreditors"
      @close="formOpen = false"
      @saved="afterSave(() => (formOpen = false))"
    />
    <PayablePaymentModal
      v-if="currentWorkspace"
      :card="paying"
      :workspace-id="currentWorkspace.id"
      :accounts="accounts"
      @close="paying = null"
      @saved="afterSave(() => (paying = null))"
    />
    <ExtraAmortizationModal
      v-if="currentWorkspace"
      :card="amortizing"
      :workspace-id="currentWorkspace.id"
      :accounts="accounts"
      @close="amortizing = null"
      @saved="afterSave(() => (amortizing = null))"
    />
    <AnnualSummaryModal :card="summaryCard" @close="summaryCard = null" />
    <ReimbursementRequestModal
      :card="requesting"
      :known-payers="knownPayers"
      @close="requesting = null"
      @saved="afterSave(() => (requesting = null))"
    />

    <ConfirmModal
      :show="!!toClose"
      title="Encerrar a pagar"
      :message="toClose ? `Encerrar ${toClose.creditor}? Ele vai para Arquivados, sai do fluxo de caixa e para de avisar; os pagamentos já lançados continuam na conta.` : ''"
      :loading="saving"
      @confirm="closePayable"
      @cancel="toClose = null"
    />
    <ConfirmModal
      :show="!!toDelete"
      title="Excluir a pagar"
      :message="toDelete ? `Excluir ${toDelete.creditor} e todos os itens e anexos? Os pagamentos já lançados continuam na conta e os pedidos de reembolso continuam no A receber.` : ''"
      :loading="saving"
      @confirm="deletePayable"
      @cancel="toDelete = null"
    />
  </AdminLayout>
</template>

<script setup lang="ts">
// A pagar: dívidas por tipo (imposto, financiamento, empréstimo, acordo...).
// Itens livres com multa/juros por atraso; financiamento com parcelas geradas
// pelo contrato. Cada dívida escolhe se entra no fluxo de caixa.
// Banco: supabase/migrations/20260930070000_payables.sql, …080000_payable_charges.sql,
// …090000_payable_kinds_financing.sql. Modais em src/components/payables.
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageCard from '@/components/ui/PageCard.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import ArchivedToggle from '@/components/common/ArchivedToggle.vue';
import DisclosureButton from '@/components/ui/DisclosureButton.vue';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import Button from '@/components/ui/Button.vue';
import PayableFormModal from '@/components/payables/PayableFormModal.vue';
import PayablePaymentModal from '@/components/payables/PayablePaymentModal.vue';
import ExtraAmortizationModal from '@/components/payables/ExtraAmortizationModal.vue';
import AnnualSummaryModal from '@/components/payables/AnnualSummaryModal.vue';
import ReimbursementRequestModal from '@/components/payables/ReimbursementRequestModal.vue';
import { summarizeReimbursements } from '@/utils/reimbursements';
import DebtEvolutionChart from '@/components/payables/DebtEvolutionChart.vue';
import ChartCard from '@/components/common/ChartCard.vue';
import FinanceAttachments from '@/components/financial/FinanceAttachments.vue';
import { attachmentPathsOf, removeAttachmentFiles } from '@/composables/useFinanceAttachments';
import { loadChartPayables } from '@/components/payables/chartData';
import type { ChartPayable } from '@/utils/payableCharts';
import type { AccountOption, Option, PayableCard, PayableRow } from '@/components/payables/types';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { useToast } from '@/composables/useToast';
import { formatBRL } from '@/utils/currency';
import { formatDateBR } from '@/utils/recurrence';
import {
  PAYABLE_KINDS, computeCharges, hasCharges, isPayableArchived, kindInfo, summarizePayable,
  type ChargeRule, type PayableItemStatus,
} from '@/utils/payables';

const STATUS_CLASSES: Record<PayableItemStatus, string> = {
  paid: 'text-emerald-600 dark:text-emerald-400',
  overdue: 'text-red-600 dark:text-red-400',
  upcoming: 'text-gray-500 dark:text-gray-400',
};
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
// Lista longa (IPTU em 10 cotas, financiamento em 144) mostra só os próximos em aberto até expandir.
const COLLAPSED_ITEMS = 4;

interface CategoryRow { id: string; name: string; type: string | null; parent_id: string | null }

const { currentWorkspace } = storeToRefs(useWorkspaceStore());
const { success, error: showError } = useToast();

const loading = ref(true);
const saving = ref(false);
const payables = ref<PayableRow[]>([]);
const balances = ref<Record<string, number>>({});
const chartPayables = ref<ChartPayable[]>([]);
const accounts = ref<AccountOption[]>([]);
const categories = ref<CategoryRow[]>([]);
const knownPayers = ref<string[]>([]);
const expanded = ref(new Set<string>());
// Itens de cada dívida começam recolhidos; o botão abre a lista.
const itemsOpen = ref(new Set<string>());
const kindFilter = ref<string>('all');
// Arquivados: encerrados à mão ou quitados, na mesma tela pelo botão do canto.
const showArchived = ref(false);
const toggleArchived = () => {
  showArchived.value = !showArchived.value;
  kindFilter.value = 'all';
};

const todayIso = () => new Date().toLocaleDateString('sv-SE');
const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]}/${iso.slice(0, 4)}`;

const load = async () => {
  if (!currentWorkspace.value) return;
  loading.value = true;
  try {
    const { data, error } = await supabase
      .from('payables')
      .select(`id, creditor, description, category_id, kind, reference, notes, in_cashflow, payment_account_id, closed_at,
        fine_mode, fine_pct, fine_cap_pct, interest_monthly_pct,
        payable_items(id, description, amount, due_date, position, installment_number, amortization, interest, insurance, admin_fee, payable_payments(amount), receivable_payable_items(receivable_id)),
        payable_financing(bank, contract_number, system, annual_rate, indexer, reference_balance, reference_date, remaining_months, due_day, insurance_monthly, admin_fee_monthly),
        finance_attachments(count),
        receivables(id, person, total_amount, closed_at, written_off_amount, receivable_payments(amount))`)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('created_at', { ascending: true });
    if (error) throw error;
    payables.value = (data ?? []) as unknown as PayableRow[];
    attachmentCounts.value = {};

    // Saldo devedor de cada financiamento em aberto (conta amortizações extras e FGTS).
    const financed = payables.value.filter((p) => p.kind === 'financing' && !p.closed_at);
    const results = await Promise.all(financed.map((p) => supabase.rpc('payable_financing_balance', { p_payable_id: p.id })));
    const next: Record<string, number> = {};
    results.forEach((r, idx) => {
      if (r.error) console.error('Erro ao calcular saldo devedor:', r.error.message);
      else next[financed[idx].id] = Number(r.data) || 0;
    });
    balances.value = next;

    // Gráfico: falha não derruba a tela.
    try {
      chartPayables.value = await loadChartPayables(currentWorkspace.value.id);
    } catch (chartErr) {
      console.error('Erro ao carregar dados do gráfico de dívidas:', chartErr);
      chartPayables.value = [];
    }
  } catch (err) {
    console.error('Erro ao carregar a pagar:', err);
    showError('Não foi possível carregar o a pagar.');
  } finally {
    loading.value = false;
  }
};

const loadFormOptions = async () => {
  if (!currentWorkspace.value) return;
  const ws = currentWorkspace.value.id;
  const [accRes, catRes, payersRes] = await Promise.all([
    supabase.from('accounts').select('id, name, is_default, institutions(logo_base64)').eq('workspace_id', ws).eq('archived', false)
      .order('is_default', { ascending: false }).order('name'),
    supabase.from('categories_resolved').select('id, name, type, parent_id').eq('workspace_id', ws).order('name'),
    // Quem já reembolsou algo (sugestão no "Pedir reembolso"), mais recente primeiro.
    supabase.from('receivables').select('person').eq('workspace_id', ws).not('payable_id', 'is', null)
      .order('created_at', { ascending: false }).limit(50),
  ]);
  if (payersRes.error) console.error('Erro ao carregar pagadores de reembolso:', payersRes.error.message);
  knownPayers.value = [...new Set(((payersRes.data ?? []) as { person: string }[]).map((r) => r.person.trim()).filter(Boolean))];
  if (accRes.error) console.error('Erro ao carregar contas:', accRes.error.message);
  if (catRes.error) console.error('Erro ao carregar categorias:', catRes.error.message);
  accounts.value = ((accRes.data ?? []) as unknown as { id: string; name: string; institutions: { logo_base64?: string | null } | null }[])
    .map((a) => ({ id: a.id, label: a.name, name: a.name, institutions: a.institutions }));
  categories.value = (catRes.data ?? []) as CategoryRow[];
};

watch(currentWorkspace, () => { void load(); void loadFormOptions(); }, { immediate: true });

// "Pai › Filho" das categorias de despesa, em ordem alfabética.
const categoryOptions = computed<Option[]>(() => {
  const byId = new Map(categories.value.map((c) => [c.id, c]));
  return categories.value
    .filter((c) => (c.type ?? 'expense') === 'expense' || c.type === 'both')
    .map((c) => {
      const parent = c.parent_id ? byId.get(c.parent_id) : null;
      return { id: c.id, label: parent ? `${parent.name} › ${c.name}` : c.name };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
});
const categoryLabel = (id: string | null) => (id ? categoryOptions.value.find((c) => c.id === id)?.label ?? null : null);

const ruleOf = (p: PayableRow): ChargeRule => ({
  fine_mode: p.fine_mode ?? 'none',
  fine_pct: Number(p.fine_pct) || 0,
  fine_cap_pct: p.fine_cap_pct == null ? null : Number(p.fine_cap_pct),
  interest_monthly_pct: Number(p.interest_monthly_pct) || 0,
});

const ruleLabel = (r: ChargeRule): string => {
  const parts: string[] = [];
  const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%`;
  if (r.fine_mode === 'fixed' && r.fine_pct > 0) parts.push(`multa ${pct(r.fine_pct)}`);
  if (r.fine_mode === 'daily' && r.fine_pct > 0) parts.push(`multa ${pct(r.fine_pct)} ao dia${r.fine_cap_pct != null ? ` até ${pct(r.fine_cap_pct)}` : ''}`);
  if (r.interest_monthly_pct > 0) parts.push(`juros ${pct(r.interest_monthly_pct)} ao mês`);
  return parts.join(' + ');
};

const financingLabel = (card: PayableCard): string => {
  const f = card.raw.payable_financing;
  if (!f) return '';
  const rate = `${Number(f.annual_rate).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}% a.a.`;
  const index = f.indexer === 'none' ? '' : ` + ${f.indexer.toUpperCase()}`;
  return `${f.system === 'price' ? 'Price' : 'SAC'} · ${rate}${index}`;
};

const statusLabel = (card: PayableCard, status: PayableItemStatus) => {
  const fem = card.kind === 'financing';
  if (status === 'paid') return fem ? 'paga' : 'pago';
  if (status === 'overdue') return fem ? 'vencida' : 'vencido';
  return 'a vencer';
};

const allCards = computed<PayableCard[]>(() => {
  const today = todayIso();
  return payables.value.map((p) => {
    const summary = summarizePayable(
      p.payable_items.map((i) => ({
        id: i.id,
        description: i.description,
        amount: Number(i.amount),
        due_date: i.due_date,
        position: i.installment_number ?? i.position,
        paid: i.payable_payments.reduce((s, pp) => s + Number(pp.amount), 0),
      })),
      today,
    );
    // Recolhido: vencidos + os próximos em aberto; pagos só ao expandir.
    const open = summary.items.filter((i) => i.status !== 'paid');
    const collapsed = open.slice(0, Math.max(COLLAPSED_ITEMS, summary.overdueCount));
    const hiddenCount = summary.items.length > COLLAPSED_ITEMS ? summary.items.length - collapsed.length : 0;
    const visibleItems = expanded.value.has(p.id) || !hiddenCount ? summary.items : collapsed;
    const categoryName = categoryLabel(p.category_id);
    const rule = ruleOf(p);
    const chargesToday: Record<string, number> = {};
    if (hasCharges(rule)) {
      summary.items.filter((i) => i.status === 'overdue').forEach((i) => {
        chargesToday[i.id] = computeCharges(rule, i.remaining, i.due_date, today).total;
      });
    }
    const isFinancing = p.kind === 'financing' && !!p.payable_financing;
    const requestedItemIds = new Set(
      p.payable_items.filter((i) => !!i.receivable_payable_items).map((i) => i.id),
    );
    return {
      id: p.id,
      creditor: p.creditor,
      subtitle: [p.description, p.reference, categoryName].filter(Boolean).join(' · ') || kindInfo(p.kind).label,
      kind: p.kind,
      categoryName,
      summary,
      rule,
      chargesToday,
      chargesTotal: Object.values(chargesToday).reduce((s, v) => s + v, 0),
      pct: summary.total > 0 ? Math.min(100, Math.round((summary.paid / summary.total) * 100)) : 0,
      visibleItems,
      hiddenCount,
      financing: isFinancing
        ? { balance: balances.value[p.id] ?? null, remaining: open.length, lastDue: open[open.length - 1]?.due_date ?? null }
        : null,
      reimbursement: summarizeReimbursements(p.receivables),
      requestedItemIds,
      archived: isPayableArchived(p.closed_at, summary),
      raw: p,
    };
  });
});

// Em aberto (resumo, gráfico e lista principal) × arquivados (mais recentes primeiro).
const cards = computed(() => allCards.value.filter((c) => !c.archived));
const archivedCards = computed(() => allCards.value
  .filter((c) => c.archived)
  .sort((a, b) => lastActivity(b).localeCompare(lastActivity(a))));
const lastActivity = (c: PayableCard) => c.raw.closed_at?.slice(0, 10)
  ?? c.summary.items.map((i) => i.due_date ?? '').sort((a, b) => a.localeCompare(b)).pop()
  ?? '';
const listCards = computed(() => (showArchived.value ? archivedCards.value : cards.value));

const kindFilters = computed(() => PAYABLE_KINDS
  .map((k) => ({ value: k.value as string, label: k.label, count: listCards.value.filter((c) => c.kind === k.value).length }))
  .filter((k) => k.count > 0));
const filteredCards = computed(() => (kindFilter.value === 'all' ? listCards.value : listCards.value.filter((c) => c.kind === kindFilter.value)));

// ─── Anexos ─────────────────────────────────────────────────────────────────
const attachmentsOpen = ref(new Set<string>());
// Contagem vinda do load; o painel aberto atualiza depois de anexar/remover.
const attachmentCounts = ref<Record<string, number>>({});
const attachmentCount = (card: PayableCard) =>
  attachmentCounts.value[card.id] ?? card.raw.finance_attachments?.[0]?.count ?? 0;
const setAttachmentCount = (id: string, count: number) => {
  attachmentCounts.value = { ...attachmentCounts.value, [id]: count };
};
const toggleAttachments = (id: string) => {
  const next = new Set(attachmentsOpen.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  attachmentsOpen.value = next;
};
const attachmentItemOptions = (card: PayableCard) => card.summary.items.map((i) => ({
  id: i.id,
  label: [i.due_date ? formatDateBR(i.due_date) : 'Sem vencimento', i.description, formatBRL(i.amount)].filter(Boolean).join(' · '),
}));

const toggleItems = (id: string) => {
  const next = new Set(itemsOpen.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  itemsOpen.value = next;
};

const toggleExpanded = (id: string) => {
  const next = new Set(expanded.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expanded.value = next;
};

const totals = computed(() => {
  const limit = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('sv-SE');
  // Financiamento conta pelo saldo devedor (as parcelas somam juros futuros).
  const remaining = cards.value.reduce((s, c) => s + (c.financing ? c.financing.balance ?? 0 : c.summary.remaining), 0);
  return {
    remaining,
    financingBalance: cards.value.reduce((s, c) => s + (c.financing?.balance ?? 0), 0),
    overdue: cards.value.reduce((s, c) => s + c.summary.overdue, 0),
    charges: cards.value.reduce((s, c) => s + c.chargesTotal, 0),
    next30: cards.value.reduce((s, c) => s + c.summary.items
      .filter((i) => i.status !== 'paid' && i.due_date && i.due_date <= limit)
      .reduce((t, i) => t + i.remaining, 0), 0),
  };
});

const knownCreditors = computed(() => [...new Set(payables.value.map((p) => p.creditor))]);

// ─── Modais ─────────────────────────────────────────────────────────────────
const formOpen = ref(false);
const editing = ref<PayableRow | null>(null);
const paying = ref<PayableCard | null>(null);
const amortizing = ref<PayableCard | null>(null);
const summaryCard = ref<PayableCard | null>(null);
const requesting = ref<PayableCard | null>(null);

const openForm = (card: PayableCard | null) => {
  editing.value = card?.raw ?? null;
  formOpen.value = true;
};

const afterSave = async (close: () => void) => {
  close();
  await Promise.all([load(), loadFormOptions()]);
};

// ─── Encerrar / excluir ─────────────────────────────────────────────────────
const toClose = ref<PayableCard | null>(null);
const closePayable = async () => {
  const card = toClose.value;
  if (!card) return;
  saving.value = true;
  try {
    const { error } = await supabase.from('payables').update({ closed_at: new Date().toISOString() }).eq('id', card.id);
    if (error) throw error;
    success('A pagar encerrado.');
    toClose.value = null;
    await load();
  } catch (err) {
    console.error('Erro ao encerrar a pagar:', err);
    showError('Não foi possível encerrar.');
  } finally {
    saving.value = false;
  }
};

const reopenPayable = async (card: PayableCard) => {
  saving.value = true;
  try {
    const { error } = await supabase.from('payables').update({ closed_at: null }).eq('id', card.id);
    if (error) throw error;
    success(card.summary.remaining > 0.005 ? 'A pagar reaberto.' : 'A pagar reaberto; como está quitado, continua em Arquivados.');
    await load();
  } catch (err) {
    console.error('Erro ao reabrir a pagar:', err);
    showError('Não foi possível reabrir.');
  } finally {
    saving.value = false;
  }
};

const toDelete = ref<PayableCard | null>(null);
const deletePayable = async () => {
  const card = toDelete.value;
  if (!card) return;
  saving.value = true;
  try {
    // Paths antes: a cascata apaga as linhas dos anexos junto com a dívida.
    const paths = await attachmentPathsOf({ payableId: card.id });
    const { error } = await supabase.from('payables').delete().eq('id', card.id);
    if (error) throw error;
    await removeAttachmentFiles(paths);
    success('A pagar excluído.');
    toDelete.value = null;
    await load();
  } catch (err) {
    console.error('Erro ao excluir a pagar:', err);
    showError('Não foi possível excluir.');
  } finally {
    saving.value = false;
  }
};
</script>
