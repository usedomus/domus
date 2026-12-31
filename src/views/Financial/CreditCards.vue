<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <!-- Mesmo seletor do extrato do cartão: navega por fatura (mês de
           vencimento) e abre na fatura atual, não no mês do calendário. -->
      <InvoiceNav
        :label="selectedPeriodLabel"
        :show-current="isViewingOtherPeriod"
        @prev="shiftSelectedMonth(-1)"
        @next="shiftSelectedMonth(1)"
        @current="goToCurrentPeriod"
      />
      <template #actions>
        <PageAddButton
          label="Novo"
          :items="[
            { label: 'Despesa de cartão', tone: 'expense', action: () => openNewCardTransaction('expense') },
            { label: 'Estorno de cartão', tone: 'income', action: () => openNewCardTransaction('income') },
            { label: 'Novo cartão', action: () => openCreateModal() },
          ]"
        />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <!-- Header com busca -->
      <div class="mb-6 space-y-4">
        <div class="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400 lg:flex-1">
            Gerencie seus cartões de crédito, limites e faturas.
          </p>

          <!-- Busca + Toggle Ativos/Arquivados -->
          <div class="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:max-w-md">
            <div class="relative flex-1">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input aria-label="Buscar cartão"
                v-model="searchQuery"
                type="text"
                placeholder="Buscar cartão..."
                class="w-full pl-10 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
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

            <button
              @click="statusFilter = statusFilter === 'active' ? 'archived' : 'active'"
              :class="statusFilter === 'archived'
                ? 'bg-brand-500 border-brand-500 text-gray-950'
                : 'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'"
              class="h-11 w-11 flex items-center justify-center border rounded-lg transition-colors shrink-0"
              :title="statusFilter === 'archived' ? 'Mostrando arquivados — clique para ver ativos' : 'Ver cartões arquivados'"
            >
              <ArchiveIcon class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <!-- Resumo: faturas do mês, limite somado e próximos vencimentos -->
      <section
        v-if="!loading && activeCards.length > 0"
        aria-label="Resumo dos cartões"
        class="mb-5 grid grid-cols-1 border-y border-gray-200 dark:border-white/[0.07] sm:grid-cols-[1fr_1fr_1.6fr]"
      >
        <div class="flex flex-col gap-1 py-3 sm:gap-1.5 sm:py-4 sm:pr-6">
          <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Faturas de {{ selectedMonthName }}</span>
          <span class="text-[22px] font-semibold tabular-nums tracking-tight text-gray-900 dark:text-white sm:text-2xl">
            {{ isBalanceRevealed('total') ? formatCurrency(invoicesTotal) : '••••••' }}
          </span>
          <span v-if="previousInvoicesTotal" class="text-xs text-gray-500 dark:text-gray-400">
            <span class="font-semibold" :class="invoicesDelta > 0 ? 'text-red-500 dark:text-red-400' : 'text-green-600 dark:text-green-400'">{{ invoicesDelta > 0 ? '↑' : '↓' }} {{ Math.abs(invoicesDelta) }}%</span>
            vs mês anterior ({{ formatCurrency(previousInvoicesTotal) }})
          </span>
          <span v-if="activeBenefitCards.length" class="text-xs text-gray-500 dark:text-gray-400">
            Saldo em benefícios
            <strong class="tabular-nums text-teal-700 dark:text-teal-300">{{ isBalanceRevealed('total') ? formatCurrency(benefitBalancesTotal) : '••••••' }}</strong>
          </span>
        </div>

        <div class="flex flex-col justify-center gap-2 border-t border-gray-200 py-3 dark:border-white/[0.07] sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
          <div class="flex justify-between gap-3 text-xs text-gray-500 dark:text-gray-400 sm:text-sm">
            <span>Limite usado <strong class="text-gray-900 dark:text-white">{{ totalLimitPct }}%</strong></span>
            <span>Livre <strong class="tabular-nums text-gray-900 dark:text-white">{{ formatCurrency(totalLimit - limitUsedTotal) }}</strong></span>
          </div>
          <span class="flex h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08] sm:h-2" role="img" :aria-label="`${totalLimitPct}% do limite usado`">
            <span class="bg-gray-500 dark:bg-gray-300" :style="{ width: `${totalLimitPct}%` }"></span>
          </span>
          <span class="hidden text-xs text-gray-400 sm:block">de {{ formatCurrency(totalLimit) }} somando {{ activeCreditCards.length }} {{ activeCreditCards.length === 1 ? 'cartão' : 'cartões' }}</span>
        </div>

        <div class="hidden flex-col justify-center gap-1.5 border-l border-gray-200 py-4 pl-6 text-sm dark:border-white/[0.07] sm:flex">
          <span class="text-gray-500 dark:text-gray-400">Vencimentos</span>
          <div v-for="item in upcomingDues" :key="item.id" class="flex justify-between gap-3" :class="item.amount > 0 ? 'text-gray-900 dark:text-white' : 'text-gray-400'">
            <span class="truncate"><strong>{{ item.day }}</strong> · {{ item.name }}</span>
            <span class="tabular-nums">{{ item.amount > 0 ? formatCurrency(item.amount) : 'sem gastos' }}</span>
          </div>
        </div>
      </section>

      <!-- Carregando: linhas-esqueleto -->
      <div v-if="loading" class="space-y-3" aria-busy="true" aria-label="Carregando cartões">
        <div v-for="n in 3" :key="n" class="grid grid-cols-[3.25rem_1fr_6rem] items-center gap-3 py-2">
          <span class="h-8 w-[3.25rem] rounded-md bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
          <span class="space-y-2"><span class="block h-2.5 w-1/2 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span><span class="block h-2 w-1/3 rounded bg-gray-100 dark:bg-white/[0.04]"></span></span>
          <span class="h-3 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        </div>
      </div>

      <!-- Lista de cartões -->
      <div v-else-if="filteredCards.length > 0">
        <div v-if="mainListCards.length" class="hidden grid-cols-[3.25rem_1.4fr_1.2fr_1.1fr_9.5rem_13rem] gap-4 border-b border-gray-200 px-1 pb-2 text-xs text-gray-500 dark:border-white/[0.07] dark:text-gray-400 lg:grid">
          <span></span><span>Cartão</span><span>Fatura</span><span>Limite</span><span class="text-right">Valor da fatura</span><span></span>
        </div>
        <div
          v-for="card in mainListCards"
          :key="card.id"
          role="button"
          tabindex="0"
          :aria-label="`Detalhes de ${card.name}`"
          class="grid cursor-pointer grid-cols-[3.25rem_1fr_auto] items-center gap-x-3 gap-y-2 border-b border-gray-100 px-1 py-3.5 transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:border-white/[0.04] dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03] lg:grid-cols-[3.25rem_1.4fr_1.2fr_1.1fr_9.5rem_13rem] lg:gap-4"
          @click="openViewModal(card)"
          @keydown.enter="openViewModal(card)"
        >
          <!-- Mini cartão na cor do sistema (crédito neutro, benefício verde-água) -->
          <span
            class="flex h-8 w-[3.25rem] items-end justify-end overflow-hidden rounded-md px-1.5 py-1"
            :class="isBenefitCard(card) ? 'bg-teal-600 dark:bg-teal-700' : 'bg-gray-700 dark:bg-gray-600'"
            aria-hidden="true"
          >
            <InstitutionLogo
              v-if="getSelectedAccount(card.default_payment_account_id)?.institutions?.logo_base64"
              :src="getSelectedAccount(card.default_payment_account_id).institutions.logo_base64"
              class="mr-auto h-5 w-5 self-start rounded"
            />
            <CardBrandIcon :brand="card.brand" class="h-4 w-4 text-white/85" />
          </span>

          <div class="min-w-0">
            <p class="flex min-w-0 items-center gap-2">
              <span class="truncate text-[15px] font-semibold text-gray-900 dark:text-white">{{ card.name }}</span>
              <span v-if="card.is_main" class="shrink-0 rounded-full bg-brand-500/10 px-2 py-px text-[11px] font-semibold text-brand-700 dark:text-brand-300">Principal</span>
              <span v-if="isBenefitCard(card)" class="shrink-0 rounded-full bg-teal-500/15 px-2 py-px text-[11px] font-semibold text-teal-700 dark:text-teal-300">Benefício</span>
            </p>
            <p class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
              <template v-if="formatCardDigits(card.last_4_digits)">•••• {{ formatCardDigits(card.last_4_digits) }} · </template>
              <template v-if="card.archived">arquivado em {{ formatArchivedDate(card.archived_at) }}</template>
              <template v-else-if="isBenefitCard(card)">crédito automático dia {{ card.benefit_day }}</template>
              <template v-else>paga com {{ getAccountName(card.default_payment_account_id) || 'conta a definir' }}</template>
            </p>
            <!-- Celular: status + datas na mesma coluna -->
            <p v-if="!card.archived" class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400 lg:hidden">
              <span class="font-semibold" :class="invoiceStatusTextClass(invoiceStatusOf(card))">{{ getInvoiceStatusText(invoiceStatusOf(card)) }}</span> · {{ invoiceDates(card) }}
            </p>
          </div>

          <div v-if="!card.archived" class="hidden min-w-0 flex-col gap-1 lg:flex">
            <span class="self-start rounded-full px-2 py-px text-[11px] font-semibold" :class="invoiceStatusChipClass(invoiceStatusOf(card))">{{ getInvoiceStatusText(invoiceStatusOf(card)) }}</span>
            <span class="truncate text-xs text-gray-500 dark:text-gray-400">{{ invoiceDates(card) }}</span>
          </div>
          <div v-else class="hidden lg:block"></div>

          <!-- Benefício: saldo disponível no lugar do limite -->
          <div v-if="!card.archived && isBenefitCard(card)" class="col-span-3 flex items-center gap-2 lg:col-span-1 lg:flex-col lg:items-stretch lg:gap-1.5">
            <span class="flex h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08]" role="img" :aria-label="`${benefitUsedPct(card)}% do saldo usado no mês`">
              <span class="bg-teal-500" :style="{ width: `${benefitUsedPct(card)}%` }"></span>
            </span>
            <span class="shrink-0 text-xs font-semibold text-teal-700 dark:text-teal-300">
              Saldo {{ isBalanceRevealed(card.id) ? formatCurrency(benefitBalanceOf(card)) : '••••••' }}
            </span>
          </div>
          <div v-else-if="!card.archived" class="col-span-3 flex items-center gap-2 lg:col-span-1 lg:flex-col lg:items-stretch lg:gap-1.5">
            <span class="flex h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08]" role="img" :aria-label="`${getLimitUsagePercentage(card)}% do limite usado`">
              <span class="bg-gray-500 dark:bg-gray-300" :style="{ width: `${Math.min(100, getLimitUsagePercentage(card))}%` }"></span>
            </span>
            <span class="shrink-0 text-xs text-gray-500 dark:text-gray-400">
              {{ isBalanceRevealed(card.id) ? `${getLimitUsagePercentage(card)}% de ${formatCurrency(card.limit_amount || 0)}` : `${getLimitUsagePercentage(card)}% do limite` }}
            </span>
          </div>
          <div v-else class="hidden lg:block"></div>

          <span class="col-start-3 row-start-1 flex flex-col items-end lg:col-start-auto lg:row-start-auto">
            <span class="flex items-center gap-1">
              <span class="whitespace-nowrap text-[15px] font-semibold tabular-nums text-gray-900 dark:text-white sm:text-base">
                {{ isBalanceRevealed(card.id) ? formatCurrency(card.invoices?.[0]?.total_amount || 0) : '••••••' }}
              </span>
              <button
                v-if="!showBalances"
                type="button"
                class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                :aria-label="isBalanceRevealed(card.id) ? 'Ocultar valor' : 'Exibir valor'"
                @click.stop="toggleBalanceReveal(card.id)"
              >
                <VIcon :name="isBalanceRevealed(card.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </span>
            <span v-if="isBalanceRevealed(card.id) && getInvoiceBreakdown(card.invoices?.[0]?.id).paid > 0.005" class="whitespace-nowrap text-xs text-green-600 dark:text-green-400">
              pago {{ formatCurrency(getInvoiceBreakdown(card.invoices?.[0]?.id).paid) }}
            </span>
          </span>

          <span class="col-span-3 flex items-center justify-end gap-1.5 lg:col-span-1" @click.stop>
            <button v-role="'finance'"
              v-if="!card.archived && !isBenefitCard(card) && invoiceStatusOf(card) !== 'paid' && (card.invoices?.[0]?.total_amount || 0) > 0"
              type="button"
              class="inline-flex shrink-0 items-center gap-2 h-9 rounded-lg px-3.5 text-sm font-semibold transition-colors justify-center"
              :class="invoiceStatusOf(card) === 'closed'
                ? 'bg-brand-500 text-gray-900 hover:bg-brand-600'
                : 'border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800'"
              @click="openRegisterPayment(card.id)"
            ><ActionIcon name="pay" size="sm" />
              Pagar
            </button>
            <span v-else-if="!card.archived && !isBenefitCard(card) && invoiceStatusOf(card) === 'paid'" class="flex h-9 items-center px-2 text-sm font-medium text-gray-500 dark:text-gray-400">Paga ✓</span>
            <button
              v-if="!card.archived"
              type="button"
              title="Fatura"
              aria-label="Fatura"
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
              @click="goToStatement(card)"
            >
              <VIcon name="fa-file-alt" class="w-4 h-4" />
            </button>
              <DropdownMenu
                button-class="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                menu-class="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10 overflow-hidden"
              >
                <template #icon>
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                  </svg>
                </template>
                <template #menu>
                  <button
                    @click.stop="openViewModal(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Ver Detalhes
                  </button>
                  <button
                    @click.stop="goToStatement(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    Extrato
                  </button>
                  <button v-role="'finance'"
                    @click.stop="addExpense(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                    </svg>
                    Adicionar Despesa
                  </button>
                  <button v-role="'finance'"
                    @click.stop="addRefund(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                    </svg>
                    Adicionar Estorno
                  </button>
                  <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                  <template v-if="!card.archived">
                  <button v-role="'finance'"
                    v-if="!isBenefitCard(card)"
                    @click.stop="openRegisterPayment(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Registrar Pagamento
                  </button>
                  <button v-role="'finance'"
                    v-if="!isBenefitCard(card)"
                    @click.stop="adjustInvoice(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    Reajustar Fatura
                  </button>
                  <button v-role="'finance'"
                    v-if="isBenefitCard(card)"
                    @click.stop="adjustBenefitBalance(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    Reajustar Saldo
                  </button>
                  <button v-role="'finance'"
                    v-if="!isBenefitCard(card)"
                    @click.stop="installInvoice(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                    Parcelar Fatura
                  </button>
                  <button
                    @click.stop="invoiceHistory(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Histórico de Faturas
                  </button>
                  <!-- Gráficos: ainda não implementado, escondido por enquanto
                  <button
                    @click="showCharts(card.id)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                    Gráficos
                  </button>
                  -->
                  <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                  <button v-role="'finance'"
                    @click.stop="openEditModal(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                    Editar
                  </button>
                  <button v-role="'finance'"
                    @click.stop="confirmArchive(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <ArchiveIcon class="w-4 h-4" />
                    Arquivar
                  </button>
                  <button v-role="'finance'"
                    @click.stop="confirmDelete(card)"
                    class="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Excluir
                  </button>
                  </template>
                  <button v-role="'finance'"
                    v-else
                    @click.stop="unarchiveCard(card)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <ArchiveIcon class="w-4 h-4" />
                    Desarquivar
                  </button>
                </template>
              </DropdownMenu>
          </span>
        </div>

        <!-- Benefícios: sem fatura/limite. Mostra o crédito do mês, quanto já
             foi gasto dele e o saldo disponível (com sobra de meses anteriores). -->
        <section v-if="benefitListCards.length" aria-label="Cartões de benefício" :class="mainListCards.length ? 'mt-8' : ''">
          <div class="mb-2 flex items-baseline gap-2 px-1">
            <h2 class="text-sm font-semibold text-gray-900 dark:text-white">Benefícios</h2>
            <span class="text-xs text-gray-500 dark:text-gray-400">mês de {{ benefitMonthName }}</span>
          </div>
          <div class="hidden grid-cols-[3.25rem_1.4fr_2.2fr_9.5rem_13rem] gap-4 border-b border-gray-200 px-1 pb-2 text-xs text-gray-500 dark:border-white/[0.07] dark:text-gray-400 lg:grid">
            <span></span><span>Cartão</span><span>Uso do crédito do mês</span><span class="text-right">Saldo disponível</span><span></span>
          </div>
          <div
            v-for="card in benefitListCards"
            :key="card.id"
            role="button"
            tabindex="0"
            :aria-label="`Extrato de ${card.name}`"
            class="grid cursor-pointer grid-cols-[3.25rem_1fr_auto] items-center gap-x-3 gap-y-2 border-b border-gray-100 px-1 py-3.5 transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:border-white/[0.04] dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03] lg:grid-cols-[3.25rem_1.4fr_2.2fr_9.5rem_13rem] lg:gap-4"
            @click="goToBenefitStatement(card)"
            @keydown.enter="goToBenefitStatement(card)"
          >
            <span class="flex h-8 w-[3.25rem] items-end justify-end overflow-hidden rounded-md bg-teal-600 px-1.5 py-1 dark:bg-teal-700" aria-hidden="true">
              <CardBrandIcon :brand="card.brand" class="h-4 w-4 text-white/85" />
            </span>

            <div class="min-w-0">
              <p class="truncate text-[15px] font-semibold text-gray-900 dark:text-white" :title="card.name">{{ card.name }}</p>
              <p class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
                <template v-if="formatCardDigits(card.last_4_digits)">•••• {{ formatCardDigits(card.last_4_digits) }} · </template>crédito automático dia {{ card.benefit_day }}
              </p>
            </div>

            <!-- Uso: barra gasto ÷ creditado + texto -->
            <div class="col-span-3 flex min-w-0 flex-col gap-1.5 lg:col-span-1">
              <span class="flex items-center gap-2.5">
                <span class="flex h-2 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.08]" role="img" :aria-label="`${benefitMonthPct(card)}% do crédito do mês gasto`">
                  <span class="rounded-full" :class="benefitMonthPct(card) >= 90 ? 'bg-red-500' : 'bg-teal-500'" :style="{ width: `${benefitMonthPct(card)}%` }"></span>
                </span>
                <span class="w-9 shrink-0 text-right text-xs tabular-nums text-gray-500 dark:text-gray-400">{{ benefitMonthPct(card) }}%</span>
              </span>
              <span class="truncate text-xs text-gray-500 dark:text-gray-400">
                <template v-if="isBalanceRevealed(card.id)">
                  gastou <strong class="text-red-500 dark:text-red-400">{{ formatCurrency(benefitFlowOf(card).spent) }}</strong>
                  <template v-if="benefitFlowOf(card).credited > 0"> de <strong class="text-green-600 dark:text-green-400">{{ formatCurrency(benefitFlowOf(card).credited) }}</strong> creditados</template>
                  <template v-else> · nenhum crédito no mês</template>
                </template>
                <template v-else>valores ocultos</template>
              </span>
            </div>

            <span class="col-start-3 row-start-1 flex flex-col items-end lg:col-start-auto lg:row-start-auto">
              <span class="whitespace-nowrap text-[15px] font-semibold tabular-nums text-gray-900 dark:text-white sm:text-base">
                {{ isBalanceRevealed(card.id) ? formatCurrency(benefitBalanceOf(card)) : '••••••' }}
              </span>
              <span class="text-[11px] text-gray-500 dark:text-gray-400 lg:hidden">saldo</span>
            </span>

            <span class="col-span-3 flex justify-end gap-1.5 lg:col-span-1" @click.stop>
              <button v-role="'finance'" type="button" class="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800" @click="addExpense(card.id)">+ Gasto</button>
              <button v-role="'finance'" type="button" class="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800" @click="addRefund(card.id)">+ Crédito</button>
              <DropdownMenu
                button-class="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                menu-class="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10 overflow-hidden"
              >
                <template #icon>
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                  </svg>
                </template>
                <template #menu>
                  <button class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" @click.stop="openViewModal(card)">Ver Detalhes</button>
                  <button class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" @click.stop="goToBenefitStatement(card)">Extrato</button>
                  <button v-role="'finance'" class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" @click.stop="adjustBenefitBalance(card.id)">Reajustar Saldo</button>
                  <div class="my-1 border-t border-gray-200 dark:border-gray-700"></div>
                  <button v-role="'finance'" class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" @click.stop="openEditModal(card)">Editar</button>
                  <button v-role="'finance'" class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700" @click.stop="confirmArchive(card)">Arquivar</button>
                  <button v-role="'finance'" class="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-gray-100 dark:hover:bg-gray-700" @click.stop="confirmDelete(card)">Excluir</button>
                </template>
              </DropdownMenu>
            </span>
          </div>
        </section>
      </div>

      <!-- Nenhum cartão -->
      <EmptyState
        v-else
        title="Nenhum cartão encontrado"
        :description="searchQuery ? 'Tente ajustar a busca' : 'Crie seu primeiro cartão'"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="lg" :title="modal.isEdit ? 'Editar Cartão' : 'Novo Cartão'" @close="closeModal" :footer-close="false">

        <form id="credit-card-form" @submit.prevent="saveCard" class="space-y-4">
          <!-- Tipo: escolhido só na criação (o banco não deixa trocar depois) -->
          <div v-if="!modal.isEdit">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tipo</span>
            <PillTabs
              full-width
              :model-value="modal.form.card_type"
              @update:model-value="(v) => (modal.form.card_type = v as CardType)"
              :options="[
                { value: 'standard', label: 'Crédito' },
                { value: 'benefit', label: 'Benefício / pré-pago', activeColor: 'text-teal-600 dark:text-teal-400' },
              ]"
            />
            <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
              {{ isBenefitForm ? 'VR, VA e afins: crédito automático todo mês, sem limite e sem conta de pagamento.' : 'Limite e fatura paga por uma conta.' }}
            </p>
          </div>
          <p v-else-if="isBenefitForm" class="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
            <span class="rounded-full bg-teal-500/15 px-2 py-px text-[11px] font-semibold text-teal-700 dark:text-teal-300">Benefício</span>
            Cartão de benefício / pré-pago
          </p>

          <div v-if="!isBenefitForm">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Conta para Pagamento</span>
            <AccountPicker v-model="modal.form.default_payment_account_id" :accounts="accounts" />
          </div>

          <div>
            <label for="creditcards-nome-do-cartao" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome do Cartão</label>
            <input id="creditcards-nome-do-cartao"
              v-model="modal.form.name"
              type="text"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div>
            <label for="creditcards-bandeira" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Bandeira</label>
            <div class="relative">
              <input id="creditcards-bandeira"
                v-model="brandSearch"
                @focus="showBrandDropdown = true"
                @blur="hideBrandDropdown"
                @input="filterBrands"
                type="text"
                placeholder="Buscar bandeira..."
                class="h-11 w-full appearance-none rounded-lg border border-gray-300 px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <span class="absolute left-0 top-1/2 flex h-11 w-[46px] -translate-y-1/2 items-center justify-center border-r border-gray-200 dark:border-gray-800">
                <VIcon 
                  :name="modal.form.brand ? getBrandIcon(modal.form.brand) : 'fa-credit-card'" 
                  class="w-5 h-5 text-gray-600 dark:text-gray-300" 
                />
              </span>
              
              <!-- Dropdown -->
              <div
                v-if="showBrandDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  v-for="brand in filteredBrands"
                  :key="brand.name"
                  @mousedown="selectBrand(brand)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 mr-3 flex items-center justify-center">
                    <VIcon :name="brand.icon" class="w-6 h-6 text-gray-600 dark:text-gray-300" />
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ brand.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div v-if="!isBenefitForm">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Limite</span>
            <CurrencyInput v-model="modal.form.limit_amount" required />
          </div>

          <!-- Benefício: crédito automático mensal -->
          <div v-else class="space-y-4 rounded-xl border border-teal-500/30 bg-teal-500/[0.04] p-4">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Crédito mensal</span>
                <CurrencyInput v-model="modal.form.benefit_amount" required />
                <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Pode mudar depois (reajuste).</p>
              </div>
              <div>
                <label for="benefit_day" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Dia do crédito</label>
                <input
                  id="benefit_day"
                  v-model.number="modal.form.benefit_day"
                  type="number"
                  min="1"
                  max="31"
                  required
                  class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                />
                <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">Dia 31 cai no último dia do mês.</p>
              </div>
            </div>
            <CheckboxSingle
              v-model="modal.form.benefit_adjust_to_business_day"
              id="benefit_adjust"
              label="Adiantar para o dia útil anterior (fim de semana ou feriado nacional)"
            />
          </div>

          <div v-if="!modal.isEdit">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">{{ isBenefitForm ? 'Saldo inicial disponível' : 'Saldo Inicial da Fatura' }}</span>
            <CurrencyInput v-model="modal.form.initial_balance" />
            <p v-if="isBenefitForm" class="mt-1 text-xs text-gray-500 dark:text-gray-400">O que já tem no cartão hoje — entra como primeiro crédito.</p>
          </div>

          <!-- Benefício não tem fechamento/vencimento: a fatura é o mês do calendário -->
          <template v-if="!isBenefitForm">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="flex items-center gap-2">
                <CheckboxSingle
                  v-model="modal.form.adjust_due_date_to_business_day"
                  id="adjust_due_date"
                  label="Ajustar vencimento para dia útil"
                />
              </div>
              <div class="flex items-center gap-2">
                <CheckboxSingle
                  v-model="modal.form.is_closing_date_dynamic"
                  id="dynamic_closing"
                  label="Fechamento dinâmico"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="creditcards-dia-fechamento" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {{ modal.form.is_closing_date_dynamic ? 'Dias antes do vencimento' : 'Dia Fechamento' }}
                </label>
                <input id="creditcards-dia-fechamento"
                  v-if="modal.form.is_closing_date_dynamic"
                  v-model.number="modal.form.closing_days_buffer"
                  type="number"
                  min="1"
                  max="30"
                  required
                  class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                />
                <input id="creditcards-dia-fechamento"
                  v-else
                  v-model.number="modal.form.closing_day"
                  type="number"
                  min="1"
                  max="31"
                  required
                  class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                />
              </div>
              <div>
                <label for="creditcards-dia-vencimento" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Dia Vencimento</label>
                <input id="creditcards-dia-vencimento"
                  v-model.number="modal.form.due_day"
                  type="number"
                  min="1"
                  max="31"
                  required
                  class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
                />
              </div>
            </div>
          </template>

          <div>
            <label for="creditcards-ultimos-4-digitos" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Últimos 4 Dígitos</label>
            <div class="relative">
              <input id="creditcards-ultimos-4-digitos"
                v-model="newDigits"
                @keydown.enter.prevent="addDigitsFromInput"
                type="text"
                maxlength="4"
                pattern="[0-9]{4}"
                placeholder="Digite 4 dígitos e pressione Enter"
                class="h-11 w-full rounded-lg border border-gray-300 py-3 pl-4 pr-[90px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              <button
                @click.prevent="addDigitsFromInput"
                type="button"
                class="absolute right-0 top-1/2 inline-flex -translate-y-1/2 cursor-pointer items-center gap-1 border-l border-gray-200 py-3 pl-3.5 pr-3 text-sm font-medium text-gray-700 dark:border-gray-800 dark:text-gray-400"
              >
                <VIcon name="fa-plus" class="w-4 h-4" />
                <div>Add</div>
              </button>
            </div>
            <div v-if="last4DigitsArray.length > 0" class="mt-3 space-y-2">
              <div v-for="(digits, index) in last4DigitsArray" :key="index" class="flex items-center justify-between px-3 py-2 bg-gray-50 dark:bg-gray-800 rounded-lg" v-show="digits && digits.trim()">
                <span class="font-mono text-sm text-gray-600 dark:text-gray-300">{{ digits }}</span>
                <button
                  @click.prevent="removeDigits(index)"
                  type="button"
                  class="p-1 text-red-500 hover:text-red-700"
                >
                  <VIcon name="fa-trash" class="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <CheckboxSingle
              v-model="modal.form.is_main"
              id="is_main"
              label="Cartão principal"
            />
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="credit-card-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <!-- Detalhes do cartão -->
    <DetailModal :show="viewModal.show" title="Cartão" :actions="viewActions" @close="closeViewModal">
      <template #object>
        <div v-if="viewModal.card" class="flex aspect-[1.586] flex-col justify-between rounded-2xl p-5 text-white/85" :style="{ backgroundColor: viewCardColor }">
          <div class="flex min-w-0 items-center gap-2.5">
            <InstitutionLogo v-if="viewCardInstitution?.logo_base64" :src="viewCardInstitution.logo_base64" class="size-8 shrink-0 rounded-lg" />
            <h3 class="truncate text-lg font-semibold text-white">{{ viewModal.card.name }}</h3>
          </div>
          <div class="flex items-center justify-between gap-3">
            <span class="h-7 w-9 rounded-md bg-white/40" aria-hidden="true"></span>
            <span v-if="viewModal.card.is_main || isBenefitCard(viewModal.card)" class="shrink-0 rounded-full bg-black/25 px-2.5 py-0.5 text-xs text-white">{{ isBenefitCard(viewModal.card) ? 'Benefício' : 'Principal' }}</span>
          </div>
          <div class="flex items-end justify-between gap-3">
            <span class="truncate tracking-wider">{{ formatCardDigits(viewModal.card.last_4_digits) ? `•••• ${formatCardDigits(viewModal.card.last_4_digits)}` : '' }}</span>
            <span class="flex shrink-0 items-center gap-2 text-sm">{{ brandLabel(viewModal.card.brand) }}<CardBrandIcon :brand="viewModal.card.brand" class="size-6" /></span>
          </div>
        </div>
      </template>

      <template v-if="viewModal.card">
        <div class="flex items-end justify-between gap-3">
          <div>
            <p class="text-[15px] text-gray-500 dark:text-gray-400">{{ isBenefitCard(viewModal.card) ? 'Saldo disponível' : `Fatura de ${selectedMonthName}` }}</p>
            <div class="flex items-center gap-1">
              <p class="text-[34px] font-bold leading-tight tracking-tight text-gray-900 tabular-nums dark:text-white">{{ viewMoney(isBenefitCard(viewModal.card) ? benefitBalanceOf(viewModal.card) : viewInvoiceTotal) }}</p>
              <button
                v-if="!showBalances"
                type="button"
                class="flex size-11 items-center justify-center text-gray-500 dark:text-gray-400"
                :aria-label="isBalanceRevealed(viewModal.card.id) ? 'Ocultar saldo' : 'Exibir saldo'"
                @click="toggleBalanceReveal(viewModal.card.id)"
              >
                <VIcon :name="isBalanceRevealed(viewModal.card.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
              </button>
            </div>
          </div>
          <span v-if="viewModal.card.invoices?.[0]" class="mb-1.5 shrink-0 rounded-full px-3 py-1 text-sm font-medium" :class="invoiceStatusChipClass(invoiceStatusOf(viewModal.card))">{{ getInvoiceStatusText(invoiceStatusOf(viewModal.card)) }}</span>
        </div>

        <template v-if="!isBenefitCard(viewModal.card)">
          <!-- Limite: esta fatura, outras em aberto e livre -->
          <div>
            <div class="mb-3 flex items-baseline justify-between gap-3">
              <h3 class="font-semibold text-gray-900 dark:text-white">Limite de {{ formatCurrency(viewModal.card.limit_amount || 0) }}</h3>
              <span class="text-sm text-gray-500 dark:text-gray-400">{{ getLimitUsagePercentage(viewModal.card) }}% em uso</span>
            </div>
            <div class="flex h-3 gap-[3px] overflow-hidden rounded bg-gray-200 dark:bg-gray-700" aria-hidden="true">
              <span v-for="part in viewLimitParts.slice(0, 2)" :key="part.label" class="rounded" :class="part.color" :style="{ width: `${isBalanceRevealed(viewModal.card.id) ? part.pct : 0}%` }"></span>
            </div>
            <ul class="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-gray-600 dark:text-gray-300">
              <li v-for="part in viewLimitParts" :key="part.label" class="flex items-center gap-1.5">
                <span class="size-2.5 rounded-sm" :class="part.color" aria-hidden="true"></span>{{ part.label }} {{ viewMoney(part.value) }}
              </li>
            </ul>
          </div>
        </template>

        <dl class="divide-y divide-gray-200 border-y border-gray-200 text-[15px] dark:divide-gray-800 dark:border-gray-800">
          <div v-for="row in viewRows" :key="row.label" class="flex min-h-12 items-center justify-between gap-4">
            <dt class="text-gray-500 dark:text-gray-400">{{ row.label }}</dt>
            <dd class="text-right text-gray-900 dark:text-white">{{ row.value }}</dd>
          </div>
          <div v-if="!isBenefitCard(viewModal.card)" class="flex min-h-12 items-center justify-between gap-4">
            <dt class="text-gray-500 dark:text-gray-400">Paga com</dt>
            <dd class="text-right">
              <button v-if="getAccountName(viewModal.card.default_payment_account_id)" type="button" class="min-h-11 font-medium text-brand-700 hover:underline dark:text-brand-300" @click="openPaymentAccount">{{ getAccountName(viewModal.card.default_payment_account_id) }}</button>
              <span v-else class="text-gray-900 dark:text-white">A definir</span>
            </dd>
          </div>
        </dl>
      </template>
    </DetailModal>

    <!-- Modal de Confirmação de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Cartão"
      :message="`Tem certeza que deseja excluir o cartão: &quot;${deleteModal.card?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteCard"
    >
      <template #extra>
        <p class="text-sm text-red-600 dark:text-red-400 mt-2">
          <strong>Atenção:</strong> Isso apagará o cartão e TODAS as faturas e transações dele.
        </p>
      </template>
    </ConfirmModal>

    <!-- Modal de Confirmação de Arquivamento -->
    <ConfirmModal
      :show="archiveModal.show"
      title="Arquivar Cartão"
      variant="default"
      :message="`Tem certeza que deseja arquivar o cartão: &quot;${archiveModal.card?.name}&quot;`"
      confirm-label="Arquivar"
      confirming-label="Arquivando..."
      :loading="archiveModal.loading"
      @cancel="closeArchiveModal"
      @confirm="archiveCard"
    >
      <template #extra>
        <p class="text-sm text-gray-500 dark:text-gray-400 mt-2">Ele some da lista principal e das opções de nova despesa, mas faturas e transações já lançadas continuam intactas. Você pode desarquivar quando quiser.</p>
      </template>
    </ConfirmModal>
  </AdminLayout>


  <!-- Modal de Despesa/Estorno de Cartão -->
  <Teleport to="body">
    <CardTransactionModal
      :is-open="showCardTransactionModal"
      :initial-type="cardTransactionType"
      :preset-credit-card-id="cardTransactionPresetId"
      :initial-amount="cardTransactionPrefilledAmount"
      :initial-description="cardTransactionPrefilledDescription"
      @close="closeCardTransactionModal"
      @save="handleCardTransactionSaved"
    />
  </Teleport>

  <!-- Reajustar Fatura -->
  <BalanceAdjustmentModal
    :show="adjustInvoiceModal.show"
    title="Reajustar Fatura"
    :entity-name="adjustInvoiceModal.card?.name || ''"
    entity-subtitle="Fatura do mês selecionado"
    :current-balance="adjustInvoiceCurrent"
    :loading="adjustInvoiceLoading"
    balance-label="Total da fatura atual"
    :show-transfer-option="false"
    :show-initial-option="false"
    @close="closeAdjustInvoiceModal"
    @save="handleAdjustInvoiceSave"
  />

  <!-- Reajustar Saldo (cartão de benefício) -->
  <BalanceAdjustmentModal
    :show="adjustBenefitBalanceModal.show"
    title="Reajustar Saldo"
    :entity-name="adjustBenefitBalanceModal.card?.name || ''"
    entity-subtitle="Saldo disponível"
    :current-balance="adjustBenefitBalanceCurrent"
    :loading="adjustBenefitBalanceLoading"
    balance-label="Saldo disponível"
    :show-transfer-option="false"
    :show-initial-option="true"
    initial-option-label="Alterar o saldo inicial"
    initial-help-text="Corrige direto a transação de saldo inicial (crédito sem fatura), sem criar um ajuste novo."
    @close="closeAdjustBenefitBalanceModal"
    @save="handleAdjustBenefitBalanceSave"
  />

  <!-- Registrar Pagamento -->
  <RegisterInvoicePaymentModal
    :show="registerPaymentModal.show"
    :card="registerPaymentModal.card"
    :invoice="registerPaymentModal.invoice"
    @close="closeRegisterPaymentModal"
    @save="handleRegisterPaymentSaved"
    @parcelar="handleGoToParcelarFromPayment"
  />

  <!-- Parcelar Fatura -->
  <ParcelarFaturaModal
    :show="parcelarFaturaModal.show"
    :card="parcelarFaturaModal.card"
    :invoice="parcelarFaturaModal.invoice"
    @close="closeParcelarFaturaModal"
    @save="handleParcelarFaturaSaved"
  />
