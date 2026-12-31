<template>
  <AdminLayout>
    <PageBreadcrumb :pageTitle="currentPageTitle">
      <MonthCarousel v-model="selectedMonth" full-width />
      <template #actions>
        <PageAddButton
          label="Novo"
          :items="[
            { label: 'Receita', tone: 'income', action: () => openNewIncome() },
            { label: 'Despesa', tone: 'expense', action: () => openNewExpense() },
            { label: 'Transferência', tone: 'transfer', action: () => openNewTransfer() },
            { label: 'Nova conta', action: () => openCreateModal() },
            { label: 'Novo grupo de contas', action: () => openGroupModal(null) },
          ]"
        />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <!-- Header com busca e filtros -->
      <div class="mb-6 space-y-4">
        <div class="flex flex-col-reverse sm:flex-row gap-3 sm:items-center justify-between">
          <p class="text-sm text-gray-500 dark:text-gray-400">
            Gerencie suas contas bancárias, investimentos e dinheiro.
          </p>
          <button
            class="hidden"
          >
          </button>
        </div>

        <!-- Filtros e Busca -->
        <div class="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <!-- Filtros (Tipos de Conta) -->
          <div class="flex flex-wrap gap-2 w-full sm:w-auto">
            <button
              v-for="type in accountTypes"
              :key="type.value"
              @click="toggleFilter(type.value)"
              :class="[
                'flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-colors border flex-1 sm:flex-initial whitespace-nowrap',
                activeFilters.includes(type.value)
                  ? 'bg-brand-50, border-brand-200 text-brand-700 dark:bg-brand-900/20 dark:border-brand-800 dark:text-brand-300'
                  : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-700'
              ]"
            >
              <VIcon :name="type.icon" class="w-3.5 h-3.5" />
              {{ type.label }}
            </button>
          </div>

          <!-- Busca + Toggle Ativas/Arquivadas -->
          <div class="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:max-w-md">
            <div class="relative flex-1">
              <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input aria-label="Buscar conta"
                v-model="searchQuery"
                type="text"
                placeholder="Buscar conta..."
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
              :title="statusFilter === 'archived' ? 'Mostrando arquivadas — clique para ver ativas' : 'Ver contas arquivadas'"
            >
              <ArchiveIcon class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <!-- Resumo: saldo somado, mês e onde está o dinheiro -->
      <section
        v-if="!loading && filteredAccounts.length > 0"
        aria-label="Resumo das contas"
        class="mb-5 grid grid-cols-1 border-y border-gray-200 dark:border-white/[0.07] sm:grid-cols-[1fr_1fr_1.6fr]"
      >
        <div class="flex flex-col gap-1 py-3 sm:gap-1.5 sm:py-4 sm:pr-6">
          <span class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saldo em todas as contas</span>
          <span class="flex items-center gap-2">
            <span class="text-[22px] font-semibold tabular-nums tracking-tight sm:text-2xl" :class="totalBalance < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">
              {{ isBalanceRevealed('total') ? formatCurrency(totalBalance) : '••••••' }}
            </span>
            <button
              v-if="!showBalances"
              type="button"
              class="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              :aria-label="isBalanceRevealed('total') ? 'Ocultar saldo' : 'Exibir saldo'"
              @click="toggleBalanceReveal('total')"
            >
              <VIcon :name="isBalanceRevealed('total') ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </span>
          <span v-if="isBalanceRevealed('total') && totalProjected !== totalBalance" class="text-xs text-gray-500 dark:text-gray-400">
            Fim do mês, com pendentes: <strong class="tabular-nums text-amber-600 dark:text-amber-400">{{ formatCurrency(totalProjected) }}</strong>
          </span>
          <span v-if="excludedCount" class="text-xs text-gray-400">{{ excludedCount }} {{ excludedCount === 1 ? 'conta fora dos totais' : 'contas fora dos totais' }}</span>
        </div>

        <dl class="grid grid-cols-3 gap-2 border-t border-gray-200 py-3 text-sm tabular-nums dark:border-white/[0.07] sm:flex sm:flex-col sm:justify-center sm:gap-1.5 sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
          <div class="sm:flex sm:justify-between">
            <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Início do mês</dt>
            <dd class="text-gray-900 dark:text-white">{{ isBalanceRevealed('total') ? formatCurrency(totalStart) : '••••' }}</dd>
          </div>
          <div class="sm:flex sm:justify-between">
            <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Entrou</dt>
            <dd class="text-green-600 dark:text-green-400">{{ isBalanceRevealed('total') ? `+ ${formatCurrency(totalInflow)}` : '••••' }}</dd>
          </div>
          <div class="sm:flex sm:justify-between">
            <dt class="text-xs text-gray-500 dark:text-gray-400 sm:text-sm">Saiu</dt>
            <dd class="text-red-500 dark:text-red-400">{{ isBalanceRevealed('total') ? `− ${formatCurrency(totalOutflow)}` : '••••' }}</dd>
          </div>
        </dl>

        <div v-if="balanceSlices.length" class="hidden flex-col justify-center gap-2.5 border-l border-gray-200 py-4 pl-6 dark:border-white/[0.07] sm:flex">
          <span class="text-sm text-gray-500 dark:text-gray-400">Onde está o dinheiro</span>
          <span class="flex h-2 gap-0.5 overflow-hidden rounded-full">
            <span v-for="slice in balanceSlices" :key="slice.id" :style="{ width: `${slice.pct}%`, background: slice.color }"></span>
          </span>
          <div class="flex flex-wrap gap-1.5">
            <span v-for="slice in balanceSlices" :key="slice.id" class="flex h-8 items-center gap-1.5 rounded-full border border-gray-200 px-2.5 text-xs text-gray-800 dark:border-white/[0.1] dark:text-gray-100">
              <span class="h-2 w-2 rounded-full" :style="{ background: slice.color }"></span>
              {{ slice.name }} <span class="text-gray-500 dark:text-gray-400">{{ slice.pct }}%</span>
            </span>
          </div>
        </div>
      </section>

      <!-- Carregando: linhas-esqueleto -->
      <div v-if="loading" class="space-y-3" aria-busy="true" aria-label="Carregando contas">
        <div v-for="n in 4" :key="n" class="grid grid-cols-[2.75rem_1fr_6rem] items-center gap-3 py-2">
          <span class="h-11 w-11 rounded-xl bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
          <span class="space-y-2"><span class="block h-2.5 w-1/2 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span><span class="block h-2 w-1/4 rounded bg-gray-100 dark:bg-white/[0.04]"></span></span>
          <span class="h-3 rounded bg-gray-200 dark:bg-white/[0.06] animate-pulse"></span>
        </div>
      </div>

      <!-- Lista de contas -->
      <div v-else-if="filteredAccounts.length > 0">
        <div v-if="groupIds.length" class="mb-2 flex justify-end">
          <button
            type="button"
            class="h-11 rounded-lg px-3 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/[0.05]"
            @click="toggleAllGroups"
          >
            {{ allGroupsOpen ? 'Recolher grupos' : 'Expandir grupos' }}
          </button>
        </div>
        <div class="hidden grid-cols-[2.75rem_1.4fr_1fr_1fr_11rem_5.5rem] gap-4 border-b border-gray-200 px-1 pb-2 text-xs text-gray-500 dark:border-white/[0.07] dark:text-gray-400 md:grid">
          <span></span><span>Conta</span><span class="text-right">Entrou no mês</span><span class="text-right">Saiu no mês</span><span class="text-right">Saldo</span><span></span>
        </div>
        <template v-for="{ key, entry, account, child } in listRows" :key="key">
        <!-- Grupo: soma das contas; clicar abre a lista delas -->
        <div
          v-if="!account"
          role="button"
          tabindex="0"
          :aria-expanded="isGroupOpen(entry)"
          :aria-label="`Grupo ${entry.name}`"
          class="grid cursor-pointer grid-cols-[2.75rem_1fr_auto_auto] items-center gap-3 border-b border-gray-100 px-1 py-3.5 transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:border-white/[0.04] dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03] md:grid-cols-[2.75rem_1.4fr_1fr_1fr_11rem_5.5rem] md:gap-4"
          @click="toggleGroup(entry)"
          @keydown.enter.self="toggleGroup(entry)"
          @keydown.space.self.prevent="toggleGroup(entry)"
        >
          <span class="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-gray-100 text-base font-bold text-gray-600 dark:bg-white/[0.06] dark:text-gray-200">
            <InstitutionLogo v-if="groupLogo(entry)" :src="groupLogo(entry)!" class="h-full w-full" />
            <template v-else>{{ entry.name.charAt(0).toUpperCase() }}</template>
          </span>

          <div class="min-w-0">
            <p class="flex min-w-0 items-center gap-1.5">
              <span class="truncate text-[15px] font-semibold text-gray-900 dark:text-white">{{ entry.name }}</span>
              <svg class="size-4 shrink-0 text-gray-400 transition-transform motion-reduce:transition-none" :class="{ 'rotate-180': isGroupOpen(entry) }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </p>
            <p class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">{{ groupSubtitle(entry.accounts, groupSize(entry.id)) }}</p>
          </div>

          <span class="hidden text-right text-sm tabular-nums text-green-600 dark:text-green-400 md:block">{{ sumGroup(entry, accountInflow) ? (isBalanceRevealed(entry.id) ? `+ ${formatCurrency(sumGroup(entry, accountInflow))}` : '••••') : '—' }}</span>
          <span class="hidden text-right text-sm tabular-nums text-red-500 dark:text-red-400 md:block">{{ sumGroup(entry, accountOutflow) ? (isBalanceRevealed(entry.id) ? `− ${formatCurrency(sumGroup(entry, accountOutflow))}` : '••••') : '—' }}</span>

          <span class="flex flex-col items-end">
            <span class="flex items-center gap-1">
              <span class="whitespace-nowrap text-[15px] font-semibold tabular-nums sm:text-base" :class="sumGroup(entry, getMonthlyBalance) < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">
                {{ isBalanceRevealed(entry.id) ? formatCurrency(sumGroup(entry, getMonthlyBalance)) : '••••••' }}
              </span>
              <button
                v-if="!showBalances"
                type="button"
                class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                :aria-label="isBalanceRevealed(entry.id) ? 'Ocultar saldo' : 'Exibir saldo'"
                @click.stop="toggleBalanceReveal(entry.id)"
              >
                <VIcon :name="isBalanceRevealed(entry.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </span>
            <span v-if="isBalanceRevealed(entry.id)" class="whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">
              previsto {{ formatCurrency(sumGroup(entry, getMonthlyProjected)) }}
            </span>
          </span>

          <span class="flex min-w-9 justify-end" @click.stop>
            <DropdownMenu
              v-role="'finance'"
              button-class="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
              menu-class="absolute right-0 top-full mt-1 w-56 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-10 overflow-hidden"
            >
              <template #icon>
                <span class="sr-only">Ações do grupo {{ entry.name }}</span>
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                </svg>
              </template>
              <template #menu>
                <button
                  type="button"
                  class="w-full px-4 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
                  @click.stop="openGroupModal(entry.group)"
                >
                  Editar grupo
                </button>
                <button
                  type="button"
                  class="w-full px-4 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
                  @click.stop="ungroup(entry.id)"
                >
                  Desfazer grupo
                  <span class="block text-xs text-gray-500 dark:text-gray-400">As contas continuam na lista</span>
                </button>
              </template>
            </DropdownMenu>
          </span>
        </div>
        <div
          v-else
          role="button"
          tabindex="0"
          :aria-label="`Detalhes de ${account.name}`"
          class="grid cursor-pointer grid-cols-[2.75rem_1fr_auto_auto] items-center gap-3 border-b border-gray-100 px-1 transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:border-white/[0.04] dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03] md:grid-cols-[2.75rem_1.4fr_1fr_1fr_11rem_5.5rem] md:gap-4"
          :class="child ? 'bg-gray-50/70 py-2.5 dark:bg-white/[0.02]' : 'py-3.5'"
          @click="openViewModal(account)"
          @keydown.enter="openViewModal(account)"
        >
          <span
            class="flex items-center justify-center overflow-hidden bg-gray-100 font-bold text-gray-600 dark:bg-white/[0.06] dark:text-gray-200"
            :class="child ? 'relative left-3 h-8 w-8 justify-self-end rounded-lg text-xs' : 'h-11 w-11 rounded-xl text-base'"
          >
            <InstitutionLogo v-if="account.institutions?.logo_base64" :src="account.institutions.logo_base64" class="h-full w-full" />
            <template v-else>{{ account.name.charAt(0).toUpperCase() }}</template>
          </span>

          <div class="min-w-0" :class="{ 'pl-3': child }">
            <p class="flex min-w-0 items-center gap-2">
              <span class="truncate text-[15px] font-semibold text-gray-900 dark:text-white">{{ account.name }}</span>
              <span v-if="account.is_default" class="shrink-0 rounded-full bg-brand-500/10 px-2 py-px text-[11px] font-semibold text-brand-700 dark:text-brand-300">Principal</span>
            </p>
            <p class="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
              {{ getTypeLabel(account.type) }}<template v-if="account.exclude_from_totals"> · fora dos totais</template><template v-if="account.archived"> · arquivada em {{ formatArchivedDate(account.archived_at) }}</template>
            </p>
          </div>

          <span class="hidden text-right text-sm tabular-nums text-green-600 dark:text-green-400 md:block">{{ accountInflow(account.id) ? (isBalanceRevealed(account.id) ? `+ ${formatCurrency(accountInflow(account.id))}` : '••••') : '—' }}</span>
          <span class="hidden text-right text-sm tabular-nums text-red-500 dark:text-red-400 md:block">{{ accountOutflow(account.id) ? (isBalanceRevealed(account.id) ? `− ${formatCurrency(accountOutflow(account.id))}` : '••••') : '—' }}</span>

          <span class="flex flex-col items-end">
            <span class="flex items-center gap-1">
              <span class="whitespace-nowrap text-[15px] font-semibold tabular-nums sm:text-base" :class="getMonthlyBalance(account.id) < 0 ? 'text-red-500 dark:text-red-400' : 'text-gray-900 dark:text-white'">
                {{ isBalanceRevealed(account.id) ? formatCurrency(getMonthlyBalance(account.id)) : '••••••' }}
              </span>
              <button
                v-if="!showBalances"
                type="button"
                class="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
                :aria-label="isBalanceRevealed(account.id) ? 'Ocultar saldo' : 'Exibir saldo'"
                @click.stop="toggleBalanceReveal(account.id)"
              >
                <VIcon :name="isBalanceRevealed(account.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-3.5" />
              </button>
            </span>
            <span v-if="isBalanceRevealed(account.id) && !account.archived" class="whitespace-nowrap text-xs text-gray-500 dark:text-gray-400">
              previsto {{ formatCurrency(getMonthlyProjected(account.id)) }}
            </span>
          </span>

          <span class="flex justify-end gap-1" @click.stop>
            <button
              v-if="!account.archived"
              type="button"
              title="Extrato"
              aria-label="Extrato"
              class="hidden h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-gray-500 hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white md:flex"
              @click="goToAccountTransactions(account, '/transactions/statement')"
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
                    @click.stop="openViewModal(account)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <VIcon name="fa-eye" class="w-4 h-4" />
                    Ver detalhes
                  </button>
                  <template v-if="!account.archived">
                    <button
                      @click.stop="goToAccountTransactions(account, '/transactions/statement')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-file-alt" class="w-4 h-4" />
                      Extrato
                    </button>
                    <button v-role="'finance'"
                      @click.stop="goToAccountTransactions(account, '/transactions/income')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-plus-circle" class="w-4 h-4" />
                      Receita
                    </button>
                    <button v-role="'finance'"
                      @click.stop="goToAccountTransactions(account, '/transactions/expense')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-minus-circle" class="w-4 h-4" />
                      Despesa
                    </button>
                    <button v-role="'finance'"
                      @click.stop="goToAccountTransactions(account, '/transactions/transfer')"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-share" class="w-4 h-4" />
                      Transferência
                    </button>
                    <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                    <button v-role="'finance'"
                      @click.stop="openAdjustBalanceModal(account)"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <VIcon name="fa-balance-scale" class="w-4 h-4" />
                      Reajustar Saldo
                    </button>
                    <div class="border-t border-gray-200 dark:border-gray-700 my-1"></div>
                    <button v-role="'finance'"
                      @click.stop="openEditModal(account)"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      Editar
                    </button>
                    <button v-role="'finance'"
                      @click.stop="confirmArchive(account)"
                      class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <ArchiveIcon class="w-4 h-4" />
                      Arquivar
                    </button>
                    <button v-role="'finance'"
                      @click.stop="confirmDelete(account)"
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
                    @click.stop="unarchiveAccount(account)"
                    class="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <ArchiveIcon class="w-4 h-4" />
                    Desarquivar
                  </button>
                </template>
              </DropdownMenu>
          </span>
        </div>
        </template>
      </div>

      <!-- Nenhuma conta -->
      <EmptyState
        v-else
        title="Nenhuma conta encontrada"
        :description="searchQuery || activeFilters.length > 0 ? 'Tente ajustar os filtros' : 'Crie sua primeira conta'"
      />
    </PageCard>

    <!-- Modal de Criação/Edição -->
    <BaseModal :show="modal.show" size="lg" :title="modal.isEdit ? 'Editar Conta' : 'Nova Conta'" @close="closeModal" :footer-close="false">

        <form id="account-form" @submit.prevent="saveAccount" class="space-y-4">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <label for="accounts-tipo" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Tipo</label>
            <select id="accounts-tipo"
              v-model="modal.form.type"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            >
              <option value="checking">Conta Corrente</option>
              <option value="investment">Investimento</option>
              <option value="cash">Dinheiro</option>
            </select>
          </div>

          <div v-if="modal.form.type === 'checking' || modal.form.type === 'investment'">
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Instituição</span>
            <div class="relative">
              <span class="absolute left-0 top-1/2 -translate-y-1/2 border-r border-gray-200 px-3.5 py-3 text-gray-500 dark:border-gray-800 dark:text-gray-400">
                <div v-if="modal.form.institution_id" class="w-5 h-5 rounded overflow-hidden">
                  <InstitutionLogo v-if="getSelectedInstitution()?.logo_base64" :src="getSelectedInstitution()!.logo_base64" class="h-full w-full" />
                </div>
                <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </span>
              <input aria-label="Buscar instituição"
                v-model="institutionSearch"
                @focus="showInstitutionDropdown = true"
                @blur="hideInstitutionDropdown"
                @input="filterInstitutions"
                type="text"
                placeholder="Buscar instituição..."
                class="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 pl-[62px] text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-800 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
              />
              
              <!-- Dropdown -->
              <div
                v-if="showInstitutionDropdown"
                class="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto dark:bg-gray-800 dark:border-gray-600"
              >
                <div
                  @mousedown="selectInstitution(null)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div class="w-6 h-6 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center mr-3">
                    <svg class="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                    </svg>
                  </div>
                  <span class="text-gray-500 dark:text-gray-400">Nenhuma instituição</span>
                </div>
                <div
                  v-for="institution in filteredInstitutions"
                  :key="institution.id"
                  @mousedown="selectInstitution(institution)"
                  class="flex items-center px-3 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer"
                >
                  <div 
                    class="w-6 h-6 rounded-lg overflow-hidden mr-3">
                    <InstitutionLogo v-if="institution.logo_base64" :src="institution.logo_base64" class="h-full w-full" />
                  </div>
                  <span class="text-gray-900 dark:text-white">{{ institution.name }}</span>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label for="accounts-nome" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Nome</label>
            <input id="accounts-nome"
              v-model="modal.form.name"
              type="text"
              required
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <div>
            <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Saldo Inicial</span>
            <CurrencyInput v-model="modal.form.initial_balance" />
          </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div v-if="modal.form.type === 'checking'">
              <span class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Limite de Cheque Especial</span>
              <CurrencyInput v-model="modal.form.overdraft_limit" />
            </div>
          </div>

          <div>
            <label for="accounts-informacoes-adicionais" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Informações Adicionais</label>
            <textarea id="accounts-informacoes-adicionais"
              v-model="modal.form.additional_info"
              rows="3"
              placeholder="Agência, PIX, observações..."
              class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white resize-none"
            ></textarea>
          </div>

          <div class="col-span-2 space-y-4">
            <CheckboxSingle
              v-model="modal.form.is_default"
              id="is_default"
              label="Conta padrão"
            />

            <CheckboxSingle
              v-model="modal.form.exclude_from_totals"
              id="exclude_from_totals"
              label="Excluir dos totais"
            />
          </div>

        </form>
        <template #footer>
          <div class="flex justify-end gap-3">
            <Button type="button" variant="outline" size="sm" icon="cancel" :on-click="closeModal">Cancelar</Button>
            <Button type="submit" form="account-form" variant="primary" size="sm" icon="save" :disabled="modal.loading">
              {{ modal.loading ? 'Salvando...' : 'Salvar' }}
            </Button>
          </div>
        </template>
    </BaseModal>

    <AccountGroupModal
      v-if="currentWorkspace"
      :show="groupModal.show"
      :group="groupModal.group"
      :groups="accountGroups"
      :accounts="accounts"
      :balances="accountBalances"
      :workspace-id="currentWorkspace.id"
      @close="groupModal.show = false"
      @saved="handleGroupSaved"
    />

    <!-- Modal de Exclusão -->
    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Conta"
      :message="`Tem certeza que deseja excluir a conta: &quot;${deleteModal.account?.name}&quot;`"
      :loading="deleteModal.loading"
      @cancel="closeDeleteModal"
      @confirm="deleteAccount"
    />

    <!-- Modal de Arquivamento -->
    <ConfirmModal
      :show="archiveModal.show"
      title="Arquivar Conta"
      variant="default"
      :message="`Tem certeza que deseja arquivar a conta: &quot;${archiveModal.account?.name}&quot;`"
      confirm-label="Arquivar"
      confirming-label="Arquivando..."
      :loading="archiveModal.loading"
      @cancel="closeArchiveModal"
      @confirm="archiveAccount"
    >
      <template #extra>
        <p class="text-sm text-gray-500 dark:text-gray-400 mt-2">Ela some da lista principal e das opções de nova transação, mas as transações já lançadas continuam intactas. Você pode desarquivar quando quiser.</p>
      </template>
    </ConfirmModal>
    <!-- Detalhes da conta -->
    <DetailModal :show="viewModal.show" title="Conta" :actions="viewActions" @close="closeViewModal">
      <template #object>
        <div v-if="viewModal.account" class="rounded-2xl p-5 text-white/85" :style="{ backgroundColor: bankColor(viewModal.account.institutions?.slug) }">
          <div class="flex items-center gap-3">
            <InstitutionLogo v-if="viewModal.account.institutions?.logo_base64" :src="viewModal.account.institutions.logo_base64" class="size-10 shrink-0 rounded-lg" />
            <div class="min-w-0">
              <h3 class="truncate text-lg font-semibold text-white">{{ viewModal.account.name }}</h3>
              <p class="text-sm">{{ getTypeLabel(viewModal.account.type) }}<template v-if="viewModal.account.is_default"> · principal</template></p>
            </div>
          </div>
          <div class="mt-6 flex items-center gap-2">
            <p class="text-[32px] font-bold leading-tight tracking-tight text-white tabular-nums">{{ viewMoney(getMonthlyBalance(viewModal.account.id)) }}</p>
            <button
              v-if="!showBalances"
              type="button"
              class="flex size-11 items-center justify-center"
              :aria-label="isBalanceRevealed(viewModal.account.id) ? 'Ocultar saldo' : 'Exibir saldo'"
              @click="toggleBalanceReveal(viewModal.account.id)"
            >
              <VIcon :name="isBalanceRevealed(viewModal.account.id) ? 'fa-eye' : 'fa-eye-slash'" class="size-4" />
            </button>
          </div>
          <p v-if="!viewModal.account.archived" class="text-sm">Previsto: {{ viewMoney(getMonthlyProjected(viewModal.account.id)) }}</p>
        </div>
      </template>

      <template v-if="viewModal.account">
        <!-- Entrou × saiu no mês escolhido -->
        <div class="space-y-3.5 text-[15px] tabular-nums">
          <div v-for="flow in viewFlows" :key="flow.label">
            <div class="mb-1.5 flex justify-between gap-3">
              <span class="text-gray-500 dark:text-gray-400">{{ flow.label }}</span>
              <span :class="flow.text">{{ flow.sign }} {{ viewMoney(flow.value) }}</span>
            </div>
            <div class="h-2.5 rounded bg-gray-100 dark:bg-gray-800"><div class="h-full rounded" :class="flow.bar" :style="{ width: `${isBalanceRevealed(viewModal.account.id) ? flow.pct : 0}%` }"></div></div>
          </div>
        </div>

        <dl class="divide-y divide-gray-200 border-y border-gray-200 text-[15px] dark:divide-gray-800 dark:border-gray-800">
          <div class="flex min-h-12 items-center justify-between gap-4">
            <dt class="text-gray-500 dark:text-gray-400">Saldo no início do mês</dt>
            <dd class="tabular-nums text-gray-900 dark:text-white">{{ viewMoney(getMonthlyBalance(viewModal.account.id) - accountInflow(viewModal.account.id) + accountOutflow(viewModal.account.id)) }}</dd>
          </div>
          <div v-if="viewModal.account.type === 'checking'" class="flex min-h-12 items-center justify-between gap-4">
            <dt class="text-gray-500 dark:text-gray-400">Limite do cheque especial</dt>
            <dd class="tabular-nums text-gray-900 dark:text-white">{{ viewMoney(viewModal.account.overdraft_limit) }}</dd>
          </div>
          <div class="flex min-h-12 items-center"><ToggleSwitch class="w-full flex-row-reverse justify-between" label="Conta padrão" :model-value="!!viewModal.account.is_default" :disabled="!canWriteFinance" @update:model-value="updateAccountFlag('is_default', $event)" /></div>
          <div class="flex min-h-12 items-center"><ToggleSwitch class="w-full flex-row-reverse justify-between" label="Excluir dos totais" :model-value="!!viewModal.account.exclude_from_totals" :disabled="!canWriteFinance" @update:model-value="updateAccountFlag('exclude_from_totals', $event)" /></div>
        </dl>

        <AccountBankDetails
          v-if="viewModal.account.id && currentWorkspace"
          :account-id="viewModal.account.id"
          :workspace-id="currentWorkspace.id"
          :account-name="viewModal.account.name"
          :institution-name="viewModal.account.institutions?.name ?? null"
          :institution-bank-code="viewModal.account.institutions?.bank_code ?? null"
        />

        <div v-if="viewModal.account.additional_info">
          <h3 class="text-sm text-gray-500 dark:text-gray-400">Informações adicionais</h3>
          <p class="mt-1 whitespace-pre-line break-words text-[15px] text-gray-900 dark:text-white">{{ viewModal.account.additional_info }}</p>
        </div>
      </template>
    </DetailModal>

    <!-- Transaction Modal -->
    <Teleport to="body">
        <TransactionModal
            :is-open="showTransactionModal"
            :initial-type="transactionModalType"
            :initial-account-id="prefilledAccountId"
            :initial-amount="prefilledAmount"
            :initial-description="prefilledDescription"
            :allowed-methods="['account']"
            @close="handleCloseTransactionModal"
            @save="handleTransactionSaved"
            @type-change="handleTransactionTypeChange"
        />
    </Teleport>

    <!-- Modal de Reajuste de Saldo -->
    <BalanceAdjustmentModal
      :show="adjustBalanceModal.show"
      title="Reajustar Saldo"
      :entity-name="adjustBalanceModal.account?.name || ''"
      :entity-subtitle="adjustBalanceMonthLabel"
      :current-balance="adjustBalanceCurrent"
      :loading="adjustBalanceLoading"
      @close="closeAdjustBalanceModal"
      @save="handleAdjustBalanceSave"
    />
  </AdminLayout>

