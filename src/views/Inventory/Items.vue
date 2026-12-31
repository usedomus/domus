<template>
  <AdminLayout>
    <PageBreadcrumb pageTitle="Estoque">
      <template #actions>
        <!-- Scanner separado do "+": é o caminho mais usado (repor estoque),
             não devia ficar escondido atrás de um menu. No embed (app
             Android) abre a tela nativa; no browser/PWA abre o scanner web
             (openScanFromFab já resolve isso sozinho). -->
        <button
          type="button"
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-gray-500 shadow-theme-xs transition-colors hover:bg-gray-50 hover:text-gray-900 dark:bg-white/[0.05] dark:shadow-none dark:text-gray-400 dark:hover:bg-white/[0.08] dark:hover:text-white max-sm:h-11 max-sm:w-11"
          title="Escanear código"
          aria-label="Escanear código"
          @click="openScanFromFab"
        >
          <VIcon name="md-qrcodescanner" class="size-4 max-sm:size-5" />
        </button>
        <PageAddButton label="Novo Item" @click="router.push('/inventory/items/new')" />
      </template>
    </PageBreadcrumb>
    <PageCard bare>
      <!-- Header: contagem à esquerda; busca + filtros + IA à direita (mesmo padrão de Transactions.vue) -->
      <div class="mb-6 flex flex-col sm:flex-row gap-3 justify-between sm:items-center">
        <div class="flex items-center gap-3 min-w-0">
          <span class="hidden md:inline text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
            {{ loading ? 'Carregando...' : countLabel }}
          </span>
        </div>

        <div class="flex items-center gap-2 w-full sm:w-auto">
          <div class="relative w-full sm:w-80 sm:max-w-md">
            <svg class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input aria-label="Buscar por nome, marca ou EAN"
              v-model="searchQuery"
              type="text"
              placeholder="Buscar por nome, marca ou EAN..."
              class="h-11 w-full pl-10 pr-4 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500 dark:bg-gray-800 dark:border-gray-600 dark:text-white"
            />
          </div>

          <!-- Abre modal com Categorias/Tags/Marcas -->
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

          <!-- IA — menu único agrupando as ações de IA em lote; não é filtro, fica fora do modal de Filtros -->
          <DropdownMenu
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

      <!-- Modal de Filtros — uma tela por filtro (Categorias/Tags/Marcas), em
           vez de dropdown empilhado dentro do modal. -->
      <FiltersModal
        :show="isFiltersModalOpen"
        :sections="filterSections"
        :has-active="activeFiltersCount > 0"
        @close="isFiltersModalOpen = false"
        @clear="clearAllFilters"
      >
        <template #icon-category>
          <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>
        </template>
        <template #category>
          <CategoryFilterList v-model="selectedCategories" :categories="categories" />
        </template>

        <template #icon-tags>
          <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"/></svg>
        </template>
        <template #tags>
          <TagFilterList v-model="selectedTags" :tags="tags" />
        </template>

        <template #icon-brand>
          <svg class="h-4 w-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.59 13.41L11 3.83A2 2 0 009.59 3.2L4 3a1 1 0 00-1 1l.2 5.59a2 2 0 00.58 1.41l9.59 9.59a2 2 0 002.83 0l4.39-4.39a2 2 0 000-2.79z"/><circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none"/></svg>
        </template>
        <template #brand>
          <BrandFilterList v-model="selectedBrands" :brands="brands" />
        </template>
      </FiltersModal>

      <!-- Discreto, não bloqueia — mesmo aviso de Transactions.vue -->
      <p v-if="hasOpenRouterKey === false" class="mb-6 text-sm text-gray-500 dark:text-gray-400">
        <router-link to="/settings/openrouter" class="font-medium text-brand-600 hover:underline dark:text-brand-400">Configure sua chave de IA</router-link>
        pra categorizar pendentes, sugerir tags e usar a busca por IA no cadastro de itens.
      </p>

      <LoadingSpinner v-if="loading" />

      <!-- Sem botão de ação aqui — "+"/scanner já ficam no cabeçalho, logo
           acima; duplicar no meio da tela era redundante (e o "esconder só
           no mobile" via action-class nunca funcionou de verdade, o botão
           aparecia de qualquer jeito). -->
      <EmptyState
        v-else-if="filteredItems.length === 0"
        icon="fa-box"
        title="Nenhum item encontrado"
        description="Ajuste os filtros ou adicione um novo item do estoque da casa."
      />

      <CardGrid :cols="{ sm: 2, lg: 4 }" gap="sm" v-else>
        <div
          v-for="item in filteredItems" :key="item.id"
          class="group h-full flex flex-col rounded-xl border bg-white dark:bg-gray-800/50 overflow-hidden cursor-pointer hover:shadow-lg transition-all"
          :class="cardBorderClass(item)"
          @click="openDetailItem(item)"
        >
          <!-- Foto (estilo PDP) — imagem estática de placeholder quando não tem foto.
               Fundo branco fixo (não dark:bg-gray-900) + padding: fotos de produto vêm
               de fontes bem diferentes (câmera do usuário, thumbnail do OFF) com
               proporção/resolução variadas — object-contain sobre fundo neutro deixa
               o "molde" vazio ao redor consistente em vez de a foto branca destacar
               feio contra fundo escuro no dark mode. -->
          <div
            class="relative aspect-square overflow-hidden shrink-0 min-h-0"
            :class="photoUrls[item.id] ? 'bg-white p-3' : 'bg-gray-50 dark:bg-gray-900'"
          >
            <img v-if="photoUrls[item.id]" :src="photoUrls[item.id]" :alt="item.name" class="w-full h-full object-contain" />
            <div v-else class="w-full h-full flex flex-col items-center justify-center gap-1.5 text-gray-400 dark:text-gray-600">
              <VIcon name="fa-image" class="w-10 h-10" />
              <span class="text-[10px] font-semibold uppercase tracking-wider">Sem imagem</span>
            </div>

            <!-- Categoria, sobreposta na foto -->
            <div v-if="categoryById[item.category_id || '']" class="absolute top-2 left-2 max-w-[calc(100%-3.5rem)]">
              <span
                class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold shadow-sm truncate"
                :style="{ backgroundColor: categoryById[item.category_id || ''].color || '#71717a', color: textOn(categoryById[item.category_id || ''].color || '#71717a') }"
              >
                <VIcon :name="categoryById[item.category_id || ''].icon_slug || 'fa-box'" class="w-2.5 h-2.5 shrink-0" />
                <span class="truncate">{{ categoryById[item.category_id || ''].name }}</span>
              </span>
            </div>

            <!-- Ações — sempre visíveis abaixo de lg (toque não tem :hover
                 persistente); só ficam ocultas até o hover a partir de lg,
                 onde o mouse cobre esse gesto (F13/F14 da auditoria mobile). -->
            <div class="absolute top-2 right-2 flex gap-1.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 transition-opacity" @click.stop>
              <button class="w-11 h-11 lg:w-8 lg:h-8 flex items-center justify-center rounded-full bg-white/90 dark:bg-gray-900/90 text-gray-600 dark:text-gray-300 hover:text-brand-600 shadow-sm" title="Editar" aria-label="Editar item" @click="openEditItem(item)">
                <VIcon name="md-edit" class="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              </button>
              <button class="w-11 h-11 lg:w-8 lg:h-8 flex items-center justify-center rounded-full bg-white/90 dark:bg-gray-900/90 text-gray-600 dark:text-gray-300 hover:text-red-600 shadow-sm" title="Excluir" aria-label="Excluir item" @click="confirmDelete(item)">
                <VIcon name="md-delete" class="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              </button>
            </div>

            <!-- Avisos, sobrepostos embaixo da foto -->
            <div v-if="isEmpty(item) || isLow(item) || expiringFor(item.id)" class="absolute bottom-2 left-2 right-2 flex flex-wrap gap-1">
              <span v-if="isEmpty(item)" class="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold uppercase shadow-sm">Zerado</span>
              <span v-else-if="isLow(item)" class="px-1.5 py-0.5 rounded-full bg-amber-500 text-gray-950 text-[10px] font-bold uppercase shadow-sm">Estoque baixo</span>
              <span
                v-if="expiringFor(item.id)"
                class="px-1.5 py-0.5 rounded-full text-white text-[10px] font-bold shadow-sm"
                :class="expiringFor(item.id)!.days_until < 0 ? 'bg-red-600' : 'bg-violet-600'"
              >
                {{ expiringFor(item.id)!.days_until < 0 ? 'VENCIDO' : expiringFor(item.id)!.days_until === 0 ? 'VENCE HOJE' : `VENCE EM ${expiringFor(item.id)!.days_until}d` }}
              </span>
            </div>
          </div>

          <!-- Informações -->
          <div class="p-3 flex flex-col flex-1">
            <div v-if="(item.brand_id && brandById[item.brand_id]) || locationById[item.location_id || '']" class="flex flex-wrap items-center gap-1 mb-1.5">
              <span
                v-if="item.brand_id && brandById[item.brand_id]"
                class="px-1.5 py-0.5 rounded text-xs font-semibold truncate max-w-[45%]"
                :style="{ backgroundColor: brandById[item.brand_id].color || '#6366f1', color: textOn(brandById[item.brand_id].color || '#6366f1') }"
              >
                {{ brandById[item.brand_id].name }}
              </span>
              <span
                v-if="locationById[item.location_id || '']"
                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-semibold truncate max-w-[50%]"
                :style="{ backgroundColor: locationById[item.location_id || ''].color || '#6366f1', color: textOn(locationById[item.location_id || ''].color || '#6366f1') }"
              >
                <VIcon name="fa-map-marker-alt" class="w-2.5 h-2.5 shrink-0" />
                <span class="truncate">{{ locationById[item.location_id || ''].name }}</span>
              </span>
            </div>
            <h4 class="text-base font-semibold text-gray-900 dark:text-white truncate" :title="item.name">{{ item.name }}</h4>

            <p class="flex items-center gap-1 text-[11px] text-gray-400 mt-0.5" :class="{ invisible: !item.ean }">
              <span class="truncate">EAN {{ item.ean }}</span>
              <button
                class="shrink-0 text-gray-400 hover:text-brand-600 dark:hover:text-brand-400"
                title="Copiar EAN"
                @click.stop="copyEan(item.ean)"
              >
                <VIcon name="fa-copy" class="w-2.5 h-2.5" />
              </button>
            </p>

            <!-- Saldo — foco principal do card -->
            <div class="mt-3 flex items-end justify-between">
              <div>
                <p class="text-[10px] text-gray-400 uppercase tracking-wider">Saldo</p>
                <p class="text-2xl font-bold leading-none" :class="isEmpty(item) ? 'text-red-500' : isLow(item) ? 'text-amber-600 dark:text-amber-500' : 'text-gray-900 dark:text-white'">
                  {{ balanceFor(item.id) }}<span class="text-xs font-medium text-gray-400 ml-1">{{ unitLabel(item.unit) }}</span>
                </p>
              </div>
              <p v-if="item.min_quantity > 0" class="text-[10px] text-gray-400 text-right">mín. {{ item.min_quantity }} {{ unitLabel(item.unit) }}</p>
            </div>

            <!-- Preço por unidade — só aparece quando o item tem histórico de preço -->
            <div v-if="priceStatsByItem[item.id]" class="mt-3 pt-2.5 border-t border-dashed border-gray-200 dark:border-gray-700 space-y-0.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] text-gray-400 uppercase tracking-wider">Preço/un</span>
                <span
                  v-if="diffVsMedian(priceStatsByItem[item.id]) != null"
                  class="px-1.5 py-px rounded-full text-[10px] font-semibold"
                  :class="diffVsMedian(priceStatsByItem[item.id])! > 0 ? 'bg-brand-500/[0.14] text-brand-600 dark:text-brand-400' : 'bg-emerald-500/[0.14] text-emerald-600 dark:text-emerald-400'"
                >
                  {{ formatDiffVsMedian(diffVsMedian(priceStatsByItem[item.id])!) }}
                </span>
              </div>
              <p class="text-lg font-bold text-gray-900 dark:text-white leading-tight">
                {{ formatBRL(priceStatsByItem[item.id].current_price ?? priceStatsByItem[item.id].median_price) }}
                <span class="text-[11px] font-medium text-gray-400">{{ priceStatsByItem[item.id].current_price != null ? 'atual' : 'mediana' }}</span>
              </p>
              <p class="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                <template v-if="priceStatsByItem[item.id].samples === 1">1 registro de preço</template>
                <template v-else-if="priceStatsByItem[item.id].current_price == null">
                  {{ formatBRL(priceStatsByItem[item.id].min_price) }} – {{ formatBRL(priceStatsByItem[item.id].max_price) }} · sem compra em 90 dias
                </template>
                <template v-else>
                  Mediana {{ formatBRL(priceStatsByItem[item.id].median_price) }} · {{ formatBRL(priceStatsByItem[item.id].min_price) }} – {{ formatBRL(priceStatsByItem[item.id].max_price) }}
                </template>
              </p>
            </div>

            <!-- Acesso rápido pra ajustar saldo sem abrir o item — desconta/soma
                 sempre no lote que vence primeiro (mesmo FIFO do resto do módulo).
                 mt-auto gruda no rodapé do card mesmo com conteúdo de altura
                 variável acima (badge de marca/local, EAN, avisos) — assim os
                 botões ficam sempre na mesma altura entre os cards da mesma
                 linha, mais fácil de tocar. -->
            <div class="flex items-center gap-2 mt-auto pt-3" @click.stop>
              <button
                class="flex-1 h-8 flex items-center justify-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                title="Diminuir 1"
                :disabled="adjustingId === item.id || isEmpty(item)"
                @click="handleDecrement(item)"
              >
                <VIcon name="fa-minus" class="w-3 h-3" />
              </button>
              <button
                class="flex-1 h-8 flex items-center justify-center rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                :title="isEmpty(item) ? 'Sem lote — adicione um lote pelo detalhe do item' : 'Aumentar 1'"
                :disabled="adjustingId === item.id || isEmpty(item)"
                @click="handleIncrement(item)"
              >
                <VIcon name="fa-plus" class="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      </CardGrid>
    </PageCard>

    <ItemModal :show="showItemModal" :item-to-edit="editingItem" @close="closeModal" @saved="handleItemSaved" />

    <!-- Detalhe do item — abre ao clicar no card, mostra a lista de lotes -->
    <EntityDetailModal
      :show="showDetailModal"
      size="lg"
      :title="detailItem?.name || ''"
      :subtitle="(detailItem?.brand_id && brandById[detailItem.brand_id]?.name) || undefined"
      :icon-slug="(detailItem?.category_id && categoryById[detailItem.category_id]?.icon_slug) || 'fa-box'"
      :avatar-color="(detailItem?.category_id && categoryById[detailItem.category_id]?.color) || undefined"
      :tabs="detailTabs"
      @close="closeDetail"
      @edit="detailItem && openEditItem(detailItem)"
      @delete="deleteFromDetail"
    >
      <template v-if="detailItem?.ean" #footer-left>
        <Button variant="outline" size="sm" :disabled="offLoading" :on-click="fetchOffNutrition">
          <VIcon :name="offLoading ? 'fa-spinner' : 'fa-search'" :class="['w-3.5 h-3.5', { 'animate-spin': offLoading }]" />
          {{ offLoading ? 'Buscando...' : 'Buscar' }}
        </Button>
        <Button variant="outline" size="sm" :on-click="() => openOffProductPage(detailItem!.ean!)">
          <VIcon name="fa-external-link-alt" class="w-3.5 h-3.5" />
          Ver no OFF
        </Button>
      </template>

      <template #details>
        <div v-if="detailItem" class="flex flex-col-reverse sm:flex-row gap-5">
          <div class="flex-1 min-w-0 space-y-4">
            <div>
              <p class="text-xs text-gray-400 uppercase tracking-wider">Saldo total</p>
              <p class="text-3xl font-bold leading-none" :class="isEmpty(detailItem) ? 'text-red-500' : isLow(detailItem) ? 'text-amber-600 dark:text-amber-500' : 'text-gray-900 dark:text-white'">
                {{ balanceFor(detailItem.id) }}<span class="text-sm font-medium text-gray-400 ml-1">{{ unitLabel(detailItem.unit) }}</span>
              </p>
            </div>

            <div v-if="detailPriceStats" class="rounded-xl border border-gray-200 dark:border-gray-800 p-3.5 space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-xs text-gray-400 uppercase tracking-wider">Preço por unidade</span>
                <span class="text-xs text-gray-400">{{ detailPriceStats.samples }} {{ detailPriceStats.samples === 1 ? 'compra registrada' : 'compras registradas' }}</span>
              </div>
              <PriceStatsTiles :stats="detailPriceStats" />
            </div>

            <div class="grid grid-cols-2 gap-3 text-sm">
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Categoria</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ categoryById[detailItem.category_id || '']?.name || 'Sem categoria' }}</span>
              </div>
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Marca</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ (detailItem.brand_id && brandById[detailItem.brand_id]?.name) || '—' }}</span>
              </div>
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Localização</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ locationById[detailItem.location_id || '']?.name || '—' }}</span>
              </div>
              <div>
                <span class="block text-xs text-gray-400 uppercase tracking-wider">Estoque mínimo</span>
                <span class="font-medium text-gray-800 dark:text-white">{{ detailItem.min_quantity > 0 ? `${detailItem.min_quantity} ${unitLabel(detailItem.unit)}` : 'Não definido' }}</span>
              </div>
              <div v-if="detailItem.ean">
                <span class="block text-xs text-gray-400 uppercase tracking-wider">EAN</span>
                <span class="inline-flex items-center gap-1.5 font-medium text-gray-800 dark:text-white">
                  {{ detailItem.ean }}
                  <button class="text-gray-400 hover:text-brand-600 dark:hover:text-brand-400" title="Copiar EAN" @click="copyEan(detailItem.ean)">
                    <VIcon name="fa-copy" class="w-3 h-3" />
                  </button>
                </span>
              </div>
            </div>

            <div v-if="detailItem.notes">
              <span class="block text-xs text-gray-400 uppercase tracking-wider mb-1">Observações</span>
              <p class="text-sm text-gray-700 dark:text-gray-300">{{ detailItem.notes }}</p>
            </div>
          </div>

          <div
            class="w-full sm:w-44 h-44 rounded-lg overflow-hidden flex items-center justify-center shrink-0"
            :class="photoUrls[detailItem.id] ? 'bg-white p-3' : 'bg-gray-100 dark:bg-gray-900'"
          >
            <img v-if="photoUrls[detailItem.id]" :src="photoUrls[detailItem.id]" class="w-full h-full object-contain" />
            <div v-else class="flex flex-col items-center gap-1.5 text-gray-400 dark:text-gray-600">
              <VIcon name="fa-image" class="w-10 h-10" />
              <span class="text-[10px] font-semibold uppercase tracking-wider">Sem imagem</span>
            </div>
          </div>
        </div>
      </template>

      <template #lotes>
        <div class="flex items-center justify-between mb-3">
          <p class="text-sm text-gray-500 dark:text-gray-400">Lotes cadastrados</p>
          <Button variant="outline" size="sm" icon="edit" :on-click="openNewLote">+ Lote</Button>
        </div>
        <EmptyState v-if="detailLotes.length === 0" icon="fa-box-open" title="Nenhum lote cadastrado" description="Adicione um lote pra começar a controlar validade e quantidade." />
        <div v-else class="space-y-2">
          <div
            v-for="lote in detailLotes" :key="lote.id"
            class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800/60 rounded-lg text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800"
            @click="openEditLote(lote)"
          >
            <div>
              <span class="font-medium text-gray-800 dark:text-white">{{ lote.quantity }} {{ unitLabel(detailItem?.unit) }}</span>
              <span v-if="lote.expiration_date" class="ml-2 text-xs text-gray-500 dark:text-gray-400">
                Vence {{ new Date(lote.expiration_date + 'T12:00:00').toLocaleDateString('pt-BR') }}
              </span>
              <span v-else class="ml-2 text-xs text-gray-400">Sem validade</span>
            </div>
            <div class="flex items-center gap-3">
              <span v-if="lote.unit_price" class="text-xs text-gray-500 dark:text-gray-400">{{ formatBRL(lote.unit_price) }}/un</span>
              <VIcon name="md-edit" class="w-3.5 h-3.5 text-gray-400" />
            </div>
          </div>
        </div>
      </template>

      <template #graficos>
        <PriceHistoryChart v-if="detailItem && detailPriceStats" :item-id="detailItem.id" :stats="detailPriceStats" />
      </template>

      <template #off>
        <div class="space-y-5">
          <p v-if="detailItem?.off_nutrition_fetched_at" class="text-xs text-gray-400">
            Buscado em {{ formatOffFetchedAt(detailItem.off_nutrition_fetched_at) }}
          </p>

          <template v-if="detailItem?.off_nutrition">
            <p v-if="!detailItem.off_nutrition.found" class="text-sm text-gray-500 dark:text-gray-400">
              Produto não encontrado no Open Food Facts pelo EAN {{ detailItem.ean }}.
            </p>
            <template v-else>
              <div class="flex items-center gap-6">
                <div v-if="detailItem.off_nutrition.nutriscore_grade" class="flex flex-col items-center gap-1">
                  <span
                    class="w-10 h-10 rounded-full flex items-center justify-center font-bold uppercase"
                    :class="detailItem.off_nutrition.nutriscore_grade?.toLowerCase() === 'c' ? 'text-gray-900' : 'text-white'"
                    :style="{ backgroundColor: nutriscoreColor(detailItem.off_nutrition.nutriscore_grade) }"
                  >
                    {{ detailItem.off_nutrition.nutriscore_grade }}
                  </span>
                  <span class="text-[10px] text-gray-400 uppercase tracking-wider">Nutri-Score</span>
                </div>
                <div v-if="detailItem.off_nutrition.nova_group" class="flex flex-col items-center gap-1">
                  <span class="w-10 h-10 rounded-full flex items-center justify-center bg-gray-100 dark:bg-gray-800 font-bold text-gray-700 dark:text-gray-200">
                    {{ Math.round(detailItem.off_nutrition.nova_group) }}
                  </span>
                  <span class="text-[10px] text-gray-400 uppercase tracking-wider text-center">{{ novaLabel(detailItem.off_nutrition.nova_group) }}</span>
                </div>
              </div>

              <div v-if="nutrimentRows(detailItem.off_nutrition.nutriments).length > 0">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-2">Informação nutricional</p>
                <div class="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800 text-sm">
                  <div class="grid grid-cols-3 px-3 py-1.5 text-[10px] text-gray-400 uppercase tracking-wider">
                    <span></span><span class="text-right">100g</span><span class="text-right">Porção</span>
                  </div>
                  <div v-for="row in nutrimentRows(detailItem.off_nutrition.nutriments)" :key="row.label" class="grid grid-cols-3 px-3 py-2">
                    <span class="text-gray-600 dark:text-gray-300">{{ row.label }}</span>
                    <span class="text-right font-medium text-gray-900 dark:text-white">{{ row.per100g }}</span>
                    <span class="text-right text-gray-500 dark:text-gray-400">{{ row.perServing }}</span>
                  </div>
                </div>
              </div>

              <div v-if="detailItem.off_nutrition.ingredients_text">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-1">Ingredientes</p>
                <p class="text-sm text-gray-700 dark:text-gray-300">{{ detailItem.off_nutrition.ingredients_text }}</p>
              </div>

              <div v-if="(detailItem.off_nutrition.allergens_hierarchy || []).length > 0">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-1.5">Alérgenos</p>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="tag in detailItem.off_nutrition.allergens_hierarchy" :key="tag"
                    class="px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300"
                  >
                    {{ offTagLabel(tag) }}
                  </span>
                </div>
              </div>

              <div v-if="(detailItem.off_nutrition.labels_tags || []).length > 0">
                <p class="text-xs text-gray-400 uppercase tracking-wider mb-1.5">Selos</p>
                <div class="flex flex-wrap gap-1.5">
                  <span
                    v-for="tag in detailItem.off_nutrition.labels_tags" :key="tag"
                    class="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  >
                    {{ offTagLabel(tag) }}
                  </span>
                </div>
              </div>
            </template>
          </template>

          <EmptyState
            v-else
            icon="fa-leaf"
            title="Sem dados do Open Food Facts"
            description='Busque o EAN no botão "Buscar" da edição do item pra trazer Nutri-Score, tabela nutricional, ingredientes e mais.'
          />
        </div>
      </template>
    </EntityDetailModal>

    <LoteModal
      :show="loteModalOpen"
      :item-id="detailItem?.id || null"
      :workspace-id="currentWorkspace?.id || null"
      :lote-to-edit="editingLote"
      :unit="unitLabel(detailItem?.unit)"
      @close="loteModalOpen = false"
      @saved="handleLoteSaved"
      @deleted="handleLoteSaved"
    />

    <ConfirmModal
      :show="deleteModal.show"
      title="Excluir Item"
      :message="`Tem certeza que deseja excluir '${deleteModal.item?.name}'? Isso também remove os lotes e o histórico de movimentações dele.`"
      :loading="deleteModal.loading"
      @cancel="deleteModal.show = false"
      @confirm="confirmDeleteItem"
    />
  </AdminLayout>



  <BarcodeScannerModal
    :show="showScanner"
    @close="closeScanner"
    @item-saved="() => fetchItems({ silent: true })"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useQuickCreate } from '@/composables/useQuickCreate';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import { useEmbedded } from '@/composables/useEmbedded';
