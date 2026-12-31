<template>
  <AdminLayout v-if="!props.embedded">
    <!-- Dentro do app nativo não existe header/sidebar nem "voltar" nativo
         nessa tela — sem isso não tinha como sair do extrato. -->
    <button
      v-if="isEmbedded"
      type="button"
      @click="goBack"
      class="mb-3 flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
    >
      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
      </svg>
      Voltar
    </button>
    <PageBreadcrumb :pageTitle="isCardStatement ? 'Extrato do Cartão' : 'Extrato'">
      <!-- Cartão: navega entre faturas; conta: seletor de mês -->
      <template v-if="isCardStatement">
        <InvoiceNav
          :label="displayedPeriodLabel"
          :prefix="isBenefitCard ? 'Mês' : 'Fatura'"
          :show-current="isViewingOtherInvoice"
          @prev="goToInvoiceOffset(-1)"
          @next="goToInvoiceOffset(1)"
          @current="goToCurrentInvoice"
        />
      </template>
      <MonthCarousel v-else v-model="selectedMonth" full-width />
      <template #actions>
        <!-- Cartão: despesa/estorno (benefício: gasto/crédito) já com o cartão escolhido -->
        <PageAddButton
          v-if="isCardStatement"
          label="Novo"
          sheet-title="Novo lançamento no cartão"
          :items="isBenefitCard
            ? [
                { label: 'Gasto', tone: 'expense', action: () => openCardTransaction('expense') },
                { label: 'Crédito', tone: 'income', action: () => openCardTransaction('income') },
              ]
            : [
                { label: 'Despesa de cartão', tone: 'expense', action: () => openCardTransaction('expense') },
                { label: 'Estorno', tone: 'income', action: () => openCardTransaction('income') },
              ]"
        />
        <PageAddButton
          v-else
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

      <!-- Header / Search -->
      <div class="mb-6 flex flex-col sm:flex-row gap-4 justify-between items-center">
        <div class="flex items-center gap-3 min-w-0 w-full sm:w-auto">
          <span class="hidden md:inline text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
            {{ loading ? 'Carregando...' : `${transactions.length} ${transactions.length === 1 ? 'transação' : 'transações'}` }}
          </span>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">
            <!-- Search -->
            <div class="relative w-full max-w-md">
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
           cartão, esta última fora do Extrato de um cartão específico), em
           vez de dropdown empilhado dentro do modal. -->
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

        <template v-if="!isCardStatement" #icon-account>
          <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm0 3h18"/></svg>
        </template>
        <template v-if="!isCardStatement" #account>
          <AccountFilterList v-model="accountCardFilter" :accounts="filterAccounts" />
        </template>
      </FiltersModal>

      <!-- Cartão: identificação curta (limite e ações ficam no resumo) -->
      <div v-if="isCardStatement && currentCard" class="mb-3 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
        <InstitutionLogo v-if="currentCard.institutions?.logo_base64" :src="currentCard.institutions.logo_base64" class="h-6 w-6 rounded-md" />
        <CardBrandIcon v-else :brand="currentCard.brand" class="h-6 w-6" />
        <span class="font-semibold text-gray-900 dark:text-white">{{ currentCard.name }}</span>
        <span v-if="formatCardDigits(currentCard.last_4_digits)" class="text-gray-500">•••• {{ formatCardDigits(currentCard.last_4_digits) }}</span>
        <span class="flex-1"></span>
        <router-link
          :to="`/credit-cards/${currentCard.id}/invoices`"
          class="flex h-9 items-center gap-2 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          <VIcon name="md-history" class="h-4 w-4 text-gray-400" aria-hidden="true" />
          <span class="hidden sm:inline">Histórico de faturas</span>
          <span class="sm:hidden">Faturas</span>
        </router-link>
      </div>

      <StatementSummary
        v-if="!loading"
        class="mb-5"
        :mode="isCardStatement ? 'card' : 'account'"
        :account="accountSummary"
        :card="cardSummary"
        @pay="openRegisterPaymentModal"
        @adjust="openAdjustInvoiceModal"
        @installments="openParcelarFaturaModal"
        @add-expense="openCardTransaction('expense')"
        @add-credit="openCardTransaction('income')"
      />

      <!-- Carregando: linhas-esqueleto -->
      <div v-if="loading" class="space-y-3" aria-busy="true" aria-label="Carregando extrato">
        <div v-for="n in 6" :key="n" class="grid grid-cols-[2.5rem_1fr_4.5rem] items-center gap-3 py-2">
          <span class="h-10 w-10 rounded-xl bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
          <span class="space-y-2">
            <span class="block h-2.5 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse" :style="{ width: `${45 + (n * 13) % 40}%` }"></span>
            <span class="block h-2 w-1/3 rounded bg-gray-100 dark:bg-white/[0.04]"></span>
          </span>
          <span class="h-2.5 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        </div>
      </div>

      <div v-else-if="groupedTransactions.length === 0 && priorInstallmentTransactions.length === 0" class="flex flex-col items-center gap-2 px-4 py-14 text-center">
        <p class="text-base font-semibold text-gray-900 dark:text-white">{{ statementEmptyTitle }}</p>
        <p class="text-sm text-gray-500 dark:text-gray-400">{{ statementEmptyText }}</p>
        <button v-if="activeFiltersCount > 0 || searchQuery" type="button" class="inline-flex items-center gap-2 mt-1 h-10 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-brand-600 hover:bg-gray-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-gray-800 justify-center" @click="clearAllFilters"><ActionIcon name="filter" size="sm" />
          Limpar filtros
        </button>
      </div>

      <div v-else class="space-y-5">
        <section v-for="group in groupedTransactions" :key="group.date" :aria-label="formatDateHeader(group.date)">
          <h3 class="flex items-baseline justify-between gap-3 border-b border-gray-200 px-1 pb-2 dark:border-white/[0.07]">
            <span class="text-sm font-semibold text-gray-700 first-letter:uppercase dark:text-gray-300">{{ formatDateHeader(group.date) }}</span>
            <span v-if="isCardStatement" class="text-sm tabular-nums text-gray-500 dark:text-gray-400">{{ isBenefitCard ? formatSigned(group.dailyTotal) : formatBRL(-group.dailyTotal) }}</span>
            <span v-else class="text-xs tabular-nums text-gray-500 dark:text-gray-400">
              <span class="hidden sm:inline">no dia {{ formatSigned(group.dailyTotal) }} · </span>saldo <strong class="text-sm font-semibold" :class="group.runningBalance < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">{{ formatBRL(group.runningBalance) }}</strong>
            </span>
          </h3>
          <TransactionRow
            v-for="tx in group.items"
            :key="tx.id"
            :icon-color="accentColor(tx)"
            :name="tx.merchant_name || tx.description || (tx.type === 'transfer' ? 'Transferência' : 'Sem descrição')"
            :meta="statementMeta(tx)"
            :tags="(tx.transaction_tags || []).map((tagRel: any) => ({ id: tagRel.tags.id, name: tagRel.tags.name, color: tagRel.tags.color }))"
            :amount-text="statementAmount(tx)"
            :amount-tone="statementTone(tx)"
            :status-text="!isCardStatement && !tx.done ? 'pendente' : null"
            :fees-text="tx.fees && Number(tx.fees) > 0 ? 'c/ taxas' : null"
            :menu-items="GetTransactionActions(tx)"
            @click="openDetails(tx)"
          >
            <template #icon>
              <VIcon v-if="tx.categories?.icon_slug" :name="tx.categories.icon_slug" class="w-5 h-5" />
              <svg v-else-if="tx.type === 'transfer'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>
              <span v-else class="text-[15px] font-semibold">{{ (tx.merchant_name || '?').charAt(0).toUpperCase() }}</span>
            </template>
          </TransactionRow>
        </section>

        <section v-if="isCardStatement && priorInstallmentTransactions.length > 0" aria-label="Parcelas de compras de meses anteriores">
          <h3 class="flex items-baseline justify-between gap-3 border-b border-gray-200 px-1 pb-2 dark:border-white/[0.07]">
            <span class="text-sm font-semibold text-gray-500 dark:text-gray-400">Parcelas de compras de meses anteriores</span>
            <span class="text-xs tabular-nums text-gray-400 dark:text-gray-500">{{ priorInstallmentTransactions.length }}</span>
          </h3>
          <TransactionRow
            v-for="tx in priorInstallmentTransactions"
            :key="tx.id"
            :icon-color="accentColor(tx)"
            :name="tx.merchant_name || tx.description || (tx.type === 'transfer' ? 'Transferência' : 'Sem descrição')"
            :meta="statementMeta(tx)"
            :tags="(tx.transaction_tags || []).map((tagRel: any) => ({ id: tagRel.tags.id, name: tagRel.tags.name, color: tagRel.tags.color }))"
            :amount-text="statementAmount(tx)"
            :amount-tone="statementTone(tx)"
            :fees-text="tx.fees && Number(tx.fees) > 0 ? 'c/ taxas' : null"
            :menu-items="GetTransactionActions(tx)"
            @click="openDetails(tx)"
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

      <!-- Detalhe da transação — mesmo modal do resto do app -->
      <TransactionDetailsModal
        :show="isDetailsModalOpen"
        :transaction="selectedTransaction"
        :show-duplicate="selectedTransaction?.type !== 'transfer'"
        @close="closeToList"
        @edit="handleEdit"
        @delete="handleDelete"
        @duplicate="openDuplicateModal"
        allow-convert
        @convert="openConvert"
        @toggle-done="fetchTransactions"
        @switch-transaction="openDetails"
      />


  </AdminLayout>
  <div v-else>
      <!-- Embedded Content (Just the list and filters, no Layout) -->


      <!-- Header / Search -->
      <div class="mb-6 flex flex-col sm:flex-row gap-4 justify-between items-center">
        <div class="flex items-center gap-3 min-w-0 w-full sm:w-auto">
          <span
            v-if="isCardStatement"
            class="flex h-10 items-center gap-1.5 rounded-[10px] border border-gray-300 px-3 text-sm font-semibold text-gray-900 dark:border-gray-700 dark:text-white"
          >
            <span class="text-xs font-medium text-gray-500 dark:text-gray-400">Fatura</span>
            {{ invoiceLabel || 'Sem fatura neste período' }}
          </span>
          <MonthCarousel v-else v-model="selectedMonth" full-width />
          <span class="hidden md:inline text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
            {{ loading ? 'Carregando...' : `${transactions.length} ${transactions.length === 1 ? 'transação' : 'transações'}` }}
          </span>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">



        </div>
      </div>


      <!-- Cartão: identificação curta (limite e ações ficam no resumo) -->
      <p v-if="isCardStatement && currentCard" class="mb-3 flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
        <InstitutionLogo v-if="currentCard.institutions?.logo_base64" :src="currentCard.institutions.logo_base64" class="h-6 w-6 rounded-md" />
        <CardBrandIcon v-else :brand="currentCard.brand" class="h-6 w-6" />
        <span class="font-semibold text-gray-900 dark:text-white">{{ currentCard.name }}</span>
        <span v-if="formatCardDigits(currentCard.last_4_digits)" class="text-gray-500">•••• {{ formatCardDigits(currentCard.last_4_digits) }}</span>
      </p>

      <StatementSummary
        v-if="!loading"
        class="mb-5"
        :mode="isCardStatement ? 'card' : 'account'"
        :account="accountSummary"
        :card="cardSummary"
        @pay="openRegisterPaymentModal"
        @adjust="openAdjustInvoiceModal"
        @installments="openParcelarFaturaModal"
        @add-expense="openCardTransaction('expense')"
        @add-credit="openCardTransaction('income')"
      />

      <!-- Carregando: linhas-esqueleto -->
      <div v-if="loading" class="space-y-3" aria-busy="true" aria-label="Carregando extrato">
        <div v-for="n in 6" :key="n" class="grid grid-cols-[2.5rem_1fr_4.5rem] items-center gap-3 py-2">
          <span class="h-10 w-10 rounded-xl bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
          <span class="space-y-2">
            <span class="block h-2.5 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse" :style="{ width: `${45 + (n * 13) % 40}%` }"></span>
            <span class="block h-2 w-1/3 rounded bg-gray-100 dark:bg-white/[0.04]"></span>
          </span>
          <span class="h-2.5 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        </div>
      </div>

      <div v-else-if="groupedTransactions.length === 0 && priorInstallmentTransactions.length === 0" class="flex flex-col items-center gap-2 px-4 py-14 text-center">
        <p class="text-base font-semibold text-gray-900 dark:text-white">{{ statementEmptyTitle }}</p>
        <p class="text-sm text-gray-500 dark:text-gray-400">{{ statementEmptyText }}</p>
        <button v-if="activeFiltersCount > 0 || searchQuery" type="button" class="inline-flex items-center gap-2 mt-1 h-10 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-brand-600 hover:bg-gray-50 dark:border-gray-600 dark:text-brand-400 dark:hover:bg-gray-800 justify-center" @click="clearAllFilters"><ActionIcon name="filter" size="sm" />
          Limpar filtros
        </button>
      </div>

      <div v-else class="space-y-5">
        <section v-for="group in groupedTransactions" :key="group.date" :aria-label="formatDateHeader(group.date)">
          <h3 class="flex items-baseline justify-between gap-3 border-b border-gray-200 px-1 pb-2 dark:border-white/[0.07]">
            <span class="text-sm font-semibold text-gray-700 first-letter:uppercase dark:text-gray-300">{{ formatDateHeader(group.date) }}</span>
            <span v-if="isCardStatement" class="text-sm tabular-nums text-gray-500 dark:text-gray-400">{{ isBenefitCard ? formatSigned(group.dailyTotal) : formatBRL(-group.dailyTotal) }}</span>
            <span v-else class="text-xs tabular-nums text-gray-500 dark:text-gray-400">
              <span class="hidden sm:inline">no dia {{ formatSigned(group.dailyTotal) }} · </span>saldo <strong class="text-sm font-semibold" :class="group.runningBalance < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">{{ formatBRL(group.runningBalance) }}</strong>
            </span>
          </h3>
          <TransactionRow
            v-for="tx in group.items"
            :key="tx.id"
            :icon-color="accentColor(tx)"
            :name="tx.merchant_name || tx.description || (tx.type === 'transfer' ? 'Transferência' : 'Sem descrição')"
            :meta="statementMeta(tx)"
            :tags="(tx.transaction_tags || []).map((tagRel: any) => ({ id: tagRel.tags.id, name: tagRel.tags.name, color: tagRel.tags.color }))"
            :amount-text="statementAmount(tx)"
            :amount-tone="statementTone(tx)"
            :status-text="!isCardStatement && !tx.done ? 'pendente' : null"
            :fees-text="tx.fees && Number(tx.fees) > 0 ? 'c/ taxas' : null"
            :menu-items="GetTransactionActions(tx)"
            @click="openDetails(tx)"
          >
            <template #icon>
              <VIcon v-if="tx.categories?.icon_slug" :name="tx.categories.icon_slug" class="w-5 h-5" />
              <svg v-else-if="tx.type === 'transfer'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>
              <span v-else class="text-[15px] font-semibold">{{ (tx.merchant_name || '?').charAt(0).toUpperCase() }}</span>
            </template>
          </TransactionRow>
        </section>

        <section v-if="isCardStatement && priorInstallmentTransactions.length > 0" aria-label="Parcelas de compras de meses anteriores">
          <h3 class="flex items-baseline justify-between gap-3 border-b border-gray-200 px-1 pb-2 dark:border-white/[0.07]">
            <span class="text-sm font-semibold text-gray-500 dark:text-gray-400">Parcelas de compras de meses anteriores</span>
            <span class="text-xs tabular-nums text-gray-400 dark:text-gray-500">{{ priorInstallmentTransactions.length }}</span>
          </h3>
          <TransactionRow
            v-for="tx in priorInstallmentTransactions"
            :key="tx.id"
            :icon-color="accentColor(tx)"
            :name="tx.merchant_name || tx.description || (tx.type === 'transfer' ? 'Transferência' : 'Sem descrição')"
            :meta="statementMeta(tx)"
            :tags="(tx.transaction_tags || []).map((tagRel: any) => ({ id: tagRel.tags.id, name: tagRel.tags.name, color: tagRel.tags.color }))"
            :amount-text="statementAmount(tx)"
            :amount-tone="statementTone(tx)"
            :fees-text="tx.fees && Number(tx.fees) > 0 ? 'c/ taxas' : null"
            :menu-items="GetTransactionActions(tx)"
            @click="openDetails(tx)"
          >
            <template #icon>
              <VIcon v-if="tx.categories?.icon_slug" :name="tx.categories.icon_slug" class="w-5 h-5" />
              <svg v-else-if="tx.type === 'transfer'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4" /></svg>
              <span v-else class="text-[15px] font-semibold">{{ (tx.merchant_name || '?').charAt(0).toUpperCase() }}</span>
            </template>
          </TransactionRow>
        </section>
      </div>
  </div>

  <!-- Mover entre conta e cartão: abre o modal do outro lado já preenchido -->
  <ConvertTransactionModal :transaction="convertingTransaction" @close="convertingTransaction = null" @save="handleConverted" />

  <!-- Modal de Edição/Criação -->
  <Teleport to="body">
    <CardTransactionModal
      v-if="isCardStatement"
      :is-open="showTransactionModal"
      :initial-type="editingTransaction?.type || cardTransactionType || 'expense'"
      :preset-credit-card-id="cardTransactionPresetId"
      :initial-amount="cardTransactionPrefilledAmount"
      :initial-description="cardTransactionPrefilledDescription"
      :transaction-to-edit="editingTransaction"
      @close="handleCloseTransactionModal"
      @save="handleTransactionSaved"
    />
    <TransactionModal
      v-else
      :is-open="showTransactionModal"
      :initial-type="editingTransaction?.type || fabTransactionType || 'expense'"
      :transaction-to-edit="editingTransaction"
      :allowed-methods="['account']"
      :suggested-account-id="presetAccountId"
      @close="handleCloseTransactionModal"
      @save="handleTransactionSaved"
    />
  </Teleport>

  <!-- Reajustar Fatura -->
  <BalanceAdjustmentModal
    :show="adjustInvoiceModal.show"
    title="Reajustar Fatura"
    :entity-name="currentCard?.name || ''"
    entity-subtitle="Fatura em exibição"
    :current-balance="cardInvoice?.total_amount || 0"
    :loading="adjustInvoiceLoading"
    balance-label="Total da fatura atual"
    :show-transfer-option="false"
    :show-initial-option="false"
    @close="closeAdjustInvoiceModal"
    @save="handleAdjustInvoiceSave"
  />

  <!-- Registrar Pagamento -->
  <RegisterInvoicePaymentModal
    :show="registerPaymentModal.show"
    :card="currentCard"
    :invoice="cardInvoice"
    @close="closeRegisterPaymentModal"
    @save="handleRegisterPaymentSaved"
    @parcelar="handleGoToParcelarFromPayment"
  />

  <!-- Parcelar Fatura -->
  <ParcelarFaturaModal
    :show="parcelarFaturaModal.show"
    :card="currentCard"
    :invoice="cardInvoice"
    @close="closeParcelarFaturaModal"
    @save="handleParcelarFaturaSaved"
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

  <!-- Despesa Cartão (converter transação de conta em despesa de cartão) -->
  <BaseModal :show="showCardExpenseModal" size="sm" title="Despesa Cartão" @close="closeCardExpenseModal" :footer-close="false">
      <div class="mb-6">
        <p class="text-sm text-gray-700 dark:text-gray-300 mb-3">Escolha o cartão que vai receber esta despesa. A transação sai da conta bancária e entra na fatura do cartão escolhido.</p>
        <select
          v-model="cardExpenseSelectedCardId"
          aria-label="Cartão de crédito"
          class="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg dark:bg-gray-800 dark:border-gray-600 dark:text-white"
        >
          <option value="" disabled>Selecione um cartão</option>
          <option v-for="card in creditCardsForPicker" :key="card.id" :value="card.id">
            {{ card.name }}{{ cardDigitsSuffix(card.last_4_digits) }}
          </option>
        </select>
        <p v-if="creditCardsForPicker.length === 0" class="text-xs text-gray-400 mt-2">Nenhum cartão cadastrado.</p>
      </div>
      <template #footer>
        <div class="flex justify-end gap-3">
          <Button variant="outline" size="sm" icon="cancel" :on-click="closeCardExpenseModal">Cancelar</Button>
          <Button variant="primary" size="sm" :disabled="cardExpenseLoading || !cardExpenseSelectedCardId" :on-click="confirmCardExpense">
            {{ cardExpenseLoading ? 'Convertendo...' : 'Converter' }}
          </Button>
        </div>
      </template>
  </BaseModal>
