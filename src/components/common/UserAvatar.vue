<template>
  <div
    class="shrink-0 overflow-hidden rounded-full border border-gray-200 dark:border-gray-700 flex items-center justify-center bg-brand-500"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
    <img
      v-if="showImage && gravatarUrl"
      :src="gravatarUrl"
      :alt="name || 'Usuário'"
      class="h-full w-full object-cover"
      @error="showImage = false"
    />
    <span
      v-else
      class="select-none font-semibold text-gray-950 leading-none"
      :style="{ fontSize: `${Math.round(size * 0.4)}px` }"
    >
      {{ initial }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getGravatarUrl, getInitial } from '@/composables/useGravatar'

const props = withDefaults(
  defineProps<{
    email?: string | null
    name?: string | null
    size?: number
  }>(),
  {
    email: null,
    name: null,
    size: 44,
  }
)

const showImage = ref(true)

const gravatarUrl = computed(() => getGravatarUrl(props.email, props.size))
const initial = computed(() => getInitial(props.name, props.email))

watch(
  () => props.email,
  () => {
    showImage.value = true
  }
)
</script>