import AdminLayout from '@/components/layout/AdminLayout.vue';
import PageBreadcrumb from '@/components/common/PageBreadcrumb.vue';
import PageAddButton from '@/components/common/PageAddButton.vue';
import PageCard from '@/components/ui/PageCard.vue';
import CardGrid from '@/components/ui/CardGrid.vue';
import Button from '@/components/ui/Button.vue';
import ActionIcon from '@/components/ui/ActionIcon.vue';
import { AI_TRIGGER_CLASS } from '@/components/ui/aiStyles';
import LoadingSpinner from '@/components/ui/LoadingSpinner.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ConfirmModal from '@/components/ui/ConfirmModal.vue';
import EntityDetailModal from '@/components/common/EntityDetailModal.vue';
import ItemModal from '@/components/inventory/ItemModal.vue';
import LoteModal from '@/components/inventory/LoteModal.vue';
import BarcodeScannerModal from '@/components/inventory/BarcodeScannerModal.vue';
import DropdownMenu from '@/components/common/DropdownMenu.vue';
import TagFilterList from '@/components/common/TagFilterList.vue';
import CategoryFilterList from '@/components/common/CategoryFilterList.vue';
import BrandFilterList from '@/components/inventory/BrandFilterList.vue';
import FiltersModal, { type FilterSection } from '@/components/common/FiltersModal.vue';
import { supabase } from '@/lib/supabase';
import { trimAndCenter } from '@/utils/imageTrim';
import { useToast } from '@/composables/useToast';
import { useWorkspaceStore } from '@/stores/workspace';
import { callEdgeFunction } from '@/composables/useEdgeFunction';
import { textOn } from '@/utils/colors';
import { unitLabel } from '@/utils/units';
import { formatBRL } from '@/utils/currency';
import PriceStatsTiles from '@/components/inventory/PriceStatsTiles.vue';
import PriceHistoryChart from '@/components/inventory/PriceHistoryChart.vue';
import { diffVsMedian, formatDiffVsMedian, type PriceStats } from '@/components/inventory/priceStats';

