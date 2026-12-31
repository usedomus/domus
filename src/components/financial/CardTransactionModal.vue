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
                    <div role="tablist" aria-label="Tipo de transação" class="grid flex-1 grid-cols-2 gap-0.5 rounded-lg bg-white/70 p-[3px] dark:bg-gray-950/60 sm:flex sm:flex-none">
                      <button
                        v-for="option in typeOptions"
                        :key="option.value"
                        type="button"
                        role="tab"
                        :aria-selected="form.type === option.value"
                        class="h-8 rounded-md px-3 text-[13px] transition-colors sm:px-4"
                        :class="form.type === option.value ? `bg-white font-semibold shadow-sm dark:bg-gray-800 ${option.color}` : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'"
                        @click="form.type = option.value as 'income' | 'expense'"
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
                      <label for="card-transaction-description" class="block text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Descrição</label>
                      <!-- Descrição + IA dentro do campo, à direita (só ícone; texto no hover) -->
                      <div class="relative">
                        <DescriptionAutocomplete
                          id="card-transaction-description"
                          v-model="form.description"
                          :type="form.type"
                          required
                          placeholder="Ex: Supermercado, Estorno de compra..."
                          class="h-12 w-full pr-11 border-0 border-b border-gray-300 bg-transparent px-0 text-base text-gray-900 placeholder:text-gray-400 focus:border-brand-500 focus:outline-hidden focus:ring-0 dark:border-gray-600 dark:text-white sm:text-lg"
                          @select="onDescriptionSuggestionPicked"
                        />
                        <AiButton
                          v-if="hasOpenRouterKey !== false"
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
                      <VIcon name="md-creditcard" class="mt-0.5 size-4 shrink-0 text-brand-500" />
                      <span>Este lançamento sai da conta e entra na fatura escolhida. Revise os dados e salve.</span>
                    </p>
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <!-- Cartão de Crédito -->
                      <div>
                     <span :class="fieldLabel">Cartão de Crédito</span>

                     <!-- Travado (preset via botão "Adicionar Despesa/Estorno" de um cartão específico) -->
                     <div
                       v-if="presetCreditCardId"
                       class="h-11 w-full flex items-center gap-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 px-4 text-sm text-gray-800 dark:text-white/90"
                     >
                        <VIcon :name="getBrandIcon(getSelectedCreditCard()?.brand || '')" class="w-5 h-5 text-gray-600 dark:text-gray-300" />
                        {{ getSelectedCreditCard()?.name || 'Carregando...' }}
                     </div>

                     <!-- Busca (aberto pelo "+" geral — usuário escolhe o cartão) -->
                     <CreditCardPicker v-else :model-value="form.credit_card_id" @update:model-value="handleCreditCardSelect" :cards="creditCards" />

                     <p v-if="isBenefitCard && selectedBenefitBalance !== null" class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                        Saldo disponível
                        <strong class="tabular-nums text-teal-600 dark:text-teal-400">{{ formatCurrencyShort(selectedBenefitBalance) }}</strong>
                     </p>

                     <!-- Cartão de benefício: o banco recusa o que deixaria o saldo negativo -->
                     <div
                       v-if="balanceError"
                       role="alert"
                       class="mt-3 flex gap-2.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm dark:border-red-500/40 dark:bg-red-500/10"
                     >
                        <svg class="mt-0.5 h-4 w-4 shrink-0 text-red-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                          <circle cx="12" cy="12" r="9" /><path stroke-linecap="round" d="M12 8v4m0 4h.01" />
                        </svg>
                        <p class="text-red-700 dark:text-red-300">{{ balanceError }}</p>
                     </div>
                </div>
                      <!-- Fatura (parcelamento decide as faturas sozinho, não mostra aqui) -->
                <div v-if="!isRecurringPurchase">
                     <span :class="fieldLabel">Fatura</span>
                     <InvoicePicker
                       v-model="selectedInvoiceKey"
                       :options="invoiceOptions"
                       :current-key="currentInvoiceKey"
                       :suggested-key="suggestedInvoiceKey"
                       :disabled="!form.credit_card_id"
                       :placeholder="form.credit_card_id ? 'Selecione a fatura' : 'Selecione o cartão primeiro'"
                     />
                </div>
                      <!-- Category -->
                    <div>
                      <span :class="fieldLabel">Categoria</span>
                      <CategoryPicker :model-value="form.category_id" @update:model-value="(v) => (form.category_id = v || '')" :categories="categories" :type="form.type" allow-create @created="(c) => categories.push(c as Category)" />
                      <p v-if="ruleMatch && ruleMatch.category_id && form.category_id === ruleMatch.category_id" class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                        Preenchida por uma <router-link to="/rules" class="font-medium text-brand-600 hover:underline dark:text-brand-400">regra</router-link>
                      </p>
                    </div>
                      <!-- Vencimento + Efetivada -->
                      <div>
                        <span :class="fieldLabel">Vencimento</span>
                        <div class="flex gap-2">
                          <div class="min-w-0 flex-1">
                            <DateInput v-model="form.due_date" />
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

                    <!-- Onde vai cair: sempre visível (à vista = fatura escolhida;
                     parcelado/fixo = fatura de cada lançamento pela data). -->
                <p
                  v-if="invoicePreview"
                  class="flex items-start gap-2 rounded-lg bg-brand-500/10 px-3 py-2 text-sm text-gray-700 dark:text-gray-200"
                  aria-live="polite"
                >
                  <VIcon name="md-receiptlong" class="mt-0.5 size-4 shrink-0 text-brand-500" />
                  <span>{{ invoicePreview }}</span>
                </p>

                    <div
                  v-if="duplicateWarning"
                  class="flex items-start gap-2 rounded-xl bg-warning-50 px-3 py-2.5 text-sm text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"
                >
                  <VIcon name="md-warning" class="mt-0.5 w-4 h-4 shrink-0" />
                  <span>Possível duplicata: já existe um lançamento com esse valor, data e descrição.</span>
                </div>

                    <!-- Recorrência (só despesa na criação; edição de série pergunta o escopo ao salvar) -->
                <div v-if="canChooseRecurrence">
                    <RecurrenceField
                      v-model="recurrence"
                      :amount="form.amount"
                      :first-date="recurrenceFirstDate"
                      is-card
                      :no-installment="isBenefitCard"
                    />
                </div>
                <div
                  v-else-if="isEditing && transactionToEdit?.recurrence_id"
                  class="flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5"
                >
                    <VIcon name="fa-sync-alt" class="w-4 h-4 text-brand-500 shrink-0" />
                    <p class="flex-1 text-sm text-gray-700 dark:text-gray-300">
                      Faz parte de uma série
                      <span v-if="transactionToEdit.installment_number" class="font-semibold">({{ occurrenceLabel(transactionToEdit.installment_number, transactionToEdit.installment_total) }})</span>.
                      Ao salvar você escolhe se muda só esta ou também as próximas.
                    </p>
                </div>

                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
                      <div>
                        <span :class="fieldLabel">Tags</span>
                        <TagMultiSelect
                          v-model="form.tags"
                          :options="availableTags"
                          allow-create
                          @created="(t) => availableTags.push(t)"
                        />
                      </div>
                      <div>
                        <span :class="fieldLabel">Juros / Multa</span>
                        <CurrencyInput v-model="form.fees" />
                      </div>
                    </div>

                    <!-- Confirmação: fatura escolhida não está aberta -->
                <div
                  v-if="pendingConfirmClosedInvoice"
                  class="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 text-sm text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3"
                >
                  <span>Essa fatura já está {{ selectedInvoiceStatusLabel }}. Lançar mesmo assim?</span>
                  <div class="flex gap-3 shrink-0">
                    <button type="button" @click="pendingConfirmClosedInvoice = false" class="flex items-center gap-1 text-sm font-medium underline">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                      Cancelar
                    </button>
                    <button type="button" @click="confirmClosedInvoiceAndSubmit" class="inline-flex items-center gap-1.5 px-3 py-1 text-sm font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700"><ActionIcon name="save" size="sm" />Sim, lançar</button>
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
                        <div>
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

                      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div class="flex flex-col">
                       <label for="cardtransactionmodal-observacoes" :class="fieldLabel">Observações</label>
                       <textarea id="cardtransactionmodal-observacoes"
                         v-model="form.notes"
                         rows="3"
                         class="w-full flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white resize-none"
                         placeholder="Detalhes adicionais..."
                       ></textarea>
                    </div>

                    <div class="flex flex-col">
                       <span :class="fieldLabel">Recibo / Comprovante</span>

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
                         for="card-receipt-file-input"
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
                             id="card-receipt-file-input"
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
                    {{ convert ? 'Mover para cartão' : isEditing ? 'Salvar Alterações' : keepOpenActive ? 'Salvar e criar nova' : (isRecurringPurchase ? (recurrence.kind === 'fixed' ? 'Salvar recorrência' : `Salvar ${recurrence.totalCount - recurrence.startNumber + 1} parcelas`) : (form.type === 'expense' ? 'Criar Despesa' : 'Criar Estorno')) }}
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
import { useSaveAndNew } from '@/composables/useSaveAndNew';
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue';
import { TransitionRoot, TransitionChild, Dialog, DialogPanel, DialogTitle } from '@headlessui/vue';
import 'flatpickr/dist/flatpickr.css'
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/stores/workspace';
import { storeToRefs } from 'pinia';
import { useToast } from '@/composables/useToast';
import { useAuth } from '@/composables/useAuth';
import TagMultiSelect from '@/components/common/TagMultiSelect.vue';
import CreditCardPicker from '@/components/financial/CreditCardPicker.vue';
import InvoicePicker from '@/components/financial/InvoicePicker.vue';
import { closingDate, invoiceKey, monthLabel, periodLabel, type InvoicePickerOption } from '@/utils/invoicePicker';
import { invoicePeriodForDate, type ClosingOverrides } from '@/utils/invoicePeriodRule';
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
import {
  createRecurrencePayload,
  defaultRecurrence,
  occurrenceLabel,
  plannedOccurrences,
  recurrenceIsValid,
  type RecurrenceValue,
} from '@/utils/recurrence';

