<template>
  <TransitionRoot appear :show="isOpen" as="template">
    <Dialog as="div" @close="ignoreDialogClose" class="relative z-[99999]">
      <TransitionChild
        as="template"
        enter="duration-300 ease-out"
        enter-from="opacity-0"
        enter-to="opacity-100"
        leave="duration-200 ease-in"
        leave-from="opacity-100"
        leave-to="opacity-0"
      >
        <div class="fixed inset-0 bg-black/70 backdrop-blur-sm" />
      </TransitionChild>

      <div class="fixed inset-0 sm:overflow-y-auto">
        <div class="flex min-h-full items-stretch justify-center text-center sm:items-center sm:p-4">
          <TransitionChild
            as="template"
            enter="duration-300 ease-out"
            enter-from="opacity-0 scale-95"
            enter-to="opacity-100 scale-100"
            leave="duration-200 ease-in"
            leave-from="opacity-100 scale-100"
            leave-to="opacity-0 scale-95"
          >
            <DialogPanel class="w-full h-dvh rounded-none border-0 sm:w-[960px] sm:max-w-[90vw] sm:h-auto sm:max-h-[90vh] sm:rounded-2xl sm:border flex flex-col transform overflow-hidden bg-white dark:bg-gray-900 text-left align-middle shadow-xl transition-all border-gray-200 dark:border-gray-800">
              <DialogTitle as="h3" class="sr-only">{{ modalTitle }}</DialogTitle>

              <form @submit.prevent="handleSubmit" class="flex-1 flex flex-col min-h-0">
                <!-- Topo: tipo + valor em destaque (cor do tipo) -->
                <div
                  class="shrink-0 border-b border-gray-200 dark:border-gray-800 px-2 pb-4 sm:px-5 sm:pt-3 transition-colors"
                  :class="typeTheme.tint"
                  style="padding-top: max(env(safe-area-inset-top, 0px), 0.375rem)"
                >
                  <div class="flex items-center gap-1.5 sm:gap-3">
                    <button type="button" aria-label="Fechar" @click="closeModal" class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 sm:order-last">
                      <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                    <div role="tablist" aria-label="Tipo de transação" class="grid flex-1 grid-cols-3 gap-0.5 rounded-lg bg-white/70 p-[3px] dark:bg-gray-950/60 sm:flex sm:flex-none">
                      <button
                        v-for="option in typeOptions"
                        :key="option.value"
                        type="button"
                        role="tab"
                        :aria-selected="form.type === option.value"
                        class="h-8 rounded-md px-3 text-[13px] transition-colors sm:px-4"
                        :class="form.type === option.value ? `bg-white font-semibold shadow-sm dark:bg-gray-800 ${option.color}` : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
                        @click="form.type = option.value"
                      >
                        <span class="sm:hidden">{{ option.short }}</span><span class="hidden sm:inline">{{ option.label }}</span>
                      </button>
                    </div>
                    <span class="hidden flex-1 sm:block"></span>
                    <button
                      type="submit"
                      :disabled="loading"
                      class="inline-flex items-center gap-2 h-9 shrink-0 rounded-full bg-brand-500 px-4 text-sm font-semibold text-gray-900 disabled:opacity-50 sm:hidden justify-center"
                    ><ActionIcon name="save" size="sm" />
                      {{ keepOpenActive ? 'Salvar e nova' : 'Salvar' }}
                    </button>
                  </div>

                  <!-- Chave "Salvar e criar nova" (celular; no desktop fica no rodapé) -->
                  <div v-if="!isEditing" class="px-2 pt-3 sm:hidden">
                    <ToggleSwitch v-model="saveAndNew" label="Salvar e criar nova" />
                  </div>

                  <div class="mt-3 grid grid-cols-1 gap-3 px-2 sm:mt-4 sm:grid-cols-[280px_1fr] sm:gap-6 sm:px-0">
                    <div>
                      <span class="block text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Valor</span>
                      <CurrencyInput
                        ref="amountInput"
                        v-model="form.amount"
                        variant="hero"
                        required
                        :accent-text-class="typeTheme.text"
                        :accent-border-class="typeTheme.border"
                      />
                    </div>
                    <div>
                      <label for="transaction-description" class="block text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Descrição</label>
                      <!-- Descrição + IA dentro do campo, à direita (só ícone; texto no hover) -->
                      <div class="relative">
                        <DescriptionAutocomplete
                          id="transaction-description"
                          v-model="form.description"
                          :type="form.type"
                          :required="form.type !== 'transfer'"
                          :placeholder="form.type === 'transfer' ? 'Opcional' : 'Ex: Supermercado, Salário...'"
                          class="h-12 w-full pr-11 border-0 border-b border-gray-300 bg-transparent px-0 text-base text-gray-900 placeholder:text-gray-400 focus:border-brand-500 focus:outline-hidden focus:ring-0 dark:border-gray-600 dark:text-white sm:text-lg"
                          @select="onDescriptionSuggestionPicked"
                        />
                        <AiButton
                          v-if="form.type !== 'transfer' && hasOpenRouterKey !== false"
                          size="icon"
                          class="absolute right-0 top-1/2 -translate-y-1/2"
                          :loading="aiFilling"
                          :disabled="!canAiFill(form.description)"
                          :title="canAiFill(form.description) ? 'Preencher categoria e tags com IA' : 'Digite a descrição pra preencher categoria e tags com IA'"
                          @click="handleAiFill"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Corpo -->
                <div class="flex-1 overflow-y-auto custom-scrollbar px-4 py-4 sm:px-5">
                  <div class="flex flex-col gap-4">
                    <p
                      v-if="convert"
                      class="flex items-start gap-2 rounded-lg bg-brand-500/10 px-3 py-2 text-sm text-gray-700 dark:text-gray-200"
                    >
                      <VIcon name="md-accountbalance" class="mt-0.5 size-4 shrink-0 text-brand-500" />
                      <span>Este lançamento sai da fatura do cartão e entra na conta escolhida. Revise os dados e salve.</span>
                    </p>
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <!-- Método (quando a tela permite conta e cartão) -->
                      <div v-if="allowedMethods.length > 1 && form.type !== 'transfer'">
                        <label for="transactionmodal-metodo-de-pagamento" :class="fieldLabel">Método de pagamento</label>
                        <select id="transactionmodal-metodo-de-pagamento"
                          v-model="paymentMethod"
                          @change="handlePaymentMethodChange"
                          required
                          class="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white h-11"
                        >
                          <option value="">Selecione o método</option>
                          <option value="account" v-if="allowedMethods.includes('account')">Conta Bancária</option>
                          <option value="credit_card" v-if="form.type === 'expense' && allowedMethods.includes('credit_card')">Cartão de Crédito</option>
                        </select>
                      </div>

                      <div v-if="(paymentMethod === 'account' || form.type === 'transfer') && !initialAccountId">
                        <span :class="fieldLabel">{{ form.type === 'transfer' ? 'Conta de origem' : 'Conta' }}</span>
                        <AccountPicker v-model="form.account_id" :accounts="accounts" />
                      </div>

                      <div v-if="paymentMethod === 'credit_card' && form.type !== 'transfer'">
                        <span :class="fieldLabel">Cartão de crédito</span>
                        <CreditCardPicker v-model="form.credit_card_id" :cards="creditCards" />
                      </div>

                      <div v-if="form.type === 'transfer'">
                        <span :class="fieldLabel">Conta de destino</span>
                        <AccountPicker v-model="form.destination_account_id" :accounts="destinationAccountOptions" />
                      </div>
                      <div v-else>
                        <span :class="fieldLabel">Categoria</span>
                        <CategoryPicker :model-value="form.category_id" @update:model-value="(v) => (form.category_id = v || '')" :categories="categories" :type="categoryType" allow-create @created="(c) => categories.push(c as Category)" />
                        <p v-if="ruleMatch && ruleMatch.category_id && form.category_id === ruleMatch.category_id" class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                          Preenchida por uma <router-link to="/rules" class="font-medium text-brand-600 hover:underline dark:text-brand-400">regra</router-link>
                        </p>
                      </div>

                      <!-- Vencimento (transferência: data) + Efetivada -->
                      <div>
                        <span :class="fieldLabel">{{ form.type === 'transfer' ? 'Data' : 'Vencimento' }}</span>
                        <div class="flex gap-2">
                          <div class="min-w-0 flex-1">
                            <DateInput v-if="form.type === 'transfer'" v-model="form.date" />
                            <DateInput v-else v-model="form.due_date" />
                          </div>
                          <button
                            type="button"
                            role="switch"
                            :aria-checked="form.done"
                            class="h-11 shrink-0 rounded-lg border px-3 text-sm font-semibold transition-colors"
                            :class="form.done
                              ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800'"
                            @click="toggleDone"
                          >
                            {{ form.done ? '✓ Efetivada' : 'Pendente' }}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div
                      v-if="duplicateWarning"
                      class="flex items-start gap-2 rounded-xl bg-warning-50 px-3 py-2.5 text-sm text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"
                    >
                      <VIcon name="md-warning" class="mt-0.5 w-4 h-4 shrink-0" />
                      <span>Possível duplicata: já existe um lançamento com esse valor, data e descrição.</span>
                    </div>

                    <!-- Recorrência (criação) / série da transação (edição) -->
                    <div v-if="!isEditing || transactionToEdit?.recurrence_id">
                        <RecurrenceField
                          v-if="!isEditing"
                          v-model="recurrence"
                          :amount="form.amount"
                          :first-date="recurrenceFirstDate"
                          :is-card="paymentMethod === 'credit_card'"
                        />
                        <div
                          v-else-if="transactionToEdit?.recurrence_id"
                          class="flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5"
                        >
                          <VIcon name="fa-sync-alt" class="w-4 h-4 text-brand-500 shrink-0" />
                          <p class="flex-1 text-sm text-gray-700 dark:text-gray-300">
                            Faz parte de uma série
                            <span v-if="transactionToEdit.installment_number" class="font-semibold">({{ occurrenceLabel(transactionToEdit.installment_number, transactionToEdit.installment_total) }})</span>.
                            Ao salvar você escolhe se muda só esta ou também as próximas.
                          </p>
                        </div>
                    </div>



                    <div class="grid grid-cols-1 gap-3" :class="form.type !== 'transfer' ? 'sm:grid-cols-[2fr_1fr]' : ''">
                      <div>
                        <span :class="fieldLabel">Tags</span>
                        <TagMultiSelect
                          v-model="form.tags"
                          :options="availableTags"
                          allow-create
                          @created="(t) => availableTags.push(t)"
                        />
                      </div>
                      <div v-if="form.type !== 'transfer'">
                        <span :class="fieldLabel">Juros / Multa</span>
                        <CurrencyInput v-model="form.fees" />
                      </div>
                    </div>

                    <!-- Mais detalhes (recolhido; abre sozinho na edição quando há conteúdo) -->
                    <button
                      type="button"
                      class="self-start text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
                      :aria-expanded="showMoreDetails"
                      @click="showMoreDetails = !showMoreDetails"
                    >
                      {{ showMoreDetails ? '− Menos detalhes' : '+ Mais detalhes (datas, comprovante, observações)' }}
                    </button>

                    <div v-if="showMoreDetails" class="flex flex-col gap-4">
                      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <!-- Data Efetivação só editável quando Efetivada (o Vencimento é quem dispara a efetivação). -->
                        <div v-if="form.type !== 'transfer'">
                          <span :class="fieldLabel">Data de efetivação</span>
                          <DateInput v-model="form.date" :disabled="!form.done" />
                          <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">Só o dia — define saldo e mês</p>
                        </div>
                        <div>
                          <span :class="fieldLabel">Data de lançamento</span>
                          <DateTimeInput v-model="form.created_at" time-label="Hora do lançamento" />
                          <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">Quando aconteceu · padrão: agora</p>
                        </div>
                      </div>

                      <div class="grid grid-cols-1 gap-4" :class="form.type !== 'transfer' ? 'sm:grid-cols-2' : ''">
                        <div class="flex flex-col">
                          <label for="transactionmodal-observacoes" :class="fieldLabel">Observações</label>
                          <textarea id="transactionmodal-observacoes"
                            v-model="form.notes"
                            rows="3"
                            class="w-full flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white resize-none"
                            placeholder="Detalhes adicionais..."
                          ></textarea>
                        </div>

                        <div v-if="form.type !== 'transfer'" class="flex flex-col">
                          <span :class="fieldLabel">Comprovante</span>
                           <!-- Recibo já existente (edição) -->
                           <div
                             v-if="form.receipt_url && !removeExistingReceipt"
                             class="flex flex-1 flex-col gap-2 px-4 py-3 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl"
                           >
                               <div class="flex items-center justify-between">
                                   <span class="text-sm text-gray-600 dark:text-gray-300">Recibo anexado</span>
                                   <button type="button" class="inline-flex items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-700 hover:underline" @click="removeExistingReceipt = true"><ActionIcon name="delete" size="sm" />Remover</button>
                               </div>
                               <a
                                 v-if="receiptSignedUrl && !isReceiptPdf"
                                 :href="receiptSignedUrl"
                                 target="_blank"
                                 rel="noopener noreferrer"
                                 class="block rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                               >
                                   <img :src="receiptSignedUrl" alt="Comprovante" class="w-full max-h-56 object-contain" />
                               </a>
                               <iframe
                                 v-else-if="receiptSignedUrl && isReceiptPdf"
                                 :src="receiptSignedUrl"
                                 class="w-full h-56 rounded-lg border border-gray-200 dark:border-gray-700"
                               ></iframe>
                           </div>

                           <!-- Arquivo novo já selecionado -->
                           <div
                             v-else-if="selectedReceiptFile"
                             class="flex flex-1 items-center justify-between px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl"
                           >
                               <span class="text-sm text-gray-600 dark:text-gray-300 truncate">{{ selectedReceiptFile.name }}</span>
                               <button type="button" class="inline-flex items-center gap-1.5 text-sm font-medium text-red-600 hover:text-red-700 hover:underline shrink-0 ml-3" @click="clearSelectedReceiptFile"><ActionIcon name="delete" size="sm" />Remover</button>
                           </div>

                           <!-- Dropzone (arrastar e soltar ou clicar) -->
                           <label
                             v-else
                             for="receipt-file-input"
                             class="flex flex-1 flex-col items-center justify-center gap-1 px-4 py-2 border-2 border-dashed rounded-xl cursor-pointer transition-colors"
                             :class="isDraggingReceipt ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/10' : 'border-gray-300 dark:border-gray-600 hover:border-brand-400 dark:hover:border-brand-500'"
                             @dragover.prevent="isDraggingReceipt = true"
                             @dragleave.prevent="isDraggingReceipt = false"
                             @drop.prevent="onReceiptDrop"
                           >
                               <svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                   <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M7 16a4 4 0 01-1-7.874A5 5 0 0115.9 6L16 6a5 5 0 011 9.9M12 12v9m0-9l-3 3m3-3l3 3" />
                               </svg>
                               <span class="text-sm text-gray-600 dark:text-gray-300 text-center">
                                   Arraste um arquivo aqui ou <span class="text-brand-600 dark:text-brand-400 font-medium">clique para selecionar</span>
                               </span>
                               <input
                                 id="receipt-file-input"
                                 ref="receiptFileInputRef"
                                 type="file"
                                 accept="image/jpeg,image/png,image/webp,application/pdf"
                                 class="hidden"
                                 @change="onReceiptFileSelected"
                               />
                           </label>
                           <p class="text-xs text-gray-500 mt-1">Imagem (JPG, PNG, WEBP) ou PDF, até 10MB.</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Rodapé (desktop; no celular o Salvar fica no topo) -->
                <div class="hidden shrink-0 items-center justify-end gap-2 border-t border-gray-100 px-5 py-3 dark:border-gray-800 sm:flex">
                  <ToggleSwitch v-if="!isEditing" v-model="saveAndNew" label="Salvar e criar nova" class="mr-auto" />
                  <button
                    type="button"
                    class="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700"
                    @click="closeModal"
                    :disabled="loading"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    class="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-950 bg-brand-500 border border-transparent rounded-lg hover:bg-brand-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-brand-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    :disabled="loading"
                  >
                    <svg v-if="!loading" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                    </svg>
                    <span v-else class="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
                    {{ submitLabel }}
                  </button>
                </div>
              </form>

              <EditScopeModal
                :show="editScopeOpen"
                :fixed="editingRecurrenceKind === 'fixed'"
                @close="editScopeOpen = false"
                @choose="onEditScopeChosen"
              />

            </DialogPanel>
          </TransitionChild>
        </div>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<script setup lang="ts">