const route = useRoute();
const router = useRouter();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(useWorkspaceStore());
const { success: toastSuccess, error: toastError } = useToast();
const { isEmbedded } = useEmbedded();

interface EstoqueItem {
  id: string; workspace_id: string; name: string; brand_id: string | null; ean: string | null;
  unit: string; category_id: string | null; product_catalog_id: string | null; source: string;
  image_path: string | null; min_quantity: number; notes: string | null; location_id: string | null;
  tag_ids: string[]; off_nutrition: Record<string, any> | null; off_nutrition_fetched_at: string | null;
}
interface EstoqueCategory { id: string; name: string; icon_slug: string | null; color: string | null; parent_id: string | null }
interface Lote { id: string; item_id: string; workspace_id: string; quantity: number; expiration_date: string | null; purchased_at: string | null; unit_price: number | null }

const loading = ref(false);
const items = ref<EstoqueItem[]>([]);
const categories = ref<EstoqueCategory[]>([]);
const locations = ref<{ id: string; name: string; color: string | null }[]>([]);
const brands = ref<{ id: string; name: string; color: string | null }[]>([]);
const tags = ref<{ id: string; name: string; color: string }[]>([]);
const balances = ref<Record<string, number>>({});
const expiringByItem = ref<Record<string, { days_until: number }>>({});
// Estatísticas de preço por unidade (atual/mediana/menor/maior) — só itens
// com histórico entram no mapa; ausência = não mostra nada no card/detalhe.
const priceStatsByItem = ref<Record<string, PriceStats>>({});