</template>

<script setup lang="ts">
import InstitutionLogo from '@/components/financial/InstitutionLogo.vue';
import AccountGroupModal from '@/components/financial/AccountGroupModal.vue';
import AccountBankDetails from '@/components/financial/AccountBankDetails.vue';
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import CheckboxSingle from '@/components/forms/FormElements/CheckboxSingle.vue';
import PageCard from '@/components/ui/PageCard.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import DetailModal from '@/components/ui/DetailModal.vue';
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue';
import type { DetailAction } from '@/components/ui/detailModal';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import CurrencyInput from '@/components/ui/CurrencyInput.vue';
import Button from '@/components/ui/Button.vue';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { storeToRefs } from 'pinia';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import MonthCarousel from '@/components/common/MonthCarousel.vue';
import TransactionModal from '@/components/financial/TransactionModal.vue';
import BalanceAdjustmentModal, { type BalanceAdjustmentPayload } from '@/components/financial/BalanceAdjustmentModal.vue';
import { useBalanceVisibility } from '@/composables/useBalanceVisibility';
import { useWorkspaceRole } from '@/composables/useWorkspaceRole';
import { bankColor } from '@/utils/bankColors';
import { restSliceLabel } from '@/utils/chartTheme';
import { accountsInGroupTotal, buildAccountEntries, groupSubtitle, type AccountEntry, type AccountGroup, type GroupableAccount } from '@/utils/accountGroups';
import { ArchiveIcon } from '@/icons';