import ActionIcon from '@/components/ui/ActionIcon.vue';
import AiButton from '@/components/ui/AiButton.vue';
import { useTransactionAiFill, canAiFill, describeAiFill, mergeTagIds } from '@/composables/useTransactionAiFill';
import { useRulePrefill } from '@/composables/useRulePrefill';
import { offerRuleFromCorrection } from '@/composables/useRulePrompt';
import { ref, computed, watch, onMounted, toRef } from 'vue';
import { useReceiptPicker, useExplicitModalClose, useRecurrenceEditScope } from '@/composables/useTransactionFormShared';
import { TransitionRoot, TransitionChild, Dialog, DialogPanel, DialogTitle } from '@headlessui/vue';
import 'flatpickr/dist/flatpickr.css'
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/useToast';
import { useSaveAndNew } from '@/composables/useSaveAndNew';
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue';
import { useAuth } from '@/composables/useAuth';
import TagMultiSelect from '@/components/common/TagMultiSelect.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import CreditCardPicker from '@/components/financial/CreditCardPicker.vue';
import CategoryPicker from '@/components/financial/CategoryPicker.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import DateInput from '@/components/ui/DateInput.vue';
import DescriptionAutocomplete from '@/components/financial/DescriptionAutocomplete.vue';
import { withLocalDay } from '@/utils/withLocalDay';
import type { DescriptionSuggestion } from '@/lib/transactionSuggestions';
import DateTimeInput from '@/components/ui/DateTimeInput.vue';
import RecurrenceField from '@/components/financial/RecurrenceField.vue';
import EditScopeModal from '@/components/financial/EditScopeModal.vue';
import { adjustInvoiceTotal } from '@/lib/invoiceTotals';
import { invoiceSignedAmount } from '@/utils/paymentMethodConversion';
import {
  createRecurrencePayload,
  defaultRecurrence,
  occurrenceLabel,
  recurrenceIsValid,
  type RecurrenceValue,
} from '@/utils/recurrence';