</template>

<script setup lang="ts">
import { LIMIT_BLOCKING_STATUSES, limitUsed } from '@/utils/cardLimit';
import { useQuickCreate } from '@/composables/useQuickCreate';
import { cardDigitsSuffix, formatCardDigits } from '@/utils/cardDigits';
import InstitutionLogo from '@/components/financial/InstitutionLogo.vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { ref, computed, watch, onMounted } from 'vue';

defineOptions({
  name: 'FinancialStatement'
});
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router';
import { closingDate, dayMonth } from '@/utils/invoicePicker';
import { currentInvoicePeriod, invoicePeriodLabel, type InvoicePeriod } from '@/utils/cardInvoicePeriod';
import InvoiceNav from '@/components/financial/InvoiceNav.vue';
import { supabase } from "@/lib/supabase";
import { useWorkspaceStore } from "@/stores/workspace";
import { storeToRefs } from "pinia";
import { useToast } from "@/composables/useToast";
import { useTransactionRowActions, usePendingAiActions, useTagQueryFilter, useRouteDrivenModals } from "@/composables/useTransactionListPage";
import { useEmbedded } from "@/composables/useEmbedded";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import PageAddButton from '@/components/common/PageAddButton.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import TransactionDetailsModal from '@/components/financial/TransactionDetailsModal.vue';
import { dayRange, effectiveDayKey, monthRange } from '@/utils/dateRange';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import Button from '@/components/ui/Button.vue';
import { AI_TRIGGER_CLASS } from '@/components/ui/aiStyles';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import ConvertTransactionModal from '@/components/financial/ConvertTransactionModal.vue';
import BalanceAdjustmentModal, { type BalanceAdjustmentPayload } from '@/components/financial/BalanceAdjustmentModal.vue';
import RegisterInvoicePaymentModal from '@/components/financial/RegisterInvoicePaymentModal.vue';
import ParcelarFaturaModal from '@/components/financial/ParcelarFaturaModal.vue';
import CardBrandIcon from '@/components/financial/CardBrandIcon.vue';
import Calculator from '@/components/common/Calculator.vue';
import AccountFilterList, { type AccountCardFilterValue } from '@/components/financial/AccountFilterList.vue';
import FiltersModal, { type FilterSection } from '@/components/common/FiltersModal.vue';
import TransactionRow from '@/components/financial/TransactionRow.vue';
import TagFilterList from '@/components/common/TagFilterList.vue';
import CategoryFilterList from '@/components/common/CategoryFilterList.vue';
import PageCard from '@/components/ui/PageCard.vue';
import StatementSummary, { type AccountSummaryData, type CardSummaryData } from '@/components/financial/StatementSummary.vue';
import {
  TRANSFER_LEGS_SELECT,
  accentColor,
  formatBRL,
  formatSigned,
  signedValue,
  transferInfo,
  type AmountTone,
} from '@/utils/transactionDisplay';
import BaseModal from '@/components/ui/BaseModal.vue';
import { useScrollLock } from '@/composables/useScrollLock';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import DeleteRecurrenceModal from '@/components/financial/DeleteRecurrenceModal.vue';