const fetchPriceStats = async () => {
  if (!currentWorkspace.value) return;
  try {
    const { data, error } = await supabase.rpc('get_estoque_price_stats', { p_workspace_id: currentWorkspace.value.id });
    if (error) throw error;
    const map: Record<string, PriceStats> = {};
    (data || []).forEach((row: PriceStats) => { map[row.item_id] = row; });
    priceStatsByItem.value = map;
  } catch (err) {
    // Preço é informação complementar — falha aqui não pode derrubar a listagem.
    priceStatsByItem.value = {};
    console.error('[Items] get_estoque_price_stats falhou:', err);
  }
};
const photoUrls = ref<Record<string, string>>({});

const searchQuery = ref('');
const selectedCategories = ref<string[]>([]);
const selectedTags = ref<string[]>([]);
const selectedBrands = ref<string[]>([]);

const categoryById = computed(() => Object.fromEntries(categories.value.map((c) => [c.id, c])));
const locationById = computed(() => Object.fromEntries(locations.value.map((l) => [l.id, l])));
const brandById = computed(() => Object.fromEntries(brands.value.map((b) => [b.id, b])));

const balanceFor = (itemId: string) => balances.value[itemId] ?? 0;
const isLow = (item: EstoqueItem) => item.min_quantity > 0 && balanceFor(item.id) < item.min_quantity;
const isEmpty = (item: EstoqueItem) => balanceFor(item.id) <= 0;