defineOptions({
  name: 'AccountsList'
});

const route = useRoute();
const router = useRouter();
const currentPageTitle = ref('Contas');
const workspaceStore = useWorkspaceStore();
const { user } = useAuth();
const { currentWorkspace } = storeToRefs(workspaceStore);
const { error: showError } = useToast();
const { showBalances } = useBalanceVisibility();

// Revelação individual de saldo quando a preferência global está oculta —
// não persiste, é só enquanto a tela estiver aberta.
const revealedBalances = ref<Record<string, boolean>>({});
const isBalanceRevealed = (id: string) => showBalances.value || !!revealedBalances.value[id];
const toggleBalanceReveal = (id: string) => {
  revealedBalances.value[id] = !revealedBalances.value[id];
};

const loading = ref(false);
interface AccountRow extends GroupableAccount {
  type: string;
  archived: boolean;
  archived_at: string | null;
  institutions?: { logo_base64?: string } | null;
}

const accounts = ref<any[]>([]);
const accountGroups = ref<AccountGroup[]>([]);
const institutions = ref<any[]>([]);
const monthlyBalances = ref<Record<string, any>>({});
const searchQuery = ref('');
const statusFilter = ref<'active' | 'archived'>('active');
const activeFilters = ref<string[]>([]);
const activeActionsDropdown = ref<string | null>(null);
const showTransactionModal = ref(false);
const transactionModalType = ref<'income' | 'expense' | 'transfer'>('expense');
const prefilledAccountId = ref<string | undefined>(undefined);
const prefilledAmount = ref<number | undefined>(undefined);
const prefilledDescription = ref<string | undefined>(undefined);

