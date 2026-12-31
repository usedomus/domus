<template>
  <!-- Spotlight do Cato: a conversa atual acessível de qualquer tela.
       Desktop: janela central (⌘K / "Pergunte ao Cato" na sidebar).
       Celular: desce do header (ícone do Cato no AppHeader), que continua
       visível por cima para servir de "fechar". -->
  <Teleport to="body">
    <template v-if="isOpen && !isChatPage">
      <div
        class="fixed inset-x-0 bottom-0 top-[var(--app-header-offset)] z-[100000] bg-black/60 lg:top-0"
        @click="close"
      ></div>

      <section
        role="dialog"
        aria-modal="true"
        aria-label="Conversa com o Cato"
        class="fixed inset-x-0 top-[var(--app-header-offset)] z-[100001] flex max-h-[calc(100dvh-var(--app-header-offset)-1rem)] flex-col overflow-hidden rounded-b-2xl border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-theme-xl lg:inset-x-auto lg:left-1/2 lg:top-20 lg:max-h-[min(640px,calc(100dvh-8rem))] lg:w-[640px] lg:-translate-x-1/2 lg:rounded-2xl lg:border"
      >
        <!-- Campo no topo -->
        <form class="m-3 flex h-13 shrink-0 items-center gap-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 pl-3.5 pr-1.5 lg:m-0 lg:h-15 lg:rounded-none lg:border-0 lg:border-b lg:border-gray-200 dark:lg:border-gray-800 lg:bg-transparent lg:px-4" @submit.prevent="handleSubmit">
          <img src="/images/cato.png" alt="" class="size-7 shrink-0 rounded-full" />
          <label for="cato-spotlight-input" class="sr-only">Mensagem para o Cato</label>
          <input
            id="cato-spotlight-input"
            ref="inputRef"
            v-model="draft"
            type="text"
            autocomplete="off"
            :placeholder="hasOpenRouterKey === false ? 'Configure a chave de IA para conversar' : 'Pergunte ao Cato…'"
            :disabled="hasOpenRouterKey === false"
            class="h-11 min-w-0 flex-1 bg-transparent text-base text-gray-900 dark:text-white placeholder:text-gray-500 focus:outline-none disabled:cursor-not-allowed lg:text-[17px]"
          />
          <span class="hidden rounded-md border border-gray-200 dark:border-gray-700 px-1.5 py-0.5 text-xs text-gray-500 lg:inline">esc</span>
          <button
            type="submit"
            :disabled="!draft.trim() || isTyping || hasOpenRouterKey === false"
            class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-gray-950 transition-colors hover:bg-brand-400 disabled:opacity-40 lg:size-9"
            aria-label="Enviar"
          >
            <svg class="size-4.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </form>

        <!-- Sem chave de IA: mesmo aviso da tela do Chat -->
        <div v-if="hasOpenRouterKey === false" class="flex flex-col items-start gap-3 px-5 pb-5 pt-2 text-sm text-gray-400 lg:pt-4">
          <p>O Cato precisa de uma chave da OpenRouter para conversar.</p>
          <router-link to="/settings/openrouter" class="font-medium text-brand-600 dark:text-brand-400 hover:underline" @click="close">
            Configurar chave de IA
          </router-link>
        </div>

        <template v-else>
          <!-- Conversa atual + ações -->
          <div class="flex shrink-0 items-center gap-2 px-4 pb-1 text-xs text-gray-500 lg:px-5 lg:pt-2.5">
            <span class="size-1.5 rounded-full" :class="conversationId ? 'bg-brand-500' : 'bg-gray-600'"></span>
            <span class="flex-1 truncate">{{ conversationId ? 'Conversa atual' : 'Nova conversa' }}</span>
            <button
              v-if="conversationId || messages.length"
              type="button"
              :disabled="isTyping"
              class="h-8 rounded-md px-2 font-medium text-brand-600 dark:text-brand-400 hover:bg-white/5 disabled:opacity-40"
              @click="handleNewConversation"
            >
              Nova conversa
            </button>
            <button type="button" class="h-8 rounded-md px-2 text-gray-400 hover:bg-white/5 hover:text-gray-800 dark:hover:text-gray-200" @click="openFullScreen">
              Tela cheia ↗
            </button>
          </div>

          <div ref="listRef" class="min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-2 lg:px-5">
            <div v-if="isLoading" class="py-8 text-center text-sm text-gray-500">Carregando conversa…</div>

            <p v-else-if="!messages.length && !isTyping" class="py-6 text-center text-sm text-gray-500">
              Pergunte sobre seus gastos, orçamentos ou peça para lançar algo.
            </p>

            <div v-else class="flex flex-col gap-3">
              <div v-for="message in messages" :key="message.id" :class="message.isUser ? 'flex justify-end' : 'flex justify-start'">
                <div v-if="message.isUser" class="max-w-[85%] rounded-2xl rounded-tr-md bg-brand-500 px-3.5 py-2">
                  <p class="whitespace-pre-wrap text-sm text-gray-950">{{ message.content }}</p>
                </div>

                <div v-else class="max-w-[90%]">
                  <div class="rounded-2xl rounded-tl-md border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-3.5 py-2">
                    <div class="chat-markdown text-sm text-gray-900 dark:text-gray-100" v-html="renderMarkdown(message.content)"></div>
                  </div>

                  <div v-if="message.pendingAction" class="mt-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                    <CatoCard v-if="message.pendingAction.card" v-bind="message.pendingAction.card" class="mb-2.5 !border-transparent !bg-transparent !p-0" />
                    <p v-else class="mb-2.5 text-xs text-amber-700 dark:text-amber-300">{{ message.pendingAction.summary }}</p>
                    <div class="flex gap-2">
                      <button
                        type="button"
                        :disabled="confirmingAction"
                        class="flex h-9 items-center rounded-lg bg-brand-500 px-3.5 text-sm font-medium text-gray-950 hover:bg-brand-400 disabled:opacity-50"
                        @click="confirmAction(message)"
                      >
                        {{ confirmingAction ? 'Confirmando...' : 'Confirmar' }}
                      </button>
                      <button
                        type="button"
                        :disabled="confirmingAction"
                        class="flex h-9 items-center rounded-lg border border-gray-200 dark:border-gray-700 px-3.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50"
                        @click="cancelAction(message)"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>

                  <template v-for="(block, i) in message.uiBlocks" :key="i">
                    <CatoCard v-if="block.type === 'card'" v-bind="block" class="mt-2" />
                    <CatoChoices v-else-if="block.type === 'choices'" v-bind="block" class="mt-2" @select="send" />
                    <CatoLinks v-else-if="block.type === 'links'" v-bind="block" class="mt-2" />
                    <CatoChart v-else-if="block.type === 'chart'" v-bind="block" class="mt-2" />
                    <CatoRecipes v-else-if="block.type === 'recipes'" v-bind="block" class="mt-2" />
                  </template>
                </div>
              </div>

              <div v-if="isTyping" class="flex justify-start" aria-live="polite" aria-label="Cato está digitando">
                <div class="flex gap-1.5 rounded-2xl rounded-tl-md border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-3.5 py-3">
                  <span class="size-1.5 rounded-full bg-gray-600 motion-safe:animate-bounce"></span>
                  <span class="size-1.5 rounded-full bg-gray-500 motion-safe:animate-bounce" style="animation-delay: 0.1s"></span>
                  <span class="size-1.5 rounded-full bg-gray-400 motion-safe:animate-bounce" style="animation-delay: 0.2s"></span>
                </div>
              </div>
            </div>
          </div>
        </template>
      </section>
    </template>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import CatoCard from '@/components/chat/CatoCard.vue'