const copyEan = async (ean: string | null) => {
  if (!ean) return;
  try {
    await navigator.clipboard.writeText(ean);
    toastSuccess('EAN copiado.');
  } catch {
    toastError('Não foi possível copiar o EAN.');
  }
};

// Acesso rápido +/- na listagem — desconta/soma sempre no lote que vence
// primeiro (mesmo FIFO de register_estoque_consumption/increment_estoque_stock).
const adjustingId = ref<string | null>(null);
const handleIncrement = async (item: EstoqueItem) => {
  if (adjustingId.value) return;
  adjustingId.value = item.id;
  try {
    const { error } = await supabase.rpc('increment_estoque_stock', { p_item_id: item.id, p_quantity: 1, p_source: 'manual' });
    if (error) throw error;
    await fetchItems({ silent: true });
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível aumentar o estoque.');
  } finally {
    adjustingId.value = null;
  }
};
const handleDecrement = async (item: EstoqueItem) => {
  if (adjustingId.value) return;
  adjustingId.value = item.id;
  try {
    const { error } = await supabase.rpc('register_estoque_consumption', { p_item_id: item.id, p_quantity: 1, p_source: 'manual', p_notes: null });
    if (error) throw error;
    await fetchItems({ silent: true });
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível diminuir o estoque.');
  } finally {
    adjustingId.value = null;
  }
};