const adjustBalanceModal = ref<{ show: boolean; account: any }>({ show: false, account: null });
const adjustBalanceLoading = ref(false);
const adjustBalanceCurrent = computed(() =>
  adjustBalanceModal.value.account ? getMonthlyBalance(adjustBalanceModal.value.account.id) : 0
);
const adjustBalanceMonthLabel = computed(() => {
  const label = selectedMonth.value.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
});


const openNewExpense = () => {
  void router.push('/accounts/transactions/statement/expense');
};

const openNewTransfer = () => {
  void router.push('/accounts/transactions/statement/transfer');
};



const openNewIncome = () => {
    void router.push('/accounts/transactions/statement/income');
};

const handleCloseTransactionModal = () => {
    showTransactionModal.value = false;
    prefilledAccountId.value = undefined;
    prefilledAmount.value = undefined;
    prefilledDescription.value = undefined;
    // Fluxo antigo (FAB) navega pra sub-rota ao abrir — sair dela também via
    // rota. Se já estivermos em /accounts (ex: aberto via Reajustar Saldo),
    // não há navegação real a fazer.
    if (route.path !== '/accounts') {
        void router.push('/accounts');
    }
};

const handleTransactionTypeChange = (type: 'income' | 'expense') => {
    void router.push(`/accounts/transactions/statement/${type}`);
};

