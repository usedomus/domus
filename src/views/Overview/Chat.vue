<template>
  <AdminLayout>
    <PageBreadcrumb v-if="!isEmbedded" pageTitle="Falar com Cato" />
    <!-- Cato é 100% dependente de IA — sem chave configurada pro workspace,
         nem mostra a UI de chat. hasOpenRouterKey null = ainda checando. -->
    <div v-if="hasOpenRouterKey === null" class="flex items-center justify-center" :class="isEmbedded ? 'h-dvh' : 'h-[calc(100vh-140px)]'">
      <LoadingSpinner size="lg" />
    </div>

    <div v-else-if="hasOpenRouterKey === false" class="flex flex-col items-center justify-center gap-4 text-center px-4" :class="isEmbedded ? 'h-dvh' : 'h-[calc(100vh-140px)]'">
      <div class="flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 dark:bg-brand-500/10">
        <svg class="w-7 h-7 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
      </div>
      <div>
        <h3 class="text-base font-semibold text-gray-800 dark:text-white/90">Cato precisa de uma chave de IA</h3>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400 max-w-sm">
          Configure sua chave da OpenRouter pra conversar com o Cato, receber sugestões automáticas e insights.
        </p>
      </div>
      <router-link
        to="/settings/openrouter"
        class="inline-flex items-center rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-gray-950 hover:bg-brand-600"
      >
        Configurar chave de IA
      </router-link>
    </div>

    <!-- Cato é uma experiência própria — sempre escura, independente do tema
         claro/escuro do resto do app, como o resto da marca posiciona o assistente. -->
    <!-- Fora do app nativo: cartão que preenche a tela abaixo do título.
         Altura = viewport - header mobile (lg+ não tem) - padding do AdminLayout
         (16px / md 24px em cima e embaixo) - linha do título (40px + mb-6). -->
    <div
      v-else
      class="flex bg-white dark:bg-gray-900 overflow-hidden"
      :class="isEmbedded
        ? 'h-dvh -m-4 md:-m-6'
        : 'h-[calc(100dvh-var(--app-header-offset)-var(--app-bottom-nav)-96px)] md:h-[calc(100dvh-var(--app-header-offset)-var(--app-bottom-nav)-112px)] lg:h-[calc(100dvh-112px)] rounded-2xl border border-gray-200 dark:border-gray-800'"
    >

      <!-- Rail de conversas (desktop) — colapsa pra tira de ícones de 56px -->
      <div v-if="sidebarCollapsed" class="hidden md:flex w-14 shrink-0 flex-col items-center gap-2 border-r border-gray-200 dark:border-gray-800 py-4">
        <button
          type="button"
          @click="sidebarCollapsed = false"
          title="Expandir conversas"
          class="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 dark:border-gray-800 text-gray-500 transition-colors hover:border-gray-200 dark:hover:border-gray-700 hover:text-brand-400"
        >
          <svg class="h-4.5 w-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
          </svg>
        </button>
        <button
          type="button"
          @click="sidebarCollapsed = false"
          title="Ver histórico"
          class="flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 hover:text-gray-700 dark:hover:text-gray-300"
        >
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="8.25" stroke-width="1.8" />
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 7.5v4.5l3 2" />
          </svg>
        </button>
        <button
          type="button"
          @click="startNewConversation"
          title="Nova conversa"
          class="flex h-9 w-9 items-center justify-center rounded-lg text-brand-600 dark:text-brand-400 hover:bg-brand-500/10"
        >
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
        </button>
      </div>

      <!-- Rail de conversas (desktop) — expandido -->
      <div v-else class="hidden md:flex w-72 shrink-0 flex-col border-r border-gray-200 dark:border-gray-800">
        <div class="flex items-center gap-2 px-4 pt-4 pb-3">
          <span class="flex-1 text-[15px] font-semibold text-gray-900 dark:text-white">Conversas</span>
          <button
            type="button"
            @click="startNewConversation"
            class="flex h-8 items-center gap-1.5 rounded-full border border-gray-200 dark:border-gray-700 px-3 text-[13px] font-medium text-brand-600 dark:text-brand-400 transition-colors hover:border-gray-300 dark:hover:border-gray-600"
          >
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
            Nova
          </button>
          <button
            type="button"
            @click="sidebarCollapsed = true"
            title="Colapsar conversas"
            class="flex h-8 w-8 items-center justify-center rounded-lg text-gray-600 hover:text-gray-700 dark:hover:text-gray-300"
          >
            <svg class="h-4.5 w-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        </div>
        <div class="px-4 pb-3">
          <div class="flex h-10 items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-3">
            <svg class="h-4.5 w-4.5 shrink-0 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M18 11a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input aria-label="Buscar" v-model="historySearch" type="text" placeholder="Buscar" class="w-full min-w-0 bg-transparent text-sm text-gray-900 dark:text-white placeholder-gray-600 focus:outline-none" />
          </div>
        </div>
        <div class="flex-1 min-h-0 overflow-y-auto">
          <ConversationHistoryList
            :groups="groupedConversations"
            :conversations="conversations"
            :active-id="conversationId"
            :loading="loadingConversations"
            @select="selectConversation"
            @delete="confirmDeleteConversation"
          />
        </div>
        <div v-if="conversations.length > 0" class="border-t border-gray-200 dark:border-gray-800 px-4 py-3">
          <button type="button" @click="confirmClearAllConversations" class="flex items-center gap-2 text-[13px] text-gray-600 hover:text-rose-500">
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Limpar histórico
          </button>
        </div>
      </div>

      <!-- Painel de chat -->
      <div class="flex flex-1 flex-col min-w-0">
        <!-- Header -->
        <div class="flex shrink-0 items-center gap-3 border-b border-gray-200 dark:border-gray-800 px-4 py-3 md:px-6">
          <img src="/images/cato.png" alt="Cato" class="h-10 w-10 rounded-full shrink-0" />
          <div class="min-w-0 flex-1">
            <h3 class="truncate text-[15px] font-semibold text-gray-900 dark:text-white">Cato</h3>
            <p class="truncate text-xs text-gray-500">{{ catoModeLabel }} · Seu assistente financeiro</p>
          </div>
          <button
            type="button"
            @click="showSidebar = true"
            title="Histórico"
            class="md:hidden flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="8.25" stroke-width="1.8" />
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 7.5v4.5l3 2" />
            </svg>
          </button>
          <button
            type="button"
            @click="startNewConversation"
            title="Nova conversa"
            class="md:hidden flex h-9 w-9 items-center justify-center rounded-full text-brand-600 dark:text-brand-400 hover:bg-brand-500/10"
          >
            <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>

        <!-- Messages Area -->
        <div class="flex-1 min-h-0 overflow-y-auto" ref="messagesContainer">
          <!-- Welcome / Sugestões -->
          <div v-if="messages.length === 0" class="flex h-full flex-col justify-end px-5 pb-3 md:items-center md:justify-start md:px-6 md:pt-14">
            <div class="w-full md:max-w-[640px]">
              <h3 class="mb-2 text-[28px] font-semibold leading-tight text-gray-900 dark:text-white md:text-[34px]">Olá, {{ firstName }}.</h3>
              <p class="mb-7 max-w-sm text-[15px] leading-relaxed text-gray-500 md:max-w-md md:text-base">
                Pergunte sobre um período, categoria, conta ou cartão — quanto mais específico, melhor eu respondo.
              </p>

              <div class="mb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-600">Comece por aqui</div>
              <div class="flex flex-col border-t border-gray-200 dark:border-gray-800 md:grid md:grid-cols-2 md:gap-x-8">
                <button
                  v-for="suggestion in suggestions"
                  :key="suggestion.text"
                  type="button"
                  @click="sendSuggestion(suggestion.text)"
                  class="group flex h-14 items-center gap-3.5 border-b border-gray-200 dark:border-gray-800 text-left"
                >
                  <svg class="h-5 w-5 shrink-0 text-brand-500" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" :d="suggestion.icon" />
                  </svg>
                  <span class="min-w-0 flex-1 text-[15px] text-gray-800 dark:text-gray-200 group-hover:text-gray-900 dark:group-hover:text-white">{{ suggestion.label }}</span>
                  <svg class="h-4.5 w-4.5 shrink-0 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 17L17 7M9 7h8v8" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          <div v-if="messages.length > 0 || isTyping" class="mx-auto flex w-full flex-col gap-4 px-4 py-4 md:max-w-[720px] md:px-6 md:py-6">
            <!-- Grupos de mensagens por data -->
            <template v-for="group in groupedMessages" :key="group.dateKey">
              <div class="flex items-center justify-center">
                <span class="rounded-full bg-gray-100 dark:bg-gray-800 px-3 py-1 text-xs font-medium text-gray-500">
                  {{ group.label }}
                </span>
              </div>

              <div v-for="message in group.items" :key="message.id" :class="message.isUser ? 'flex justify-end' : 'flex justify-start'">
                <div class="max-w-[85%] sm:max-w-md">
                  <div v-if="!message.isUser" class="flex items-start gap-2.5">
                    <img src="/images/cato.png" alt="Cato" class="h-7 w-7 rounded-full flex-shrink-0 mt-0.5" />
                    <div>
                      <div class="rounded-2xl rounded-tl-md border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-4 py-2.5">
                        <div class="text-sm text-gray-900 dark:text-gray-100 chat-markdown" v-html="renderMarkdown(message.content)"></div>
                      </div>
                      <span class="mt-1 block text-[11px] text-gray-600">{{ formatTime(message.timestamp) }}</span>

                      <div v-if="message.pendingAction" class="mt-2 max-w-xs rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                        <CatoCard v-if="message.pendingAction.card" v-bind="message.pendingAction.card" class="mb-2.5 !border-transparent !bg-transparent !p-0" />
                        <p v-else class="mb-2.5 text-xs text-amber-700 dark:text-amber-300">{{ message.pendingAction.summary }}</p>
                        <div class="flex gap-2">
                          <button
                            type="button"
                            :disabled="confirmingAction"
                            @click="confirmPendingAction(message)"
                            class="flex h-9 items-center rounded-lg bg-brand-500 px-3.5 text-sm font-medium text-gray-950 transition-colors hover:bg-brand-400 disabled:opacity-50"
                          >
                            {{ confirmingAction ? 'Confirmando...' : 'Confirmar' }}
                          </button>
                          <button
                            type="button"
                            :disabled="confirmingAction"
                            @click="cancelPendingAction(message)"
                            class="flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 dark:border-gray-700 px-3.5 text-sm text-gray-700 dark:text-gray-300 transition-colors hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50"
                          >
                            <svg class="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                            Cancelar
                          </button>
                        </div>
                      </div>

                      <template v-for="(block, i) in message.uiBlocks" :key="i">
                        <CatoCard v-if="block.type === 'card'" v-bind="block" class="mt-2" />
                        <CatoChoices v-else-if="block.type === 'choices'" v-bind="block" class="mt-2" @select="sendSuggestion" />
                        <CatoLinks v-else-if="block.type === 'links'" v-bind="block" class="mt-2" />
                        <CatoChart v-else-if="block.type === 'chart'" v-bind="block" class="mt-2" />
                        <CatoRecipes v-else-if="block.type === 'recipes'" v-bind="block" class="mt-2" />
                      </template>
                    </div>
                  </div>
                  <div v-else class="flex flex-col items-end">
                    <AttachmentPreview v-if="message.attachmentUrl" :url="message.attachmentUrl" :name="message.attachmentName || undefined" class="mb-1.5" />
                    <div v-if="message.content" class="rounded-2xl rounded-tr-md bg-brand-500 px-4 py-2.5">
                      <p class="whitespace-pre-wrap text-sm text-gray-950">{{ message.content }}</p>
                    </div>
                    <span class="mt-1 text-[11px] text-gray-600">{{ formatTime(message.timestamp) }}</span>
                  </div>
                </div>
              </div>
            </template>

            <!-- Typing Indicator -->
            <div v-if="isTyping" class="flex justify-start">
              <div class="flex items-start gap-2.5">
                <img src="/images/cato.png" alt="Cato" class="h-7 w-7 rounded-full flex-shrink-0" />
                <div class="flex gap-1.5 rounded-2xl rounded-tl-md border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-4 py-3.5">
                  <div class="h-1.5 w-1.5 rounded-full bg-gray-600 animate-bounce"></div>
                  <div class="h-1.5 w-1.5 rounded-full bg-gray-500 animate-bounce" style="animation-delay: 0.1s"></div>
                  <div class="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce" style="animation-delay: 0.2s"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Input Area -->
        <div class="shrink-0 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:flex md:justify-center md:px-6 md:pb-5">
          <div class="w-full md:max-w-[720px]">
            <div v-if="pendingAttachment" class="mb-2.5 flex w-fit max-w-full items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-3 py-2">
              <img v-if="pendingAttachment.previewUrl" :src="pendingAttachment.previewUrl" class="w-8 h-8 rounded object-cover shrink-0" />
              <svg v-else class="w-5 h-5 text-gray-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span class="text-xs text-gray-700 dark:text-gray-300 truncate max-w-[160px]">{{ pendingAttachment.file.name }}</span>
              <button @click="pendingAttachment = null" type="button" class="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form @submit.prevent="sendMessage" class="flex items-end gap-1 rounded-[28px] border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 py-1.5 pl-2 pr-1.5">
              <input ref="fileInput" type="file" aria-label="Anexar arquivo" class="hidden" accept="image/jpeg,image/png,image/webp,application/pdf" @change="handleFileSelected" />
              <button
                type="button"
                @click="fileInput?.click()"
                :disabled="isTyping"
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:text-gray-700 dark:hover:text-gray-300 disabled:opacity-40"
                title="Anexar arquivo"
              >
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                </svg>
              </button>
              <button
                type="button"
                @click="showCommands = true"
                :disabled="isTyping"
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-gray-500 transition-colors hover:text-gray-700 dark:hover:text-gray-300 disabled:opacity-40"
                title="Comandos"
                aria-label="Comandos"
              >
                /
              </button>
              <textarea aria-label="Como posso ajudar?"
                ref="textareaRef"
                v-model="newMessage"
                rows="1"
                placeholder="Como posso ajudar?"
                class="min-h-11 max-h-48 flex-1 resize-none overflow-hidden bg-transparent px-1 py-2.5 text-[16px] leading-normal text-gray-900 dark:text-white placeholder-gray-600 focus:outline-none"
                :disabled="isTyping"
                @keydown="handleTextareaKeydown"
                @input="autoResizeTextarea"
                @paste="handlePaste"
              />
              <span class="hidden shrink-0 self-center pr-1 text-xs text-gray-600 lg:block">Enter envia · Shift+Enter quebra linha</span>
              <button
                type="submit"
                :disabled="(!newMessage.trim() && !pendingAttachment) || isTyping"
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500 text-gray-950 transition-colors hover:bg-brand-400 disabled:opacity-40"
              >
                <svg class="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 10l7-7m0 0l7 7m-7-7v18" />
                </svg>
              </button>
            </form>
          </div>
        </div>
      </div>

      <!-- Sheet de conversas (mobile) -->
      <div v-if="showSidebar" class="fixed inset-0 z-99998 bg-black/60 md:hidden" @click="showSidebar = false"></div>
      <div
        class="fixed inset-x-0 bottom-0 z-99999 flex max-h-[82vh] flex-col rounded-t-3xl border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 transition-transform duration-200 md:hidden"
        :class="showSidebar ? 'translate-y-0' : 'translate-y-full'"
      >
        <div class="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-gray-200 dark:bg-gray-700"></div>
        <div class="flex shrink-0 items-center gap-2 px-5 pt-3 pb-3">
          <span class="flex-1 text-lg font-semibold text-gray-900 dark:text-white">Conversas</span>
          <button
            type="button"
            @click="startNewConversation"
            class="flex h-9 items-center gap-1.5 rounded-full bg-brand-500/15 px-3.5 text-sm font-medium text-brand-600 dark:text-brand-400"
          >
            <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
            </svg>
            Nova
          </button>
          <button type="button" @click="showSidebar = false" title="Fechar" class="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
            <svg class="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div class="shrink-0 px-5 pb-3">
          <div class="flex h-11 items-center gap-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-3.5">
            <svg class="h-4.5 w-4.5 shrink-0 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M18 11a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input aria-label="Buscar nas conversas" v-model="historySearch" type="text" placeholder="Buscar nas conversas" class="w-full min-w-0 bg-transparent text-[15px] text-gray-900 dark:text-white placeholder-gray-600 focus:outline-none" />
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <ConversationHistoryList
            :groups="groupedConversations"
            :conversations="conversations"
            :active-id="conversationId"
            :loading="loadingConversations"
            @select="selectConversation"
            @delete="confirmDeleteConversation"
          />
        </div>
        <div v-if="conversations.length > 0" class="shrink-0 border-t border-gray-200 dark:border-gray-800 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" @click="confirmClearAllConversations" class="flex items-center gap-2 text-sm text-rose-500">
            <svg class="h-4.5 w-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Limpar histórico
          </button>
        </div>
      </div>
    </div>

    <!-- Modal de confirmação: apagar conversa -->
    <CatoCommandsModal
      :show="showCommands"
      :workspace-id="currentWorkspace?.id ?? null"
      @close="showCommands = false"
      @pick="onPickCommand"
    />

    <div v-if="deleteModal.show" class="fixed inset-0 flex items-center justify-center z-[100000]">
      <div class="fixed inset-0 bg-black/50"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[380px] max-w-[90vw] relative z-10">
        <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-2">Apagar conversa?</h3>
        <p class="text-sm text-gray-500 dark:text-gray-400 mb-5">
          "{{ deleteModal.conversation?.title || 'Nova conversa' }}" e todas as mensagens dela vão ser apagadas. Essa ação não pode ser desfeita.
        </p>
        <div class="flex justify-end gap-2">
          <button @click="deleteModal.show = false" :disabled="deleteModal.loading" class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancelar
          </button>
          <button
            @click="deleteConversation"
            :disabled="deleteModal.loading"
            class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-900 dark:text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            {{ deleteModal.loading ? 'Apagando...' : 'Apagar' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Modal de confirmação: limpar todas as conversas -->
    <div v-if="clearAllModal.show" class="fixed inset-0 flex items-center justify-center z-[100000]">
      <div class="fixed inset-0 bg-black/50"></div>
      <div class="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 w-[380px] max-w-[90vw] relative z-10">
        <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90 mb-2">Apagar todas as conversas?</h3>
        <p class="text-sm text-gray-500 dark:text-gray-400 mb-5">
          Todo o histórico de conversas com o Cato nesse workspace vai ser apagado. Essa ação não pode ser desfeita.
        </p>
        <div class="flex justify-end gap-2">
          <button @click="clearAllModal.show = false" :disabled="clearAllModal.loading" class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-700">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
            Cancelar
          </button>
          <button
            @click="clearAllConversations"
            :disabled="clearAllModal.loading"
            class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-900 dark:text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            {{ clearAllModal.loading ? 'Apagando...' : 'Apagar tudo' }}
          </button>
        </div>
      </div>
    </div>
  </AdminLayout>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, watch, defineComponent, h } from "vue";
import { useRoute, useRouter } from "vue-router";
import AdminLayout from "@/components/layout/AdminLayout.vue";
import PageBreadcrumb from "@/components/common/PageBreadcrumb.vue";
import { useEmbedded } from "@/composables/useEmbedded";
import LoadingSpinner from "@/components/ui/LoadingSpinner.vue";
import CatoCard from "@/components/chat/CatoCard.vue";
import CatoChoices from "@/components/chat/CatoChoices.vue";
import CatoLinks from "@/components/chat/CatoLinks.vue";
import CatoRecipes from "@/components/chat/CatoRecipes.vue";
import CatoChart from "@/components/chat/CatoChart.vue";
import ConversationHistoryList from "@/components/chat/ConversationHistoryList.vue";
import CatoCommandsModal, { type CatoCommand } from "@/components/chat/CatoCommandsModal.vue";
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuth } from '@/composables/useAuth';
import { useToast } from '@/composables/useToast';
import { storeToRefs } from 'pinia';
import { supabase } from '@/lib/supabase';
import { takeSharedPayload } from '@/lib/pwa';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({ breaks: true });
const renderMarkdown = (text: string) => DOMPurify.sanitize(marked.parse(text || '', { async: false }) as string);