// Modal dedicado de Despesa/Estorno de Cartão — cópia trimada de
// TransactionModal.vue (sem conta/transferência/método de pagamento, sempre
// cartão de crédito). Grava direto na tabela `transactions` (mesma tabela,
// nada de RPC nova) mas resolve invoice_id via get_or_create_invoice_for_card
// (já existente) e ajusta invoices.total_amount manualmente — gap que o
// TransactionModal original nunca fechou pro caso não-parcelado.
const props = defineProps({
  isOpen: Boolean,
  initialType: {
    type: String as () => 'expense' | 'income',
    default: 'expense'
  },
  presetCreditCardId: {
    type: String,
    default: null
  },
  // Cartão sugerido: já vem selecionado, mas o seletor continua livre (diferente de presetCreditCardId, que trava).
  suggestedCreditCardId: {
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
  // Dia da compra (YYYY-MM-DD) e hora do lançamento (ISO), ex.: da notificação do banco.
  initialDate: {
    type: String,
    default: null
  },
  initialCreatedAt: {
    type: String,
    default: null
  },
  transactionToEdit: {
    type: Object,
    default: null
  },
  // transactionToEdit é um lançamento de conta sendo movido pro cartão: mesma
  // linha, salva com credit_card_id/invoice_id e sem account_id.
  convert: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits(['close', 'save']);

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
    color: string;
}

interface CreditCard {
    id: string;
    name: string;
    brand?: string;
    archived?: boolean;
    card_type?: 'standard' | 'benefit';
}

interface TransactionPayload {
    amount: number;
    merchant_name: string;
    date: string;
    category_id: string | null;
    workspace_id: string;
    type: 'income' | 'expense';
    done: boolean;
    account_id: null;
    credit_card_id: string;
    invoice_id: string;
    notes: string;
    due_date: string | null;
    fees: number;
    created_at: string;
    // Categoria veio de regra (pré-preenchimento) — rastreio de precisão.
    category_rule_id?: string | null;
    category_source?: 'rule';
}

// State
const loading = ref(false);
const categories = ref<Category[]>([]);
const availableTags = ref<Tag[]>([]);
const creditCards = ref<CreditCard[]>([]);

const form = ref({
  type: 'expense' as 'income' | 'expense',
  amount: 0,
  description: '',
  date: new Date().toISOString().split('T')[0],
  category_id: '',
  done: true,
  tags: [] as string[],
  notes: '',
  due_date: '',
  fees: 0,
  credit_card_id: '' as string | null,
  created_at: new Date().toISOString(),
  receipt_url: null as string | null
});

// Alerta de duplicata — mesma regra do import (valor + data + descrição
// normalizada, no mesmo cartão), só que em tempo real conforme digita.
const duplicateWarning = ref(false);
let duplicateCheckTimer: ReturnType<typeof setTimeout> | null = null;
const normalizeText = (s: string | null | undefined) => (s ?? '').toString().trim().toLowerCase();

const checkDuplicate = async () => {
    duplicateWarning.value = false;
    if (!currentWorkspace.value || !form.value.amount || !form.value.description || !form.value.credit_card_id) return;

    const effectiveDate = form.value.done ? form.value.date : form.value.due_date;
    if (!effectiveDate) return;

    const { data } = await supabase
        .from('transactions')
        .select('id, amount, merchant_name')
        .eq('workspace_id', currentWorkspace.value.id)
        .eq('credit_card_id', form.value.credit_card_id)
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
    () => [form.value.amount, form.value.description, form.value.date, form.value.due_date, form.value.done, form.value.credit_card_id],
    () => {
        if (duplicateCheckTimer) clearTimeout(duplicateCheckTimer);
        duplicateCheckTimer = setTimeout(checkDuplicate, 400);
    },
);

const selectedReceiptFile = ref<File | null>(null);
const removeExistingReceipt = ref(false);

const formatCurrencyShort = (value: number) => {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);
};


type InvoiceOption = InvoicePickerOption;

const invoiceOptions = ref<InvoiceOption[]>([]);
// Fatura aberta de hoje (destaque "Fatura atual") e a que corresponde à data
// da compra ("desta compra") — mesma regra do banco
// (compute_invoice_period_for_card), sem criar fatura.
const currentInvoiceKey = ref<string | null>(null);
const suggestedInvoiceKey = ref<string | null>(null);
const selectedInvoiceKey = ref('');
const pendingConfirmClosedInvoice = ref(false);
const confirmedClosedInvoice = ref(false);

const invoiceStatusLabel = (status: string | null) => {
    if (status === 'closed') return 'fechada';
    if (status === 'paid') return 'paga';
    return 'aberta';
};

const selectedInvoiceOption = computed(() => invoiceOptions.value.find(o => o.key === selectedInvoiceKey.value) || null);

// Linha "Vai para a fatura …". Parcelado/fixo: calcula a fatura de cada
// lançamento pela data (mesma regra do banco, invoicePeriodForDate).
const invoicePreview = computed(() => {
    const card = getSelectedCreditCard();
    if (!card) return null;
    const short = (p: { month: number; year: number } | null) => (p ? monthLabel(p) : '?');

    if (isRecurringPurchase.value) {
        const today = new Date().toLocaleDateString('sv-SE');
        const planned = plannedOccurrences(recurrence.value, form.value.amount || 1, recurrenceFirstDate.value, today);
        if (!planned.length) return null;
        const items = planned.map((o) => ({
            label: o.total ? `${o.number}/${o.total}` : `${o.number}ª`,
            period: short(invoicePeriodForDate(card, o.date, closingOverrides.value)),
        }));
        if (recurrence.value.kind === 'fixed') {
            return `Começa na fatura ${items[0].period} e segue uma por fatura`;
        }
        const shown = items.length <= 4 ? items : [...items.slice(0, 2), null, items[items.length - 1]];
        const parts = shown.map((i) => (i ? `${i.label} → ${i.period}` : '…'));
        return `Parcelas: ${parts.join(' · ')}`;
    }

    const opt = selectedInvoiceOption.value;
    if (!opt) return null;
    const dates = periodLabel(opt);
    return `Vai para a fatura ${monthLabel(opt)}${dates ? ` (${dates})` : ''}`;
});
const selectedInvoiceStatusLabel = computed(() => invoiceStatusLabel(selectedInvoiceOption.value?.status ?? null));

// Janela de 12 meses pra trás / 12 pra frente relativa a HOJE (não à data
// escolhida no form) — busca as faturas já existentes desse cartão e monta
// as 25 opções, marcando "nova fatura" onde ainda não existe.
const invoicePeriodKey = async (cardId: string, isoDate: string): Promise<string | null> => {
    const { data, error } = await supabase.rpc('compute_invoice_period_for_card', { p_card_id: cardId, p_date: isoDate.slice(0, 10) });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row?.out_month) return null;
    return invoiceKey(row.out_year, row.out_month);
};