</template>

<script setup lang="ts">
import { LIMIT_BLOCKING_STATUSES, limitUsedByCard } from '@/utils/cardLimit';
import { cardDigitsList, formatCardDigits } from '@/utils/cardDigits';
import InstitutionLogo from '@/components/financial/InstitutionLogo.vue';
import DetailModal from '@/components/ui/DetailModal.vue';
import type { DetailAction } from '@/components/ui/detailModal';
import { useWorkspaceRole } from '@/composables/useWorkspaceRole';
import { bankColor, BENEFIT_CARD_COLOR } from '@/utils/bankColors';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import PageCard from '@/components/ui/PageCard.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import CardBrandIcon from '@/components/financial/CardBrandIcon.vue';
import AccountPicker from '@/components/financial/AccountPicker.vue';
import PillTabs from '@/components/ui/PillTabs.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { storeToRefs } from 'pinia';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import InvoiceNav from '@/components/financial/InvoiceNav.vue';
import { currentInvoicePeriod, invoicePeriodLabel, type InvoicePeriod } from '@/utils/cardInvoicePeriod';
import { closingDate, dayMonth } from '@/utils/invoicePicker';
import { monthRange } from '@/utils/dateRange';
import { ArchiveIcon } from '@/icons';
import CardTransactionModal from '@/components/financial/CardTransactionModal.vue';
import BalanceAdjustmentModal, { type BalanceAdjustmentPayload } from '@/components/financial/BalanceAdjustmentModal.vue';
import RegisterInvoicePaymentModal from '@/components/financial/RegisterInvoicePaymentModal.vue';
import ParcelarFaturaModal from '@/components/financial/ParcelarFaturaModal.vue';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';