interface PendingAction {
  action: string;
  summary: string;
  payload: any;
  card?: Omit<UIBlockCard, 'type'> | null;
}

interface UIBlockCard {
  type: 'card';
  title: string;
  subtitle?: string | null;
  items: { label: string; value: string; color?: 'positive' | 'negative' | 'neutral' | 'warning'; percent?: number }[];
  footer?: string | null;
}

interface UIBlockChoices {
  type: 'choices';
  question?: string | null;
  options: { label: string; value: string }[];
}

interface UIBlockLinks {
  type: 'links';
  links: { label: string; target: string; params?: Record<string, string> }[];
}

interface UIBlockChart {
  type: 'chart';
  chartType: 'donut' | 'bar' | 'line';
  title: string;
  labels: string[];
  series: { name?: string; data: number[] }[];
  valueFormat?: 'currency' | 'percent' | 'number';
}

// search_recipes / get_recipe (supabase/functions/_shared/cato-recipes.ts › recipesBlock).
interface UIBlockRecipes {
  type: 'recipes';
  total: number;
  recipes: { id: string; title: string; meta: string; cooked: string; tags: string[]; path: string }[];
}

type UIBlock = UIBlockCard | UIBlockChoices | UIBlockLinks | UIBlockChart | UIBlockRecipes;

interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  pendingAction?: PendingAction | null;
  uiBlocks?: UIBlock[] | null;
}

interface ConversationSummary {
  id: string;
  title: string | null;
  updated_at: string;
}

const { isEmbedded } = useEmbedded();
const workspaceStore = useWorkspaceStore();
const { currentWorkspace, hasOpenRouterKey } = storeToRefs(workspaceStore);
const { user } = useAuth();
const { error: showError } = useToast();
const route = useRoute();
const router = useRouter();

const messages = ref<Message[]>([]);
const newMessage = ref("");
const isTyping = ref(false);
const messagesContainer = ref<HTMLElement>();
const conversationId = ref<string | null>(null);
const conversations = ref<ConversationSummary[]>([]);
const loadingConversations = ref(false);
const historySearch = ref("");
const showSidebar = ref(false);
const sidebarCollapsed = ref(true);
const deleteModal = ref<{ show: boolean; loading: boolean; conversation: ConversationSummary | null }>({ show: false, loading: false, conversation: null });
const clearAllModal = ref<{ show: boolean; loading: boolean }>({ show: false, loading: false });
const fileInput = ref<HTMLInputElement>();
const textareaRef = ref<HTMLTextAreaElement>();
const pendingAttachment = ref<{ file: File; previewUrl: string | null } | null>(null);