const props = defineProps<{
    embedded?: boolean;
    accountId?: string;
    creditCardId?: string;
}>();

const route = useRoute();
const router = useRouter();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const toast = useToast();

// Extrato de cartão só é acessível de dentro da tela de Cartões (botão "Ver
// extrato" em CreditCards.vue → rota /credit-cards/:id/statement) — não tem
// atalho no menu principal, diferente do Extrato de conta.
const isCardStatement = computed(() => (
  route.name === 'CreditCardStatement' ||
  route.name === 'CreditCardStatementDetail' ||
  route.name === 'CreditCardStatementEdit'
));

// Info do cartão exibida no topo do extrato — sem isso não dava pra saber
// qual cartão era só olhando a fatura (mês/ano).
const currentCard = ref<{
  id: string;
  name: string;
  brand: string | null;
  last_4_digits: string[] | null;
  color: string | null;
  limit_amount: number;
  closing_day: number;
  due_day: number;
  is_closing_date_dynamic: boolean | null;
  closing_days_buffer: number | null;
  card_type: 'standard' | 'benefit' | null;
  institutions: { name: string; logo_base64: string | null } | null;
} | null>(null);

// Cartão de benefício: sem pagar/reajustar/parcelar; resumo mostra saldo.
const isBenefitCard = computed(() => currentCard.value?.card_type === 'benefit');
const benefitBalance = ref<number | null>(null);

const fetchBenefitBalance = async () => {
  benefitBalance.value = null;
  if (!isBenefitCard.value || !currentWorkspace.value) return;
  const { data, error } = await supabase.rpc('get_benefit_card_balances', { p_workspace_id: currentWorkspace.value.id });
  if (error) {
    console.error('Erro ao buscar saldo do cartão de benefício:', error);
    return;
  }
  const row = ((data || []) as { credit_card_id: string; balance: number }[]).find((r) => r.credit_card_id === currentCard.value?.id);
  benefitBalance.value = row ? Number(row.balance) || 0 : 0;
};

const fetchCurrentCard = async () => {
  if (!isCardStatement.value || !effectiveCreditCardId.value) {
    currentCard.value = null;
    return;
  }
  const { data } = await supabase
    .from('credit_cards')
    .select('id, name, brand, last_4_digits, color, limit_amount, closing_day, due_day, is_closing_date_dynamic, closing_days_buffer, card_type, institutions (name, logo_base64), payment_account:accounts!credit_cards_default_payment_account_id_fkey (institutions (name, logo_base64))')
    .eq('id', effectiveCreditCardId.value)
    .maybeSingle();
  // Mesma regra da lista de Cartões: o logo é o da instituição da conta que
  // paga a fatura. credit_cards.institution_id é uma cópia feita ao salvar e
  // fica velha quando a conta de pagamento muda.
  const paymentInstitution = (data as any)?.payment_account?.institutions;
  currentCard.value = data ? ({ ...(data as any), institutions: paymentInstitution || (data as any).institutions } as any) : null;
  await fetchBenefitBalance();
};