type InvoiceRow = { id: string; month: number; year: number; status: string | null; total_amount: number | null; due_date: string | null; closing_date: string | null };

// Exceções de fechamento por fatura do cartão escolhido (invoices.closing_date),
// pra prévia por data respeitar "fechar agora"/data alterada como o banco.
const closingOverrides = ref<ClosingOverrides>({});

const toOption = (month: number, year: number, inv: InvoiceRow | null | undefined, counts: Map<string, number>): InvoiceOption => {
    const card = creditCards.value.find(c => c.id === form.value.credit_card_id) as Parameters<typeof closingDate>[0];
    const due = inv?.due_date ? inv.due_date.slice(0, 10) : null;
    return {
        key: invoiceKey(year, month),
        month,
        year,
        id: inv?.id ?? null,
        status: inv?.status ?? null,
        total_amount: inv?.total_amount ?? null,
        due_date: due,
        closing_date: closingDate(card, year, month, due, inv?.closing_date),
        count: inv?.id ? counts.get(inv.id) ?? 0 : 0,
    };
};

// Garante que a fatura (mês/ano) esteja na lista — sugestão por data antiga
// ou fatura da transação editada fora da janela de 25 meses.
const ensureInvoiceOption = async (cardId: string, key: string) => {
    if (invoiceOptions.value.some(o => o.key === key)) return;
    const [year, month] = key.split('-').map(Number);
    const { data: inv } = await supabase
        .from('invoices')
        .select('id, month, year, status, total_amount, due_date, closing_date')
        .eq('credit_card_id', cardId).eq('month', month).eq('year', year)
        .maybeSingle();
    let counts = new Map<string, number>();
    if (inv?.id) {
        const { count } = await supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('invoice_id', inv.id);
        counts = new Map([[inv.id, count ?? 0]]);
    }
    if (form.value.credit_card_id !== cardId || invoiceOptions.value.some(o => o.key === key)) return;
    invoiceOptions.value = [...invoiceOptions.value, toOption(month, year, inv as InvoiceRow | null, counts)];
};