import CatoChoices from '@/components/chat/CatoChoices.vue'
import CatoLinks from '@/components/chat/CatoLinks.vue'
import CatoRecipes from '@/components/chat/CatoRecipes.vue'
import CatoChart from '@/components/chat/CatoChart.vue'
import { useCatoConversation } from '@/composables/useCatoConversation'
import { useWorkspaceStore } from '@/stores/workspace'

const route = useRoute()
const router = useRouter()
const { hasOpenRouterKey } = storeToRefs(useWorkspaceStore())
const {
  messages,
  conversationId,
  isTyping,
  isLoading,
  isOpen,
  confirmingAction,
  send,
  confirmAction,
  cancelAction,
  startNew,
  close,
} = useCatoConversation()

const draft = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)

// Na própria tela do Chat o spotlight seria uma segunda cópia da conversa.
const isChatPage = computed(() => route.path === '/chat')

const renderMarkdown = (text: string) =>
  DOMPurify.sanitize(marked.parse(text || '', { async: false, breaks: true }) as string)

const scrollToBottom = async () => {
  await nextTick()
  if (listRef.value) listRef.value.scrollTop = listRef.value.scrollHeight
}

const handleSubmit = () => {
  const text = draft.value
  if (!text.trim()) return
  draft.value = ''
  void send(text)
}

const handleNewConversation = () => {
  startNew()
  inputRef.value?.focus()
}

const openFullScreen = () => {
  close()
  void router.push('/chat')
}

watch(isOpen, async (open) => {
  if (!open) return
  await nextTick()
  inputRef.value?.focus()
  void scrollToBottom()
})

watch(() => [messages.value.length, isTyping.value], () => {
  if (isOpen.value) void scrollToBottom()
})

// Links dos blocos do Cato navegam: fecha para mostrar a tela de destino.
watch(() => route.fullPath, () => close())

// ⌘K / Ctrl+K agora abre a busca rápida (CommandPalette), que também pergunta
// ao Cato; aqui fica só o Esc para fechar.
const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && isOpen.value) close()
}

onMounted(() => document.addEventListener('keydown', handleKeydown))
onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
  // Cada rota monta seu próprio AdminLayout: ao trocar de tela, fecha.
  close()
})
</script>
