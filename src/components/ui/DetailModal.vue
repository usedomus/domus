<template>
  <!-- Janela de detalhes (transação, conta, cartão). Desktop: objeto (recibo ou
       cartão) + ações à esquerda, conteúdo à direita. Celular: tela cheia com o
       objeto no topo e as ações numa barra fixa embaixo. -->
  <Teleport to="body">
    <div v-if="show" class="modal fixed inset-0 flex items-stretch justify-center sm:items-center" :class="zIndexClass">
      <div class="fixed inset-0 hidden bg-black/70 backdrop-blur-sm sm:block" aria-hidden="true"></div>
      <div
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        class="relative z-10 flex h-dvh w-full flex-col overflow-hidden bg-white dark:bg-gray-900 sm:h-auto sm:max-h-[88vh] sm:max-w-4xl sm:rounded-2xl sm:border sm:border-gray-200 sm:dark:border-gray-800"
        style="padding-top: var(--safe-top)"
      >
        <!-- Celular: título e fechar -->
        <div class="flex shrink-0 items-center justify-between pb-1 pl-5 pr-2 pt-2 sm:hidden">
          <h2 class="truncate text-[17px] font-semibold text-gray-900 dark:text-white">{{ title }}</h2>
          <button type="button" aria-label="Fechar" :class="closeClass" @click="emit('close')"><ActionIcon name="cancel" /></button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto sm:grid sm:grid-cols-[20rem_minmax(0,1fr)]">
          <div class="px-5 pb-5 pt-1 sm:bg-gray-100 sm:p-7 sm:dark:bg-white/[0.04]">
            <div class="space-y-5 sm:sticky sm:top-7">
              <slot name="object"></slot>
              <div v-if="actions.length" class="hidden flex-col sm:flex">
                <button
                  v-for="action in actions"
                  :key="action.key"
                  type="button"
                  :disabled="action.disabled"
                  class="flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-[15px] disabled:opacity-50"
                  :class="toneClass(action)"
                  @click="action.run()"
                >
                  <ActionIcon :name="action.icon" />{{ action.label }}
                </button>
              </div>
            </div>
          </div>

          <div class="min-w-0 px-5 pb-6 sm:px-8 sm:pb-7">
            <div class="sticky top-0 z-10 -mr-4 hidden items-center justify-between gap-3 bg-white py-4 dark:bg-gray-900 sm:flex">
              <h2 class="truncate text-xl font-semibold text-gray-900 dark:text-white">{{ title }}</h2>
              <button type="button" aria-label="Fechar" :class="closeClass" @click="emit('close')"><ActionIcon name="cancel" /></button>
            </div>
            <div class="space-y-6"><slot></slot></div>
          </div>
        </div>

        <!-- Celular: barra de ações -->
        <div
          v-if="actions.length"
          class="relative grid shrink-0 gap-1.5 border-t border-gray-200 bg-gray-50 px-4 pt-2.5 dark:border-gray-800 dark:bg-gray-800/60 sm:hidden"
          :style="{ gridTemplateColumns: `repeat(${split.dock.length + (split.more.length ? 1 : 0)}, minmax(0, 1fr))`, paddingBottom: 'max(var(--safe-bottom), 0.75rem)' }"
        >
          <button
            v-for="action in split.dock"
            :key="action.key"
            type="button"
            :disabled="action.disabled"
            :class="[dockClass, toneClass(action)]"
            @click="action.run()"
          >
            <ActionIcon :name="action.icon" /><span class="max-w-full truncate">{{ action.short ?? action.label }}</span>
          </button>
          <template v-if="split.more.length">
            <button type="button" :class="[dockClass, 'text-gray-700 dark:text-gray-200']" :aria-expanded="moreOpen" @click="moreOpen = !moreOpen">
              <ActionIcon name="more" />Mais
            </button>
            <div v-if="moreOpen" class="fixed inset-0" aria-hidden="true" @click="moreOpen = false"></div>
            <div v-if="moreOpen" class="absolute bottom-full right-4 z-10 mb-2 w-60 rounded-xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-700 dark:bg-gray-800">
              <button
                v-for="action in split.more"
                :key="action.key"
                type="button"
                :disabled="action.disabled"
                class="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] disabled:opacity-50"
                :class="toneClass(action)"
                @click="moreOpen = false; action.run()"
              >
                <ActionIcon :name="action.icon" />{{ action.label }}
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import ActionIcon from './ActionIcon.vue';
import { splitDockActions, type DetailAction } from './detailModal';
import { useOverlayHistory } from '@/composables/useOverlayHistory';
import { useScrollLock } from '@/composables/useScrollLock';

const props = withDefaults(defineProps<{
  show: boolean;
  title: string;
  actions?: DetailAction[];
  zIndexClass?: string;
}>(), { actions: () => [], zIndexClass: 'z-99999' });
const emit = defineEmits<{ close: [] }>();

const split = computed(() => splitDockActions(props.actions));
const moreOpen = ref(false);
watch(() => props.show, () => { moreOpen.value = false; });

const closeClass = 'flex size-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5';
const dockClass = 'flex min-h-15 min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-[13px] font-medium disabled:opacity-50';
const toneClass = ({ tone }: DetailAction) => {
  if (tone === 'primary') return 'bg-brand-500 font-semibold text-gray-900 hover:bg-brand-600';
  if (tone === 'danger') return 'text-red-600 hover:bg-red-500/10 dark:text-red-400';
  return 'text-gray-700 hover:bg-gray-200/60 dark:text-gray-200 dark:hover:bg-white/5';
};

useScrollLock(toRef(props, 'show'));
// Voltar (botão/gesto do sistema) fecha a janela em vez de sair da página.
useOverlayHistory(toRef(props, 'show'), () => emit('close'));
</script>