const props = defineProps({
  isOpen: Boolean,
  initialType: {
    type: String as () => 'income' | 'expense' | 'transfer',
    default: 'expense'
  },
  initialAccountId: {
      type: String,
      default: null
  },
  initialAmount: {
      type: Number,
      default: null
  },
  initialDescription: {
      type: String,
      default: null
  },
  initialDate: {
      type: String,
      default: null
  },
  // Hora em que algo aconteceu (ISO), ex.: a notificação do banco: vira a Data de Lançamento.
  initialCreatedAt: {
      type: String,
      default: null
  },
  // Conta sugerida: já vem selecionada, mas o seletor continua visível (diferente de initialAccountId).
  suggestedAccountId: {
      type: String,
      default: null
  },
  transactionToEdit: {
      type: Object,
      default: null
  },
  allowedMethods: {
      type: Array as () => ('account' | 'credit_card')[],
      default: () => ['account', 'credit_card']
  },
  // transactionToEdit é um lançamento de cartão sendo movido pra conta: mesma
  // linha, salva com account_id e sem credit_card_id/invoice_id.
  convert: {
      type: Boolean,
      default: false
  }
});

const emit = defineEmits(['close', 'save', 'type-change']);

const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const { user } = useAuth();
const { success, error: showError } = useToast();

interface Category {
    id: string;
    name: string;
    type: 'income' | 'expense';
    color?: string;
    icon_slug?: string;
    parent_id?: string | null;
}

interface Tag {
    id: string;
    name: string;
    color: string; // Required by TagMultiSelect
}

interface Account {
    id: string;
    name: string;
    archived?: boolean;
    institutions?: {
        logo_base64?: string;
    };
}

interface CreditCard {
    id: string;
    name: string;
    brand?: string;
    archived?: boolean;
}

interface TransactionPayload {
    amount: number;
    merchant_name: string;
    date: string;
    category_id?: string;
    workspace_id: string;
    type: 'income' | 'expense' | 'transfer';
    done: boolean;
    account_id: string | null;
    credit_card_id: string | null;
    invoice_id?: null;
    notes: string;
    due_date: string | null;
    fees: number;
    created_at: string;
    destination_account_id?: string | null;
    // Categoria veio de regra (pré-preenchimento) — rastreio de precisão.
    category_rule_id?: string | null;
    category_source?: 'rule';
}

// State
const loading = ref(false);
const categories = ref<Category[]>([]);
const availableTags = ref<Tag[]>([]);
const accounts = ref<Account[]>([]);
const creditCards = ref<CreditCard[]>([]);

const form = ref({
  type: 'expense' as 'income' | 'expense' | 'transfer',
  amount: 0,
  description: '', // Maps to merchant_name in DB
  date: new Date().toISOString().split('T')[0],
  category_id: '',
  done: true,
  tags: [] as string[],
  notes: '',
  due_date: '',
  fees: 0,
  // New: decoupled source IDs
  account_id: '' as string | null,
  destination_account_id: '' as string | null,
  credit_card_id: '' as string | null,
  created_at: new Date().toISOString(),
  // Path no bucket "receipts" (não é uma URL de verdade — bucket é privado,
  // a leitura é sempre via signed URL gerada na hora, ver fetchReceiptSignedUrl()).
  receipt_url: null as string | null
});