const route = useRoute();
const router = useRouter();
const currentPageTitle = ref('Cartões de Crédito');
const workspaceStore = useWorkspaceStore();
// const { user } = useAuth(); // Unused
const { currentWorkspace } = storeToRefs(workspaceStore);
const { success: toastSuccess, error: toastError } = useToast();
const { showBalances } = useBalanceVisibility();

// Revelação individual quando a preferência global está oculta — não
// persiste, só enquanto a tela estiver aberta (mesmo padrão de Accounts.vue).
const revealedBalances = ref<Record<string, boolean>>({});
const isBalanceRevealed = (id: string) => showBalances.value || !!revealedBalances.value[id];
const toggleBalanceReveal = (id: string) => {
  revealedBalances.value[id] = !revealedBalances.value[id];
};

const loading = ref(false);
const cards = ref<any[]>([]);
const invoiceBreakdown = ref<Record<string, { paid: number; refunded: number }>>({});
const institutions = ref<any[]>([]);
const accounts = ref<any[]>([]);
const searchQuery = ref('');
const statusFilter = ref<'active' | 'archived'>('active');
const activeAddDropdown = ref<string | null>(null);
const activeActionsDropdown = ref<string | null>(null);
const showCardTransactionModal = ref(false);
const cardTransactionType = ref<'expense' | 'income'>('expense');
const cardTransactionPresetId = ref<string | undefined>(undefined);
const cardTransactionPrefilledAmount = ref<number | undefined>(undefined);
const cardTransactionPrefilledDescription = ref<string | undefined>(undefined);