// Janela de 12 meses pra trás / 12 pra frente relativa a HOJE — busca as
// faturas já existentes desse cartão (com vencimento, total e quantos
// lançamentos) e monta as 25 opções, marcando "nova" onde ainda não existe.
const loadInvoiceOptions = async (cardId: string | null, preselectInvoiceId?: string | null) => {
    invoiceOptions.value = [];
    selectedInvoiceKey.value = '';
    currentInvoiceKey.value = null;
    suggestedInvoiceKey.value = null;
    closingOverrides.value = {};
    if (!cardId) return;

    const { data } = await supabase
        .from('invoices')
        .select('id, month, year, status, total_amount, due_date, closing_date')
        .eq('credit_card_id', cardId);
    const rows = (data || []) as InvoiceRow[];
    const existing = new Map(rows.map((inv) => [invoiceKey(inv.year, inv.month), inv]));
    closingOverrides.value = Object.fromEntries(
        rows.filter((inv) => inv.closing_date).map((inv) => [invoiceKey(inv.year, inv.month), inv.closing_date!.slice(0, 10)]),
    );

    const today = new Date();
    const windowKeys: { month: number; year: number }[] = [];
    for (let offset = -12; offset <= 12; offset++) {
        const d = new Date(today.getFullYear(), today.getMonth() + offset, 1);
        windowKeys.push({ month: d.getMonth() + 1, year: d.getFullYear() });
    }

    // Quantos lançamentos em cada fatura da janela (só ids — leve).
    const windowIds = windowKeys.map(k => existing.get(invoiceKey(k.year, k.month))?.id).filter((id): id is string => !!id);
    const counts = new Map<string, number>();
    if (windowIds.length) {
        const { data: txs } = await supabase.from('transactions').select('invoice_id').in('invoice_id', windowIds).limit(10000);
        for (const t of (txs || []) as { invoice_id: string }[]) counts.set(t.invoice_id, (counts.get(t.invoice_id) ?? 0) + 1);
    }
    if (form.value.credit_card_id !== cardId) return; // trocou de cartão no meio

    const options: InvoiceOption[] = windowKeys.map(k => toOption(k.month, k.year, existing.get(invoiceKey(k.year, k.month)), counts));

    // Transação sendo editada pode ter fatura fora da janela de 25 meses
    // (caso raro) — injeta como opção extra pra não desaparecer do form.
    if (preselectInvoiceId && !options.some(o => o.id === preselectInvoiceId)) {
        const outlier = rows.find(r => r.id === preselectInvoiceId);
        if (outlier) {
            const { count } = await supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('invoice_id', outlier.id);
            options.unshift(toOption(outlier.month, outlier.year, outlier, new Map([[outlier.id, count ?? 0]])));
        }
    }

    currentInvoiceKey.value = await invoicePeriodKey(cardId, new Date().toLocaleDateString('en-CA'));
    invoiceOptions.value = options;
    if (preselectInvoiceId) {
        const match = options.find(o => o.id === preselectInvoiceId);
        if (match) selectedInvoiceKey.value = match.key;
    } else {
        // Transação nova — pré-seleciona a fatura aberta atual do cartão
        // (mesma RPC de resolução de período usada em Statement/Transactions),
        // não o mês calendário de hoje (que pode já ter fechado).
        const { data: currentInvoiceId } = await supabase.rpc('get_or_create_invoice_for_card', {
            p_card_id: cardId,
            p_date: new Date().toISOString().split('T')[0],
        });
        if (currentInvoiceId) {
            const match = options.find(o => o.id === currentInvoiceId);
            if (match) {
                selectedInvoiceKey.value = match.key;
            } else {
                const { data: current } = await supabase
                    .from('invoices')
                    .select('id, month, year, status, total_amount, due_date')
                    .eq('id', currentInvoiceId)
                    .maybeSingle();
                if (current) {
                    const option = toOption(current.month, current.year, current as InvoiceRow, new Map());
                    invoiceOptions.value = [option, ...invoiceOptions.value];
                    selectedInvoiceKey.value = option.key;
                }
            }
        }
    }
};

const amountInput = ref<InstanceType<typeof CurrencyInput> | null>(null);

const isEditing = computed(() => !!props.transactionToEdit);



const getSelectedCreditCard = () => {
    return creditCards.value.find(c => c.id === form.value.credit_card_id);
};

// ─── Cartão de benefício ─────────────────────────────────────────────────────
// Transação igual à de qualquer cartão; só não pode parcelar e não pode deixar
// o saldo negativo (trigger check_benefit_card_balance recusa).
const benefitBalances = ref<Record<string, number>>({});
const balanceError = ref('');

const isBenefitCard = computed(() => getSelectedCreditCard()?.card_type === 'benefit');

