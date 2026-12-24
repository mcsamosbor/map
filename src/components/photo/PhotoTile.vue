<script setup lang="ts">
import { computed, ref } from "vue";
import { usePhotosStore } from "@/stores/photos";
import type { PhotoData } from "@/types/photo";

/** Миниатюра скрина. Непроверенный и отклонённый видит только автор, они подписаны. */
const props = defineProps<{ photo: PhotoData }>();
defineEmits<{ (e: "open"): void }>();

const photosStore = usePhotosStore();
const failed = ref(false);

/** Файлы отклонённого скрина уже стёрты. */
const hasImage = computed(() => props.photo.status !== "rejected" && !failed.value);
const label = computed(() => {
  if (props.photo.status === "pending") return "На проверке";
  if (props.photo.status === "rejected") return "Отклонён";
  return failed.value ? "Не загрузился" : undefined;
});
</script>

<template>
  <button
    type="button"
    class="photo-tile"
    :class="{ dimmed: photo.status !== 'approved' }"
    :title="photo.reject_reason ?? undefined"
    :aria-label="`Скрин блока ${photo.block_name}, автор ${photo.author_name}`"
    @click="$emit('open')"
  >
    <img
      v-if="hasImage"
      :src="photosStore.getUrl(photo, 'thumb')"
      alt=""
      loading="lazy"
      draggable="false"
      @error="failed = true"
    />
    <span v-if="label" class="label">{{ label }}</span>
    <slot></slot>
  </button>
</template>

<style scoped lang="scss">
.photo-tile {
  all: unset;
  position: relative;
  display: block;
  box-sizing: border-box;
  width: 100%;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  cursor: pointer;

  &:hover {
    filter: brightness(1.15);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &.dimmed img {
    opacity: 0.4;
  }
}

.label {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--str-value-font);
  font-family: Roboto;
  font-weight: 600;
  font-size: 12px;
  text-align: center;
}
</style>