// Fatura ativa no extrato do cartão (resolvida por ?invoice= ou ?month=&year=).
const cardInvoice = ref<{
  id: string;
  month: number;
  year: number;
  total_amount: number;
  status: string;
  due_date: string | null;
  closing_date: string | null;
} | null>(null);

const invoiceMonthNames = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];
const invoiceLabel = computed(() => {
  if (!cardInvoice.value) return null;
  return `${invoiceMonthNames[cardInvoice.value.month - 1]} ${cardInvoice.value.year}`;
});

// Pagamento de fatura é modelado como 2 transações ligadas (transfers):
// perna da conta (expense, account_id) + perna do cartão (income,
// credit_card_id+invoice_id, RegisterInvoicePaymentModal.vue/
// create_invoice_installment_plan). A perna do cartão já é type='income' —
// cor/soma seguem o tx.type normal, só o rótulo precisa distinguir de uma
// "Receita" genérica.
const isCardPaymentCredit = (tx: any) => tx.type === 'income' && !!tx.credit_card_id && typeof tx.merchant_name === 'string';
const displayLabel = (tx: any) => {
  if (isCardPaymentCredit(tx)) {
    if (tx.merchant_name.includes('Adiantamento')) return 'Adiantamento';
    if (tx.merchant_name.includes('Entrada')) return 'Entrada';
    if (tx.merchant_name.includes('Pagamento')) return 'Pagamento';
  }
  if (tx.type === 'income') return 'Receita';
  if (tx.type === 'expense') return 'Despesa';
  return 'Transferência';
};
const effectiveAccountId = computed(() => (isCardStatement.value ? undefined : props.accountId || route.params.id as string));
// Conta do extrato (rota, ?account= ou filtro de conta): nova receita/despesa/transferência já vem com ela selecionada.
const presetAccountId = computed(() => {
  if (isCardStatement.value) return undefined;
  if (effectiveAccountId.value) return effectiveAccountId.value;
  const filter = accountCardFilter.value;
  return filter.scope === 'account' && filter.id ? filter.id : undefined;
});
const effectiveCreditCardId = computed(() => props.creditCardId || (isCardStatement.value ? route.params.id as string : undefined));

// Id da transação pro modal de detalhe/edição via URL — nome de param
// diferente (txId) do :id usado acima pro cartão, pra não colidir.
const transactionIdParam = computed(() => route.params.txId as string | undefined);
const statementBasePath = computed(() => (
  isCardStatement.value ? `/credit-cards/${route.params.id}/statement` : '/transactions/statement'
));

// Dentro do WebView do app (embed=1) não existe AppHeader/sidebar (ver
// AdminLayout.vue) nem botão nativo de "voltar" — sem isso o extrato virava
// beco sem saída depois de entrar por um cartão/conta. router.back() cobre o
// fluxo normal (chegou aqui via clique dentro da própria SPA); o fallback só
// entra se a página foi aberta direto (deep link, refresh no meio do extrato).
const { isEmbedded } = useEmbedded();
const goBack = () => {
  if (window.history.state?.back) {
    router.back();
    return;
  }
  void router.push(isCardStatement.value ? '/credit-cards' : '/accounts');
};

// Troca a fatura exibida (mês anterior/seguinte) — navega por ?month=&year=
// (sem ?invoice=, que teria prioridade em resolveCardInvoice) pra deixar o
// resolvedor de fatura achar a fatura daquele mês (ou "Sem fatura" se não
// existir uma).
// Fatura atual do cartão (a que recebe compra feita hoje, pela regra de
// fechamento) — é a que abre por padrão e o alvo do botão "Atual".
const currentPeriod = ref<InvoicePeriod | null>(null);
let currentPeriodCardId: string | null = null;
const loadCurrentPeriod = async () => {
  const cardId = effectiveCreditCardId.value;
  if (!cardId || currentPeriodCardId === cardId) return;
  currentPeriodCardId = cardId;
  currentPeriod.value = await currentInvoicePeriod(cardId);
};

// Fatura mostrada: a resolvida, senão a pedida na URL, senão a atual.
const displayedPeriod = computed<InvoicePeriod | null>(() => {
  if (cardInvoice.value) return { month: cardInvoice.value.month, year: cardInvoice.value.year };
  const month = Number(route.query.month);
  const year = Number(route.query.year);
  if (month && year) return { month, year };
  return currentPeriod.value;
});
const displayedPeriodLabel = computed(() => invoicePeriodLabel(displayedPeriod.value));

const goToInvoiceOffset = (offset: number) => {
  const base = displayedPeriod.value ?? { month: selectedMonth.value.getMonth() + 1, year: selectedMonth.value.getFullYear() };
  const d = new Date(base.year, base.month - 1 + offset, 1);
  const query: Record<string, any> = { ...route.query };
  delete query.invoice;
  query.month = String(d.getMonth() + 1);
  query.year = String(d.getFullYear());
  void router.push({ path: statementBasePath.value, query });
};

// true quando ?month=/?year=/?invoice= aponta pra uma fatura diferente da
// atual (navegou via goToInvoiceOffset ou chegou por link antigo) — mostra
// o atalho "Voltar pra fatura atual".
// Compara com o mês/ano real de hoje (não só "tem query param") — um link
// com ?invoice= apontando pra fatura que já é a atual não deve mostrar o
// atalho "Voltar pra fatura atual".
const isViewingOtherInvoice = computed(() => {
  const shown = displayedPeriod.value;
  const current = currentPeriod.value;
  if (!shown || !current) return false;
  return shown.month !== current.month || shown.year !== current.year;
});

const goToCurrentInvoice = () => {
  const query: Record<string, any> = { ...route.query };
  delete query.invoice;
  delete query.month;
  delete query.year;
  void router.push({ path: statementBasePath.value, query });
};

