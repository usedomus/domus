<template>
  <div class="max-w-xs rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-950/60 p-2 sm:max-w-sm">
    <p class="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
      {{ recipes.length === 1 && total === 1 ? 'Receita' : `Receitas · ${total}` }}
    </p>
    <router-link
      v-for="r in recipes"
      :key="r.id"
      :to="r.path"
      class="flex min-h-[44px] items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-white/5"
    >
      <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400">
        <VIcon name="md-restaurant" class="h-4 w-4" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{{ r.title }}</span>
        <span class="block truncate text-xs text-gray-400">{{ [r.meta, r.cooked].filter(Boolean).join(' · ') }}</span>
      </span>
      <VIcon name="md-chevronright" class="h-4 w-4 shrink-0 text-gray-500" />
    </router-link>
    <router-link
      v-if="total > recipes.length"
      to="/kitchen/recipes"
      class="mt-1 block rounded-xl px-2 py-2 text-xs font-medium text-brand-600 dark:text-brand-400 hover:bg-white/5"
    >
      Ver todas na Cozinha
    </router-link>
  </div>
</template>

<script setup lang="ts">
// ui_block "recipes" das tools search_recipes / get_recipe do Cato
// (supabase/functions/_shared/cato-recipes.ts › recipesBlock).
interface RecipeRow {
  id: string;
  title: string;
  meta: string;
  cooked: string;
  tags: string[];
  path: string;
}

defineProps<{
  total: number;
  recipes: RecipeRow[];
}>();
</script>
