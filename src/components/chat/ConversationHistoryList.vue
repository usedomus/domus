<template>
  <div class="flex flex-col">
    <p v-if="!loading && groups.length === 0" class="px-5 py-8 text-center text-sm text-gray-600">
      {{ conversations.length === 0 ? 'Suas conversas com o Cato aparecem aqui.' : 'Nenhuma conversa encontrada.' }}
    </p>

    <template v-for="group in groups" :key="group.label">
      <div class="px-4 pt-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-600 md:px-5">
        {{ group.label }}
      </div>
      <div v-for="conv in group.items" :key="conv.id" class="group/item relative flex items-center">
        <button
          type="button"
          @click="$emit('select', conv.id)"
          class="flex h-12 min-w-0 flex-1 items-center justify-between gap-3 px-4 text-left transition-colors md:h-14 md:px-5"
          :class="conv.id === activeId ? 'text-brand-600 dark:text-brand-400' : 'text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'"
        >
          <span class="truncate text-[14px] md:text-[15px]">{{ conv.title || 'Nova conversa' }}</span>
          <span class="shrink-0 text-xs text-gray-600">{{ formatRelativeDate(conv.updated_at) }}</span>
        </button>
        <button
          type="button"
          @click.stop="$emit('delete', conv)"
          title="Apagar conversa"
          class="mr-1.5 shrink-0 p-2 text-gray-700 opacity-100 transition-opacity hover:text-rose-500 md:mr-2.5 md:opacity-0 md:group-hover/item:opacity-100"
        >
          <svg class="h-4.5 w-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
interface ConversationSummary {
  id: string;
  title: string | null;
  updated_at: string;
}

interface HistoryGroup {
  label: string;
  items: ConversationSummary[];
}

defineProps<{
  groups: HistoryGroup[];
  activeId: string | null;
  loading: boolean;
  conversations: ConversationSummary[];
}>();

defineEmits<{
  select: [id: string];
  delete: [conv: ConversationSummary];
}>();

const formatRelativeDate = (dateStr: string) => {
  const date = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};
</script>