const invoiceStatusMeta: Record<string, { text: string; class: string; icon: string }> = {
  open: { text: 'Aberta', class: 'bg-blue-500/20 text-blue-700 dark:text-blue-300', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
  closed: { text: 'Fechada', class: 'bg-red-500/20 text-red-700 dark:text-red-300', icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 16.5c-.77.833.192 2.5 1.732 2.5z' },
  paid: { text: 'Paga', class: 'bg-green-500/20 text-green-700 dark:text-green-300', icon: 'M5 13l4 4L19 7' },
};
const invoiceStatusText = computed(() => invoiceStatusMeta[cardInvoice.value?.status ?? '']?.text ?? 'Aberta');

// Limite livre = limite menos TUDO que ainda não foi pago no cartão (faturas
// anteriores em aberto, a atual e as futuras), não só a fatura que está na tela.
// null = ainda carregando/falhou: cai no total da fatura exibida até chegar.
const cardLimitUsed = ref<number | null>(null);
const availableCardLimit = computed(() => (
  (currentCard.value?.limit_amount || 0) - (cardLimitUsed.value ?? (cardInvoice.value?.total_amount || 0))
));

const fetchCardLimitUsed = async () => {
  const cardId = effectiveCreditCardId.value;
  if (!isCardStatement.value || !currentWorkspace.value || !cardId) {
    cardLimitUsed.value = null;
    return;
  }
  const { data, error } = await supabase
    .from('invoices')
    .select('status, total_amount')
    .eq('credit_card_id', cardId)
    .eq('workspace_id', currentWorkspace.value.id)
    .in('status', [...LIMIT_BLOCKING_STATUSES]);
  if (error) {
    console.error('Erro ao calcular o limite usado do cartão:', error);
    cardLimitUsed.value = null;
    return;
  }
  cardLimitUsed.value = limitUsed(data ?? []);
};

// State
const loading = ref(false);
const transactions = ref<any[]>([]);

// Vindo do calendário (?date=YYYY-MM-DD) — filtra o extrato pra só aquele
// dia em vez do mês inteiro. `dayFilter` fica fixo no valor da URL de
// entrada (não observa mudança de rota depois, igual initialAccountQuery).
// selectedMonth já nasce no mês certo pra não precisar de outro fetch.
const dayFilter = (route.query.date as string | undefined) || null;
const selectedMonth = ref(dayFilter ? new Date(dayFilter + 'T00:00:00') : new Date());

const isDetailsModalOpen = ref(false);
const selectedTransaction = ref<any>(null);
useScrollLock(isDetailsModalOpen);

// Edição / criação
const showTransactionModal = ref(false);
const editingTransaction = ref<any>(null);
const fabTransactionType = ref<'income' | 'expense' | 'transfer' | null>(null);

// Prefill do CardTransactionModal quando "Reajustar Fatura" cai na opção
// manual (usuário mesmo lança o ajuste, já com cartão/valor/descrição
// preenchidos) — mesmo padrão de CreditCards.vue.
const cardTransactionType = ref<'expense' | 'income' | undefined>(undefined);
const cardTransactionPresetId = ref<string | undefined>(undefined);
const cardTransactionPrefilledAmount = ref<number | undefined>(undefined);
const cardTransactionPrefilledDescription = ref<string | undefined>(undefined);

// Reajustar Fatura / Registrar Pagamento / Parcelar Fatura — mesmas 3 ações
// do menu de Cartões, aplicadas na fatura em exibição aqui.
const adjustInvoiceModal = ref({ show: false });
const adjustInvoiceLoading = ref(false);
const registerPaymentModal = ref({ show: false });
const parcelarFaturaModal = ref({ show: false });

// Exclusão
const {
  deleteModal, recurrenceDelete, handleDelete, closeDeleteModal, confirmDeleteTransaction,
  duplicateModal, openDuplicateModal, closeDuplicateModal, confirmDuplicateTransaction,
  showValueCalculator, valueCalculatorTransaction, handleChangeValue, closeValueCalculator, confirmValueChange,
} = useTransactionRowActions({ closeToList: () => closeToList(), refresh: () => fetchTransactions() });

// Alterar valor (calculadora rápida)

// Despesa Cartão (converter transação de conta em despesa de cartão)
const showCardExpenseModal = ref(false);
const cardExpenseTransaction = ref<any>(null);
const cardExpenseSelectedCardId = ref('');
const cardExpenseLoading = ref(false);
const creditCardsForPicker = ref<any[]>([]);

const searchQuery = ref('');

// Tag Filter State
const selectedTags = ref<string[]>([]);
const filterInitialSection = ref<string | null>(null);
// Deep link vindo de Contas/Cartões (?account=<id> ou ?card=<id>) — ex:
// CreditCards.vue já navega com ?card= pra cá.
const initialAccountQuery = route.query.account as string | undefined;
const accountCardFilter = ref<AccountCardFilterValue>(
  initialAccountQuery
    ? { scope: 'account', id: initialAccountQuery }
    : { scope: 'all', id: null }
);

// Category Filter State
const selectedCategories = ref<string[]>([]);

// IA — categorizar/tag pendentes em lote
const { categorizingPending, suggestingTagsPending, handleCategorizePending, handleSuggestTagsPending } = usePendingAiActions(() => fetchTransactions());

// Computed Logic
const tags = computed(() => {
    const uniqueTags = new Map();
    transactions.value.forEach(tx => {
        if (tx.transaction_tags) {
            tx.transaction_tags.forEach((tt: any) => {
                if (tt.tags && !uniqueTags.has(tt.tags.id)) {
                    uniqueTags.set(tt.tags.id, tt.tags);
                }
            });
        }
    });
    return Array.from(uniqueTags.values()).sort((a: any, b: any) => a.name.localeCompare(b.name));
});

// Categorias usadas nas transações carregadas + os pais delas (vindos de
// `filterCategories`): sem o pai, a filha aparecia solta no filtro e não dava
// pra filtrar o grupo inteiro.
const categoriesInView = computed(() => {
    const byId = new Map(filterCategories.value.map(c => [c.id, c]));
    const uniqueCategories = new Map();
    transactions.value.forEach(tx => {
        let category = tx.categories;
        while (category && !uniqueCategories.has(category.id)) {
            uniqueCategories.set(category.id, category);
            category = category.parent_id ? byId.get(category.parent_id) : null;
        }
    });
    return Array.from(uniqueCategories.values()).sort((a: any, b: any) => a.name.localeCompare(b.name));
});

// Selecionar um pai filtra ele e todas as filhas.
const selectedCategoryScope = computed(() => {
    const scope = new Set(selectedCategories.value);
    let added = true;
    while (added) {
        added = false;
        categoriesInView.value.forEach(c => {
            if (c.parent_id && scope.has(c.parent_id) && !scope.has(c.id)) {
                scope.add(c.id);
                added = true;
            }
        });
    }
    return scope;
});

// Filtering Logic
const filteredTransactions = computed(() => {
  let filtered = transactions.value;

  // Search filter
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase();
    filtered = filtered.filter(tx =>
      (tx.merchant_name && tx.merchant_name.toLowerCase().includes(q)) ||
      (tx.description && tx.description.toLowerCase().includes(q)) ||
      (tx.categories?.name && tx.categories.name.toLowerCase().includes(q)) ||
      (tx.accounts?.name && tx.accounts.name.toLowerCase().includes(q)) ||
      (tx.credit_cards?.name && tx.credit_cards.name.toLowerCase().includes(q))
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
      filtered = filtered.filter(tx => tx.categories && selectedCategoryScope.value.has(tx.categories.id));
  }

  return filtered;
});

const previousBalance = ref(0);

const fetchPreviousBalance = async () => {
    // Extrato de cartão lista a fatura isolada — não há saldo acumulado de
    // meses anteriores pra carregar.
    if (isCardStatement.value) {
      previousBalance.value = 0;
      return;
    }
    if (!currentWorkspace.value?.id) return;
    
    // Get the first day of the selected month
    const year = selectedMonth.value.getFullYear();
    const month = selectedMonth.value.getMonth();    
    // effectiveAccountId/effectiveCreditCardId (rota/prop) têm prioridade —
    // nesse contexto já é uma conta ou cartão específico e o dropdown de
    // filtro nem aparece. Fora daí, usa o filtro de conta da página (cartão
    // fica de fora do Extrato normal por enquanto — sempre "accounts_only").
    const rpcParams: Record<string, unknown> = {
        p_workspace_id: currentWorkspace.value.id,
        // Início do mês em UTC (efetivação é dia puro em 00:00 UTC).
        p_date: monthRange(year, month).start
    };
    if (effectiveCreditCardId.value) {
        rpcParams.p_credit_card_id = effectiveCreditCardId.value;
    } else if (effectiveAccountId.value) {
        rpcParams.p_account_id = effectiveAccountId.value;
    } else if (accountCardFilter.value.scope === 'account') {
        rpcParams.p_account_id = accountCardFilter.value.id;
    } else {
        rpcParams.p_scope = 'accounts_only';
    }

    const { data, error } = await supabase.rpc('get_balance_before_date', rpcParams);
    
    if (error) {
        console.error('Error fetching previous balance:', error);
        return;
    }
    
    previousBalance.value = Number(data) || 0;
};

// Efeito de uma transação no saldo — mesma regra de
// public.transaction_balance_effect (migration 20260924150000): despesa
// −(valor + taxa), receita valor − taxa, transferência sinal gravado − taxa.
// Transação de conta pendente (done=false) aparece na lista mas não entra no
// saldo; cartão mantém a soma de antes (saldo de cartão vem da fatura).
const balanceEffect = (tx: { type: string; amount: number | string; fees?: number | string | null; done?: boolean | null; account_id?: string | null }): number => {
    if (tx.account_id && !tx.done) return 0;
    const amount = Number(tx.amount) || 0;
    const fees = Math.abs(Number(tx.fees) || 0);
    if (tx.type === 'expense') return -(Math.abs(amount) + fees);
    if (tx.type === 'transfer') return tx.account_id ? amount - fees : amount;
    return Math.abs(amount) - fees;
};

// Fatura de cartão: parcela contínua de compra de mês anterior (installment_number > 1)
// vai pra seção separada no fim da página, pra não atrapalhar a visualização
// do que é novo nesse ciclo — pedido do usuário. Extrato de conta não muda.
const priorInstallmentTransactions = computed(() => {
  if (!isCardStatement.value) return [];
  return [...filteredTransactions.value]
    .filter((tx: any) => Number(tx.installment_number) > 1)
    .sort((a: any, b: any) => (a.merchant_name || '').localeCompare(b.merchant_name || ''));
});

const mainTransactions = computed(() => {
  if (!isCardStatement.value) return filteredTransactions.value;
  return filteredTransactions.value.filter((tx: any) => !(Number(tx.installment_number) > 1));
});

// Grouping Logic
const groupedTransactions = computed(() => {
  const groups: Record<string, any[]> = {};

  mainTransactions.value.forEach(tx => {
      // Efetivação é dia puro (00:00 UTC) — o dia é o próprio prefixo
      // YYYY-MM-DD. Converter para o fuso local jogava para o dia anterior.
      const dateKey = effectiveDayKey(tx.date);
      
      if (!groups[dateKey]) {
        groups[dateKey] = [];
      }
      groups[dateKey].push(tx);
  });

  const sortedDates = Object.keys(groups).sort((a, b) => a.localeCompare(b));
  
  // Initialize running total with previous balance
  let runningTotal = previousBalance.value;

  return sortedDates.map(date => {
      // Dentro do dia, mais recente primeiro pela hora de lançamento.
      const items = [...groups[date]].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      const dailyTotal = items.reduce((acc, tx) => acc + balanceEffect(tx), 0);

      runningTotal += dailyTotal;

      return {
          date,
          items,
          dailyTotal,
          runningBalance: runningTotal
      };
  }).reverse(); // saldo acumula em ordem cronológica, mas exibe mais recente primeiro
});

const totalBalance = computed(() => {
    // Extrato de cartão: espelha invoices.total_amount (mesmo número do cartão).
    if (isCardStatement.value) {
      return Number(cardInvoice.value?.total_amount) || 0;
    }

    // If no transactions, just return previous balance
    if (filteredTransactions.value.length === 0) return previousBalance.value;
    
    // Otherwise, sum filtered transactions + previous balance
    const currentPeriodTotal = filteredTransactions.value.reduce((acc, tx) => acc + balanceEffect(tx), 0);
    
    return previousBalance.value + currentPeriodTotal;
});




// Helpers
const formatDateHeader = (dateStr: string) => {
  if (!dateStr) return '';
  
  let cleanDate = dateStr;
  
  // Ensure we are working with YYYY-MM-DD
  if (dateStr.includes('T')) {
      cleanDate = dateStr.split('T')[0];
  }

  // Construct date as Noon Local time to ensure no day shift
  const date = new Date(cleanDate + 'T12:00:00');
  
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  if (date.toDateString() === tomorrow.toDateString()) return 'Amanhã';

  return date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
};

// ─── Linhas e resumo ─────────────────────────────────────────────────────────
// Cartão: despesa soma na fatura (sem sinal); estorno/pagamento abate (−).
const statementAmount = (tx: any) => {
  // Benefício funciona como saldo (crédito +, gasto −), não como fatura.
  if (isCardStatement.value && !isBenefitCard.value) {
    const value = Math.abs(Number(tx.amount) || 0);
    return tx.type === 'income' ? formatSigned(-value) : formatBRL(value);
  }
  return formatSigned(signedValue(tx));
};

const statementTone = (tx: any): AmountTone => {
  if (!isCardStatement.value && !tx.done) return 'muted';
  if (tx.type === 'transfer') return 'transfer';
  return tx.type === 'income' ? 'in' : 'out';
};

// Extrato de várias contas mostra a conta; de uma conta só, não repete.
const showsAccountName = computed(() => !isCardStatement.value && !effectiveAccountId.value && accountCardFilter.value.scope !== 'account');

const statementMeta = (tx: any) => {
  const parts: string[] = [];
  const transfer = transferInfo(tx);
  if (transfer) {
    parts.push(transfer.role === 'origin' ? `Para ${transfer.to}` : `De ${transfer.from}`);
  } else if (isCardPaymentCredit(tx)) {
    parts.push(displayLabel(tx));
  } else {
    parts.push(tx.categories?.name || 'Sem categoria');
  }
  if (showsAccountName.value && tx.accounts?.name) parts.push(tx.accounts.name);
  if (tx.recurrence_id || tx.installment_number) {
    parts.push(tx.installment_total ? `↻ ${tx.installment_number}/${tx.installment_total}` : '↻ fixa');
  }
  return parts.join(' · ');
};

const statementEmptyTitle = computed(() => {
  if (activeFiltersCount.value > 0 || searchQuery.value) return 'Nada com esses filtros neste período';
  if (isCardStatement.value) return cardInvoice.value ? 'Nenhuma compra nesta fatura' : 'Não há fatura neste período';
  return 'Nenhuma movimentação neste período';
});
const statementEmptyText = computed(() => (
  activeFiltersCount.value > 0 || searchQuery.value
    ? 'Tente outro filtro ou limpe a busca.'
    : 'Use o botão + para lançar algo.'
));

const accountSummary = computed<AccountSummaryData | null>(() => {
  if (isCardStatement.value) return null;
  let inflow = 0;
  let outflow = 0;
  let projectedDelta = 0;
  for (const tx of filteredTransactions.value) {
    const effect = balanceEffect(tx);
    if (effect > 0) inflow += effect;
    else outflow += -effect;
    projectedDelta += signedValue(tx);
  }
  const selected = selectedMonth.value;
  const now = new Date();
  const isCurrentMonth = selected.getFullYear() === now.getFullYear() && selected.getMonth() === now.getMonth();
  const previousEnd = new Date(selected.getFullYear(), selected.getMonth(), 0);
  const monthName = selected.toLocaleString('pt-BR', { month: 'long' });
  return {
    balanceLabel: isCurrentMonth ? 'Saldo hoje' : `Saldo no fim de ${monthName}`,
    balance: totalBalance.value,
    projected: previousBalance.value + projectedDelta,
    previous: previousBalance.value,
    previousLabel: `${String(previousEnd.getDate()).padStart(2, '0')}/${String(previousEnd.getMonth() + 1).padStart(2, '0')}`,
    inflow,
    outflow,
    series: [...groupedTransactions.value].reverse().map((g) => g.runningBalance),
  };
});

// Fechamento da fatura exibida, pela mesma regra de
// compute_invoice_period_for_card: fixo = dia closing_day do mês da fatura;
// dinâmico = vencimento − closing_days_buffer. Sem fatura criada ainda, o
// vencimento sai do due_day do cartão no mês pedido na URL.
const cardClosingLabel = computed(() => {
  const card = currentCard.value;
  if (!card) return null;
  const inv = cardInvoice.value;
  const year = displayedPeriod.value?.year;
  const month = displayedPeriod.value?.month;
  if (!year || !month) return card.is_closing_date_dynamic ? null : card.closing_day ? `dia ${card.closing_day}` : null;
  // Vencimento "cru" (due_day), sem o ajuste pra dia útil — é o que o banco
  // usa pra calcular o fechamento dinâmico.
  let due = inv?.due_date ?? null;
  if (card.due_day) {
    const last = new Date(year, month, 0).getDate();
    due = `${year}-${String(month).padStart(2, '0')}-${String(Math.min(card.due_day, last)).padStart(2, '0')}`;
  }
  return dayMonth(closingDate(card, year, month, due, inv?.closing_date));
});

// Benefício: creditado (receitas) e gasto (despesas) do mês exibido — as
// mesmas contas da seção Benefícios da lista de cartões.
const benefitFlow = computed(() => {
  if (!isBenefitCard.value) return { credited: 0, spent: 0 };
  return (transactions.value as { type: string; amount: number | string }[]).reduce(
    (acc, t) => {
      if (t.type === 'income') acc.credited += Number(t.amount) || 0;
      else if (t.type === 'expense') acc.spent += Number(t.amount) || 0;
      return acc;
    },
    { credited: 0, spent: 0 },
  );
});

// Novo lançamento no cartão do extrato (despesa/estorno; benefício: gasto/crédito).
const openCardTransaction = (type: 'expense' | 'income') => {
  editingTransaction.value = null;
  cardTransactionType.value = type;
  cardTransactionPresetId.value = effectiveCreditCardId.value ?? undefined;
  showTransactionModal.value = true;
};

const cardSummary = computed<CardSummaryData | null>(() => {
  if (!isCardStatement.value) return null;
  return {
    invoiceLabel: invoiceLabel.value,
    hasInvoice: !!cardInvoice.value,
    status: cardInvoice.value?.status ?? 'open',
    statusText: invoiceStatusText.value,
    total: totalBalance.value,
    closingLabel: cardClosingLabel.value,
    dueDate: cardInvoice.value?.due_date ?? null,
    limit: Number(currentCard.value?.limit_amount) || 0,
    available: availableCardLimit.value,
    benefitBalance: isBenefitCard.value ? benefitBalance.value ?? 0 : null,
    benefitCredited: benefitFlow.value.credited,
    benefitSpent: benefitFlow.value.spent,
  };
});

const openDetails = (tx: any) => {
    // Embutido (ex: dentro de outra tela) não tem rota própria — mantém o
    // comportamento antigo, sem navegar.
    if (props.embedded) {
        selectedTransaction.value = tx;
        isDetailsModalOpen.value = true;
        return;
    }
    void router.push({ path: `${statementBasePath.value}/${tx.id}`, query: route.query });
};

// Fecha o modal de detalhe voltando a URL pra lista (sem :txId) — só navega
// se a rota atual realmente tem o :txId (evita push redundante quando a
// origem foi o FAB "Nova Transação", que nunca muda a rota).
const closeToList = () => {
    if (props.embedded) {
        isDetailsModalOpen.value = false;
        return;
    }
    if (transactionIdParam.value) void router.push({ path: statementBasePath.value, query: route.query });
};


const clearAllFilters = () => {
    selectedTags.value = [];
    selectedCategories.value = [];
    accountCardFilter.value = { scope: 'all', id: null };
    searchQuery.value = '';
};

const isFiltersModalOpen = ref(false);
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
  const sections: FilterSection[] = [
    { id: 'category', label: 'Categorias', summary: nCat === 0 ? 'Todas' : `${nCat} ${nCat === 1 ? 'selecionada' : 'selecionadas'}` },
    { id: 'tags', label: 'Tags', summary: nTag === 0 ? 'Todas' : `${nTag} ${nTag === 1 ? 'selecionada' : 'selecionadas'}` },
  ];
  if (!isCardStatement.value) {
    const accountName = accountCardFilter.value.scope === 'account'
      ? filterAccounts.value.find((a) => a.id === accountCardFilter.value.id)?.name
      : null;
    sections.push({ id: 'account', label: 'Conta ou cartão', summary: accountName || 'Todos' });
  }
  return sections;
});