const handleTransactionSaved = () => {
    void fetchAccounts();
    void fetchMonthlyBalances();
};

const selectedMonth = ref(new Date());

const getMonthlyData = (accountId: string) => {
  return monthlyBalances.value[accountId] ?? {
    receitas: 0,
    transf_creditadas: 0,
    despesas: 0,
    transf_debitadas: 0,
    saldo_atual: 0,
    initial_balance: 0 // Fallback will be updated in fetch
  };
};

const getMonthlyBalance = (accountId: string) => {
  return monthlyBalances.value[accountId]?.saldo_atual ?? 0;
};

const fetchMonthlyBalances = async () => {
  if (!currentWorkspace.value) return;
  
  // Start of month - ensuring UTC format YYYY-MM-01
  const d = new Date(selectedMonth.value);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  // Use simple date string which Postgres interprets as 00:00:00 of that date
  const startOfMonth = `${year}-${month}-01`;

  console.log('--- DEBUG FETCH ---');
  console.log('Selected Month:', selectedMonth.value);
  console.log('Start of Month (String):', startOfMonth);
  console.log('Accounts IDs:', accounts.value.map(a => a.id));

  try {
    // Call RPC to get smart balances (latest known balance up to this month)
    const { data, error } = await supabase
      .rpc('get_balances_for_month', {
        p_month: startOfMonth,
        p_workspace_id: currentWorkspace.value.id
      });

    console.log('RPC Error:', error);
    console.log('RPC Data:', data);

    if (error) throw error;

    const balances: Record<string, any> = {};
    
    // Helper to generate YYYY-MM key
    const getYearMonthKey = (d: Date) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        return `${y}-${m}`;
    };
    
    // Key for the selected month (Local time, as selected by user)
    const selectedDateObj = new Date(selectedMonth.value);
    const selectedKey = getYearMonthKey(selectedDateObj);

    console.log('DEBUG: Selected Key (Local):', selectedKey);

    // Populate balances
    accounts.value.forEach(acc => {
       const accDate = new Date(acc.created_at);
       const accKey = getYearMonthKey(accDate);
       
       // Simple string comparison for "before creation"
       const isBeforeCreation = selectedKey < accKey;
       const defaultBalance = isBeforeCreation ? 0 : Number(acc.initial_balance);
       
       balances[acc.id] = {
         receitas: 0,
         transf_creditadas: 0,
         transf_debitadas: 0,
         despesas: 0,
         saldo_atual: defaultBalance,
         initial_balance: defaultBalance 
       };
    });

    data?.forEach((item: any) => {
      // API returns "2025-12-01 ...". We just want the YYYY-MM part.
      // Assuming item.month is an ISO-like string YYYY-MM-DD...
      const itemKey = String(item.month).substring(0, 7);
      
      console.log(`DEBUG: Comparing Item ${itemKey} with Selected ${selectedKey}`);
      
      // Parse values to ensure math works and MAP from RPC English keys to Portuguese State keys
      const parsedItem = {
          ...item,
          receitas: Number(item.income || 0),           // RPC returns 'income'
          transf_creditadas: Number(item.transfers_in || 0), // RPC returns 'transfers_in'
          transf_debitadas: Number(item.transfers_out || 0), // RPC returns 'transfers_out'
          despesas: Number(item.expenses || 0),         // RPC returns 'expenses'
          saldo_atual: Number(item.saldo_atual || 0),
          initial_balance: Number(item.initial_balance || 0)
      };

      if (itemKey === selectedKey) {
          // Exact match
          balances[item.account_id] = parsedItem;
      } else {
          // Carry-over
          balances[item.account_id] = {
              ...parsedItem,
              receitas: 0,
              transf_creditadas: 0,
              transf_debitadas: 0,
              despesas: 0,
              // Keep saldo_atual
          };
      }
    });
    
    console.log('Final Balances Map:', balances);
    monthlyBalances.value = balances;

  } catch (err) {
    console.error('Erro ao buscar saldos mensais:', err);
  }
};

watch(selectedMonth, () => {
  void fetchMonthlyBalances();
});

watch(statusFilter, () => {
  void fetchAccounts();
});

watch(accounts, () => {
  if (accounts.value.length > 0) {
    void fetchMonthlyBalances();
  }
});

// Inicializar busca com parâmetro da URL
onMounted(() => {
  const urlParams = new URLSearchParams(window.location.search);
  const searchParam = urlParams.get('search');
  if (searchParam) {
    searchQuery.value = decodeURIComponent(searchParam);
  }
  
  if (currentWorkspace.value) {
    void fetchAccounts();
    void fetchInstitutions();
  }
});

const accountTypes = [
  { value: 'checking', label: 'Corrente', icon: 'fa-university' },
  { value: 'investment', label: 'Investimento', icon: 'fa-chart-line' },
  { value: 'cash', label: 'Dinheiro', icon: 'fa-wallet' }
];

// Form padrão para reset
const getDefaultForm = () => ({
  name: '',
  type: 'checking',
  initial_balance: 0,
  overdraft_limit: 0,
  is_default: false,
  exclude_from_totals: false,
  institution_id: null as string | null,
  additional_info: ''
});

const modal = ref({
  show: false,
  loading: false,
  isEdit: false,
  accountId: null as string | null,
  form: getDefaultForm()
});

const deleteModal = ref({
  show: false,
  loading: false,
  account: null as any
});

const archiveModal = ref<{ show: boolean; loading: boolean; account: any }>({
  show: false,
  loading: false,
  account: null
});

const viewModal = ref({
  show: false,
  account: null as any
});