const selectedBenefitBalance = computed(() => {
    const cardId = form.value.credit_card_id;
    if (!cardId || !(cardId in benefitBalances.value)) return null;
    return benefitBalances.value[cardId];
});

const fetchBenefitBalances = async () => {
    if (!currentWorkspace.value) return;
    const { data, error } = await supabase.rpc('get_benefit_card_balances', { p_workspace_id: currentWorkspace.value.id });
    if (error) {
        console.error('Erro ao buscar saldo dos cartões de benefício:', error);
        return;
    }
    benefitBalances.value = Object.fromEntries(
        ((data || []) as { credit_card_id: string; balance: number }[]).map((r) => [r.credit_card_id, Number(r.balance) || 0])
    );
};

const isInsufficientBalanceError = (message: string) => message.startsWith('Saldo insuficiente');

const handleCreditCardSelect = (cardId: string | null) => {
    form.value.credit_card_id = cardId;
    void loadInvoiceOptions(cardId);
};

// Criação sem cartão pré-definido: já vem com o cartão principal (is_main).
// Roda ao abrir e de novo quando os cartões terminam de carregar; nunca
// troca um cartão já escolhido.
const applyDefaultCard = () => {
    if (!props.isOpen || (isEditing.value && !props.convert) || props.presetCreditCardId || form.value.credit_card_id) return;
    const main = creditCards.value.find(c => (c as { is_main?: boolean; archived?: boolean }).is_main && !(c as { archived?: boolean }).archived)
        ?? creditCards.value.find(c => !(c as { archived?: boolean }).archived);
    if (main) handleCreditCardSelect(main.id);
};