const handleEdit = (tx: any) => {
  if (props.embedded) {
    isDetailsModalOpen.value = false;
    editingTransaction.value = tx;
    showTransactionModal.value = true;
    return;
  }
  void router.push({ path: `${statementBasePath.value}/${tx.id}/edit`, query: route.query });
};


const openNewTransaction = (type: 'income' | 'expense' | 'transfer') => {
  editingTransaction.value = null;
  fabTransactionType.value = type;
  showTransactionModal.value = true;
};

const resetCardTransactionPrefill = () => {
  cardTransactionType.value = undefined;
  cardTransactionPresetId.value = undefined;
  cardTransactionPrefilledAmount.value = undefined;
  cardTransactionPrefilledDescription.value = undefined;
};

const handleCloseTransactionModal = () => {
  forgetRouteModal();
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  resetCardTransactionPrefill();
  closeToList();
};

// Mover entre conta e cartão (mesma linha, revisada no modal do outro lado).
const convertingTransaction = ref<any>(null);
const openConvert = (tx: any) => {
  closeToList();
  convertingTransaction.value = tx;
};
const handleConverted = () => {
  convertingTransaction.value = null;
  void fetchTransactions();
};

const handleTransactionSaved = () => {
  forgetRouteModal();
  showTransactionModal.value = false;
  editingTransaction.value = null;
  fabTransactionType.value = null;
  resetCardTransactionPrefill();
  closeToList();
  void fetchTransactions();
  void fetchCardLimitUsed();
};