const firstName = computed(() => {
  const fullName = (user.value?.user_metadata as any)?.full_name as string | undefined;
  return fullName ? fullName.split(' ')[0] : 'tudo bem';
});

const catoModeLabel = computed(() => {
  const labels: Record<string, string> = { standard: 'Padrão', sarcastic: 'Sarcástico', mentor: 'Mentor' };
  return labels[currentWorkspace.value?.cato_mode || 'standard'] || 'Padrão';
});

const suggestions = [
  {
    label: 'Quanto gastei com alimentação este mês?',
    text: 'Quanto eu gastei com alimentação este mês?',
    icon: 'M9 7h6m0 10v-3m-3 3v-3m-3 3v-3m11-8H4a1 1 0 00-1 1v11a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1z',
  },
  {
    label: 'Como estão meus orçamentos?',
    text: 'Como estão meus orçamentos esse mês?',
    icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v4a2 2 0 01-2 2h-2a2 2 0 00-2-2z',
  },
  {
    label: 'Qual a fatura total dos meus cartões?',
    text: 'Qual a fatura total dos meus cartões de crédito?',
    icon: 'M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  },
  {
    label: 'Resuma o saldo das minhas contas',
    text: 'Resuma o saldo das minhas contas',
    icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  },
];

// Componente inline pra renderizar o anexo de uma mensagem enviada — resolve
// a signed URL do bucket privado sob demanda e decide imagem vs. arquivo genérico.
const AttachmentPreview = defineComponent({
  props: { url: { type: String, required: true }, name: { type: String, default: null } },
  setup(props) {
    const signedUrl = ref<string | null>(null);
    const isImage = /\.(png|jpe?g|gif|webp)$/i.test(props.name || props.url);

    void supabase.storage.from('chat-attachments').createSignedUrl(props.url, 3600).then(({ data }) => {
      if (data?.signedUrl) signedUrl.value = data.signedUrl;
    });

    return () => h('a', {
      href: signedUrl.value || undefined,
      target: '_blank',
      rel: 'noopener',
      class: 'flex items-center gap-2 px-3 py-2 bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl max-w-[220px]',
    }, isImage && signedUrl.value
      ? [h('img', { src: signedUrl.value, class: 'w-10 h-10 rounded-lg object-cover shrink-0' }), h('span', { class: 'text-xs text-gray-700 dark:text-gray-300 truncate' }, props.name || 'Anexo')]
      : [
          h('svg', { class: 'w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0', fill: 'none', stroke: 'currentColor', viewBox: '0 0 24 24' }, [
            h('path', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': '2', d: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' }),
          ]),
          h('span', { class: 'text-xs text-gray-700 dark:text-gray-300 truncate' }, props.name || 'Anexo'),
        ]
    );
  },
});