// Regras de categorização: na criação, a descrição pré-preenche categoria
// (se vazia ou vinda de regra) e soma as tags da regra.
let ruleCategoryApplied: string | null = null;
let keepCategoryOnTypeChange = false;
const { ruleMatch, reset: resetRuleMatch } = useRulePrefill(
    () => (props.isOpen && !isEditing.value && currentWorkspace.value)
        ? {
            workspaceId: currentWorkspace.value.id,
            description: form.value.description,
            amount: Number(form.value.amount) || 0,
            type: form.value.type,
            account_id: null,
            credit_card_id: form.value.credit_card_id,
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
    void offerRuleFromCorrection({
        workspaceId: currentWorkspace.value.id,
        description: form.value.description,
        amount: Number(form.value.amount) || 0,
        type: form.value.type,
        categoryId,
        categoryName: categoryDisplayName(categoryId),
        creditCardId: form.value.credit_card_id,
    });
};

// IA: categoria + tags a partir da descrição (criar e editar). Sobrescreve
// a categoria (pedido explícito); tags são somadas às atuais.
const { aiFilling, suggest } = useTransactionAiFill();
const handleAiFill = async () => {
    if (!currentWorkspace.value || !canAiFill(form.value.description)) return;
    try {
        const result = await suggest({
            workspaceId: currentWorkspace.value.id,
            description: form.value.description,
            amount: Number(form.value.amount) || 0,
            type: form.value.type,
            notes: form.value.notes || '',
        });
        if (result.categoryId) form.value.category_id = result.categoryId;
        for (const tag of result.tags) {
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

const getBrandIcon = (brand: string) => {
    return `fa-cc-${brand?.toLowerCase() || 'visa'}`;
};


// "Salvar e criar nova": só em criação. Salva, limpa o formulário e segue aberto.
// ─── Layout (topo na cor do tipo; igual ao da transação de conta) ─────────────
const typeOptions: { value: 'income' | 'expense'; label: string; short: string; color: string }[] = [
    { value: 'expense', label: 'Despesa', short: 'Despesa', color: 'text-red-500 dark:text-red-400' },
    { value: 'income', label: 'Estorno', short: 'Estorno', color: 'text-green-600 dark:text-green-400' },
];

const TYPE_THEMES: Record<'income' | 'expense', { tint: string; text: string; border: string }> = {
    income: { tint: 'bg-green-500/[0.07]', text: 'text-green-600 dark:text-green-400', border: 'border-green-500' },
    expense: { tint: 'bg-red-500/[0.07]', text: 'text-red-500 dark:text-red-400', border: 'border-red-500' },
};
const typeTheme = computed(() => TYPE_THEMES[form.value.type]);

const modalTitle = computed(() => (props.convert
    ? 'Mover para cartão'
    : `${isEditing.value ? 'Editar' : 'Nova'} ${form.value.type === 'income' ? 'estorno' : 'despesa'} de cartão`));

const fieldLabel = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5';

// Datas, comprovante e observações ficam recolhidos; abrem sozinhos na
// edição quando já há conteúdo neles.
const showMoreDetails = ref(false);

const toggleDone = () => {
    form.value.done = !form.value.done;
    onDoneToggle();
};

const { saveAndNew } = useSaveAndNew();
const keepOpenActive = computed(() => saveAndNew.value && !isEditing.value);
// Quantas transações foram salvas sem fechar. O `save` (que faz a tela de trás
// recarregar e fechar o modal) só sai quando o modal fecha de fato.
const pendingSaves = ref(0);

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

        const { data: cards } = await supabase.from('credit_cards').select('*').eq('workspace_id', currentWorkspace.value.id).order('is_main', { ascending: false }).order('name');
        if (cards) creditCards.value = cards;

        const { data: tags } = await supabase.from('tags').select('*').eq('workspace_id', currentWorkspace.value.id).order('name');
        if (tags) availableTags.value = tags;

        applyDefaultCard();
    } catch (err) {
        console.error('Error fetching dependencies:', err);
    }
};

const {
    isDraggingReceipt, receiptFileInputRef, onReceiptFileSelected, onReceiptDrop,
    clearSelectedReceiptFile, receiptSignedUrl, isReceiptPdf,
} = useReceiptPicker({ receiptUrl: () => form.value.receipt_url, selectedFile: selectedReceiptFile, onError: showError });

// Fatura escolhida no seletor — se já existe, usa o id direto; senão pega/cria
// via get_or_create_invoice_for_card_period (RPC que resolve por mês/ano
// direto, sem inferir de uma data de compra).
const getInvoiceIdForSubmit = async (): Promise<string> => {
    const opt = selectedInvoiceOption.value;
    if (!opt) throw new Error('Selecione a fatura.');
    if (opt.id) return opt.id;
    const { data, error } = await supabase.rpc('get_or_create_invoice_for_card_period', {
        p_card_id: form.value.credit_card_id,
        p_month: opt.month,
        p_year: opt.year
    });
    if (error) throw error;
    return data;
};

// Estorno reduz o que se deve na fatura — despesa soma.
const signedAmount = (type: 'income' | 'expense', amount: number) => (type === 'expense' ? amount : -amount);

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

// ─── Recorrência ─────────────────────────────────────────────────────────────
const recurrence = ref<RecurrenceValue>(defaultRecurrence());

// Parcelar/fixa: compra nova ou lançamento de conta sendo movido pro cartão
// (aí a série substitui o lançamento original — ver convert_transaction_to_card_recurrence).
const canChooseRecurrence = computed(() =>
    form.value.type === 'expense' && (!isEditing.value || props.convert)
);

const isRecurringPurchase = computed(() =>
    canChooseRecurrence.value && recurrence.value.kind !== 'none'
);

const recurrenceFirstDate = computed(() => form.value.due_date || form.value.date);

// Edição de parcela/ocorrência: "só esta" × "esta e as próximas".
const { editScope, editScopeOpen, editingRecurrenceKind, onEditScopeChosen } = useRecurrenceEditScope(
    () => props.transactionToEdit?.recurrence_id,
    () => handleSubmit(),
);

const applyForwardChanges = async (transactionId: string) => {
    const { error } = await supabase.rpc('update_recurrence_forward', {
        p_transaction_id: transactionId,
        p_changes: {
            amount: Math.abs(form.value.amount),
            merchant_name: form.value.description,
            category_id: form.value.category_id || '',
            notes: form.value.notes || '',
            tag_ids: form.value.tags,
        },
    });
    if (error) throw error;
};

// Parcelas/fixa no cartão: cada ocorrência cai na fatura do mês da sua data
// (o banco resolve), por isso o seletor de Fatura some.
// sourceTransactionId: lançamento de conta sendo movido — a série nasce no
// cartão e o original sai, tudo na mesma transação do banco.
const createRecurrence = async (workspaceId: string, sourceTransactionId: string | null = null) => {
    const p = createRecurrencePayload({
            workspaceId,
            type: 'expense',
            accountId: null,
            creditCardId: form.value.credit_card_id,
            categoryId: form.value.category_id,
            merchantName: form.value.description,
            notes: form.value.notes,
            amount: form.value.amount,
            tagIds: form.value.tags,
            firstDate: recurrenceFirstDate.value,
            done: form.value.done,
            value: recurrence.value,
    });
    const { data, error } = sourceTransactionId
        ? await supabase.rpc('convert_transaction_to_card_recurrence', { p_transaction_id: sourceTransactionId, p })
        : await supabase.rpc('create_recurrence', { p });
    if (error) throw error;
    const recurrenceId = data?.recurrence_id as string | undefined;
    const transactionIds = (data?.transaction_ids as string[] | undefined) ?? [];

    if (recurrenceId) {
        const { error: launchError } = await supabase
            .from('transactions')
            .update({ created_at: form.value.created_at })
            .eq('recurrence_id', recurrenceId);
        if (launchError) throw launchError;
    }

    const firstId = transactionIds[0];
    // Movido: o banco já levou o comprovante do original pra 1ª parcela.
    const carriedReceipt: string | null = sourceTransactionId ? (props.transactionToEdit?.receipt_url ?? null) : null;
    if (firstId && selectedReceiptFile.value) {
        const path = `${workspaceId}/${firstId}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
        const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
        if (uploadError) throw uploadError;
        await supabase.from('transactions').update({ receipt_url: path }).eq('id', firstId);
        if (carriedReceipt) await supabase.storage.from('receipts').remove([carriedReceipt]);
    } else if (firstId && carriedReceipt && removeExistingReceipt.value) {
        await supabase.from('transactions').update({ receipt_url: null }).eq('id', firstId);
        await supabase.storage.from('receipts').remove([carriedReceipt]);
    }

    const count = transactionIds.length;
    const created = recurrence.value.kind === 'fixed'
        ? 'Recorrência fixa mensal criada no cartão!'
        : `${count} ${count === 1 ? 'parcela criada' : 'parcelas criadas'} e vinculadas!`;
    success(sourceTransactionId ? `Movido para o cartão. ${created}` : created);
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

    if (!form.value.amount) {
         showError('Por favor, informe o valor.');
         return;
    }
    if (!form.value.description) {
        showError('Por favor, informe a descrição.');
        return;
    }
    if (!form.value.category_id) {
        showError('Por favor, selecione uma categoria.');
        return;
    }
    if (!form.value.credit_card_id) {
        showError('Selecione um cartão de crédito.');
        return;
    }
    if (isRecurringPurchase.value) {
        const recurrenceError = recurrenceIsValid(recurrence.value);
        if (recurrenceError) {
            showError(recurrenceError);
            return;
        }
    }

    if (!isRecurringPurchase.value) {
        if (!selectedInvoiceKey.value) {
            showError('Selecione a fatura.');
            return;
        }
        if (selectedInvoiceOption.value?.status && selectedInvoiceOption.value.status !== 'open' && !confirmedClosedInvoice.value) {
            pendingConfirmClosedInvoice.value = true;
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
    // Id da compra criada (só criação simples): quem abriu o modal pode precisar dele.
    let savedTransactionId: string | null = null;
    try {
        if (isRecurringPurchase.value) {
            await createRecurrence(
                currentWorkspace.value.id,
                props.convert && props.transactionToEdit ? props.transactionToEdit.id : null
            );
        } else if (isEditing.value && props.transactionToEdit) {
            const tx = props.transactionToEdit;
            const oldInvoiceId: string | null = tx.invoice_id || null;
            const oldSignedAmount = tx.invoice_id ? signedAmount(tx.type, Math.abs(tx.amount)) : 0;

            const newInvoiceId = await getInvoiceIdForSubmit();
            const newSignedAmount = signedAmount(form.value.type, form.value.amount);

            const payload: TransactionPayload = {
                amount: form.value.amount,
                merchant_name: form.value.description,
                date: form.value.date,
                category_id: form.value.category_id || null,
                workspace_id: currentWorkspace.value.id,
                type: form.value.type,
                done: form.value.done,
                account_id: null,
                credit_card_id: form.value.credit_card_id,
                invoice_id: newInvoiceId,
                notes: form.value.notes,
                due_date: form.value.due_date || null,
                fees: form.value.fees || 0,
                created_at: form.value.created_at
            };

            const { error } = await supabase.from('transactions').update(payload).eq('id', tx.id);
            if (error) throw error;

            if (oldInvoiceId && oldInvoiceId === newInvoiceId) {
                await adjustInvoiceTotal(newInvoiceId, newSignedAmount - oldSignedAmount);
            } else {
                if (oldInvoiceId) await adjustInvoiceTotal(oldInvoiceId, -oldSignedAmount);
                await adjustInvoiceTotal(newInvoiceId, newSignedAmount);
            }

            await supabase.from('transaction_tags').delete().eq('transaction_id', tx.id);
            if (form.value.tags.length > 0) {
                const tagInserts = form.value.tags.map(tagId => ({ transaction_id: tx.id, tag_id: tagId }));
                await supabase.from('transaction_tags').upsert(tagInserts, { onConflict: 'transaction_id,tag_id', ignoreDuplicates: true });
            }

            if (selectedReceiptFile.value) {
                if (props.transactionToEdit?.receipt_url) {
                    await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                }
                const path = `${currentWorkspace.value.id}/${tx.id}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
                const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
                if (uploadError) throw uploadError;
                await supabase.from('transactions').update({ receipt_url: path }).eq('id', tx.id);
            } else if (removeExistingReceipt.value && props.transactionToEdit?.receipt_url) {
                await supabase.storage.from('receipts').remove([props.transactionToEdit.receipt_url]);
                await supabase.from('transactions').update({ receipt_url: null }).eq('id', tx.id);
            }

            if (scope === 'forward') await applyForwardChanges(tx.id);

            success('Transação atualizada com sucesso!');
            maybeOfferRule(tx.category_id ?? null);
        } else {
            // Criação normal (1x, não editando) — resolve a fatura e ajusta
            // total_amount na mão (mesmo padrão das outras RPCs de cartão).
            const invoiceId = await getInvoiceIdForSubmit();

            const payload: TransactionPayload = {
                amount: form.value.amount,
                merchant_name: form.value.description,
                date: form.value.date,
                category_id: form.value.category_id || null,
                workspace_id: currentWorkspace.value.id,
                type: form.value.type,
                done: form.value.done,
                account_id: null,
                credit_card_id: form.value.credit_card_id,
                invoice_id: invoiceId,
                notes: form.value.notes,
                due_date: form.value.due_date || null,
                fees: form.value.fees || 0,
                created_at: form.value.created_at
            };

            if (ruleMatch.value?.category_id && form.value.category_id === ruleMatch.value.category_id) {
                payload.category_rule_id = ruleMatch.value.rule_id;
                payload.category_source = 'rule';
            }
            const { data, error } = await supabase.from('transactions').insert(payload).select('id').single();
            if (error) throw error;
            const transactionId = data.id;
            savedTransactionId = data.id;

            await adjustInvoiceTotal(invoiceId, signedAmount(form.value.type, form.value.amount));

            if (form.value.tags.length > 0) {
                const tagInserts = form.value.tags.map(tagId => ({ transaction_id: transactionId, tag_id: tagId }));
                // upsert: as tags da regra já podem ter entrado pelo trigger
                await supabase.from('transaction_tags').upsert(tagInserts, { onConflict: 'transaction_id,tag_id', ignoreDuplicates: true });
            }

            if (selectedReceiptFile.value) {
                const path = `${currentWorkspace.value.id}/${transactionId}/${crypto.randomUUID()}-${selectedReceiptFile.value.name}`;
                const { error: uploadError } = await supabase.storage.from('receipts').upload(path, selectedReceiptFile.value);
                if (uploadError) throw uploadError;
                await supabase.from('transactions').update({ receipt_url: path }).eq('id', transactionId);
            }

            success(form.value.type === 'expense' ? 'Despesa de cartão criada com sucesso!' : 'Estorno de cartão criado com sucesso!');
            if (ruleMatch.value?.category_id) maybeOfferRule(ruleMatch.value.category_id);
        }

        if (keepOpenActive.value) {
            pendingSaves.value++;
            startNextEntry();
            return;
        }

        emit('save', savedTransactionId);
        closeModal();

    } catch (err: unknown) {
        console.error('Error saving card transaction:', err);
        const errorMessage = err instanceof Error
            ? err.message
            : (err as { message?: string } | null)?.message || String(err);
        if (isInsufficientBalanceError(errorMessage)) {
            balanceError.value = errorMessage;
        } else {
            showError('Erro ao salvar transação: ' + errorMessage);
        }
    } finally {
        loading.value = false;
    }
};