// Reajustar Fatura (BalanceAdjustmentModal — mesmo componente do "Reajustar
// Saldo" de Accounts.vue, sem a opção de transferência, que não existe pra
// cartão).
const adjustInvoiceModal = ref<{ show: boolean; card: any }>({ show: false, card: null });
const adjustInvoiceLoading = ref(false);
const adjustInvoiceCurrent = computed(() => adjustInvoiceModal.value.card?.invoices?.[0]?.total_amount || 0);

// Reajustar Saldo (benefício): saldo disponível, não fatura — sem opção de
// transferência/saldo inicial (o cartão não tem conta nem "saldo inicial"
// separado do primeiro crédito).
const adjustBenefitBalanceModal = ref<{ show: boolean; card: CardRow | null }>({ show: false, card: null });
const adjustBenefitBalanceLoading = ref(false);
const adjustBenefitBalanceCurrent = computed(() => adjustBenefitBalanceModal.value.card ? benefitBalanceOf(adjustBenefitBalanceModal.value.card) : 0);

// Registrar Pagamento / Parcelar Fatura
const registerPaymentModal = ref<{ show: boolean; card: any; invoice: any }>({ show: false, card: null, invoice: null });
const parcelarFaturaModal = ref<{ show: boolean; card: any; invoice: any }>({ show: false, card: null, invoice: null });

const deleteModal = ref({
  show: false,
  loading: false,
  card: null as any
});

const archiveModal = ref<{ show: boolean; loading: boolean; card: any }>({
  show: false,
  loading: false,
  card: null
});

const viewModal = ref<{ show: boolean; card: any }>({
  show: false,
  card: null
});

// Detalhes do cartão seguem a URL (/credit-cards/:id/view), como a tela de
// Contas: abrir = navegar, e o watch de rota abre o modal (syncViewModalWithRoute).
const openViewModal = (card: any) => {
  activeActionsDropdown.value = null;
  void router.push(`/credit-cards/${card.id}/view`);
};

// Só zera o estado — usar quando o próximo passo já navega pra outro lugar
// (extrato, conta, edição), pra não empilhar um push pra lista no meio.
const resetViewModal = () => {
  viewModal.value.show = false;
  viewModal.value.card = null;
};

// Fechar pela UI: volta a URL pra lista.
const closeViewModal = () => {
  resetViewModal();
  if (/^\/credit-cards\/[^/]+\/view$/.test(route.path)) void router.push('/credit-cards');
};

const syncViewModalWithRoute = () => {
  const match = route.path.match(/^\/credit-cards\/([^/]+)\/view$/);
  if (!match) {
    if (viewModal.value.show) resetViewModal();
    return;
  }
  // Cartões ainda carregando: o watch(cards) chama de novo quando chegarem.
  const card = cards.value.find(c => c.id === match[1]);
  if (card) viewModal.value = { show: true, card };
};

const editFromViewModal = () => {
  const card = viewModal.value.card;
  resetViewModal();
  if (card) openEditModal(card);
};

const deleteFromViewModal = () => {
  const card = viewModal.value.card;
  closeViewModal();
  if (card) confirmDelete(card);
};

const openPaymentAccount = () => {
  const accountId = viewModal.value.card.default_payment_account_id;
  resetViewModal();
  goToAccount(accountId);
};

const { canWriteFinance } = useWorkspaceRole();
const viewActions = computed<DetailAction[]>(() => {
  const card = viewModal.value.card;
  if (!card) return [];
  const statement: DetailAction = { key: 'statement', label: 'Ver extrato', short: 'Extrato', icon: 'view', run: () => { resetViewModal(); void goToStatement(card); } };
  if (!canWriteFinance.value) return [statement];
  return [
    { key: 'edit', label: 'Editar', icon: 'edit', tone: 'primary', run: editFromViewModal },
    statement,
    { key: 'delete', label: 'Excluir', icon: 'delete', tone: 'danger', run: deleteFromViewModal },
  ];
});
const viewMoney = (value: number) => (isBalanceRevealed(viewModal.value.card.id) ? formatCurrency(value) : '••••••');
const viewCardInstitution = computed(() => {
  const card = viewModal.value.card;
  return getSelectedAccount(card?.default_payment_account_id)?.institutions ?? card?.institutions ?? null;
});
const viewCardColor = computed(() => (isBenefitCard(viewModal.value.card) ? BENEFIT_CARD_COLOR : bankColor(viewCardInstitution.value?.slug)));
const viewInvoiceTotal = computed(() => Number(viewModal.value.card?.invoices?.[0]?.total_amount) || 0);
const viewLimitParts = computed(() => {
  const card = viewModal.value.card;
  if (!card) return [];
  const limit = Number(card.limit_amount) || 0;
  const used = limitUsedOf(card);
  // Fatura paga não ocupa mais limite.
  const current = invoiceStatusOf(card) === 'paid' ? 0 : Math.min(Math.max(viewInvoiceTotal.value, 0), used);
  const pct = (value: number) => (limit > 0 ? Math.min(100, (value / limit) * 100) : 0);
  return [
    { label: 'Esta fatura', value: current, pct: pct(current), color: 'bg-purple-500' },
    { label: 'Outras faturas', value: used - current, pct: pct(used - current), color: 'bg-purple-800' },
    { label: 'Livre', value: limit - used, pct: pct(limit - used), color: 'bg-gray-400 dark:bg-gray-500' },
  ];
});
const viewRows = computed(() => {
  const card = viewModal.value.card;
  if (!card) return [];
  if (isBenefitCard(card)) {
    return [
      { label: `Gasto em ${selectedMonthName.value}`, value: viewMoney(viewInvoiceTotal.value) },
      { label: 'Crédito mensal', value: formatCurrency(Number(card.benefit_amount) || 0) },
      { label: 'Dia do crédito', value: `Dia ${card.benefit_day}${card.benefit_adjust_to_business_day ? ' · dia útil anterior' : ''}` },
    ];
  }
  return [
    { label: 'Fechamento', value: card.is_closing_date_dynamic ? `${card.closing_days_buffer} dias antes do vencimento` : `Dia ${pad2(card.closing_day)}` },
    { label: 'Vencimento', value: `Dia ${pad2(card.due_day)}` },
  ];
});

const selectedMonth = ref(new Date());