const setPendingFile = (file: File) => {
  if (file.size > 10 * 1024 * 1024) {
    showError('Arquivo muito grande (máx. 10MB).');
    return;
  }
  pendingAttachment.value = {
    file,
    previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
  };
};

const handleFileSelected = (e: Event) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  setPendingFile(file);
  input.value = '';
};

// Colar imagem do clipboard direto no campo de texto (print de recibo/extrato)
const handlePaste = (e: ClipboardEvent) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        setPendingFile(file);
      }
      break;
    }
  }
};

// Textarea de altura automática. Overflow só depois do max — evita scrollbar
// interna na altura mínima (comum no mobile com 1 linha + padding).
const TEXTAREA_MIN_PX = 44;
const TEXTAREA_MAX_PX = 192; // ~max-h-48
const autoResizeTextarea = () => {
  const el = textareaRef.value;
  if (!el) return;
  el.style.overflowY = 'hidden';
  el.style.height = 'auto';
  const next = Math.min(Math.max(el.scrollHeight, TEXTAREA_MIN_PX), TEXTAREA_MAX_PX);
  el.style.height = `${next}px`;
  el.style.overflowY = el.scrollHeight > TEXTAREA_MAX_PX ? 'auto' : 'hidden';
};

// Enter envia, Shift+Enter quebra linha; ignora Enter durante composição de IME.
const handleTextareaKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    void sendMessage();
  }
};