// Anexo de recibo — upload só acontece no Salvar (evita arquivo órfão no
// storage se o usuário cancelar o modal antes de submeter).
const selectedReceiptFile = ref<File | null>(null);
const removeExistingReceipt = ref(false);


// UI State for Selection
const paymentMethod = ref(''); // 'account' | 'credit_card'
// IDs das 2 transações + linha de transfers ligadas à transferência em edição
// (transactions não guarda destination_account_id — só existe via a tabela
// transfers, que liga as 2 pontas). Usado pra popular "Conta de Destino" e
// pra decidir, no submit, se é update (edição) em vez de criar via RPC.
const editingTransferIds = ref<{ transferId: string; originTransactionId: string; destinationTransactionId: string } | null>(null);

const amountInput = ref<InstanceType<typeof CurrencyInput> | null>(null);

// Alerta de duplicata — mesma regra do import (valor + data + descrição
// normalizada, na mesma conta/cartão), só que em tempo real conforme digita.
const duplicateWarning = ref(false);
let duplicateCheckTimer: ReturnType<typeof setTimeout> | null = null;
const normalizeText = (s: string | null | undefined) => (s ?? '').toString().trim().toLowerCase();

const checkDuplicate = async () => {
    duplicateWarning.value = false;
    if (!currentWorkspace.value || form.value.type === 'transfer') return;
    if (!form.value.amount || !form.value.description) return;

    const targetColumn = paymentMethod.value === 'credit_card' ? 'credit_card_id' : 'account_id';
    const targetId = paymentMethod.value === 'credit_card' ? form.value.credit_card_id : form.value.account_id;
    if (!targetId) return;

    const effectiveDate = form.value.done ? form.value.date : form.value.due_date;
    if (!effectiveDate) return;

    const { data } = await supabase
        .from('transactions')
        .select('id, amount, merchant_name')
        .eq('workspace_id', currentWorkspace.value.id)
        .eq(targetColumn, targetId)
        .gte('date', `${effectiveDate}T00:00:00`)
        .lt('date', `${effectiveDate}T23:59:59`);

    duplicateWarning.value = (data ?? []).some(
        (tx) =>
            tx.id !== props.transactionToEdit?.id &&
            Math.abs(tx.amount - Number(form.value.amount)) < 0.005 &&
            normalizeText(tx.merchant_name) === normalizeText(form.value.description),
    );
};

watch(
    () => [form.value.amount, form.value.description, form.value.date, form.value.due_date, form.value.done, form.value.account_id, form.value.credit_card_id, paymentMethod.value, form.value.type],
    () => {
        if (duplicateCheckTimer) clearTimeout(duplicateCheckTimer);
        duplicateCheckTimer = setTimeout(checkDuplicate, 400);
    },
);

const isEditing = computed(() => !!props.transactionToEdit);


// AccountPicker já esconde contas arquivadas (exceto a selecionada) — só
// falta excluir a conta de origem da lista de destino da transferência.
const destinationAccountOptions = computed(() =>
    form.value.account_id ? accounts.value.filter(a => a.id !== form.value.account_id) : accounts.value
);

// Account Methods
const getSelectedAccount = () => {
    return accounts.value.find(a => a.id === form.value.account_id);
};

const getSelectedDestinationAccount = () => {
    return accounts.value.find(a => a.id === form.value.destination_account_id);
};

// Descrição automática de transferência quando o campo fica vazio — só usa
// os nomes das contas se as duas já foram selecionadas, senão cai no
// genérico "Transferência" (mesmo fallback de antes).
const defaultTransferDescription = () => {
    const origin = getSelectedAccount()?.name;
    const destination = getSelectedDestinationAccount()?.name;
    return origin && destination ? `Transferência ${origin} para ${destination}` : 'Transferência';
};

// Preenche o campo Descrição assim que origem+destino são escolhidas (não
// só no submit) — só se ainda estiver vazio, pra não sobrescrever o que o
// usuário já digitou.
watch(
  () => [form.value.type, form.value.account_id, form.value.destination_account_id],
  () => {
    if (form.value.type === 'transfer' && !form.value.description && form.value.account_id && form.value.destination_account_id) {
      form.value.description = defaultTransferDescription();
    }
  }
);

// IA: categoria + tags a partir da descrição (criar e editar). Sobrescreve
// a categoria (o usuário pediu explicitamente); tags são somadas às atuais.
const { aiFilling, suggest } = useTransactionAiFill();
const handleAiFill = async () => {
    if (!currentWorkspace.value || form.value.type === 'transfer' || !canAiFill(form.value.description)) return;
    try {
        const result = await suggest({
            workspaceId: currentWorkspace.value.id,
            description: form.value.description,
            amount: Number(form.value.amount) || 0,
            type: form.value.type === 'income' ? 'income' : 'expense',
            notes: form.value.notes || '',
        });
        if (result.categoryId) form.value.category_id = result.categoryId;
        for (const tag of result.tags) {
            // Tag criada agora pela IA ainda não está na lista local.
            if (!availableTags.value.some(t => t.id === tag.id)) availableTags.value.push({ id: tag.id, name: tag.name, color: '#64748b' });
        }
        form.value.tags = mergeTagIds(form.value.tags, result.tags);
        const summary = describeAiFill(result);
        if (summary) success(summary);
        else showError('A IA não encontrou categoria nem tags pra essa descrição.');
    } catch (err) {
        showError(err instanceof Error ? err.message : 'Não foi possível falar com a IA agora.');
    }
};

// Regras de categorização: na criação, a descrição digitada pré-preenche
// categoria (se vazia ou vinda de regra) e soma as tags da regra.
let ruleCategoryApplied: string | null = null;
let keepCategoryOnTypeChange = false;
const { ruleMatch, reset: resetRuleMatch } = useRulePrefill(
    () => (props.isOpen && !isEditing.value && currentWorkspace.value && (form.value.type === 'income' || form.value.type === 'expense'))
        ? {
            workspaceId: currentWorkspace.value.id,
            description: form.value.description,
            amount: Number(form.value.amount) || 0,
            type: form.value.type,
            account_id: paymentMethod.value === 'account' ? form.value.account_id : null,
            credit_card_id: paymentMethod.value === 'credit_card' ? form.value.credit_card_id : null,
        }
        : null,
    (match) => {
        if (match.category_id && (!form.value.category_id || form.value.category_id === ruleCategoryApplied)) {
            form.value.category_id = match.category_id;
            ruleCategoryApplied = match.category_id;
        }
        for (const id of match.tag_ids) if (!form.value.tags.includes(id)) form.value.tags.push(id);
    },
);

// Escolheu uma descrição do histórico: se a categoria ainda está vazia, usa a que
// aquela descrição teve da última vez. Fica como "sugerida" (mesmo marcador da
// regra), então uma regra de categorização que case ainda pode trocá-la.
const onDescriptionSuggestionPicked = (suggestion: DescriptionSuggestion) => {
    if (form.value.category_id || !suggestion.categoryId) return;
    const category = categories.value.find(c => c.id === suggestion.categoryId && c.type === form.value.type);
    if (!category) return;
    form.value.category_id = category.id;
    ruleCategoryApplied = category.id;
};