const openStatementModal = (account: any) => {
  void router.push(`/transactions/statement?account=${account.id}`);
};

const updateAccountFlag = async (field: 'is_default' | 'exclude_from_totals', value: boolean) => {
  if (!viewModal.value.account) return;
  const accountId = viewModal.value.account.id;

  try {
    const { error } = await supabase
      .from('accounts')
      .update({ [field]: value })
      .eq('id', accountId);

    if (error) throw error;

    await fetchAccounts();
    const updated = accounts.value.find(a => a.id === accountId);
    if (updated) viewModal.value.account = updated;
  } catch (err) {
    console.error(`Erro ao atualizar ${field}:`, err);
    showError('Erro ao salvar alteração. Tente novamente.');
  }
};

const goToAccountTransactions = (account: any, path: string) => {
  activeActionsDropdown.value = null;
  void router.push(`${path}?account=${account.id}`);
};

const openAdjustBalanceModal = (account: any) => {
  activeActionsDropdown.value = null;
  adjustBalanceModal.value = { show: true, account };
};

const closeAdjustBalanceModal = () => {
  adjustBalanceModal.value.show = false;
  adjustBalanceModal.value.account = null;
};

const handleAdjustBalanceSave = async ({ option, newBalance, diff: rawDiff }: BalanceAdjustmentPayload) => {
  const account = adjustBalanceModal.value.account;
  if (!account || !currentWorkspace.value) return;
  // Arredonda em centavos: a diferença vem de subtração em float no front e
  // chegava ao banco como 239.0699999999997.
  const diff = Math.round(rawDiff * 100) / 100;

  // "Eu mesmo quero criar" / "Vou criar uma transferência" — devolve o
  // controle pro usuário no formulário normal de transação, já com a conta
  // selecionada. Não é o modal quem grava nada nesses 2 casos.
  if (option === 'manual' || option === 'transfer') {
    prefilledAccountId.value = account.id;
    prefilledAmount.value = Math.abs(diff);
    prefilledDescription.value = 'Ajuste de Saldo';
    transactionModalType.value = option === 'transfer' ? 'transfer' : (diff >= 0 ? 'income' : 'expense');
    showTransactionModal.value = true;
    closeAdjustBalanceModal();
    return;
  }

  if (option === 'auto' && Math.abs(diff) < 0.005) {
    closeAdjustBalanceModal();
    return;
  }

  adjustBalanceLoading.value = true;
  try {
    if (option === 'auto') {
      const adjustType = diff >= 0 ? 'income' : 'expense';
      const { data: adjustCategory } = await supabase
        .from('categories')
        .select('id')
        .is('workspace_id', null)
        .eq('type', adjustType)
        .eq('name', 'Ajuste de Saldo')
        .maybeSingle();
      const { error } = await supabase.from('transactions').insert({
        workspace_id: currentWorkspace.value.id,
        account_id: account.id,
        amount: Math.abs(diff),
        type: adjustType,
        category_id: adjustCategory?.id || null,
        merchant_name: 'Ajuste de Saldo',
        date: new Date().toISOString(),
        done: true,
      });
      if (error) throw error;
    } else if (option === 'initial') {
      // account.initial_balance é o valor real e original da conta
      // (independe do mês selecionado no carousel) — soma a diferença do
      // ajuste direto nele, sem criar transação nova.
      const newInitialBalance = account.initial_balance + diff;
      const { error } = await supabase.rpc('upsert_account', {
        p_id: account.id,
        p_name: account.name,
        p_type: account.type,
        p_initial_balance: newInitialBalance,
        p_overdraft_limit: account.overdraft_limit || 0,
        p_is_default: account.is_default,
        p_exclude_from_totals: account.exclude_from_totals,
        p_institution_id: account.institution_id,
        p_additional_info: account.additional_info,
        p_workspace_id: currentWorkspace.value.id,
      });
      if (error) throw error;
    }

    await fetchAccounts();
    await fetchMonthlyBalances();
    closeAdjustBalanceModal();
  } catch (err) {
    console.error('Erro ao reajustar saldo:', err);
    showError('Erro ao reajustar saldo. Tente novamente.');
  } finally {
    adjustBalanceLoading.value = false;
  }
};

// Deep linking for modals
const syncModalsWithRoute = () => {
    const { id } = route.params;
    const name = route.name as string;

    if (name === 'AccountsNew') {
        resetModal();
        modal.value.show = true;
        return;
    }

    if (name === 'AccountTransactionIncome') {
        transactionModalType.value = 'income';
        showTransactionModal.value = true;
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        return;
    }

    if (name === 'AccountTransactionExpense') {
        transactionModalType.value = 'expense';
        showTransactionModal.value = true;
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        return;
    }

    if (name === 'AccountTransactionTransfer') {
        transactionModalType.value = 'transfer';
        showTransactionModal.value = true;
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        return;
    }

    // Link/favorito antigo pro extrato embutido — redireciona pra tela de
    // Extrato de verdade, já filtrada por essa conta.
    if (name === 'AccountStatement' && id) {
        void router.replace(`/transactions/statement?account=${id}`);
        return;
    }

    if (id) {
        if (accounts.value.length === 0) return;

        const account = accounts.value.find(a => a.id === id);
        if (account) {
            if (name === 'AccountView') {
                viewModal.value = { show: true, account };
                modal.value.show = false;
                showTransactionModal.value = false;
            } else if (name === 'AccountEdit') {
                handleFillEditModal(account);
                viewModal.value = { show: false, account: null };
            }
        }
    } else {
        viewModal.value = { show: false, account: null };
        modal.value.show = false;
        showTransactionModal.value = false;
    }
};

watch(accounts, syncModalsWithRoute);
const openViewModal = (account: any) => {
  void router.push(`/accounts/${account.id}/view`);
};

const closeViewModal = () => {
    void router.push('/accounts');
};

const { canWriteFinance } = useWorkspaceRole();
const viewActions = computed<DetailAction[]>(() => {
  const account = viewModal.value.account;
  if (!account) return [];
  const statement: DetailAction = { key: 'statement', label: 'Ver extrato', short: 'Extrato', icon: 'view', run: () => openStatementModal(account) };
  if (!canWriteFinance.value) return [statement];
  return [
    { key: 'edit', label: 'Editar', icon: 'edit', tone: 'primary', run: () => openEditModal(account) },
    statement,
    ...(account.archived ? [] : [{ key: 'adjust', label: 'Reajustar saldo', short: 'Reajustar', icon: 'adjust' as const, run: () => { closeViewModal(); openAdjustBalanceModal(account); } }]),
    { key: 'delete', label: 'Excluir', icon: 'delete', tone: 'danger', run: () => confirmDelete(account) },
  ];
});
const viewMoney = (value: number) => (isBalanceRevealed(viewModal.value.account.id) ? formatCurrency(value) : '••••••');
const viewFlows = computed(() => {
  const id = viewModal.value.account?.id;
  if (!id) return [];
  const inflow = accountInflow(id);
  const outflow = accountOutflow(id);
  const max = Math.max(inflow, outflow, 1);
  return [
    { label: 'Entrou no mês', sign: '+', value: inflow, pct: (inflow / max) * 100, text: 'text-green-700 dark:text-green-400', bar: 'bg-green-500' },
    { label: 'Saiu no mês', sign: '−', value: outflow, pct: (outflow / max) * 100, text: 'text-red-600 dark:text-red-400', bar: 'bg-red-500' },
  ];
});

// Estados para dropdown customizado de instituições
const showInstitutionDropdown = ref(false);
const institutionSearch = ref('');
const filteredInstitutions = ref<any[]>([]);