// Fatura atual da tela = a mais antiga ainda não paga de algum cartão comum
// (até a fatura que recebe compra de hoje em cada cartão). Só avança pro mês
// seguinte quando todos os cartões fecharam e pagaram aquele mês — senão, em
// 30/09, a fatura de outubro fechada e a pagar sumia da tela. Sem nada
// pendente, vale a fatura de hoje do cartão principal. Alvo do botão "Atual".
const currentPeriod = ref<InvoicePeriod | null>(null);
const periodKey = (p: InvoicePeriod) => p.year * 12 + p.month;
const resolveCurrentPeriod = async () => {
  if (!currentWorkspace.value) return;
  const { data: cards } = await supabase
    .from('credit_cards')
    .select('id')
    .eq('workspace_id', currentWorkspace.value.id)
    .eq('archived', false)
    .or('card_type.is.null,card_type.neq.benefit')
    .order('is_main', { ascending: false })
    .order('name', { ascending: true });
  if (!cards?.length) {
    currentPeriod.value = null;
    return;
  }

  const todayPeriods = await Promise.all(cards.map((c) => currentInvoicePeriod(c.id)));
  const todayByCard = new Map(cards.map((c, i) => [c.id, todayPeriods[i]]));

  const { data: pending, error } = await supabase
    .from('invoices')
    .select('credit_card_id, month, year')
    .in('credit_card_id', cards.map((c) => c.id))
    .neq('status', 'paid')
    .gt('total_amount', 0.005);
  if (error) console.error('Erro ao buscar faturas pendentes:', error.message);

  const oldestPending = (pending ?? [])
    .filter((inv) => {
      const today = todayByCard.get(inv.credit_card_id);
      return !today || periodKey(inv) <= periodKey(today);
    })
    .sort((a, b) => periodKey(a) - periodKey(b))[0];

  currentPeriod.value = oldestPending
    ? { month: oldestPending.month, year: oldestPending.year }
    : todayPeriods[0];
};
const samePeriod = (d: Date, p: InvoicePeriod | null) => !!p && d.getMonth() + 1 === p.month && d.getFullYear() === p.year;
const selectedPeriodLabel = computed(() => invoicePeriodLabel({ month: selectedMonth.value.getMonth() + 1, year: selectedMonth.value.getFullYear() }));
const isViewingOtherPeriod = computed(() => !!currentPeriod.value && !samePeriod(selectedMonth.value, currentPeriod.value));
const shiftSelectedMonth = (offset: number) => {
  selectedMonth.value = new Date(selectedMonth.value.getFullYear(), selectedMonth.value.getMonth() + offset, 1);
};
const goToCurrentPeriod = () => {
  const p = currentPeriod.value;
  if (p) selectedMonth.value = new Date(p.year, p.month - 1, 1);
};
// Abre na fatura atual; se já estiver nela, só busca (o watch de
// selectedMonth busca quando muda).
const initCards = async () => {
  await resolveCurrentPeriod();
  const p = currentPeriod.value;
  if (p && !samePeriod(selectedMonth.value, p)) selectedMonth.value = new Date(p.year, p.month - 1, 1);
  else void fetchCards();
};


// Estados para modal
interface CreditCardForm {
  name: string;
  institution_id: string | null;
  limit_amount: number;
  closing_day: number;
  due_day: number;
  last_4_digits: string | string[];
  brand?: string;
  is_main: boolean;
  default_payment_account_id?: string | null;
  color?: string;
  adjust_due_date_to_business_day: boolean;
  is_closing_date_dynamic: boolean;
  closing_days_buffer: number | null;
  initial_balance: number;
  card_type: CardType;
  benefit_amount: number;
  benefit_day: number;
  benefit_adjust_to_business_day: boolean;
}

type CardType = 'standard' | 'benefit';

const isBenefitCard = (card: { card_type?: string | null } | null | undefined) => card?.card_type === 'benefit';

const emptyBenefitFields = () => ({
  card_type: 'standard' as CardType,
  benefit_amount: 0,
  benefit_day: 1,
  benefit_adjust_to_business_day: true,
});

const benefitFieldsFromCard = (card: {
  card_type?: string | null;
  benefit_amount?: number | string | null;
  benefit_day?: number | null;
  benefit_adjust_to_business_day?: boolean | null;
}) => ({
  card_type: (card.card_type || 'standard') as CardType,
  benefit_amount: Number(card.benefit_amount) || 0,
  benefit_day: card.benefit_day || 1,
  benefit_adjust_to_business_day: card.benefit_adjust_to_business_day ?? true,
});

const modal = ref<{
  show: boolean;
  loading: boolean;
  isEdit: boolean;
  cardId: string | null;
  form: CreditCardForm;
}>({
  show: false,
  loading: false,
  isEdit: false,
  cardId: null,
  form: {
    name: '',
    institution_id: null,
    limit_amount: 0,
    closing_day: 1,
    due_day: 1,
    last_4_digits: [''],
    brand: '',
    is_main: false,
    default_payment_account_id: null,
    color: '#000000',
    adjust_due_date_to_business_day: true,
    is_closing_date_dynamic: false,
    closing_days_buffer: null,
    initial_balance: 0,
    ...emptyBenefitFields()
  }
});

const isBenefitForm = computed(() => modal.value.form.card_type === 'benefit');

// Estados para dropdown customizado de bandeiras
const showBrandDropdown = ref(false);
const brandSearch = ref('');

// last_4_digits pode vir como texto JSON ("[\"1234\"]"), texto simples ou array.
const parseCardDigits = (digits: unknown): string[] => {
  if (typeof digits === 'string' && digits.startsWith('[')) {
    try {
      return JSON.parse(digits);
    } catch {
      return [digits];
    }
  }
  return Array.isArray(digits) ? digits : [(digits as string) || ''];
};

// Abre o modal de edição com os dados do cartão (rota /credit-cards/edit/:id).
const openEditCardModal = (card: (typeof cards.value)[number]) => {
  brandSearch.value = card.brand || '';
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    cardId: card.id,
    form: {
      name: card.name,
      limit_amount: card.limit_amount,
      closing_day: card.closing_day,
      due_day: card.due_day,
      last_4_digits: parseCardDigits(card.last_4_digits),
      brand: card.brand || '',
      is_main: card.is_main,
      institution_id: card.institution_id,
      default_payment_account_id: card.default_payment_account_id,
      color: card.color || '#000000',
      adjust_due_date_to_business_day: card.adjust_due_date_to_business_day ?? true,
      is_closing_date_dynamic: card.is_closing_date_dynamic ?? false,
      closing_days_buffer: card.closing_days_buffer || null,
      initial_balance: 0,
      ...benefitFieldsFromCard(card)
    }
  };
};

const filteredBrands = ref<any[]>([]);

// Estado para input de novos dígitos
const newDigits = ref('');

const brands = [
  { name: 'Visa', icon: 'fa-cc-visa' },
  { name: 'Mastercard', icon: 'fa-cc-mastercard' },
  { name: 'Elo', icon: 'fa-credit-card' },
  { name: 'American Express', icon: 'fa-cc-amex' },
  { name: 'Hipercard', icon: 'fa-credit-card' }
];

// card.brand vem sem padronização de caixa (ex: 'mastercard') — exibe sempre
// em title case na listagem, independente de como foi salvo.
const brandLabel = (brand: string | null | undefined) => {
  if (!brand) return 'Cartão';
  return brand.trim().toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
};

const filteredCards = computed(() => {
  let result = cards.value;

  // Filtro por busca
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase();
    result = result.filter(card => card.name.toLowerCase().includes(query));
  }

  // Ordenar: cartão principal primeiro
  result = result.sort((a, b) => {
    if (a.is_main && !b.is_main) return -1;
    if (!a.is_main && b.is_main) return 1;
    return 0;
  });

  return result;
});

const last4DigitsArray = computed({
  get: () => {
    const digits = modal.value.form.last_4_digits;
    
    // Se for string que parece JSON, fazer parse
    if (typeof digits === 'string' && digits.startsWith('[')) {
      try {
        return JSON.parse(digits);
      } catch {
        return [digits];
      }
    }
    
    // Se for array, retornar diretamente
    if (Array.isArray(digits)) {
      return digits;
    }
    
    // Se for string simples ou vazio
    return [digits || ''];
  },
  set: (value) => {
    modal.value.form.last_4_digits = value;
  }
});

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

const fetchCards = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    // Fatura do mês selecionado no carousel — não necessariamente a "open"
    // (mês passado pode estar 'closed'/'paid', mês futuro pode nem ter
    // invoice criada ainda). Sem "!inner" o join é left: o cartão aparece
    // mesmo sem invoice pro mês (invoices vem vazio), em vez de sumir da
    // lista.
    const month = selectedMonth.value.getMonth() + 1;
    const year = selectedMonth.value.getFullYear();

    const { data, error } = await supabase
      .from('credit_cards')
      .select(`
        *,
        institutions (
          name,
          slug,
          logo_base64
        ),
        invoices (
          id,
          total_amount,
          status,
          month,
          year,
          due_date,
          closing_date
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('archived', statusFilter.value === 'archived')
      .eq('invoices.month', month)
      .eq('invoices.year', year)
      .order('is_main', { ascending: false })
      .order('name', { ascending: true });

    if (error) throw error;
    cards.value = data || [];
    void fetchLimitUsage();
    void fetchPreviousInvoicesTotal();
    void fetchBenefitBalances();
    void fetchBenefitFlows();
    await fetchInvoiceBreakdowns(cards.value.map((c: any) => c.invoices?.[0]?.id).filter(Boolean));
  } catch (err) {
    console.error('Erro ao buscar cartões:', err);
  } finally {
    loading.value = false;
  }
};

// Estorno e pagamento são a mesma "forma" no banco (type='income',
// credit_card_id+invoice_id) — o que diferencia é o pagamento estar linkado
// em "transfers" (perna de uma conta pagando a fatura). Sem esse link, é
// estorno de compra (CardTransactionModal.vue).
const fetchInvoiceBreakdowns = async (invoiceIds: string[]) => {
  invoiceBreakdown.value = {};
  if (!invoiceIds.length) return;

  const { data: credits, error: creditsErr } = await supabase
    .from('transactions')
    .select('id, invoice_id, amount')
    .eq('type', 'income')
    .in('invoice_id', invoiceIds);
  if (creditsErr || !credits?.length) return;

  const creditIds = credits.map((c: any) => c.id);
  const { data: transfers } = await supabase
    .from('transfers')
    .select('destination_transaction_id')
    .in('destination_transaction_id', creditIds);
  const paidTxIds = new Set((transfers || []).map((t: any) => t.destination_transaction_id));

  const breakdown: Record<string, { paid: number; refunded: number }> = {};
  for (const c of credits) {
    if (!breakdown[c.invoice_id]) breakdown[c.invoice_id] = { paid: 0, refunded: 0 };
    if (paidTxIds.has(c.id)) {
      breakdown[c.invoice_id].paid += Number(c.amount);
    } else {
      breakdown[c.invoice_id].refunded += Number(c.amount);
    }
  }
  invoiceBreakdown.value = breakdown;
};

const getInvoiceBreakdown = (invoiceId: string | undefined) =>
  (invoiceId && invoiceBreakdown.value[invoiceId]) || { paid: 0, refunded: 0 };

const fetchInstitutions = async () => {
  try {
    const { data, error } = await supabase
      .from('institutions')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    institutions.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar instituições:', err);
  }
};

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;

  try {
    const { data, error } = await supabase
      .from('accounts')
      .select(`
        id,
        name,
        type,
        archived,
        is_default,
        institutions (
          name,
          slug,
          logo_base64
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .order('is_default', { ascending: false })
      .order('name', { ascending: true });

    if (error) throw error;
    accounts.value = data || [];
  } catch (err) {
    console.error('Erro ao buscar contas:', err);
  }
};

const filterBrands = () => {
  const search = brandSearch.value.toLowerCase();
  filteredBrands.value = brands.filter(brand => 
    brand.name.toLowerCase().includes(search)
  );
};

const selectBrand = (brand: any) => {
  modal.value.form.brand = brand.name;
  brandSearch.value = brand.name;
  showBrandDropdown.value = false;
};

const hideBrandDropdown = () => {
  setTimeout(() => {
    showBrandDropdown.value = false;
  }, 200);
};

const getBrandIcon = (brandName: string) => {
  const brand = brands.find(b => b.name === brandName);
  return brand?.icon || 'fa-credit-card';
};

// AccountPicker muda default_payment_account_id direto via v-model — esse
// watch preserva o auto-preenchimento de nome ("Cartão [Instituição]") que
// antes rolava dentro do selectAccount manual.
watch(() => modal.value.form.default_payment_account_id, (accountId) => {
  if (!accountId || modal.value.form.name.trim()) return;
  const account = accounts.value.find(a => a.id === accountId);
  if (account?.institutions?.name) {
    modal.value.form.name = `Cartão ${account.institutions.name}`;
  }
});

const getAccountName = (accountId: string | null) => {
  if (!accountId) return null;
  const account = accounts.value.find(a => a.id === accountId);
  return account?.name || null;
};