// Reajustar Fatura
const openAdjustInvoiceModal = () => {
  if (!currentCard.value || !cardInvoice.value) {
    toast.error('Não há fatura pra reajustar nessa visualização.');
    return;
  }
  adjustInvoiceModal.value = { show: true };
};

const closeAdjustInvoiceModal = () => {
  adjustInvoiceModal.value = { show: false };
};

const handleAdjustInvoiceSave = async ({ option, newBalance, diff }: BalanceAdjustmentPayload) => {
  const card = currentCard.value;
  const invoice = cardInvoice.value;
  if (!card || !invoice) {
    closeAdjustInvoiceModal();
    return;
  }

  if (option === 'manual') {
    cardTransactionPresetId.value = card.id;
    cardTransactionPrefilledAmount.value = Math.abs(diff);
    cardTransactionPrefilledDescription.value = 'Ajuste de Fatura';
    cardTransactionType.value = diff >= 0 ? 'expense' : 'income';
    showTransactionModal.value = true;
    closeAdjustInvoiceModal();
    return;
  }

  if (Math.abs(diff) < 0.005) {
    closeAdjustInvoiceModal();
    return;
  }

  adjustInvoiceLoading.value = true;
  try {
    if (option === 'auto') {
      const adjustType = diff >= 0 ? 'expense' : 'income';
      const { data: adjustCategory } = await supabase
        .from('categories')
        .select('id')
        .is('workspace_id', null)
        .eq('type', adjustType)
        .eq('name', 'Ajuste de Saldo')
        .maybeSingle();
      const { error: insErr } = await supabase.from('transactions').insert({
        workspace_id: currentWorkspace.value!.id,
        credit_card_id: card.id,
        invoice_id: invoice.id,
        amount: Math.abs(diff),
        type: adjustType,
        category_id: adjustCategory?.id || null,
        merchant_name: 'Ajuste de Fatura',
        date: new Date().toISOString(),
        done: true,
      });
      if (insErr) throw insErr;
      const { error: updErr } = await supabase
        .from('invoices')
        .update({ total_amount: newBalance })
        .eq('id', invoice.id);
      if (updErr) throw updErr;
    }
    toast.success('Fatura reajustada com sucesso!');
    closeAdjustInvoiceModal();
    await resolveCardInvoice();
    await fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao reajustar fatura.');
  } finally {
    adjustInvoiceLoading.value = false;
  }
};

// Registrar Pagamento
const openRegisterPaymentModal = () => {
  if (!currentCard.value || !cardInvoice.value) {
    toast.error('Não há fatura pra registrar pagamento nessa visualização.');
    return;
  }
  registerPaymentModal.value = { show: true };
};

const closeRegisterPaymentModal = () => {
  registerPaymentModal.value = { show: false };
};

const handleRegisterPaymentSaved = async () => {
  closeRegisterPaymentModal();
  await resolveCardInvoice();
  await fetchTransactions();
};

const handleGoToParcelarFromPayment = () => {
  closeRegisterPaymentModal();
  openParcelarFaturaModal();
};

// Parcelar Fatura
const openParcelarFaturaModal = () => {
  if (!currentCard.value || !cardInvoice.value) {
    toast.error('Não há fatura pra parcelar nessa visualização.');
    return;
  }
  parcelarFaturaModal.value = { show: true };
};

const closeParcelarFaturaModal = () => {
  parcelarFaturaModal.value = { show: false };
};

const handleParcelarFaturaSaved = async () => {
  closeParcelarFaturaModal();
  await resolveCardInvoice();
  await fetchTransactions();
};




const handleCardExpense = async (tx: any) => {
  if (tx.type !== 'expense' || !tx.account_id) {
    toast.warning('Só é possível converter despesas de conta bancária em despesa de cartão.');
    return;
  }
  closeToList();
  cardExpenseTransaction.value = tx;
  cardExpenseSelectedCardId.value = '';
  showCardExpenseModal.value = true;
  if (creditCardsForPicker.value.length === 0 && currentWorkspace.value) {
    const { data } = await supabase
      .from('credit_cards')
      .select('id, name, last_4_digits')
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('archived', false)
      .order('name', { ascending: true });
    creditCardsForPicker.value = data || [];
  }
};

const closeCardExpenseModal = () => {
  showCardExpenseModal.value = false;
  cardExpenseTransaction.value = null;
};

const confirmCardExpense = async () => {
  const tx = cardExpenseTransaction.value;
  if (!tx || !cardExpenseSelectedCardId.value) return;
  cardExpenseLoading.value = true;
  try {
    const { data: invoiceId, error: invErr } = await supabase.rpc('get_or_create_invoice_for_card', {
      p_card_id: cardExpenseSelectedCardId.value,
      p_date: tx.date
    });
    if (invErr) throw invErr;
    const { error } = await supabase
      .from('transactions')
      .update({ account_id: null, credit_card_id: cardExpenseSelectedCardId.value, invoice_id: invoiceId })
      .eq('id', tx.id);
    if (error) throw error;
    toast.success('Transação convertida para despesa de cartão!');
    showCardExpenseModal.value = false;
    cardExpenseTransaction.value = null;
    void fetchTransactions();
  } catch (err: any) {
    toast.error(err?.message || 'Erro ao converter para cartão.');
  } finally {
    cardExpenseLoading.value = false;
  }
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
  // Só despesa de conta pode virar despesa de cartão — receita e
  // transferência não têm conversão pra cartão.
  ...(tx.type === 'expense' && tx.account_id ? [{
    label: 'Despesa Cartão',
    icon: 'md-creditcard',
    onClick: () => handleCardExpense(tx)
  }] : []),
  {
    label: 'Excluir',
    icon: 'md-delete',
    onClick: () => handleDelete(tx)
  }
];

// Data Fetching
const resolveCardInvoice = async () => {
  cardInvoice.value = null;
  void fetchCardLimitUsed();
  if (!isCardStatement.value || !currentWorkspace.value || !effectiveCreditCardId.value) return;

  const invoiceId = typeof route.query.invoice === 'string' ? route.query.invoice : null;
  if (invoiceId) {
    const { data, error } = await supabase
      .from('invoices')
      .select('id, month, year, total_amount, status, due_date, closing_date')
      .eq('id', invoiceId)
      .eq('credit_card_id', effectiveCreditCardId.value)
      .eq('workspace_id', currentWorkspace.value.id)
      .maybeSingle();
    if (error) {
      console.error('Error fetching invoice by id:', error);
      return;
    }
    cardInvoice.value = data;
    return;
  }

  // Sem fatura/mês na URL: abre a fatura atual do cartão (não o mês do
  // calendário — cartão que fecha no começo do mês já está na do mês seguinte).
  await loadCurrentPeriod();
  const fallback = currentPeriod.value ?? { month: selectedMonth.value.getMonth() + 1, year: selectedMonth.value.getFullYear() };
  const month = Number(route.query.month) || fallback.month;
  const year = Number(route.query.year) || fallback.year;
  const { data, error } = await supabase
    .from('invoices')
    .select('id, month, year, total_amount, status, due_date, closing_date')
    .eq('credit_card_id', effectiveCreditCardId.value)
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('month', month)
    .eq('year', year)
    .maybeSingle();
  if (error) {
    console.error('Error fetching invoice by month:', error);
    return;
  }
  cardInvoice.value = data;
};