const categoryDisplayName = (id: string) => {
    const c = categories.value.find(x => x.id === id) as (Category & { parent_id?: string | null }) | undefined;
    if (!c) return '';
    const parent = c.parent_id ? categories.value.find(x => x.id === c.parent_id) : null;
    return parent ? `${parent.name} › ${c.name}` : c.name;
};

// Correção de categoria (editar, ou trocar a sugerida pela regra) → aviso
// "Sempre categorizar X como Y?". Não bloqueia o salvar.
const maybeOfferRule = (previousCategoryId: string | null) => {
    const categoryId = form.value.category_id;
    if (!currentWorkspace.value || !categoryId || categoryId === previousCategoryId) return;
    if (form.value.type !== 'income' && form.value.type !== 'expense') return;
    void offerRuleFromCorrection({
        workspaceId: currentWorkspace.value.id,
        description: form.value.description,
        amount: Number(form.value.amount) || 0,
        type: form.value.type,
        categoryId,
        categoryName: categoryDisplayName(categoryId),
        accountId: form.value.account_id,
        creditCardId: form.value.credit_card_id,
    });
};

// Criação: conta principal (is_default) e, se o método for cartão, cartão
// principal (is_main) — nunca sobrescreve o que já foi escolhido. Roda ao
// abrir e de novo quando contas/cartões terminam de carregar.
const mainAccountId = () => (accounts.value.find(a => (a as { is_default?: boolean }).is_default && !a.archived) ?? accounts.value.find(a => !a.archived))?.id ?? null;
const mainCardId = () => (creditCards.value.find(c => (c as { is_main?: boolean }).is_main && !c.archived) ?? creditCards.value.find(c => !c.archived))?.id ?? null;
const applyCreateDefaults = () => {
    // Movendo do cartão: conta principal assim que as contas carregarem.
    if (props.isOpen && props.convert && !form.value.account_id) form.value.account_id = mainAccountId();
    if (!props.isOpen || isEditing.value) return;
    if (!paymentMethod.value && form.value.type !== 'transfer' && props.allowedMethods.includes('account')) {
        paymentMethod.value = 'account';
    }
    if ((paymentMethod.value === 'account' || form.value.type === 'transfer') && !form.value.account_id) {
        form.value.account_id = mainAccountId();
    }
    if (paymentMethod.value === 'credit_card' && form.value.type !== 'transfer' && !form.value.credit_card_id) {
        form.value.credit_card_id = mainCardId();
    }
};

const handlePaymentMethodChange = () => {
    // Clear selections when method changes
    if (paymentMethod.value === 'account') {
        form.value.credit_card_id = null;
    } else if (paymentMethod.value === 'credit_card') {
        form.value.account_id = null;
    } else {
        form.value.account_id = null;
        form.value.credit_card_id = null;
    }
    applyCreateDefaults();
};

const flushPendingSaves = () => {
  if (pendingSaves.value === 0) return;
  pendingSaves.value = 0;
  emit('save');
};

const closeModal = () => {
  flushPendingSaves();
  emit('close');
};

const fetchDependencies = async () => {
    if (!currentWorkspace.value) return;

    try {
        const { data: cats } = await supabase.from('categories_resolved').select('*').eq('workspace_id', currentWorkspace.value.id).order('name');
        if (cats) categories.value = cats;

        const { data: accs } = await supabase.from('accounts').select('*, institutions(logo_base64)').eq('workspace_id', currentWorkspace.value.id).order('is_default', { ascending: false }).order('name');
        if (accs) accounts.value = accs;

        const { data: cards } = await supabase.from('credit_cards').select('*').eq('workspace_id', currentWorkspace.value.id).order('is_main', { ascending: false }).order('name');
        if (cards) creditCards.value = cards;

        const { data: tags } = await supabase.from('tags').select('*').eq('workspace_id', currentWorkspace.value.id).order('name');
        if (tags) availableTags.value = tags;

        applyCreateDefaults();
    } catch (err) {
        console.error('Error fetching dependencies:', err);
    }
};

const {
    isDraggingReceipt, receiptFileInputRef, onReceiptFileSelected, onReceiptDrop,
    clearSelectedReceiptFile, receiptSignedUrl, isReceiptPdf,
} = useReceiptPicker({ receiptUrl: () => form.value.receipt_url, selectedFile: selectedReceiptFile, onError: showError });

// Só dispara no toque do usuário no toggle (@change), nunca num
// form.value = {...} de carregamento de edição — senão sobrescreveria a
// Data Efetivação real de uma transação já efetivada ao abrir pra editar.
const onDoneToggle = () => {
    if (form.value.done) {
        form.value.date = form.value.due_date || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-');
    }
};

// Lançamento novo: trocar o Vencimento leva a Data Efetivação e a Data de
// Lançamento junto (senão ficavam "hoje" até salvar, e a fatura/mês sugeridos
// saíam da data errada). A Data de Lançamento troca só o dia e mantém a hora.
// Na edição não mexe — as datas reais de um lançamento já feito ficam.
watch(() => form.value.due_date, (due, previous) => {
    if (isEditing.value || !due || due === previous) return;
    form.value.date = due;
    const launchedAt = withLocalDay(form.value.created_at, due);
    if (launchedAt) form.value.created_at = launchedAt;
});

// Na transferência o campo principal é Data (`form.date`, não `due_date`).
// Trocar a Data na criação também atualiza `due_date` e `created_at`.
watch(() => form.value.date, (date, previous) => {
    if (isEditing.value || form.value.type !== 'transfer' || !date || date === previous) return;
    form.value.due_date = date;
    const launchedAt = withLocalDay(form.value.created_at, date);
    if (launchedAt) form.value.created_at = launchedAt;
});

const toggleDone = () => {
    form.value.done = !form.value.done;
    onDoneToggle();
};

// ─── Layout (topo na cor do tipo) ─────────────────────────────────────────────
type TransactionType = 'income' | 'expense' | 'transfer';

const typeOptions: { value: TransactionType; label: string; short: string; color: string }[] = [
    { value: 'income', label: 'Receita', short: 'Receita', color: 'text-green-600 dark:text-green-400' },
    { value: 'expense', label: 'Despesa', short: 'Despesa', color: 'text-red-600 dark:text-red-400' },
    { value: 'transfer', label: 'Transferência', short: 'Transf.', color: 'text-blue-500 dark:text-blue-400' },
];

const TYPE_THEMES: Record<TransactionType, { tint: string; text: string; border: string }> = {
    income: { tint: 'bg-green-500/[0.07]', text: 'text-green-600 dark:text-green-400', border: 'border-green-500' },
    expense: { tint: 'bg-red-500/[0.07]', text: 'text-red-600 dark:text-red-400', border: 'border-red-500' },
    transfer: { tint: 'bg-blue-500/[0.07]', text: 'text-blue-500 dark:text-blue-400', border: 'border-blue-500' },
};
const typeTheme = computed(() => TYPE_THEMES[form.value.type]);

const modalTitle = computed(() => {
    if (props.convert) return 'Mover para conta';
    const noun = { income: 'receita', expense: 'despesa', transfer: 'transferência' }[form.value.type];
    return `${isEditing.value ? 'Editar' : 'Nova'} ${noun}`;
});

const categoryType = computed(() => (form.value.type === 'income' ? 'income' : 'expense'));

const fieldLabel = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5';