// Mês selecionado sem invoice real (join left não achou linha): mês
// passado sintetiza como "Fechada" (ciclo já passou sem gasto, mesmo
// critério do card de faturas em Invoices.vue), mês atual/futuro como
// "Aberta" (é o que vai acontecer quando a invoice de verdade existir).
const fallbackInvoiceStatus = () => {
  const now = new Date();
  const current = currentPeriod.value ?? { month: now.getMonth() + 1, year: now.getFullYear() };
  const selectedKey = selectedMonth.value.getFullYear() * 12 + selectedMonth.value.getMonth();
  const currentKey = current.year * 12 + (current.month - 1);
  return selectedKey < currentKey ? 'closed' : 'open';
};

const getInvoiceStatusText = (status: string) => {
  const statusMap: Record<string, string> = {
    'open': 'Aberta',
    'closed': 'Fechada',
    'paid': 'Paga'
  };
  return statusMap[status] || statusMap[fallbackInvoiceStatus()];
};

// ─── Linhas e resumo ─────────────────────────────────────────────────────────
interface CardRow {
  id: string;
  name: string;
  archived?: boolean;
  card_type?: 'standard' | 'benefit' | null;
  benefit_day?: number | null;
  brand?: string | null;
  last_4_digits?: string[] | string | null;
  limit_amount?: number | null;
  due_day: number;
  closing_day: number;
  closing_days_buffer?: number | null;
  is_closing_date_dynamic?: boolean | null;
  invoices?: { total_amount?: number | null; due_date?: string | null; closing_date?: string | null; status?: string | null }[];
}

const activeCards = computed(() => (filteredCards.value as CardRow[]).filter((c) => !c.archived));
// Resumo de faturas/limite/vencimentos: só cartões de crédito (benefício não
// tem dívida nem limite — aparece à parte, como saldo).
const activeCreditCards = computed(() => activeCards.value.filter((c) => !isBenefitCard(c)));
const activeBenefitCards = computed(() => activeCards.value.filter((c) => isBenefitCard(c)));

// Saldo dos cartões de benefício (créditos + estornos − despesas).
const benefitBalances = ref<Record<string, number>>({});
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
const benefitBalanceOf = (card: CardRow) => benefitBalances.value[card.id] ?? 0;

// Lista principal (faturas) sem os benefícios; eles têm a seção própria.
// Na visão de arquivados todos ficam juntos.
const mainListCards = computed(() =>
  statusFilter.value === 'archived' ? filteredCards.value : (filteredCards.value as CardRow[]).filter((c) => !isBenefitCard(c))
);
const benefitListCards = computed(() => (statusFilter.value === 'archived' ? [] : activeBenefitCards.value));

// Benefício segue o mês do calendário. Anda junto com o seletor de fatura:
// na fatura atual mostra o mês de hoje; uma fatura pra trás, o mês anterior.
const benefitMonth = computed(() => {
  const now = new Date();
  const selectedKey = selectedMonth.value.getFullYear() * 12 + selectedMonth.value.getMonth();
  const cur = currentPeriod.value;
  const baseKey = cur ? cur.year * 12 + (cur.month - 1) : now.getFullYear() * 12 + now.getMonth();
  return new Date(now.getFullYear(), now.getMonth() + (selectedKey - baseKey), 1);
});
const benefitMonthName = computed(() => benefitMonth.value.toLocaleString('pt-BR', { month: 'long', year: 'numeric' }));

// Creditado (receitas) e gasto (despesas) de cada benefício no mês.
const benefitFlows = ref<Record<string, { credited: number; spent: number }>>({});
const fetchBenefitFlows = async () => {
  const ids = activeBenefitCards.value.map((c) => c.id);
  if (!ids.length) {
    benefitFlows.value = {};
    return;
  }
  // Mesmo recorte de mês do resto do app (dia em UTC, ver utils/dateRange).
  const range = monthRange(benefitMonth.value.getFullYear(), benefitMonth.value.getMonth());
  const { data, error } = await supabase
    .from('transactions')
    .select('credit_card_id, type, amount')
    .in('credit_card_id', ids)
    .gte('date', range.start)
    .lte('date', range.end);
  if (error) {
    console.error('Erro ao somar créditos e gastos dos benefícios:', error);
    return;
  }
  const flows: Record<string, { credited: number; spent: number }> = {};
  for (const t of (data || []) as { credit_card_id: string; type: string; amount: number }[]) {
    const f = (flows[t.credit_card_id] ??= { credited: 0, spent: 0 });
    if (t.type === 'income') f.credited += Number(t.amount) || 0;
    else if (t.type === 'expense') f.spent += Number(t.amount) || 0;
  }
  benefitFlows.value = flows;
};
const benefitFlowOf = (card: CardRow) => benefitFlows.value[card.id] ?? { credited: 0, spent: 0 };
const benefitMonthPct = (card: CardRow) => {
  const { credited, spent } = benefitFlowOf(card);
  if (credited <= 0) return spent > 0 ? 100 : 0;
  return Math.min(100, Math.round((spent / credited) * 100));
};
const benefitBalancesTotal = computed(() =>
  activeBenefitCards.value.reduce((sum, c) => sum + benefitBalanceOf(c), 0)
);
// Barra: quanto do disponível do mês já foi gasto (gasto da fatura ÷ gasto + saldo).
const benefitUsedPct = (card: CardRow) => {
  const spent = Math.max(0, Number(card.invoices?.[0]?.total_amount) || 0);
  const available = spent + Math.max(0, benefitBalanceOf(card));
  return available > 0 ? Math.min(100, Math.round((spent / available) * 100)) : 0;
};

const invoiceStatusOf = (card: CardRow) => card.invoices?.[0]?.status || fallbackInvoiceStatus();

const invoiceStatusChipClass = (status: string) => ({
  open: 'bg-green-500/15 text-green-600 dark:text-green-400',
  closed: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  paid: 'bg-gray-500/15 text-gray-600 dark:text-gray-300',
}[status] ?? 'bg-green-500/15 text-green-600 dark:text-green-400');

const invoiceStatusTextClass = (status: string) => ({
  open: 'text-green-600 dark:text-green-400',
  closed: 'text-amber-600 dark:text-amber-400',
  paid: 'text-gray-600 dark:text-gray-300',
}[status] ?? 'text-green-600 dark:text-green-400');

const pad2 = (n: number) => String(n).padStart(2, '0');

// "fecha 03/10 · vence 10/10" do mês da fatura escolhida.
const invoiceDates = (card: CardRow) => {
  const month = pad2(selectedMonth.value.getMonth() + 1);
  // Benefício: fatura = mês do calendário, sem fechamento/vencimento.
  if (isBenefitCard(card)) return `mês de ${selectedMonthName.value}`;
  const due = card.invoices?.[0]?.due_date ?? undefined;
  const dueText = due ? `${due.slice(8, 10)}/${due.slice(5, 7)}` : `${pad2(card.due_day)}/${month}`;
  // Fechamento pela mesma regra do banco (dinâmico = vencimento sem ajuste
  // de dia útil − dias antes).
  const y = selectedMonth.value.getFullYear();
  const m = selectedMonth.value.getMonth() + 1;
  const rawDue = `${y}-${month}-${pad2(Math.min(card.due_day, new Date(y, m, 0).getDate()))}`;
  const closing = dayMonth(closingDate(card, y, m, rawDue, card.invoices?.[0]?.closing_date));
  return `${closing ? `fecha ${closing} · ` : ''}vence ${dueText}`;
};

const selectedMonthName = computed(() => selectedMonth.value.toLocaleString('pt-BR', { month: 'long' }));

// Limite usado de cada cartão = tudo que ainda não foi pago (faturas anteriores
// em aberto, a atual e as futuras), independente do mês escolhido no seletor.
// Cartão de benefício não tem limite (saldo pré-pago): fica de fora.
const limitUsedByCardId = ref<Record<string, number> | null>(null);

const fetchLimitUsage = async () => {
  const ids = cards.value.filter((c: any) => !isBenefitCard(c)).map((c: any) => c.id);
  if (!currentWorkspace.value || !ids.length) {
    limitUsedByCardId.value = {};
    return;
  }
  const { data, error } = await supabase
    .from('invoices')
    .select('credit_card_id, status, total_amount')
    .eq('workspace_id', currentWorkspace.value.id)
    .in('credit_card_id', ids)
    .in('status', [...LIMIT_BLOCKING_STATUSES]);
  if (error) {
    console.error('Erro ao calcular o limite usado dos cartões:', error);
    limitUsedByCardId.value = null;
    return;
  }
  limitUsedByCardId.value = limitUsedByCard(data ?? []);
};

// Enquanto não carrega (ou se falhar) cai na fatura do mês, como era antes.
const limitUsedOf = (card: any): number => {
  if (isBenefitCard(card)) return 0;
  return limitUsedByCardId.value?.[card.id] ?? (limitUsedByCardId.value ? 0 : Number(card.invoices?.[0]?.total_amount) || 0);
};

const limitUsedTotal = computed(() => activeCreditCards.value.reduce((sum: number, c) => sum + limitUsedOf(c), 0));

const invoicesTotal = computed(() =>
  activeCreditCards.value.reduce((sum: number, c) => sum + (Number(c.invoices?.[0]?.total_amount) || 0), 0)
);
const totalLimit = computed(() =>
  activeCreditCards.value.reduce((sum: number, c) => sum + (Number(c.limit_amount) || 0), 0)
);
const totalLimitPct = computed(() =>
  totalLimit.value > 0 ? Math.max(0, Math.min(100, Math.round((limitUsedTotal.value / totalLimit.value) * 100))) : 0
);