// Prioridade da borda quando mais de uma condição bate: zerado/vencido (mais
// urgente, vermelho) > estoque baixo (âmbar) > vencendo em breve, ainda não
// vencido (roxo) > sem aviso (cinza padrão).
const cardBorderClass = (item: EstoqueItem) => {
  const expiring = expiringFor(item.id);
  if (isEmpty(item) || (expiring && expiring.days_until < 0)) {
    return 'border-red-300 dark:border-red-800 ring-1 ring-red-100 dark:ring-red-900/40 hover:border-red-400 dark:hover:border-red-700';
  }
  if (isLow(item)) {
    return 'border-amber-300 dark:border-amber-700 ring-1 ring-amber-100 dark:ring-amber-900/40 hover:border-amber-400 dark:hover:border-amber-600';
  }
  if (expiring) {
    return 'border-violet-300 dark:border-violet-700 ring-1 ring-violet-100 dark:ring-violet-900/40 hover:border-violet-400 dark:hover:border-violet-600';
  }
  return 'border-gray-100 dark:border-gray-800 hover:border-gray-200 dark:hover:border-gray-700';
};
const expiringFor = (itemId: string) => expiringByItem.value[itemId] ?? null;

const clearAllFilters = () => {
  selectedTags.value = [];
  selectedCategories.value = [];
  selectedBrands.value = [];
  searchQuery.value = '';
};

const isFiltersModalOpen = ref(false);
const activeFiltersCount = computed(
  () => selectedTags.value.length + selectedCategories.value.length + selectedBrands.value.length
);

const openFiltersModal = () => { isFiltersModalOpen.value = true; };

const filterSections = computed<FilterSection[]>(() => {
  const nCat = selectedCategories.value.length;
  const nTag = selectedTags.value.length;
  const nBrand = selectedBrands.value.length;
  return [
    { id: 'category', label: 'Categorias', summary: nCat === 0 ? 'Todas' : `${nCat} ${nCat === 1 ? 'selecionada' : 'selecionadas'}` },
    { id: 'tags', label: 'Tags', summary: nTag === 0 ? 'Todas' : `${nTag} ${nTag === 1 ? 'selecionada' : 'selecionadas'}` },
    { id: 'brand', label: 'Marcas', summary: nBrand === 0 ? 'Todas' : `${nBrand} ${nBrand === 1 ? 'selecionada' : 'selecionadas'}` },
  ];
});

// IA — categorizar pendentes / sugerir tags em lote, mesmo padrão de
// Transactions.vue (handleCategorizePending/handleSuggestTagsPending).
const categorizingPending = ref(false);
const suggestingTagsPending = ref(false);