// Datas, comprovante e observações ficam recolhidos; abrem sozinhos na
// edição quando já há conteúdo neles.
const showMoreDetails = ref(false);

// ─── Recorrência ─────────────────────────────────────────────────────────────
const recurrence = ref<RecurrenceValue>(defaultRecurrence());

// 1ª ocorrência: Vencimento (pendente) ou Data Efetivação; transferência só
// tem a data.
const recurrenceFirstDate = computed(() =>
    form.value.type === 'transfer' ? form.value.date : (form.value.due_date || form.value.date)
);

// "Salvar e criar nova": só em criação. Salva, limpa o formulário e segue aberto.
const { saveAndNew } = useSaveAndNew();
const keepOpenActive = computed(() => saveAndNew.value && !isEditing.value);
// Quantas transações foram salvas sem fechar. O `save` (que faz a tela de trás
// recarregar e fechar o modal) só sai quando o modal fecha de fato.
const pendingSaves = ref(0);

const submitLabel = computed(() => {
    if (props.convert) return 'Mover para conta';
    if (isEditing.value) return 'Salvar Alterações';
    if (keepOpenActive.value) return 'Salvar e criar nova';
    if (recurrence.value.kind === 'installment') {
        const count = recurrence.value.totalCount - recurrence.value.startNumber + 1;
        return `Salvar ${count} ${count === 1 ? 'lançamento' : 'lançamentos'}`;
    }
    if (recurrence.value.kind === 'fixed') return 'Salvar recorrência';
    return 'Criar Transação';
});

// Edição de transação de série: pergunta "só esta" × "esta e as próximas"
// antes de salvar (EditScopeModal); null = ainda não perguntou.
const { editScope, editScopeOpen, editingRecurrenceKind, onEditScopeChosen } = useRecurrenceEditScope(
    () => props.transactionToEdit?.recurrence_id,
    () => handleSubmit(),
);

// "Esta e as próximas": mesmos campos nas próximas pendentes (e na série,
// para os lançamentos automáticos da fixa).
const applyForwardChanges = async (transactionId: string, isTransfer: boolean) => {
    const changes: Record<string, unknown> = {
        amount: Math.abs(form.value.amount),
        merchant_name: form.value.description || defaultTransferDescription(),
        notes: form.value.notes || '',
        tag_ids: form.value.tags,
    };
    if (!isTransfer) {
        changes.category_id = form.value.category_id || '';
        if (paymentMethod.value === 'account' && form.value.account_id) changes.account_id = form.value.account_id;
    }
    const { error } = await supabase.rpc('update_recurrence_forward', {
        p_transaction_id: transactionId,
        p_changes: changes,
    });
    if (error) throw error;
};