const upcomingDues = computed(() =>
  activeCreditCards.value
    .map((c) => {
      const due = c.invoices?.[0]?.due_date ?? undefined;
      const sortKey = due ?? `9999-${pad2(c.due_day)}`;
      const day = due ? `${due.slice(8, 10)}/${due.slice(5, 7)}` : `${pad2(c.due_day)}/${pad2(selectedMonth.value.getMonth() + 1)}`;
      return { id: c.id, name: c.name, day, sortKey, amount: Number(c.invoices?.[0]?.total_amount) || 0 };
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .slice(0, 4)
);

// Soma das faturas do mês anterior (mesmos cartões) para a comparação.
const previousInvoicesTotal = ref<number | null>(null);
const invoicesDelta = computed(() => {
  if (!previousInvoicesTotal.value) return 0;
  return Math.round(((invoicesTotal.value - previousInvoicesTotal.value) / previousInvoicesTotal.value) * 100);
});
const fetchPreviousInvoicesTotal = async () => {
  const ids = activeCreditCards.value.map((c) => c.id);
  if (!ids.length) {
    previousInvoicesTotal.value = null;
    return;
  }
  const prev = new Date(selectedMonth.value.getFullYear(), selectedMonth.value.getMonth() - 1, 1);
  const { data, error } = await supabase
    .from('invoices')
    .select('total_amount')
    .in('credit_card_id', ids)
    .eq('month', prev.getMonth() + 1)
    .eq('year', prev.getFullYear());
  if (error) {
    console.error('Erro ao buscar faturas do mês anterior:', error);
    previousInvoicesTotal.value = null;
    return;
  }
  const total = (data || []).reduce((sum, inv) => sum + (Number(inv.total_amount) || 0), 0);
  previousInvoicesTotal.value = total > 0 ? total : null;
};

const getLimitUsagePercentage = (card: any) => {
  const limit = card.limit_amount || 0;
  const used = limitUsedOf(card);
  if (limit === 0) return 0;
  return Math.round((used / limit) * 100);
};


const getSelectedAccount = (accountId: string | null) => {
  if (!accountId) return null;
  return accounts.value.find(a => a.id === accountId);
};

const getAccountTypeIcon = (type: string) => {
  switch (type) {
    case 'checking': return 'fa-university';
    case 'investment': return 'fa-chart-line';
    case 'cash': return 'fa-money-bill';
    default: return 'fa-university';
  }
};

const addDigits = () => {
  const currentArray = Array.isArray(modal.value.form.last_4_digits) 
    ? modal.value.form.last_4_digits 
    : [modal.value.form.last_4_digits || ''];
  
  modal.value.form.last_4_digits = [...currentArray, ''];
};

const addDigitsFromInput = () => {
  if (newDigits.value && newDigits.value.length === 4 && /^\d{4}$/.test(newDigits.value)) {
    // Garantir que last_4_digits é sempre um array
    if (!Array.isArray(modal.value.form.last_4_digits)) {
      modal.value.form.last_4_digits = [];
    }
    
    // Verificar se já existe
    if (!modal.value.form.last_4_digits.includes(newDigits.value)) {
      modal.value.form.last_4_digits.push(newDigits.value);
      newDigits.value = '';
    }
  }
};

const removeDigits = (index: number) => {
  if (Array.isArray(modal.value.form.last_4_digits)) {
    modal.value.form.last_4_digits.splice(index, 1);
  }
};

const closeModal = () => {
  modal.value.show = false;
  void router.push('/credit-cards');
};

// credit_cards.last_4_digits é text[] (físico, virtual, adicional...). O form
// guarda a lista em last4DigitsArray; aqui limpa (só 4 dígitos, sem repetir)
// e inclui o que ficou digitado no campo sem apertar Enter/Add.
const normalizeLast4Digits = (value: string | string[] | null | undefined): string[] | null => {
  const typed = /^\d{4}$/.test(newDigits.value.trim()) ? [newDigits.value.trim()] : [];
  const list = [...cardDigitsList(value), ...typed].filter((d) => /^\d{4}$/.test(d));
  const unique = [...new Set(list)];
  return unique.length ? unique : null;
};

const saveCard = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;

  try {
    const formData = modal.value.form;
    const isBenefit = formData.card_type === 'benefit';
    const selectedAccount = isBenefit ? null : getSelectedAccount(formData.default_payment_account_id ?? null);
    const derivedInstitutionId = selectedAccount?.institution_id || null;

    // Objeto comum com os novos campos (para evitar repetição)
    const commonFields = {
      name: formData.name,
      limit_amount: formData.limit_amount,
      closing_day: formData.closing_day,
      due_day: formData.due_day,
      default_payment_account_id: formData.default_payment_account_id,
      institution_id: derivedInstitutionId,
      color: formData.color,
      brand: formData.brand,
      is_main: formData.is_main,
      last_4_digits: normalizeLast4Digits(formData.last_4_digits),
      // NOVOS CAMPOS >>>
      adjust_due_date_to_business_day: formData.adjust_due_date_to_business_day,
      is_closing_date_dynamic: formData.is_closing_date_dynamic,
      closing_days_buffer: formData.closing_days_buffer
    };

    // Benefício: sem limite e sem conta de pagamento; crédito automático mensal.
    const benefitFields = {
      limit_amount: 0,
      default_payment_account_id: null,
      benefit_amount: formData.benefit_amount || 0,
      benefit_day: formData.benefit_day,
      benefit_adjust_to_business_day: formData.benefit_adjust_to_business_day,
    };

    if (modal.value.isEdit) {
      // ===========================================
      // EDIÇÃO: Update direto
      // ===========================================
      const { error } = await supabase
        .from('credit_cards')
        .update(isBenefit ? { ...commonFields, ...benefitFields } : commonFields)
        .eq('id', modal.value.cardId);

      if (error) throw error;

    } else if (isBenefit) {
      const { error } = await supabase.rpc('create_benefit_credit_card', {
        p: {
          workspace_id: currentWorkspace.value.id,
          name: commonFields.name,
          brand: commonFields.brand || 'outros',
          color: commonFields.color || '#000000',
          closing_day: commonFields.closing_day,
          due_day: commonFields.due_day,
          adjust_due_date_to_business_day: commonFields.adjust_due_date_to_business_day || false,
          is_closing_date_dynamic: commonFields.is_closing_date_dynamic || false,
          closing_days_buffer: commonFields.closing_days_buffer || null,
          is_main: commonFields.is_main || false,
          last_4_digits: commonFields.last_4_digits,
          benefit_amount: benefitFields.benefit_amount,
          benefit_day: benefitFields.benefit_day,
          benefit_adjust_to_business_day: benefitFields.benefit_adjust_to_business_day,
          initial_balance: formData.initial_balance || 0,
        },
      });

      if (error) throw error;

    } else {
      // ===========================================
      // CRIAÇÃO: Via RPC Atualizada
      // ===========================================
      const { error } = await supabase.rpc('create_credit_card_complete', {
        p_name: commonFields.name,
        p_workspace_id: currentWorkspace.value.id,
        p_institution_id: commonFields.institution_id,
        p_limit_amount: commonFields.limit_amount,
        p_closing_day: commonFields.closing_day,
        p_due_day: commonFields.due_day,
        p_default_payment_account_id: commonFields.default_payment_account_id,
        p_color: commonFields.color || '#000000',
        p_brand: commonFields.brand || 'outros',
        p_is_main: commonFields.is_main || false,
        p_last_4_digits: commonFields.last_4_digits?.join(',') ?? null,
        p_initial_balance: formData.initial_balance || 0,
        
        // NOVOS PARÂMETROS ENVIADOS AQUI >>>
        p_adjust_due_date_to_business_day: commonFields.adjust_due_date_to_business_day || false,
        p_is_closing_date_dynamic: commonFields.is_closing_date_dynamic || false,
        p_closing_days_buffer: commonFields.closing_days_buffer || null
      });

      if (error) throw error;
    }

    await fetchCards();
    closeModal();

  } catch (err: any) {
    console.error('Erro ao salvar cartão:', err);
    toastError('Erro ao salvar cartão: ' + (err.message || 'Erro desconhecido'));
  } finally {
    modal.value.loading = false;
  }
};

const openCreateModal = () => {
  void router.push('/credit-cards/new');
};

const openEditModal = (card: any) => {
  void router.push(`/credit-cards/edit/${card.id}`);
};

const goToInvoices = (cardId: string) => {
  void router.push(`/credit-cards/${cardId}/invoices`);
};

const goToStatement = (card: any) => {
  const invoiceId = card?.invoices?.[0]?.id;
  if (invoiceId) {
    void router.push(`/credit-cards/${card.id}/statement?invoice=${invoiceId}`);
    return;
  }
  // Sem fatura no mês do carousel — ainda assim abre o extrato no contexto
  // daquele mês/ano pra tela mostrar empty state coerente.
  const month = selectedMonth.value.getMonth() + 1;
  const year = selectedMonth.value.getFullYear();
  void router.push(`/credit-cards/${card.id}/statement?month=${month}&year=${year}`);
};

// Benefício: o "mês" dele é o do calendário (o mesmo da seção Benefícios),
// não o mês da fatura selecionada no topo.
const goToBenefitStatement = (card: { id: string }) => {
  const d = benefitMonth.value;
  void router.push(`/credit-cards/${card.id}/statement?month=${d.getMonth() + 1}&year=${d.getFullYear()}`);
};

const goToAccount = (accountId: string) => {
  const account = accounts.value.find(a => a.id === accountId);
  if (account) {
    void router.push(`/accounts?search=${encodeURIComponent(account.name)}`);
  }
};

const addExpense = (cardId: string) => {
  activeAddDropdown.value = null;
  openCardTransactionModal('expense', cardId);
};

const addRefund = (cardId: string) => {
  activeAddDropdown.value = null;
  openCardTransactionModal('income', cardId);
};


const openCardTransactionModal = (type: 'expense' | 'income', presetCardId?: string) => {
  cardTransactionType.value = type;
  cardTransactionPresetId.value = presetCardId;
  showCardTransactionModal.value = true;
};

const openNewCardTransaction = (type: 'expense' | 'income') => {
  openCardTransactionModal(type);
};

const closeCardTransactionModal = () => {
  showCardTransactionModal.value = false;
  cardTransactionPresetId.value = undefined;
  cardTransactionPrefilledAmount.value = undefined;
  cardTransactionPrefilledDescription.value = undefined;
};

const handleCardTransactionSaved = () => {
  showCardTransactionModal.value = false;
  cardTransactionPresetId.value = undefined;
  cardTransactionPrefilledAmount.value = undefined;
  cardTransactionPrefilledDescription.value = undefined;
  void fetchCards();
};

const adjustBenefitBalance = (cardId: string) => {
  activeActionsDropdown.value = null;
  const card = (cards.value as CardRow[]).find((c) => c.id === cardId);
  if (!card) return;
  adjustBenefitBalanceModal.value = { show: true, card };
};

const closeAdjustBenefitBalanceModal = () => {
  adjustBenefitBalanceModal.value = { show: false, card: null };
};

const handleAdjustBenefitBalanceSave = async ({ option, diff: rawDiff }: BalanceAdjustmentPayload) => {
  const card = adjustBenefitBalanceModal.value.card;
  if (!card || !currentWorkspace.value) return;
  const diff = Math.round(rawDiff * 100) / 100;

  if (option === 'manual') {
    cardTransactionPresetId.value = card.id;
    cardTransactionPrefilledAmount.value = Math.abs(diff);
    cardTransactionPrefilledDescription.value = 'Ajuste de Saldo';
    cardTransactionType.value = diff >= 0 ? 'income' : 'expense';
    showCardTransactionModal.value = true;
    closeAdjustBenefitBalanceModal();
    return;
  }

  if (option === 'initial') {
    if (Math.abs(diff) < 0.005) {
      closeAdjustBenefitBalanceModal();
      return;
    }
    adjustBenefitBalanceLoading.value = true;
    try {
      // A "conta" do cartão de benefício não tem coluna de saldo inicial —
      // o saldo inicial É a 1ª transação de crédito (income, sem fatura,
      // categoria "Crédito de Benefício"/"Saldo inicial"). Corrige nela em
      // vez de empilhar mais um ajuste.
      const { data: initialTx, error: findErr } = await supabase
        .from('transactions')
        .select('id, amount')
        .eq('credit_card_id', card.id)
        .is('invoice_id', null)
        .eq('type', 'income')
        .eq('merchant_name', 'Saldo inicial')
        .order('date', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (findErr) throw findErr;

      if (initialTx) {
        const newAmount = Math.round((Number(initialTx.amount) + diff) * 100) / 100;
        if (newAmount < 0.005) {
          toastError('O saldo inicial não pode ficar negativo — apague a transação "Saldo inicial" no extrato se quiser zerá-lo.');
          return;
        }
        const { error } = await supabase.from('transactions').update({ amount: newAmount }).eq('id', initialTx.id);
        if (error) throw error;
      } else if (diff > 0) {
        const { data: benefitCategory } = await supabase
          .from('categories')
          .select('id')
          .is('workspace_id', null)
          .eq('type', 'income')
          .eq('name', 'Crédito de Benefício')
          .maybeSingle();
        const { error } = await supabase.from('transactions').insert({
          workspace_id: currentWorkspace.value.id,
          credit_card_id: card.id,
          invoice_id: null,
          amount: diff,
          type: 'income',
          category_id: benefitCategory?.id || null,
          merchant_name: 'Saldo inicial',
          date: new Date().toISOString(),
          done: true,
        });
        if (error) throw error;
      } else {
        toastError('Este cartão não tem transação de saldo inicial pra reduzir.');
        return;
      }
      toastSuccess('Saldo inicial atualizado!');
      closeAdjustBenefitBalanceModal();
      void fetchCards();
      void fetchBenefitBalances();
    } catch (err: unknown) {
      toastError(err instanceof Error ? err.message : 'Erro ao alterar saldo inicial.');
    } finally {
      adjustBenefitBalanceLoading.value = false;
    }
    return;
  }

  if (Math.abs(diff) < 0.005) {
    closeAdjustBenefitBalanceModal();
    return;
  }

  adjustBenefitBalanceLoading.value = true;
  try {
    // Saldo maior do que o calculado = faltou lançar um crédito/estorno
    // (income); saldo menor = faltou lançar uma despesa (expense) — a
    // trava do banco recusa se isso deixar o saldo negativo.
    const adjustType = diff >= 0 ? 'income' : 'expense';
    const { data: invoiceId, error: invErr } = await supabase.rpc('get_or_create_invoice_for_card', {
      p_card_id: card.id,
      p_date: new Date().toISOString().split('T')[0],
    });
    if (invErr) throw invErr;
    const { data: adjustCategory } = await supabase
      .from('categories')
      .select('id')
      .is('workspace_id', null)
      .eq('type', adjustType)
      .eq('name', 'Ajuste de Saldo')
      .maybeSingle();
    const { error } = await supabase.from('transactions').insert({
      workspace_id: currentWorkspace.value.id,
      credit_card_id: card.id,
      invoice_id: invoiceId,
      amount: Math.abs(diff),
      type: adjustType,
      category_id: adjustCategory?.id || null,
      merchant_name: 'Ajuste de Saldo',
      date: new Date().toISOString(),
      done: true,
    });
    if (error) throw error;
    // Fatura soma despesa sem sinal e abate income (mesma regra do resto do
    // app) — despesa de ajuste soma, income de ajuste abate.
    const { data: currentInvoice } = await supabase.from('invoices').select('total_amount').eq('id', invoiceId).single();
    const invoiceDelta = adjustType === 'expense' ? Math.abs(diff) : -Math.abs(diff);
    await supabase.from('invoices').update({ total_amount: (Number(currentInvoice?.total_amount) || 0) + invoiceDelta }).eq('id', invoiceId);
    toastSuccess('Saldo reajustado com sucesso!');
    closeAdjustBenefitBalanceModal();
    void fetchCards();
    void fetchBenefitBalances();
  } catch (err: unknown) {
    toastError(err instanceof Error ? err.message : 'Erro ao reajustar saldo.');
  } finally {
    adjustBenefitBalanceLoading.value = false;
  }
};

const adjustInvoice = (cardId: string) => {
  activeActionsDropdown.value = null;
  const card = cards.value.find((c: any) => c.id === cardId);
  if (!card) return;
  adjustInvoiceModal.value = { show: true, card };
};

const closeAdjustInvoiceModal = () => {
  adjustInvoiceModal.value = { show: false, card: null };
};

const handleAdjustInvoiceSave = async ({ option, newBalance, diff }: BalanceAdjustmentPayload) => {
  const card = adjustInvoiceModal.value.card;
  const invoice = card?.invoices?.[0];
  if (!card || !invoice) {
    toastError('Não há fatura pro mês selecionado nesta tela — mude o mês no carrossel antes de reajustar.');
    closeAdjustInvoiceModal();
    return;
  }

  // "Eu mesmo quero criar" — devolve o controle pro usuário no
  // CardTransactionModal, já com o cartão e o valor/descrição preenchidos.
  if (option === 'manual') {
    cardTransactionPresetId.value = card.id;
    cardTransactionPrefilledAmount.value = Math.abs(diff);
    cardTransactionPrefilledDescription.value = 'Ajuste de Fatura';
    cardTransactionType.value = diff >= 0 ? 'expense' : 'income';
    showCardTransactionModal.value = true;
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
      // Fatura devendo mais (diff >= 0) = despesa que faltou lançar;
      // devendo menos (diff < 0) = estorno que faltou lançar.
      const adjustType = diff >= 0 ? 'expense' : 'income';
      const { data: adjustCategory } = await supabase
        .from('categories')
        .select('id')
        .is('workspace_id', null)
        .eq('type', adjustType)
        .eq('name', 'Ajuste de Saldo')
        .maybeSingle();
      const { error } = await supabase.from('transactions').insert({
        workspace_id: currentWorkspace.value.id,
        credit_card_id: card.id,
        invoice_id: invoice.id,
        amount: Math.abs(diff),
        type: adjustType,
        category_id: adjustCategory?.id || null,
        merchant_name: 'Ajuste de Fatura',
        date: new Date().toISOString(),
        done: true,
      });
      if (error) throw error;
      const { error: updErr } = await supabase
        .from('invoices')
        .update({ total_amount: newBalance })
        .eq('id', invoice.id);
      if (updErr) throw updErr;
    }
    toastSuccess('Fatura reajustada com sucesso!');
    closeAdjustInvoiceModal();
    void fetchCards();
  } catch (err: any) {
    toastError(err?.message || 'Erro ao reajustar fatura.');
  } finally {
    adjustInvoiceLoading.value = false;
  }
};

const openRegisterPayment = (cardId: string) => {
  activeActionsDropdown.value = null;
  const card = cards.value.find((c: any) => c.id === cardId);
  const invoice = card?.invoices?.[0];
  if (!card || !invoice) {
    toastError('Não há fatura pro mês selecionado nesta tela — mude o mês no carrossel antes de registrar pagamento.');
    return;
  }
  registerPaymentModal.value = { show: true, card, invoice };
};

const closeRegisterPaymentModal = () => {
  registerPaymentModal.value = { show: false, card: null, invoice: null };
};

const handleGoToParcelarFromPayment = () => {
  const { card, invoice } = registerPaymentModal.value;
  closeRegisterPaymentModal();
  openParcelarFatura(card, invoice);
};

const handleRegisterPaymentSaved = () => {
  closeRegisterPaymentModal();
  void fetchCards();
};

const openParcelarFatura = (card: any, invoice: any) => {
  parcelarFaturaModal.value = { show: true, card, invoice };
};

const closeParcelarFaturaModal = () => {
  parcelarFaturaModal.value = { show: false, card: null, invoice: null };
};

const handleParcelarFaturaSaved = () => {
  closeParcelarFaturaModal();
  void fetchCards();
};

const installInvoice = (cardId: string) => {
  activeActionsDropdown.value = null;
  const card = cards.value.find((c: any) => c.id === cardId);
  const invoice = card?.invoices?.[0];
  if (!card || !invoice) {
    toastError('Não há fatura pro mês selecionado nesta tela — mude o mês no carrossel antes de parcelar.');
    return;
  }
  openParcelarFatura(card, invoice);
};

const invoiceHistory = (cardId: string) => {
  activeActionsDropdown.value = null;
  goToInvoices(cardId);
};

// Gráficos: ainda não implementado, botão escondido por enquanto (ver template).
// const showCharts = (cardId: string) => {
//   console.log('Gráficos para cartão:', cardId);
//   activeActionsDropdown.value = null;
// };

const confirmDelete = (card: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    card
  };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.card = null;
};