const filteredAccounts = computed(() => {
  let result = accounts.value;

  // Filtro por tipo
  if (activeFilters.value.length > 0) {
    result = result.filter(acc => activeFilters.value.includes(acc.type));
  }

  // Filtro por busca
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase();
    result = result.filter(acc => acc.name.toLowerCase().includes(query) || groupNameMatches(acc.group_id, query));
  }

  return result;
});

const groupNameMatches = (groupId: string | null, query: string) =>
  !!accountGroups.value.find(g => g.id === groupId)?.name.toLowerCase().includes(query);

// Grupos: arquivadas aparecem sempre soltas.
const accountEntries = computed(() => buildAccountEntries<AccountRow>(filteredAccounts.value, statusFilter.value === 'archived' ? [] : accountGroups.value));
const groupIds = computed(() => accountEntries.value.filter(e => e.group).map(e => e.id));
const openGroups = ref<string[]>([]);
// Busca que achou a conta (e não o nome do grupo) abre o grupo sozinha.
const isGroupOpen = (entry: AccountEntry<AccountRow>) =>
  openGroups.value.includes(entry.id) || (!!searchQuery.value && !groupNameMatches(entry.id, searchQuery.value.toLowerCase()));
const allGroupsOpen = computed(() => groupIds.value.every(id => openGroups.value.includes(id)));
const toggleGroup = ({ id }: AccountEntry<AccountRow>) => {
  openGroups.value = openGroups.value.includes(id) ? openGroups.value.filter(g => g !== id) : [...openGroups.value, id];
};
const toggleAllGroups = () => {
  openGroups.value = allGroupsOpen.value ? [] : [...groupIds.value];
};

const listRows = computed(() => accountEntries.value.flatMap(entry => {
  const children = !entry.group || isGroupOpen(entry) ? entry.accounts : [];
  return [
    ...(entry.group ? [{ key: `group-${entry.id}`, entry, account: null, child: false }] : []),
    ...children.map(account => ({ key: account.id, entry, account, child: !!entry.group })),
  ];
}));

const groupSize = (groupId: string) => accounts.value.filter(a => a.group_id === groupId).length;
const groupLogo = (entry: AccountEntry<AccountRow>) => entry.accounts.find(a => a.institutions?.logo_base64)?.institutions?.logo_base64;
const sumGroup = (entry: AccountEntry<AccountRow>, fn: (id: string) => number) =>
  accountsInGroupTotal(entry.accounts).reduce((sum, a) => sum + fn(a.id), 0);

const groupModal = ref<{ show: boolean; group: AccountGroup | null }>({ show: false, group: null });
const accountBalances = computed(() => Object.fromEntries(accounts.value.map(a => [a.id, getMonthlyBalance(a.id)])));

const openGroupModal = (group: AccountGroup | null) => {
  // O formulário lista as contas ativas; a lista de arquivadas não serve.
  statusFilter.value = 'active';
  groupModal.value = { show: true, group };
};

const handleGroupSaved = async (id: string) => {
  groupModal.value.show = false;
  if (!openGroups.value.includes(id)) openGroups.value.push(id);
  await fetchAccounts();
};

const ungroup = async (id: string) => {
  const { error } = await supabase.from('account_groups').delete().eq('id', id);
  if (error) {
    console.error('Erro ao desfazer grupo:', error);
    showError('Erro ao desfazer grupo. Tente novamente.');
    return;
  }
  await fetchAccounts();
};

const toggleFilter = (type: string) => {
  const index = activeFilters.value.indexOf(type);
  if (index > -1) {
    activeFilters.value.splice(index, 1);
  } else {
    activeFilters.value.push(type);
  }
};

// Resumo: só contas que entram nos totais (exclude_from_totals fica de fora).
const accountsInTotals = computed(() => filteredAccounts.value.filter(a => !a.exclude_from_totals && !a.archived));
const excludedCount = computed(() => filteredAccounts.value.filter(a => a.exclude_from_totals && !a.archived).length);

const accountInflow = (accountId: string) => {
  const data = getMonthlyData(accountId);
  return data.receitas + data.transf_creditadas;
};
const accountOutflow = (accountId: string) => {
  const data = getMonthlyData(accountId);
  return data.despesas + data.transf_debitadas;
};
// Saldo no fim do mês contando as pendentes (saldo_previsto do RPC).
const getMonthlyProjected = (accountId: string) => {
  const data = monthlyBalances.value[accountId];
  return Number(data?.saldo_previsto ?? data?.saldo_atual ?? 0);
};

const sumAccounts = (fn: (id: string) => number) => accountsInTotals.value.reduce((sum, a) => sum + fn(a.id), 0);
const totalBalance = computed(() => sumAccounts(getMonthlyBalance));
const totalProjected = computed(() => sumAccounts(getMonthlyProjected));
const totalInflow = computed(() => sumAccounts(accountInflow));
const totalOutflow = computed(() => sumAccounts(accountOutflow));
const totalStart = computed(() => totalBalance.value - totalInflow.value + totalOutflow.value);

// "Onde está o dinheiro": as 3 contas (ou grupos) com mais saldo + "Demais (N)".
const SLICE_COLORS = ['#34d399', '#60a5fa', '#c084fc'];
const balanceSlices = computed(() => {
  const positive = buildAccountEntries<AccountRow>(accountsInTotals.value, accountGroups.value)
    .map(e => ({ id: e.id, name: e.name, value: e.accounts.reduce((sum, a) => sum + getMonthlyBalance(a.id), 0) }))
    .filter(a => a.value > 0)
    .sort((a, b) => b.value - a.value);
  const total = positive.reduce((sum, a) => sum + a.value, 0);
  if (total <= 0) return [];
  const top = positive.slice(0, 3).map((a, i) => ({ ...a, color: SLICE_COLORS[i] }));
  const restAccounts = positive.slice(3);
  const rest = restAccounts.reduce((sum, a) => sum + a.value, 0);
  if (rest > 0) top.push({ id: '__other__', name: restSliceLabel(restAccounts.length), value: rest, color: '#78716c' });
  return top.map(a => ({ ...a, pct: Math.max(1, Math.round((a.value / total) * 100)) }));
});


const getTypeLabel = (type: string) => {
  const typeObj = accountTypes.find(t => t.value === type);
  return typeObj?.label || type;
};

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

const formatArchivedDate = (isoDate: string | null) => {
  if (!isoDate) return '';
  return new Date(isoDate).toLocaleDateString('pt-BR');
};

// Funções auxiliares para modal
const resetModal = () => {
  modal.value = {
    show: false,
    loading: false,
    isEdit: false,
    accountId: null,
    form: getDefaultForm()
  };
  institutionSearch.value = '';
};


const openEditModal = (account: any) => {
  void router.push(`/accounts/${account.id}/edit`);
};

const handleFillEditModal = (account: any) => {
  const institution = institutions.value.find(i => i.id === account.institution_id);
  modal.value = {
    show: true,
    loading: false,
    isEdit: true,
    accountId: account.id,
    form: {
      name: account.name,
      type: account.type,
      initial_balance: account.initial_balance,
      overdraft_limit: account.overdraft_limit,
      is_default: account.is_default,
      exclude_from_totals: account.exclude_from_totals,
      institution_id: account.institution_id,
      additional_info: account.additional_info || ''
    }
  };
  institutionSearch.value = institution?.name || '';
};

// Watcher para controlar modal via rotas
watch(() => [route.params.id, route.name], syncModalsWithRoute, { immediate: true });

// Watcher para definir instituição automaticamente quando tipo for 'cash'
watch(() => modal.value.form.type, (newType) => {
  if (newType === 'cash') {
    modal.value.form.institution_id = 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d';
    institutionSearch.value = '';
  } else if (newType !== 'checking' && newType !== 'investment') {
    modal.value.form.institution_id = null;
    institutionSearch.value = '';
  }
});