const createRecurrence = async (workspaceId: string) => {
    const isTransfer = form.value.type === 'transfer';
    const { data, error } = await supabase.rpc('create_recurrence', {
        p: createRecurrencePayload({
            workspaceId,
            type: form.value.type,
            accountId: isTransfer || paymentMethod.value === 'account' ? form.value.account_id : null,
            destinationAccountId: isTransfer ? form.value.destination_account_id : null,
            creditCardId: !isTransfer && paymentMethod.value === 'credit_card' ? form.value.credit_card_id : null,
            categoryId: isTransfer ? null : form.value.category_id,
            merchantName: form.value.description || (isTransfer ? defaultTransferDescription() : ''),
            notes: form.value.notes,
            amount: form.value.amount,
            tagIds: form.value.tags,
            firstDate: recurrenceFirstDate.value,
            done: form.value.done,
            value: recurrence.value,
        }),
    });
    if (error) throw error;
    const recurrenceId = data?.recurrence_id as string | undefined;
    const transactionIds = (data?.transaction_ids as string[] | undefined) ?? [];

    // Data de Lançamento escolhida vale para toda a série.
    if (recurrenceId) {
        const { error: launchError } = await supabase
            .from('transactions')
            .update({ created_at: form.value.created_at })
            .eq('recurrence_id', recurrenceId);
        if (launchError) throw launchError;
    }

    // Dia útil (só conta): grava a regra e remarca as ocorrências já criadas.
    const businessDayRule = recurrence.value.businessDayRule ?? 'none';
    if (recurrenceId && businessDayRule !== 'none' && paymentMethod.value !== 'credit_card') {
        const { error: ruleError } = await supabase.rpc('set_recurrence_business_day_rule', {
            p_recurrence_id: recurrenceId,
            p_rule: businessDayRule,
        });
        if (ruleError) throw ruleError;
    }

    // Comprovante fica na 1ª ocorrência.
    const firstId = transactionIds[0];
    if (firstId && selectedReceiptFile.value && !isTransfer) {
        const path = `${workspaceId}/${firstId}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
        const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
        if (uploadError) throw uploadError;
        await supabase.from('transactions').update({ receipt_url: path }).eq('id', firstId);
    }

    const count = transactionIds.length;
    success(recurrence.value.kind === 'fixed'
        ? 'Recorrência fixa mensal criada!'
        : `${count} ${count === 1 ? 'lançamento criado' : 'lançamentos criados'} e vinculados!`);
};

const handleSubmit = async () => {
    if (!currentWorkspace.value || !user.value) return;

    // Vencimento já passado (antes de hoje) = efetiva na hora (não espera o
    // cron das 00:05 pra marcar transação lançada retroativa). Vencimento
    // hoje continua pendente até a virada do dia. Data Efetivação acompanha
    // o Vencimento nesse caso — mesma regra do cron.
    const todayStr = new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-');
    if (form.value.due_date && form.value.due_date < todayStr) {
        form.value.done = true;
        form.value.date = form.value.due_date;
    }

    // Basic validations
    if (!form.value.amount) {
         showError('Por favor, informe o valor.');
         return;
    }

    if (!form.value.description && form.value.type !== 'transfer') {
        showError('Por favor, informe a descrição.');
        return;
    }

    // Validation for normal transactions
    if (form.value.type !== 'transfer') {
        if (!form.value.category_id) {
            showError('Por favor, selecione uma categoria.');
            return;
        }

        if (!paymentMethod.value) {
            showError('Selecione um método de pagamento.');
            return;
        }
        if (paymentMethod.value === 'account' && !form.value.account_id) {
            showError('Selecione uma conta.');
            return;
        }
        if (paymentMethod.value === 'credit_card' && !form.value.credit_card_id) {
            showError('Selecione um cartão de crédito.');
            return;
        }
    } else {
        // Validation for Transfer
        if (!form.value.account_id) {
             showError('Selecione a conta de origem.');
             return;
        }
        if (!form.value.destination_account_id) {
             showError('Selecione a conta de destino.');
             return;
        }
        if (form.value.account_id === form.value.destination_account_id) {
            showError('A conta de origem e destino devem ser diferentes.');
            return;
        }
    }

    if (!isEditing.value) {
        const recurrenceError = recurrenceIsValid(recurrence.value);
        if (recurrenceError) {
            showError(recurrenceError);
            return;
        }
    }

    if (isEditing.value && props.transactionToEdit?.recurrence_id && editScope.value === null) {
        editScopeOpen.value = true;
        return;
    }
    const scope = editScope.value;
    editScope.value = null;

    loading.value = true;
    // Id do lançamento criado (só criação simples): quem abriu o modal pode precisar dele.
    let savedTransactionId: string | null = null;
    try {
        if (!isEditing.value && recurrence.value.kind !== 'none') {
            await createRecurrence(currentWorkspace.value.id);
        } else if (form.value.type === 'transfer' && isEditing.value && editingTransferIds.value) {
             // Editar transferência = UPDATE direto nos 2 lados + na linha de
             // transfers. NÃO pode chamar create_transfer aqui — isso criaria
             // uma transferência NOVA duplicada, deixando a original intacta
             // (bug corrigido: o código antigo chamava create_transfer sempre,
             // mesmo editando).
             const { originTransactionId, destinationTransactionId, transferId } = editingTransferIds.value;
             const description = form.value.description || defaultTransferDescription();

             const { error: originError } = await supabase
                .from('transactions')
                .update({
                    account_id: form.value.account_id,
                    amount: -Math.abs(form.value.amount),
                    date: form.value.date,
                    merchant_name: description,
                    notes: form.value.notes || null,
                    done: form.value.done,
                    created_at: form.value.created_at
                })
                .eq('id', originTransactionId);
             if (originError) throw originError;

             const { error: destError } = await supabase
                .from('transactions')
                .update({
                    account_id: form.value.destination_account_id,
                    amount: Math.abs(form.value.amount),
                    date: form.value.date,
                    merchant_name: description,
                    notes: form.value.notes || null,
                    done: form.value.done,
                    created_at: form.value.created_at
                })
                .eq('id', destinationTransactionId);
             if (destError) throw destError;

             const { error: transferError } = await supabase
                .from('transfers')
                .update({ description })
                .eq('id', transferId);
             if (transferError) throw transferError;

             if (scope === 'forward') await applyForwardChanges(originTransactionId, true);

             success('Transferência atualizada com sucesso!');

        } else if (form.value.type === 'transfer') {
             // Handle Transfer via RPC
             const { data: transferId, error } = await supabase.rpc('create_transfer', {
                p_workspace_id: currentWorkspace.value.id,
                p_origin_account_id: form.value.account_id,
                p_destination_account_id: form.value.destination_account_id,
                p_amount: form.value.amount,
                p_date: form.value.date,
                p_description: form.value.description || defaultTransferDescription(),
                p_notes: form.value.notes || null,
                p_done: form.value.done,
             });

             if (error) throw error;

             // create_transfer grava created_at = now(); aplica a Data de
             // Lançamento escolhida nas duas pernas.
             const { data: legs, error: legsError } = await supabase
                .from('transfers')
                .select('origin_transaction_id, destination_transaction_id')
                .eq('id', transferId)
                .single();
             if (legsError) throw legsError;
             const { error: launchError } = await supabase
                .from('transactions')
                .update({ created_at: form.value.created_at })
                .in('id', [legs.origin_transaction_id, legs.destination_transaction_id]);
             if (launchError) throw launchError;

             success('Transferência realizada com sucesso!');

        } else {
            // Normal Insert (Income/Expense)
            const payload: TransactionPayload = {
                amount: form.value.amount,
                merchant_name: form.value.description, 
                date: form.value.date,
                category_id: form.value.category_id,
                workspace_id: currentWorkspace.value.id,
                type: form.value.type,
                done: form.value.done,
                account_id: form.value.account_id,
                credit_card_id: form.value.credit_card_id,
                notes: form.value.notes,
                due_date: form.value.due_date || null,
                fees: form.value.fees || 0,
                created_at: form.value.created_at
            };

            let transactionId = null;

            // If editing
            if (isEditing.value && props.transactionToEdit) {
                const original = props.transactionToEdit;
                transactionId = original.id;
                // Vindo do cartão: sai da fatura (e o total dela baixa).
                if (props.convert) payload.invoice_id = null;
                const { error } = await supabase
                    .from('transactions')
                    .update(payload)
                    .eq('id', transactionId);
                if (error) throw error;
                if (props.convert && original.invoice_id) {
                    await adjustInvoiceTotal(original.invoice_id, -invoiceSignedAmount(original.type, original.amount));
                }
                success(props.convert ? 'Lançamento movido para a conta!' : 'Transação atualizada com sucesso!');
                maybeOfferRule(props.transactionToEdit.category_id ?? null);
            } else {
                if (ruleMatch.value?.category_id && form.value.category_id === ruleMatch.value.category_id) {
                    payload.category_rule_id = ruleMatch.value.rule_id;
                    payload.category_source = 'rule';
                }
                const { data, error } = await supabase
                    .from('transactions')
                    .insert(payload)
                    .select('id')
                    .single();
                if (error) throw error;
                transactionId = data.id;
                savedTransactionId = data.id;
                success('Transação criada com sucesso!');
                // Troca da categoria que a regra sugeriu também é correção.
                if (ruleMatch.value?.category_id) maybeOfferRule(ruleMatch.value.category_id);
            }

            // Handle Tags
            if (transactionId) {
                 if (isEditing.value) {
                     await supabase.from('transaction_tags').delete().eq('transaction_id', transactionId);
                 }
                 if (form.value.tags.length > 0) {
                     const tagInserts = form.value.tags.map(tagId => ({
                         transaction_id: transactionId,
                         tag_id: tagId
                     }));
                     // upsert: as tags da regra já podem ter entrado pelo trigger
                     await supabase.from('transaction_tags').upsert(tagInserts, { onConflict: 'transaction_id,tag_id', ignoreDuplicates: true });
                 }

                 // Handle Receipt
                 if (selectedReceiptFile.value) {
                     if (isEditing.value && props.transactionToEdit?.receipt_url) {
                         await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                     }
                     const path = `${currentWorkspace.value.id}/${transactionId}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
                     const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
                     if (uploadError) throw uploadError;
                     await supabase.from('transactions').update({ receipt_url: path }).eq('id', transactionId);
                 } else if (removeExistingReceipt.value && props.transactionToEdit?.receipt_url) {
                     await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                     await supabase.from('transactions').update({ receipt_url: null }).eq('id', transactionId);
                 }
            }

            if (scope === 'forward' && transactionId) await applyForwardChanges(transactionId, false);
        }

        if (keepOpenActive.value) {
            pendingSaves.value++;
            success('Transação salva. Lance a próxima.');
            startNextEntry();
            return;
        }

        emit('save', savedTransactionId);
        closeModal();

    } catch (err: unknown) {
        console.error('Error saving transaction:', err);
        const errorMessage = err instanceof Error ? err.message : String(err);
        showError('Erro ao salvar transação: ' + errorMessage);
    } finally {
        loading.value = false;
    }
};

// Life Cycle & Watches
onMounted(() => {
    void fetchDependencies();
});