const deleteCard = async () => {
  if (!deleteModal.value.card) return;

  deleteModal.value.loading = true;
  
  try {
    // Basta deletar o cartão. O SQL cuidará do resto (faturas e transações).
    const { error } = await supabase
      .from('credit_cards')
      .delete()
      .eq('id', deleteModal.value.card.id);

    if (error) throw error;

    toastSuccess('Cartão removido com sucesso');
    closeDeleteModal();
    await fetchCards();
  } catch (error: any) {
    console.error('Erro ao excluir cartão:', error);
    toastError('Erro ao excluir cartão: ' + (error.message || 'Erro desconhecido'));
  } finally {
    deleteModal.value.loading = false;
  }
};

const confirmArchive = (card: any) => {
  archiveModal.value = {
    show: true,
    loading: false,
    card
  };
  activeActionsDropdown.value = null;
};

const closeArchiveModal = () => {
  archiveModal.value.show = false;
  archiveModal.value.card = null;
};

const archiveCard = async () => {
  if (!archiveModal.value.card) return;

  archiveModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('credit_cards')
      .update({ archived: true, archived_at: new Date().toISOString() })
      .eq('id', archiveModal.value.card.id);

    if (error) throw error;

    toastSuccess('Cartão arquivado com sucesso');
    closeArchiveModal();
    await fetchCards();
  } catch (error: any) {
    console.error('Erro ao arquivar cartão:', error);
    toastError('Erro ao arquivar cartão: ' + (error.message || 'Erro desconhecido'));
  } finally {
    archiveModal.value.loading = false;
  }
};

const unarchiveCard = async (card: any) => {
  activeActionsDropdown.value = null;
  try {
    const { error } = await supabase
      .from('credit_cards')
      .update({ archived: false, archived_at: null })
      .eq('id', card.id);

    if (error) throw error;

    toastSuccess('Cartão desarquivado com sucesso');
    await fetchCards();
  } catch (error: any) {
    console.error('Erro ao desarquivar cartão:', error);
    toastError('Erro ao desarquivar cartão: ' + (error.message || 'Erro desconhecido'));
  }
};

const formatArchivedDate = (isoDate: string | null) => {
  if (!isoDate) return '';
  return new Date(isoDate).toLocaleDateString('pt-BR');
};

onMounted(() => {
  if (currentWorkspace.value) {
    void initCards();
    void fetchInstitutions();
    void fetchAccounts();
  }
  
  // Inicializar lista de bandeiras
  filteredBrands.value = brands;

  // Verificar rota inicial para abrir modal se necessário
  if (route.path === '/credit-cards/new') {
    brandSearch.value = '';
    newDigits.value = '';
    modal.value = {
      show: true,
      loading: false,
      isEdit: false,
      cardId: null,
      form: {
        name: '',
        limit_amount: 0,
        closing_day: 1,
        due_day: 1,
        last_4_digits: '',
        brand: '',
        is_main: false,
        institution_id: null,
        default_payment_account_id: null,
        adjust_due_date_to_business_day: true,
        is_closing_date_dynamic: false,
        closing_days_buffer: null,
        initial_balance: 0,
        ...emptyBenefitFields()
      }
    };
  } else if (route.path.startsWith('/credit-cards/edit/')) {
    const cardId = route.path.split('/').pop();
    if (cardId) {
      // Aguardar cartões serem carregados para processar edição
      setTimeout(() => {
        const card = cards.value.find(c => c.id === cardId);
        if (card) {
          openEditCardModal(card);
        }
      }, 100);
    }
  }
});

// Watcher para buscar cartões quando workspace for carregado
watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) {
    void initCards();
    void fetchInstitutions();
    void fetchAccounts();
  }
});

// Recarrega a fatura exibida quando o usuário troca de mês no carousel
watch(selectedMonth, () => {
  void fetchCards();
});

watch(statusFilter, () => {
  void fetchCards();
});

// Watcher para controlar modal via rotas
watch(() => route.path, (newPath) => {
  syncViewModalWithRoute();
  if (newPath === '/credit-cards/new') {
    brandSearch.value = '';
    newDigits.value = '';
    modal.value = {
      show: true,
      loading: false,
      isEdit: false,
      cardId: null,
      form: {
        name: '',
        limit_amount: 0,
        closing_day: 1,
        due_day: 1,
        last_4_digits: '',
        is_main: false,
        institution_id: null,
        adjust_due_date_to_business_day: true,
        is_closing_date_dynamic: false,
        closing_days_buffer: null,
        initial_balance: 0,
        ...emptyBenefitFields()
      }
    };
  } else if (newPath.startsWith('/credit-cards/edit/')) {
    const cardId = newPath.split('/').pop();
    if (cardId && cards.value.length > 0) {
      const card = cards.value.find(c => c.id === cardId);
      if (card) {
        openEditCardModal(card);
      }
    }
  } else if (newPath === '/credit-cards') {
    modal.value.show = false;
  }
});

// Watcher para processar rota de edição quando cartões são carregados
watch(cards, async () => {
  syncViewModalWithRoute();
  if (route.path.startsWith('/credit-cards/edit/')) {
    const cardId = route.path.split('/').pop();
    if (cardId && cards.value.length > 0) {
      const card = cards.value.find(c => c.id === cardId);
      if (card) {
        openEditCardModal(card);
      }
    } else if (cardId && cards.value.length === 0) {
      // Aguardar cartões serem carregados
      await fetchCards();
    }
  }
});
</script>
<style scoped>
/* Remove incrementadores dos campos numéricos */
input[type="number"]::-webkit-outer-spin-button,
input[type="number"]::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

input[type="number"] {
  -moz-appearance: textfield;
}
</style>