const uploadPendingAttachment = async (): Promise<{ url: string; name: string } | null> => {
  if (!pendingAttachment.value || !currentWorkspace.value) return null;
  const file = pendingAttachment.value.file;
  const path = `${currentWorkspace.value.id}/${crypto.randomUUID()}-${file.name}`;
  const { error } = await supabase.storage.from('chat-attachments').upload(path, file);
  if (error) throw error;
  return { url: path, name: file.name };
};

const showCommands = ref(false);

// Comando sem argumento roda na hora; com argumento (opcional ou obrigatório)
// preenche o campo pra o usuário completar e enviar.
const onPickCommand = async (info: CatoCommand) => {
  showCommands.value = false;
  const text = `/${info.command}`;
  if (info.usage) {
    newMessage.value = `${text} `;
    await nextTick();
    textareaRef.value?.focus();
    autoResizeTextarea();
    return;
  }
  sendSuggestion(text);
};

const sendSuggestion = (text: string) => {
  newMessage.value = text;
  void sendMessage();
};

const sendMessage = async () => {
  if (!newMessage.value.trim() && !pendingAttachment.value) return;
  if (!currentWorkspace.value) return;

  const messageText = newMessage.value;
  const attachmentToSend = pendingAttachment.value;
  newMessage.value = "";
  pendingAttachment.value = null;
  isTyping.value = true;
  await nextTick();
  autoResizeTextarea();

  let uploadedAttachment: { url: string; name: string } | null = null;
  try {
    if (attachmentToSend) {
      pendingAttachment.value = attachmentToSend;
      uploadedAttachment = await uploadPendingAttachment();
      pendingAttachment.value = null;
    }
  } catch (err: any) {
    showError('Erro ao enviar anexo: ' + (err?.message || 'tente novamente.'));
    isTyping.value = false;
    return;
  }

  const userMessage: Message = {
    id: `local-${Date.now()}`,
    content: messageText,
    isUser: true,
    timestamp: new Date(),
    attachmentUrl: uploadedAttachment?.url || null,
    attachmentName: uploadedAttachment?.name || null,
  };
  messages.value.push(userMessage);

  await nextTick();
  scrollToBottom();

  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: {
        message: messageText,
        conversationId: conversationId.value,
        workspaceId: currentWorkspace.value?.id,
        attachmentUrl: uploadedAttachment?.url || null,
        attachmentName: uploadedAttachment?.name || null,
      }
    });

    if (invokeError) {
      let errMsg = 'Erro na comunicação';
      try {
        const errBody = await invokeError.context?.json();
        if (errBody?.error) errMsg = errBody.error;
      } catch {
        // corpo não era JSON parseável; mantém mensagem genérica
      }
      throw new Error(errMsg);
    }

    const isNewConversation = !conversationId.value;
    if (data.conversationId && !conversationId.value) {
      conversationId.value = data.conversationId;
      // Conversa nova vira a "atual" também para o spotlight do Cato (⌘K).
      saveToLocalStorage();
    }

    messages.value.push({
      id: `local-${Date.now() + 1}`,
      content: data.response,
      isUser: false,
      timestamp: new Date(),
      pendingAction: data.pendingAction || null,
      uiBlocks: data.uiBlocks || null,
    });

    if (isNewConversation) {
      await fetchConversations();
    } else {
      const conv = conversations.value.find(c => c.id === conversationId.value);
      if (conv) conv.updated_at = new Date().toISOString();
    }

  } catch (error) {
    console.error('Erro ao enviar mensagem:', error);
    messages.value.push({
      id: `local-${Date.now() + 1}`,
      content: 'Desculpe, ocorreu um erro. Tente novamente.',
      isUser: false,
      timestamp: new Date(),
    });
  } finally {
    isTyping.value = false;
    await nextTick();
    scrollToBottom();
  }
};