const handleCategorizePending = async () => {
  if (!currentWorkspace.value) return;
  categorizingPending.value = true;
  try {
    const r = await callEdgeFunction<{ processed: number; categorized: number; remaining: number }>(
      'categorize-pending-estoque-items',
      { workspaceId: currentWorkspace.value.id },
    );
    toastSuccess(`${r.categorized} de ${r.processed} itens categorizados por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
    await fetchItems();
  } catch (err: any) {
    toastError(err?.message || 'Erro ao categorizar pendentes.');
  } finally {
    categorizingPending.value = false;
  }
};

const handleSuggestTagsPending = async () => {
  if (!currentWorkspace.value) return;
  suggestingTagsPending.value = true;
  try {
    const r = await callEdgeFunction<{ processed: number; tagged: number; remaining: number }>(
      'suggest-tags-pending-estoque-items',
      { workspaceId: currentWorkspace.value.id },
    );
    toastSuccess(`${r.tagged} de ${r.processed} itens receberam tags por IA.${r.remaining ? ` ${r.remaining} ainda pendentes.` : ''}`);
    await fetchItems();
  } catch (err: any) {
    toastError(err?.message || 'Erro ao sugerir tags.');
  } finally {
    suggestingTagsPending.value = false;
  }
};

// "12 itens" — ou "5 de 12 itens" com busca/filtro ativo.
const countLabel = computed(() => {
  const total = items.value.length;
  const shown = filteredItems.value.length;
  const noun = total === 1 ? 'item' : 'itens';
  return shown === total ? `${total} ${noun}` : `${shown} de ${total} ${noun}`;
});

const filteredItems = computed(() => {
  const term = searchQuery.value.trim().toLowerCase();
  return items.value.filter((item) => {
    const brandName = (item.brand_id && brandById.value[item.brand_id]?.name) || '';
    const ean = item.ean || '';
    if (term && !item.name.toLowerCase().includes(term) && !brandName.toLowerCase().includes(term) && !ean.includes(term)) return false;
    if (selectedCategories.value.length > 0 && (!item.category_id || !selectedCategories.value.includes(item.category_id))) return false;
    if (selectedBrands.value.length > 0 && (!item.brand_id || !selectedBrands.value.includes(item.brand_id))) return false;
    if (selectedTags.value.length > 0 && !item.tag_ids.some((id) => selectedTags.value.includes(id))) return false;
    return true;
  });
});

const fetchCategories = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase
    .from('categories_resolved')
    .select('id, name, icon_slug, color, parent_id')
    .eq('type', 'estoque')
    .eq('workspace_id', currentWorkspace.value.id)
    .order('name');
  categories.value = data || [];
};

const fetchLocations = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('estoque_locations').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  locations.value = data || [];
};

const fetchBrands = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('estoque_brands').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  brands.value = data || [];
};

const fetchTags = async () => {
  if (!currentWorkspace.value) return;
  const { data } = await supabase.from('tags').select('id, name, color').eq('workspace_id', currentWorkspace.value.id).order('name');
  tags.value = data || [];
};

// silent=true pula o loading.value (usado pelo +/- rápido do card): sem
// isso, o CardGrid inteiro some pra dar lugar ao spinner por um instante,
// a página encolhe e o navegador reajusta o scroll pro topo — parecia bug
// de "scroll subindo sozinho" a cada clique.
const fetchItems = async (opts: { silent?: boolean } = {}) => {
  if (!currentWorkspace.value) return;
  if (!opts.silent) loading.value = true;
  try {
    const { data, error } = await supabase
      .from('estoque_items')
      .select('*, estoque_item_tags(tag_id)')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('name');
    if (error) throw error;
    items.value = (data || []).map((row: any) => ({ ...row, tag_ids: (row.estoque_item_tags || []).map((t: any) => t.tag_id) }));

    // URL assinada de todas as fotos em 1 chamada só (createSignedUrls aceita
    // lote de paths e devolve na mesma ordem) — bucket é privado.
    const withImage = items.value.filter((i) => i.image_path);
    if (withImage.length) {
      const { data: signed } = await supabase.storage
        .from('estoque-items')
        .createSignedUrls(withImage.map((i) => i.image_path!), 300);
      const photoMap: Record<string, string> = {};
      (signed || []).forEach((s: any, idx: number) => { if (s.signedUrl) photoMap[withImage[idx].id] = s.signedUrl; });
      photoUrls.value = photoMap;
    } else {
      photoUrls.value = {};
    }

    // Saldo de todos os itens em 1 query só (evita N chamadas de
    // get_estoque_item_balance pra cada card da lista).
    const ids = items.value.map((i) => i.id);
    if (ids.length) {
      const { data: lotes } = await supabase.from('estoque_lotes').select('item_id, quantity').in('item_id', ids);
      const map: Record<string, number> = {};
      (lotes || []).forEach((l: any) => { map[l.item_id] = (map[l.item_id] || 0) + Number(l.quantity); });
      balances.value = map;

      // Aviso de vencimento incorporado direto no card (sem tela separada) —
      // mesma RPC usada antes na tela "Avisos", só que agora vira um badge
      // por item; guarda sempre o lote mais urgente (menor days_until).
      const { data: expiring } = await supabase.rpc('get_expiring_items', { p_workspace_id: currentWorkspace.value.id, p_days_ahead: 30 });
      const expMap: Record<string, { days_until: number }> = {};
      (expiring || []).forEach((row: any) => {
        if (!expMap[row.item_id] || row.days_until < expMap[row.item_id].days_until) {
          expMap[row.item_id] = { days_until: row.days_until };
        }
      });
      expiringByItem.value = expMap;

      await fetchPriceStats();
    } else {
      balances.value = {};
      expiringByItem.value = {};
      priceStatsByItem.value = {};
    }
  } catch (err: any) {
    toastError(err?.message || 'Erro ao carregar itens.');
  } finally {
    if (!opts.silent) loading.value = false;
  }
};

const showItemModal = ref(false);
const editingItem = ref<EstoqueItem | null>(null);

const openNewItem = () => { editingItem.value = null; showItemModal.value = true; };
const openEditItem = (item: EstoqueItem) => void router.push(`/inventory/items/${item.id}/edit`);
const closeModal = () => {
  showItemModal.value = false;
  if (route.params.id || route.path === '/inventory/items/new') void router.push('/inventory/items');
};
const handleItemSaved = () => { closeModal(); void fetchItems(); };

// Scanner de código de barras — FAB mobile abre direto, sem submenu. Cobre
// câmera e digitação manual — o campo de código já vive dentro do próprio
// scanner.
const showScanner = ref(false);
// Dentro do app nativo (WebView do Flutter), a câmera do scanner web nunca
// funcionou de verdade — ver lib/screens/scanner_screen.dart no domus-app. Nesse
// contexto, pede pro shell nativo abrir a tela de scanner dele em vez de
// navegar pra rota web (`DomusNative` é o JavaScriptChannel registrado em
// ShellScreen.initState). Fora do app (browser), comportamento de sempre.
const openScanFromFab = () => {
  const domusNative = (window as any).DomusNative;
  if (isEmbedded.value && domusNative) {
    domusNative.postMessage(JSON.stringify({ action: 'openScanner' }));
    return;
  }
  void router.push('/inventory/scan');
};
const closeScanner = () => { void router.push('/inventory/items'); };

// Detalhe do item (clique no card) — mostra visão geral + lista de lotes.
const showDetailModal = ref(false);
const detailItem = ref<EstoqueItem | null>(null);
const detailLotes = ref<Lote[]>([]);
const loteModalOpen = ref(false);
const editingLote = ref<Lote | null>(null);

const openDetailItem = (item: EstoqueItem) => void router.push(`/inventory/items/${item.id}`);
const closeDetail = () => {
  showDetailModal.value = false;
  if (route.params.id) void router.push('/inventory/items');
};

const fetchDetailLotes = async (itemId: string) => {
  const { data } = await supabase.from('estoque_lotes').select('*').eq('item_id', itemId).order('expiration_date', { ascending: true, nullsFirst: false });
  detailLotes.value = data || [];
};

const detailTabs = computed(() => {
  const tabs = [
    { key: 'details', label: 'Detalhes' },
    { key: 'lotes', label: 'Lotes', count: detailLotes.value.length },
  ];
  if (detailPriceStats.value) tabs.push({ key: 'graficos', label: 'Gráficos' });
  if (detailItem.value?.ean) tabs.push({ key: 'off', label: 'Open Food Facts' });
  return tabs;
});

const detailPriceStats = computed<PriceStats | null>(() => (detailItem.value && priceStatsByItem.value[detailItem.value.id]) || null);

// Nutri-Score/NOVA/tabela nutricional/ingredientes/alérgenos/selos — busca
// pelo botão "Buscar" no footer (rodapé) dos detalhes, sobrescreve o que
// tiver salvo. Mesma busca acontece também no ItemModal (busca por EAN na
// edição); aqui é um atalho pra atualizar sem precisar abrir o form de edição.
// Também traz a foto do OFF (mesma regra do ItemModal: só se o item ainda
// não tiver foto própria — nunca substitui foto já cadastrada).
const OFF_NUTRITION_FIELDS = 'nutriscore_grade,nova_group,nutriments,ingredients_text,allergens_hierarchy,labels_tags,image_url';
const PHOTO_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_SIZE_BYTES = 5 * 1024 * 1024;
const offLoading = ref(false);

const applyRemotePhotoToItem = async (itemId: string, remoteUrl: string) => {
  if (!currentWorkspace.value) return null;
  try {
    const res = await fetch(remoteUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!PHOTO_ACCEPTED_TYPES.includes(blob.type) || blob.size > PHOTO_MAX_SIZE_BYTES) return null;
    const processed = await trimAndCenter(blob).catch(() => blob);
    const path = `${currentWorkspace.value.id}/${itemId}/${Date.now()}-openfoodfacts.jpg`;
    const { error: upErr } = await supabase.storage.from('estoque-items').upload(path, processed, { upsert: true, contentType: 'image/jpeg' });
    if (upErr) return null;
    await supabase.from('estoque_items').update({ image_path: path }).eq('id', itemId);
    const { data: signed } = await supabase.storage.from('estoque-items').createSignedUrl(path, 300);
    if (signed?.signedUrl) photoUrls.value[itemId] = signed.signedUrl;
    return path;
  } catch {
    return null; // foto é um bônus da busca, não deve gerar erro pro usuário
  }
};

const fetchOffNutrition = async () => {
  if (!detailItem.value?.ean) return;
  const item = detailItem.value;
  offLoading.value = true;
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${item.ean}.json?fields=${OFF_NUTRITION_FIELDS}`);
    const json = await res.json();
    const found = json.status === 1 && json.product;
    const offNutrition = found ? { found: true, ...json.product } : { found: false };
    const fetchedAt = new Date().toISOString();

    let imagePath = item.image_path;
    if (found && json.product.image_url && !item.image_path) {
      imagePath = await applyRemotePhotoToItem(item.id, json.product.image_url);
    }

    const { error } = await supabase
      .from('estoque_items')
      .update({ off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt })
      .eq('id', item.id);
    if (error) throw error;

    detailItem.value = { ...item, off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt, image_path: imagePath };
    const idx = items.value.findIndex((i) => i.id === item.id);
    if (idx !== -1) items.value[idx] = { ...items.value[idx], off_nutrition: offNutrition, off_nutrition_fetched_at: fetchedAt, image_path: imagePath };
  } catch (err) {
    console.error('Erro ao buscar dados no Open Food Facts:', err);
    toastError('Erro ao buscar dados no Open Food Facts.');
  } finally {
    offLoading.value = false;
  }
};