const confirmClosedInvoiceAndSubmit = () => {
    confirmedClosedInvoice.value = true;
    pendingConfirmClosedInvoice.value = false;
    void handleSubmit();
};

onMounted(() => {
    void fetchDependencies();
    void fetchBenefitBalances();
});

watch(() => [form.value.amount, form.value.fees, form.value.type, form.value.credit_card_id], () => {
    balanceError.value = '';
});

// Trocou pra um cartão de benefício com "Parcelar" marcado: volta pra à vista.
watch(isBenefitCard, (benefit) => {
    if (benefit && recurrence.value.kind === 'installment') {
        recurrence.value = { ...recurrence.value, kind: 'none' };
    }
});

// Formulário de criação limpo. Na abertura usa o que a tela passou (tipo,
// valor, descrição, cartão); em "Salvar e criar nova" (blank) mantém tipo e
// cartão que o usuário já estava usando e zera o resto.
const resetCreateForm = (opts: { type?: typeof props.initialType; cardId?: string | null; blank?: boolean } = {}) => {
    const type = opts.type ?? props.initialType;
    const blank = opts.blank ?? false;
    const cardId = opts.cardId !== undefined ? opts.cardId : (props.presetCreditCardId || props.suggestedCreditCardId || null);
    form.value = {
        type,
        amount: blank ? 0 : (props.initialAmount ?? 0),
        description: blank ? '' : (props.initialDescription ?? ''),
        date: (!blank && props.initialDate) || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'),
        category_id: '',
        done: true,
        tags: [],
        notes: '',
        due_date: (!blank && props.initialDate) || new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-'),
        fees: 0,
        credit_card_id: cardId,
        created_at: (!blank && props.initialCreatedAt) || new Date().toISOString(),
        receipt_url: null
    };
    selectedReceiptFile.value = null;
    removeExistingReceipt.value = false;

    void loadInvoiceOptions(form.value.credit_card_id);
    applyDefaultCard();

    // Prefill vindo do "Reajustar Fatura" (Cartões): tenta achar uma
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

};