const confirmingAction = ref(false);

const confirmPendingAction = async (message: Message) => {
  if (!message.pendingAction || !currentWorkspace.value) return;
  confirmingAction.value = true;
  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: {
        action: 'execute_action',
        actionType: message.pendingAction.action,
        payload: message.pendingAction.payload,
        workspaceId: currentWorkspace.value.id,
        conversationId: conversationId.value,
        card: message.pendingAction.card || null,
      }
    });
    if (invokeError) throw invokeError;

    message.pendingAction = null;
    messages.value.push({
      id: `local-${Date.now()}`,
      content: data.response,
      isUser: false,
      timestamp: new Date(),
      uiBlocks: data.uiBlocks || null,
    });
    await nextTick();
    scrollToBottom();
  } catch (error: any) {
    showError(error?.message || 'Erro ao executar ação.');
  } finally {
    confirmingAction.value = false;
  }
};

const cancelPendingAction = (message: Message) => {
  message.pendingAction = null;
};

const scrollToBottom = () => {
  if (messagesContainer.value) {
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
  }
};

const formatTime = (date: Date) => date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

const formatRelativeDate = (dateStr: string) => {
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return formatTime(date);
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};

const dateGroupLabel = (date: Date) => {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Hoje';
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
};

const groupedMessages = computed(() => {
  const groups: { dateKey: string; label: string; items: Message[] }[] = [];
  for (const message of messages.value) {
    const dateKey = message.timestamp.toDateString();
    let group = groups.find(g => g.dateKey === dateKey);
    if (!group) {
      group = { dateKey, label: dateGroupLabel(message.timestamp), items: [] };
      groups.push(group);
    }
    group.items.push(message);
  }
  return groups;
});

// Busca no histórico filtra por título antes de agrupar por data — mesma
// lista alimenta o rail (desktop) e a folha (mobile).
const filteredConversations = computed(() => {
  const query = historySearch.value.trim().toLowerCase();
  if (!query) return conversations.value;
  return conversations.value.filter(c => (c.title || 'nova conversa').toLowerCase().includes(query));
});

const groupedConversations = computed(() => {
  const groups: { label: string; items: ConversationSummary[] }[] = [];
  for (const conv of filteredConversations.value) {
    const label = dateGroupLabel(new Date(conv.updated_at));
    let group = groups.find(g => g.label === label);
    if (!group) {
      group = { label, items: [] };
      groups.push(group);
    }
    group.items.push(conv);
  }
  return groups;
});

const fetchConversations = async () => {
  if (!currentWorkspace.value) return;
  loadingConversations.value = true;
  try {
    const { data } = await supabase
      .from('chat_conversations')
      .select('id, title, updated_at')
      .eq('workspace_id', currentWorkspace.value.id)
      .order('updated_at', { ascending: false })
      .limit(50);
    conversations.value = data || [];
  } catch (error) {
    console.error('Erro ao buscar conversas:', error);
  } finally {
    loadingConversations.value = false;
  }
};

const confirmDeleteConversation = (conv: ConversationSummary) => {
  deleteModal.value = { show: true, loading: false, conversation: conv };
};

const deleteConversation = async () => {
  const conv = deleteModal.value.conversation;
  if (!conv) return;
  deleteModal.value.loading = true;
  try {
    // Apaga os arquivos do storage antes — o delete em cascade da conversa
    // só limpa as linhas (chat_messages), não o objeto no bucket. Sem isso
    // fica lixo órfão em chat-attachments pra sempre.
    const { data: attachments } = await supabase
      .from('chat_messages')
      .select('attachment_url')
      .eq('conversation_id', conv.id)
      .not('attachment_url', 'is', null);
    const paths = (attachments || []).map((m: any) => m.attachment_url).filter(Boolean);
    if (paths.length) {
      await supabase.storage.from('chat-attachments').remove(paths);
    }

    const { error } = await supabase.from('chat_conversations').delete().eq('id', conv.id);
    if (error) throw error;

    conversations.value = conversations.value.filter(c => c.id !== conv.id);
    if (conversationId.value === conv.id) {
      startNewConversation();
    }
    deleteModal.value = { show: false, loading: false, conversation: null };
  } catch (err: any) {
    showError(err?.message || 'Erro ao apagar conversa.');
    deleteModal.value.loading = false;
  }
};