// Watcher para processar rota de edição quando contas são carregadas

const fetchAccounts = async () => {
  if (!currentWorkspace.value) return;

  loading.value = true;
  try {
    const groupsQuery = supabase
      .from('account_groups')
      .select('id, name')
      .eq('workspace_id', currentWorkspace.value.id);
    const accountsQuery = supabase
      .from('accounts')
      .select(`
        *,
        institutions (
          name,
          slug,
          logo_base64,
          bank_code
        )
      `)
      .eq('workspace_id', currentWorkspace.value.id)
      .eq('archived', statusFilter.value === 'archived')
      .order('is_default', { ascending: false })
      .order('name', { ascending: true });
    const [{ data: groupsData, error: groupsError }, { data: accountsData, error: accountsError }] =
      await Promise.all([groupsQuery, accountsQuery]);

    if (accountsError) throw accountsError;
    // Sem os grupos a tela ainda serve: as contas aparecem soltas.
    if (groupsError) console.error('Erro ao buscar grupos de contas:', groupsError);
    accountGroups.value = groupsData ?? [];

    // Collect initial transaction IDs
    const transactionIds = accountsData
        .map(acc => acc.initial_balance_transaction_id)
        .filter(id => id !== null);
    
    // Fetch transactions if any
    const transactionsMap: Record<string, any> = {};
    if (transactionIds.length > 0) {
        const { data: transactionsData, error: transactionsError } = await supabase
            .from('transactions')
            .select('id, amount, type')
            .in('id', transactionIds);
            
        if (!transactionsError && transactionsData) {
            transactionsData.forEach(tx => {
                transactionsMap[tx.id] = tx;
            });
        }
    }

    accounts.value = (accountsData || []).map(acc => {
        let initialBalance = 0;
        const initialTx = acc.initial_balance_transaction_id ? transactionsMap[acc.initial_balance_transaction_id] : null;

        if (initialTx) {
            const amt = Number(initialTx.amount);
            initialBalance = initialTx.type === 'expense' ? -amt : amt;
        }
        
        return {
            ...acc,
            initial_balance: initialBalance,
            initial_transaction: initialTx // Keep structure consistent if used elsewhere
        };
    });
  } catch (err) {
    console.error('Erro ao buscar contas:', err);
  } finally {
    loading.value = false;
  }
};

const fetchInstitutions = async () => {
  try {
    const { data, error } = await supabase
      .from('institutions')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    institutions.value = data || [];
    // Filtrar dinheiro físico da lista inicial
    filteredInstitutions.value = (data || []).filter(inst => 
      inst.id !== 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d'
    );
  } catch (err) {
    console.error('Erro ao buscar instituições:', err);
  }
};

const filterInstitutions = () => {
  const search = institutionSearch.value.toLowerCase();
  filteredInstitutions.value = institutions.value.filter(inst => 
    inst.name.toLowerCase().includes(search) && 
    inst.id !== 'b3a76cf0-a62b-4ce9-8d18-7d74dd06cd2d' // Excluir dinheiro físico
  );
};

const selectInstitution = (institution: any) => {
  if (institution) {
    modal.value.form.institution_id = institution.id;
    institutionSearch.value = institution.name;
    
    // Se o nome estiver vazio, definir como "Conta [Nome da Instituição]"
    if (!modal.value.form.name.trim()) {
      modal.value.form.name = `Conta ${institution.name}`;
    }
  } else {
    modal.value.form.institution_id = null;
    institutionSearch.value = '';
  }
  showInstitutionDropdown.value = false;
};

const hideInstitutionDropdown = () => {
  setTimeout(() => {
    showInstitutionDropdown.value = false;
  }, 200);
};

const getSelectedInstitution = () => {
  return institutions.value.find(i => i.id === modal.value.form.institution_id);
};

const openCreateModal = () => {
  void router.push('/accounts/new');
};

const closeModal = () => {
  modal.value.show = false;
  void router.push('/accounts');
};

const saveAccount = async () => {
  if (!currentWorkspace.value) return;

  modal.value.loading = true;
  try {
    const { error } = await supabase.rpc('upsert_account', {
      p_id: modal.value.isEdit ? modal.value.accountId : null,
      p_name: modal.value.form.name,
      p_type: modal.value.form.type,
      p_initial_balance: Number(modal.value.form.initial_balance) || 0,
      p_overdraft_limit: Number(modal.value.form.overdraft_limit) || 0,
      p_is_default: modal.value.form.is_default,
      p_exclude_from_totals: modal.value.form.exclude_from_totals,
      p_institution_id: modal.value.form.institution_id || null,
      p_additional_info: modal.value.form.additional_info,
      p_workspace_id: currentWorkspace.value.id
    });

    if (error) throw error;

    await fetchAccounts();
    closeModal();
    
    // Update viewModal if open
    if (viewModal.value.show && viewModal.value.account) {
        const updatedAccount = accounts.value.find(a => a.id === viewModal.value.account.id);
        if (updatedAccount) {
            viewModal.value.account = updatedAccount;
        }
    }
  } catch (err: any) {
    console.error('Erro ao salvar conta:', err);
    
    // Verificar se é erro de duplicação de nome
    if (err.code === '23505' && err.message?.includes('accounts_workspace_id_name_key')) {
      showError('Já existe uma conta com este nome. Escolha um nome diferente.');
    } else {
      showError('Erro ao salvar conta. Tente novamente.');
    }
  } finally {
    modal.value.loading = false;
  }
};

const confirmDelete = (account: any) => {
  deleteModal.value = {
    show: true,
    loading: false,
    account
  };
};

const closeDeleteModal = () => {
  deleteModal.value.show = false;
  deleteModal.value.account = null;
};

const deleteAccount = async () => {
  if (!deleteModal.value.account) return;

  deleteModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('accounts')
      .delete()
      .eq('id', deleteModal.value.account.id);

    if (error) throw error;

    await fetchAccounts();
    closeDeleteModal();
  } catch (err) {
    console.error('Erro ao excluir conta:', err);
  } finally {
    deleteModal.value.loading = false;
  }
};

const confirmArchive = (account: any) => {
  archiveModal.value = {
    show: true,
    loading: false,
    account
  };
  activeActionsDropdown.value = null;
};

const closeArchiveModal = () => {
  archiveModal.value.show = false;
  archiveModal.value.account = null;
};

const archiveAccount = async () => {
  if (!archiveModal.value.account) return;

  archiveModal.value.loading = true;
  try {
    const { error } = await supabase
      .from('accounts')
      .update({ archived: true, archived_at: new Date().toISOString() })
      .eq('id', archiveModal.value.account.id);

    if (error) throw error;

    await fetchAccounts();
    closeArchiveModal();
  } catch (err) {
    console.error('Erro ao arquivar conta:', err);
    showError('Erro ao arquivar conta. Tente novamente.');
  } finally {
    archiveModal.value.loading = false;
  }
};

const unarchiveAccount = async (account: any) => {
  activeActionsDropdown.value = null;
  try {
    const { error } = await supabase
      .from('accounts')
      .update({ archived: false, archived_at: null })
      .eq('id', account.id);

    if (error) throw error;

    await fetchAccounts();
  } catch (err) {
    console.error('Erro ao desarquivar conta:', err);
    showError('Erro ao desarquivar conta. Tente novamente.');
  }
};

// Watcher para buscar contas quando workspace for carregado
watch(currentWorkspace, (newWorkspace) => {
  if (newWorkspace) {
    void fetchAccounts();
    void fetchInstitutions();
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