// Depois de salvar com a chave ligada: mesmo estado de uma abertura nova, sem
// fechar o modal.
const startNextEntry = () => {
    duplicateWarning.value = false;
    if (duplicateCheckTimer) clearTimeout(duplicateCheckTimer);
    resetRuleMatch();
    ruleCategoryApplied = null;
    balanceError.value = '';
    recurrence.value = defaultRecurrence();
    editScope.value = null;
    editScopeOpen.value = false;
    pendingConfirmClosedInvoice.value = false;
    confirmedClosedInvoice.value = false;
    resetCreateForm({ type: form.value.type, cardId: form.value.credit_card_id, blank: true });
    setTimeout(() => amountInput.value?.focus(), 100);
};

// Voltar do sistema e Esc fecham; clique fora não (apagava o que estava sendo digitado).
const { ignoreDialogClose } = useExplicitModalClose(toRef(props, 'isOpen'), () => closeModal());

watch(() => props.isOpen, (newVal) => {
    if (newVal) showMoreDetails.value = !!(props.transactionToEdit && (props.transactionToEdit.notes || props.transactionToEdit.receipt_url));
    // Fechou sem passar por closeModal (a tela de trás escondeu o modal):
    // entrega o `save` pendente pra ela recarregar.
    if (!newVal) flushPendingSaves();
    if (newVal) {
        duplicateWarning.value = false;
        if (duplicateCheckTimer) clearTimeout(duplicateCheckTimer);
        resetRuleMatch();
        ruleCategoryApplied = null;
        balanceError.value = '';
        void fetchBenefitBalances();
        recurrence.value = defaultRecurrence();
        editScope.value = null;
        editScopeOpen.value = false;
        pendingConfirmClosedInvoice.value = false;
        confirmedClosedInvoice.value = false;

        if (props.transactionToEdit) {
            const tx = props.transactionToEdit;

            // Carregar a transação pode trocar o tipo do form — o watch de
            // type não pode sobrescrever a categoria que acabou de ser carregada.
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
                credit_card_id: props.presetCreditCardId || tx.credit_card_id,
                created_at: tx.created_at || new Date().toISOString(),
                receipt_url: tx.receipt_url || null
            };
            selectedReceiptFile.value = null;
            removeExistingReceipt.value = false;

            // Vindo da conta não tem cartão: começa no cartão principal.
            if (props.convert) applyDefaultCard();
            else void loadInvoiceOptions(form.value.credit_card_id, tx.invoice_id);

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

watch(() => form.value.type, () => {
    if (keepCategoryOnTypeChange) {
        keepCategoryOnTypeChange = false;
        return;
    }
    // Estorno tem categoria global dedicada ("Estorno", income) — pré-seleciona
    // como default (usuário ainda pode trocar), evita ter que caçar na lista.
    const estornoCategory = form.value.type !== 'expense'
        ? categories.value.find(c => c.name === 'Estorno' && c.type === 'income')
        : null;
    form.value.category_id = estornoCategory?.id || '';

    if (form.value.type !== 'expense') {
        recurrence.value = defaultRecurrence();
    }
});

watch(selectedInvoiceKey, () => {
    pendingConfirmClosedInvoice.value = false;
    confirmedClosedInvoice.value = false;
});

// "Fatura desta compra": a que corresponde à data (efetivada) ou ao
// vencimento (pendente) — só sugere; quem troca é o usuário ("Usar essa").
const purchaseDate = computed(() => ((form.value.done ? form.value.date : form.value.due_date || form.value.date) || '').slice(0, 10));
let suggestionRequest = 0;
watch([purchaseDate, () => form.value.credit_card_id, () => invoiceOptions.value.length], async ([date, cardId]) => {
    const request = ++suggestionRequest;
    if (!cardId || !date || !invoiceOptions.value.length) {
        suggestedInvoiceKey.value = null;
        return;
    }
    const key = await invoicePeriodKey(cardId, date);
    if (request !== suggestionRequest) return;
    if (key) await ensureInvoiceOption(cardId, key);
    if (request !== suggestionRequest) return;
    suggestedInvoiceKey.value = key;
    // Movendo da conta: já escolhe a fatura da data da compra, se ainda
    // estiver aberta (fechada/paga só se o usuário escolher na mão).
    const suggested = invoiceOptions.value.find(o => o.key === key);
    if (props.convert && suggested && (!suggested.status || suggested.status === 'open')) {
        selectedInvoiceKey.value = suggested.key;
    }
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