// Formulário de criação limpo. Na abertura usa o que a tela passou (tipo,
// valor, descrição, conta iniciais); em "Salvar e criar nova" (blank) mantém o
// tipo que o usuário já estava lançando e zera o resto.
const resetCreateForm = (opts: { type?: typeof props.initialType; blank?: boolean } = {}) => {
    const type = opts.type ?? props.initialType;
    const blank = opts.blank ?? false;
    editingTransferIds.value = null;
    form.value = {
        type,
        amount: blank ? 0 : (props.initialAmount ?? 0),
        description: blank ? '' : (props.initialDescription ?? ''),
        date: props.initialDate || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'), // YYYY-MM-DD in local time
        category_id: '',
        done: true,
        tags: [],
        notes: '',
        due_date: props.initialDate || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'), // YYYY-MM-DD in local time
        fees: 0,
        account_id: props.initialAccountId || props.suggestedAccountId || null,
        destination_account_id: null,
        credit_card_id: null,
        created_at: (!blank && props.initialCreatedAt) || new Date().toISOString(),
        receipt_url: null
    };
    selectedReceiptFile.value = null;
    removeExistingReceipt.value = false;

    // Prefill vindo do "Reajustar Saldo" (Contas): tenta achar uma
    // categoria de ajuste já existente pro tipo — se não achar,
    // segue sem categoria (usuário escolhe na hora).
    if (!blank && props.initialDescription) {
        const match = categories.value.find(c =>
            c.type === type && c.name.toLowerCase().includes('ajuste')
        );
        if (match) {
            form.value.category_id = match.id;
        }
    }

    // Set initial payment method based on restrictions or initialAccountId
    // (account_id do form já vem certo lá em cima — AccountPicker
    // sincroniza o texto sozinho, não precisa mexer aqui.)
    if (type !== 'transfer') {
        if (props.allowedMethods.length === 1) {
            paymentMethod.value = props.allowedMethods[0];
        } else if (props.initialAccountId || props.suggestedAccountId) {
            paymentMethod.value = 'account';
        } else {
            paymentMethod.value = '';
        }
    }
    applyCreateDefaults();
};

// Depois de salvar com a chave ligada: mesmo estado de uma abertura nova, sem
// fechar o modal.
const startNextEntry = () => {
    duplicateWarning.value = false;
    if (duplicateCheckTimer) clearTimeout(duplicateCheckTimer);
    resetRuleMatch();
    ruleCategoryApplied = null;
    recurrence.value = defaultRecurrence();
    editScope.value = null;
    editScopeOpen.value = false;
    showMoreDetails.value = false;
    resetCreateForm({ type: form.value.type, blank: true });
    setTimeout(() => amountInput.value?.focus(), 100);
};

// Voltar do sistema e Esc fecham; clique fora não (apagava o que estava sendo digitado).
const { ignoreDialogClose } = useExplicitModalClose(toRef(props, 'isOpen'), () => closeModal());

watch(() => props.isOpen, (newVal) => {
    // Fechou sem passar por closeModal (a tela de trás escondeu o modal):
    // entrega o `save` pendente pra ela recarregar.
    if (!newVal) flushPendingSaves();
    if (newVal) {
        duplicateWarning.value = false;
        if (duplicateCheckTimer) clearTimeout(duplicateCheckTimer);
        resetRuleMatch();
        ruleCategoryApplied = null;
        recurrence.value = defaultRecurrence();
        editScope.value = null;
        editScopeOpen.value = false;
        showMoreDetails.value = !!(props.transactionToEdit && (props.transactionToEdit.notes || props.transactionToEdit.receipt_url));
        if (props.transactionToEdit) {
            const tx = props.transactionToEdit;

            // Carregar a transação pode trocar o tipo do form (ex.: último
            // modal foi despesa, esta é receita) — o watch de type não pode
            // zerar a categoria que acabou de ser carregada.
            if (tx.type !== form.value.type) keepCategoryOnTypeChange = true;

            form.value = {
                type: tx.type,
                amount: Math.abs(tx.amount),
                description: tx.merchant_name || tx.description,
                date: tx.date.split('T')[0],
                category_id: tx.category_id,
                done: tx.done,
                tags: [],
                notes: tx.notes || '',
                due_date: tx.due_date || '',
                fees: tx.fees || 0,
                account_id: tx.account_id,
                destination_account_id: null,
                credit_card_id: tx.credit_card_id,
                created_at: tx.created_at || new Date().toISOString(),
                receipt_url: tx.receipt_url || null
            };
            editingTransferIds.value = null;
            selectedReceiptFile.value = null;
            removeExistingReceipt.value = false;

            // Set payment method state
            if (props.convert) {
                // Vindo do cartão: vai pra conta principal, sem cartão/fatura.
                paymentMethod.value = 'account';
                form.value.account_id = mainAccountId();
                form.value.credit_card_id = null;
            } else if (tx.account_id) {
                paymentMethod.value = 'account';
            } else if (tx.credit_card_id) {
                paymentMethod.value = 'credit_card';
            } else {
                 // Check if restricted
                 if (props.allowedMethods.length === 1) {
                     paymentMethod.value = props.allowedMethods[0];
                 } else {
                     paymentMethod.value = '';
                 }
            }

            // Transferência: account_id/destination_account_id não existem na
            // linha crua da transação (cada lado é uma transaction separada,
            // ligada via transfers.origin_transaction_id/destination_transaction_id).
            // Busca a outra ponta pra descobrir origem/destino de verdade —
            // sem isso "Conta de Destino" sempre ficava vazia, e "Conta de
            // Origem" mostrava a conta errada quando o usuário clicava editar
            // no lado de ENTRADA da transferência.
            if (tx.type === 'transfer') {
                void (async () => {
                    const { data: transferRow } = await supabase
                        .from('transfers')
                        .select('id, origin_transaction_id, destination_transaction_id')
                        .or(`origin_transaction_id.eq.${tx.id},destination_transaction_id.eq.${tx.id}`)
                        .single();
                    if (!transferRow) return;

                    editingTransferIds.value = {
                        transferId: transferRow.id,
                        originTransactionId: transferRow.origin_transaction_id,
                        destinationTransactionId: transferRow.destination_transaction_id
                    };

                    const { data: sides } = await supabase
                        .from('transactions')
                        .select('id, account_id')
                        .in('id', [transferRow.origin_transaction_id, transferRow.destination_transaction_id]);
                    if (!sides) return;

                    const originSide = sides.find(s => s.id === transferRow.origin_transaction_id);
                    const destSide = sides.find(s => s.id === transferRow.destination_transaction_id);

                    form.value.account_id = originSide?.account_id ?? null;
                    form.value.destination_account_id = destSide?.account_id ?? null;
                })();
            }

            // Fetch Tags
            void (async () => {
                const { data } = await supabase
                    .from('transaction_tags')
                    .select('tag_id')
                    .eq('transaction_id', tx.id);
                if (data) {
                    form.value.tags = data.map(t => t.tag_id);
                }
            })();
        } else {
            resetCreateForm();
        }

        setTimeout(() => amountInput.value?.focus(), 100);
    }
});

watch(() => form.value.type, (newType) => {
    if (keepCategoryOnTypeChange) keepCategoryOnTypeChange = false;
    else form.value.category_id = '';

    // Switch Payment Method if invalid
    if (newType === 'income' && paymentMethod.value === 'credit_card') {
        paymentMethod.value = 'account';
        form.value.credit_card_id = null;
    }
    applyCreateDefaults();

    emit('type-change', newType);
});

watch(() => props.initialType, (newType) => {
    if (newType && newType !== form.value.type) {
        form.value.type = newType;
    }
});

</script>
<style scoped>
.custom-scrollbar::-webkit-scrollbar {
    width: 4px;
}
.custom-scrollbar::-webkit-scrollbar-track {
    background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
    background-color: #e2e8f0;
    border-radius: 20px;
}
.dark .custom-scrollbar::-webkit-scrollbar-thumb {
    background-color: #374151;
}
</style>