const formatOffFetchedAt = (iso: string) => new Date(iso).toLocaleString('pt-BR');

const nutriscoreColor = (grade: string) => {
  const colors: Record<string, string> = { a: '#038141', b: '#85bb2f', c: '#fecb02', d: '#ee8100', e: '#e63e11' };
  return colors[grade?.toLowerCase()] || '#9ca3af';
};

const novaLabel = (group: number) => {
  const labels: Record<number, string> = {
    1: 'Não/minimamente processado',
    2: 'Ingrediente culinário processado',
    3: 'Processado',
    4: 'Ultraprocessado',
  };
  return labels[Math.round(group)] || 'NOVA';
};

const NUTRIMENT_DEFS = [
  { key: 'energy-kcal', label: 'Energia', unit: 'kcal' },
  { key: 'sugars', label: 'Açúcares', unit: 'g' },
  { key: 'fat', label: 'Gorduras', unit: 'g' },
  { key: 'saturated-fat', label: 'Gordura saturada', unit: 'g' },
  { key: 'salt', label: 'Sal', unit: 'g' },
  { key: 'proteins', label: 'Proteínas', unit: 'g' },
];

const nutrimentRows = (nutriments: Record<string, any> | undefined) => {
  if (!nutriments) return [];
  return NUTRIMENT_DEFS
    .filter((d) => nutriments[`${d.key}_100g`] !== undefined || nutriments[`${d.key}_serving`] !== undefined)
    .map((d) => ({
      label: d.label,
      per100g: nutriments[`${d.key}_100g`] !== undefined ? `${nutriments[`${d.key}_100g`]} ${d.unit}` : '—',
      perServing: nutriments[`${d.key}_serving`] !== undefined ? `${nutriments[`${d.key}_serving`]} ${d.unit}` : '—',
    }));
};

const offTagLabel = (tag: string) => {
  const clean = tag.replace(/^[a-z]{2,3}:/, '').replace(/-/g, ' ');
  return clean.charAt(0).toUpperCase() + clean.slice(1);
};

const openOffProductPage = (ean: string) => window.open(`https://world.openfoodfacts.org/product/${ean}`, '_blank');

const openNewLote = () => { editingLote.value = null; loteModalOpen.value = true; };
const openEditLote = (lote: Lote) => { editingLote.value = lote; loteModalOpen.value = true; };
const handleLoteSaved = async () => {
  loteModalOpen.value = false;
  if (detailItem.value) {
    await Promise.all([fetchDetailLotes(detailItem.value.id), fetchItems()]);
  }
};

// Sincroniza modal de detalhe/edição com a URL (/inventory/items/:id e
// /inventory/items/:id/edit) — permite link direto e faz o botão voltar do
// navegador fechar o modal certo.
watch(
  () => [route.params.id, route.path, items.value] as const,
  async () => {
    showScanner.value = route.path === '/inventory/scan';
    if (showScanner.value) {
      showDetailModal.value = false;
      showItemModal.value = false;
      return;
    }
    if (route.path === '/inventory/items/new') {
      showDetailModal.value = false;
      openNewItem();
      return;
    }
    const id = route.params.id as string | undefined;
    if (!id) { showItemModal.value = false; showDetailModal.value = false; return; }
    const item = items.value.find((i) => i.id === id);
    if (!item) return;
    if (route.path.endsWith('/edit')) {
      showDetailModal.value = false;
      editingItem.value = item;
      showItemModal.value = true;
    } else {
      showItemModal.value = false;
      detailItem.value = item;
      showDetailModal.value = true;
      await fetchDetailLotes(item.id);
    }
  },
  { immediate: true },
);

const deleteModal = ref<{ show: boolean; loading: boolean; item: EstoqueItem | null }>({ show: false, loading: false, item: null });
const confirmDelete = (item: EstoqueItem) => { deleteModal.value = { show: true, loading: false, item }; };
// Fecha o modal de detalhe (via navegação de rota, mesmo padrão de
// Categories.vue/Tags.vue/Budgets.vue/Goals.vue/Subscriptions.vue) antes de
// abrir a confirmação — sem isso o detalhe ficava aberto por trás mesmo
// depois do item já ter sido excluído.
const deleteFromDetail = () => {
  if (!detailItem.value) return;
  const item = detailItem.value;
  void router.push('/inventory/items');
  confirmDelete(item);
};
const confirmDeleteItem = async () => {
  const item = deleteModal.value.item;
  if (!item) return;
  deleteModal.value.loading = true;
  try {
    const { error } = await supabase.from('estoque_items').delete().eq('id', item.id);
    if (error) throw error;
    toastSuccess('Item excluído.');
    deleteModal.value.show = false;
    void fetchItems();
  } catch (err: any) {
    toastError(err?.message || 'Não foi possível excluir o item.');
  } finally {
    deleteModal.value.loading = false;
  }
};

watch(currentWorkspace, () => { void fetchCategories(); void fetchLocations(); void fetchBrands(); void fetchTags(); void fetchItems(); }, { immediate: true });

// "+" do menu (Novo item no estoque).
useQuickCreate(() => openNewItem());
</script>
