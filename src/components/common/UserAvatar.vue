<script setup lang="ts">
import { computed, ref, watch } from "vue";

/** Аватарка из Discord; если её нет или ссылка устарела — первая буква имени. */
const props = defineProps<{ name: string; url?: string | null; size: number }>();

const failed = ref(false);
watch(
  () => props.url,
  () => {
    failed.value = false;
  },
);
const letter = computed(() => (props.name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase());
</script>

<template>
  <span class="user-avatar" :style="{ '--size': `${size}px` }" aria-hidden="true">
    <img v-if="url && !failed" :src="url" alt="" draggable="false" @error="failed = true" />
    <template v-else>{{ letter }}</template>
  </span>
</template>

<style scoped lang="scss">
.user-avatar {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: var(--size);
  height: var(--size);
  overflow: hidden;
  border-radius: 50%;
  background-color: var(--bg-button-color-enabled);
  color: var(--str-button-font-active);
  font-family: Roboto;
  font-weight: 600;
  font-size: calc(var(--size) * 0.5);
  user-select: none;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}
</style>