// Chamadas sobrepostas (salvar + watchers) disputavam transactions.value — a
// mais antiga podia acrescentar os créditos de benefício por cima da nova e
// duplicar linha. Só a chamada mais recente grava.
let fetchTransactionsSeq = 0;

const fetchTransactions = async () => {
  const seq = ++fetchTransactionsSeq;
  if (!currentWorkspace.value) return;

  loading.value = true;
  
  // Calculate start/end using Local Time components to ensure we get the full local month
  const year = selectedMonth.value.getFullYear();
  const month = selectedMonth.value.getMonth(); // 0-indexed
  
  // dayFilter (vindo do calendário, ?date=YYYY-MM-DD) estreita o range pro
  // próprio dia em vez do mês inteiro — startOfMonth/endOfMonth são os
  // limites de fato usados na query abaixo (via toISOString()).
  const range = dayFilter ? dayRange(dayFilter) : monthRange(year, month);

  try {
    if (isCardStatement.value) {
      await resolveCardInvoice();
      if (!cardInvoice.value?.id) {
        if (seq === fetchTransactionsSeq) transactions.value = [];
        return;
      }
    }

    let query = supabase
      .from('transactions')
      .select(`
        *,
        categories:category_resolved(id, name, color, icon_slug, parent_id),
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
      .order('date', { ascending: false });

    if (effectiveCreditCardId.value) {
      // Extrato do Cartão: só transações da fatura resolvida (não o mês civil).
      query = query
        .eq('credit_card_id', effectiveCreditCardId.value)
        .eq('invoice_id', cardInvoice.value!.id);
    } else {
      // Extrato normal (menu principal) — cartão fica de fora por enquanto.
      query = query
        .is('credit_card_id', null)
        .gte('date', range.start)
        .lte('date', range.end);
      if (effectiveAccountId.value) {
        query = query.eq('account_id', effectiveAccountId.value);
      } else if (accountCardFilter.value.scope === 'account') {
        query = query.eq('account_id', accountCardFilter.value.id);
      }
    }

    const { data, error } = await query;

    if (error) throw error;
    let rows: { id: string; date: string }[] = data || [];

    // Benefício: o crédito mensal não tem fatura — entra no extrato da fatura
    // cujo ciclo contém a data dele.
    // fetchCurrentCard roda em paralelo; sem o cartão não dá pra saber o tipo.
    if (isCardStatement.value && currentCard.value?.id !== effectiveCreditCardId.value) await fetchCurrentCard();
    // Benefício: o saldo vem de outra consulta — recarrega junto com a lista
    // (senão, depois de salvar/excluir um gasto, o saldo ficava o antigo).
    else if (isBenefitCard.value) await fetchBenefitBalance();
    if (isCardStatement.value && isBenefitCard.value && cardInvoice.value?.id) {
      const { data: creditIds, error: creditIdsError } = await supabase.rpc('benefit_credits_for_invoice', { p_invoice_id: cardInvoice.value.id });
      if (creditIdsError) throw creditIdsError;
      const ids = ((creditIds || []) as string[]).filter(Boolean);
      if (ids.length) {
        const { data: credits, error: creditsError } = await supabase
          .from('transactions')
          .select(`*, categories:category_resolved(id, name, color, icon_slug, parent_id), credit_cards (id, name, brand, last_4_digits), transaction_tags ( tags ( id, name, color ) )`)
          .in('id', ids);
        if (creditsError) throw creditsError;
        const seen = new Set(rows.map((r) => r.id));
        rows = [...rows, ...(credits || []).filter((c) => !seen.has(c.id))]
          .sort((a, b) => String(b.date).localeCompare(String(a.date)));
      }
    }
    if (seq === fetchTransactionsSeq) transactions.value = rows;
  } catch (error) {
    console.error('Error fetching transactions:', error);
  } finally {
    loading.value = false;
  }
};

// Contas pro filtro "Conta ou cartão" (lista fixa do workspace, diferente de
// `tags`/`categoriesInView` acima, que só mostram o que já apareceu nas
// transações carregadas).
const filterAccounts = ref<{ id: string; name: string }[]>([]);
const fetchFilterAccounts = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase
    .from('accounts')
    .select('id, name, is_default')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('archived', false)
    .order('is_default', { ascending: false })
    .order('name');
  filterAccounts.value = data || [];
};
watch(currentWorkspace, fetchFilterAccounts, { immediate: true });

// Todas as categorias do workspace, só pra achar o pai das categorias usadas
// (`categoriesInView`); o filtro continua mostrando apenas o que aparece no
// extrato.
const filterCategories = ref<{ id: string; name: string; color: string | null; icon_slug: string | null; parent_id: string | null }[]>([]);
const fetchFilterCategories = async () => {
  if (!currentWorkspace.value) return;
  const { data, error } = await supabase
    .from('categories_resolved')
    .select('id, name, color, icon_slug, parent_id')
    .eq('workspace_id', currentWorkspace.value.id);
  if (error) {
    console.error('Error fetching filter categories:', error);
    return;
  }
  filterCategories.value = data || [];
};
watch(currentWorkspace, fetchFilterCategories, { immediate: true });

// Watches
// Chave em texto em vez de `deep: true`: com deep o callback rodava a cada
// navegação (route.query vira objeto novo), então abrir/fechar o detalhe de
// uma transação recarregava o extrato inteiro sem nada ter mudado.
const statementFetchKey = computed(() => JSON.stringify([
  currentWorkspace.value?.id,
  selectedMonth.value.getTime(),
  effectiveAccountId.value,
  effectiveCreditCardId.value,
  accountCardFilter.value,
  route.query.invoice,
  route.query.month,
  route.query.year,
]));
watch(
  statementFetchKey,
  () => {
    void fetchCurrentCard();
    void fetchPreviousBalance();
    void fetchTransactions();
  },
  { immediate: true }
);

// Sincroniza os modais de detalhe/edição com a URL (:txId e :txId/edit) —
// permite compartilhar link direto pra uma transação e faz o botão voltar do
// navegador fechar o modal em vez de sair da página. Não se aplica a
// instâncias embutidas (sem rota própria). Só abre se a transação já
// estiver na lista carregada (mês/fatura atual); um link direto pra uma
// transação fora do período aberto não abre sozinho (limitação conhecida).
// /:id abre o detalhe e /:id/edit a edição, depois que a lista carrega.
const { forgetRouteModal } = useRouteDrivenModals({
  transactionId: () => transactionIdParam.value,
  enabled: () => !props.embedded,
  transactions,
  selectedTransaction,
  isDetailsModalOpen,
  editingTransaction,
  showTransactionModal,
});

// Reaplica o filtro de conta/cartão a partir da URL a cada navegação (ex:
// clicar em "Extrato" pelo menu não deve manter o filtro da visita anterior;
// já um link com ?account=/?card= — como o atalho no dropdown de uma conta —
// deve abrir já filtrado).
watch([() => route.query.account], ([accountQuery]) => {
    selectedTags.value = [];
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

// Filtro de categoria na URL (?category=<id>&category=<id>): sobrevive ao
// recarregar e acompanha a troca de fatura (goToInvoiceOffset repassa
// route.query). Embutido não tem rota própria — não mexe na URL.
const categoryIdsFromQuery = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [value]).filter((id): id is string => typeof id === 'string' && id.length > 0);
const sameIds = (a: string[], b: string[]) => {
  const sorted = (ids: string[]) => [...ids].sort((x, y) => x.localeCompare(y));
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
};

watch(() => route.query.category, (value) => {
    if (props.embedded) return;
    const ids = categoryIdsFromQuery(value);
    if (!sameIds(ids, selectedCategories.value)) selectedCategories.value = ids;
}, { immediate: true });

watch(selectedCategories, (ids) => {
    if (props.embedded || sameIds(ids, categoryIdsFromQuery(route.query.category))) return;
    const query: LocationQueryRaw = { ...route.query };
    if (ids.length > 0) query.category = ids;
    else delete query.category;
    void router.replace({ path: route.path, query });
});

onMounted(() => {
    // Initial fetch handled by watch immediate
});

// "+" do menu (Extrato › Novo lançamento): ?novo=expense|income|transfer.
useQuickCreate((value) => {
  const type = value === 'income' || value === 'transfer' ? value : 'expense';
  openNewTransaction(type);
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

/* Modal Animations */
@keyframes zoom-in {
    from {
        opacity: 0;
        transform: scale(0.95);
    }
    to {
        opacity: 1;
        transform: scale(1);
    }
}

.zoom-in {
    animation-name: zoom-in;
}

.fade-in {
    animation-name: fade-in;
}

@keyframes fade-in {
    from {
        opacity: 0;
    }
    to {
        opacity: 1;
    }
}
</style>