const confirmClearAllConversations = () => {
  clearAllModal.value = { show: true, loading: false };
};

const clearAllConversations = async () => {
  if (!currentWorkspace.value) return;
  clearAllModal.value.loading = true;
  try {
    // Mesma lógica de deleteConversation, mas pra todas as conversas do
    // workspace de uma vez — precisa limpar o storage antes do cascade.
    const { data: attachments } = await supabase
      .from('chat_messages')
      .select('attachment_url')
      .eq('workspace_id', currentWorkspace.value.id)
      .not('attachment_url', 'is', null);
    const paths = (attachments || []).map((m: any) => m.attachment_url).filter(Boolean);
    if (paths.length) {
      await supabase.storage.from('chat-attachments').remove(paths);
    }

    const { error } = await supabase.from('chat_conversations').delete().eq('workspace_id', currentWorkspace.value.id);
    if (error) throw error;

    conversations.value = [];
    startNewConversation();
    clearAllModal.value = { show: false, loading: false };
  } catch (err: any) {
    showError(err?.message || 'Erro ao apagar conversas.');
    clearAllModal.value.loading = false;
  }
};

const startNewConversation = () => {
  conversationId.value = null;
  messages.value = [];
  newMessage.value = '';
  pendingAttachment.value = null;
  showSidebar.value = false;
  saveToLocalStorage();
};

const selectConversation = async (id: string) => {
  if (id === conversationId.value) {
    showSidebar.value = false;
    return;
  }
  conversationId.value = id;
  showSidebar.value = false;
  await loadConversationHistory(id);
  saveToLocalStorage();
};

const saveToLocalStorage = () => {
  if (!currentWorkspace.value) return;
  if (conversationId.value) {
    localStorage.setItem(`chat_session_${currentWorkspace.value.id}`, conversationId.value);
  } else {
    localStorage.removeItem(`chat_session_${currentWorkspace.value.id}`);
  }
};

const loadConversationHistory = async (sessionId: string) => {
  if (!currentWorkspace.value) return;
  try {
    const { data, error: invokeError } = await supabase.functions.invoke('chat', {
      body: { action: 'get_history', conversationId: sessionId, workspaceId: currentWorkspace.value.id }
    });

    if (!invokeError && data) {
      messages.value = data.messages.map((msg: any) => ({
        id: msg.id,
        content: msg.content,
        isUser: msg.is_user,
        timestamp: new Date(msg.created_at),
        attachmentUrl: msg.attachment_url,
        attachmentName: msg.attachment_name,
        uiBlocks: msg.ui_blocks || null,
        pendingAction: msg.pending_action || null,
      }));
      await nextTick();
      scrollToBottom();
    }
  } catch (error) {
    console.error('Erro ao carregar histórico:', error);
  }
};

watch(currentWorkspace, async (newWorkspace) => {
  if (!newWorkspace) return;

  await fetchConversations();

  const savedSessionId = localStorage.getItem(`chat_session_${newWorkspace.id}`);
  if (savedSessionId) {
    conversationId.value = savedSessionId;
    await loadConversationHistory(savedSessionId);
  }

  const queryMessage = route.query.message as string;
  if (queryMessage) {
    newMessage.value = queryMessage;
    setTimeout(() => sendMessage(), 1000);
  }

  if (route.query.shared) await loadSharedContent();
}, { immediate: true });

// Espera a checagem da chave de IA (o chat só aparece com chave).
function aiKeyChecked(): Promise<boolean> {
  if (hasOpenRouterKey.value !== null) return Promise.resolve(hasOpenRouterKey.value);
  return new Promise((resolve) => {
    const timer = setTimeout(() => { stop(); resolve(!!hasOpenRouterKey.value); }, 10_000);
    const stop = watch(hasOpenRouterKey, (value) => {
      if (value === null) return;
      clearTimeout(timer);
      stop();
      resolve(value);
    });
  });
}

// "Compartilhar → Domus" no Android (share_target do manifest, src/sw.ts):
// a foto/arquivo e o texto compartilhados ficam prontos no campo, a pessoa
// escreve o pedido (ex.: "cria uma lista de compras com isso") e envia.
async function loadSharedContent() {
  const shared = await takeSharedPayload();
  const query = { ...route.query };
  delete query.shared;
  void router.replace({ query });
  if (!shared) return;
  if (!(await aiKeyChecked())) {
    showError('Configure a chave de IA do Cato pra enviar o que você compartilhou.');
    return;
  }
  if (shared.file) {
    if (/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(shared.file.type)) setPendingFile(shared.file);
    else showError('Tipo de arquivo não suportado no chat (use foto JPG/PNG/WebP ou PDF).');
  }
  if (shared.text && !newMessage.value) newMessage.value = shared.text;
}
</script>
