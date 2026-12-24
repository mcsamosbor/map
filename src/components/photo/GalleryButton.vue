<script setup lang="ts">
import MenuButton from "@/components/common/MenuButton.vue";
import { useAuthorization } from "@/stores/authorization";
import { usePhotosStore } from "@/stores/photos";

/** Кнопка общей ленты; у модератора — с числом скринов, ждущих решения. */
const authorization = useAuthorization();
const photosStore = usePhotosStore();
</script>

<template>
  <div class="gallery-button">
    <MenuButton
      icon-name="gallery"
      :icon-size="[24, 24]"
      active
      title="Скрины"
      @click="photosStore.galleryTab = 'feed'"
    ></MenuButton>
    <span v-if="authorization.isModerator && photosStore.queue.length > 0" class="badge">
      {{ photosStore.queue.length }}
    </span>
  </div>
</template>

<style scoped lang="scss">
.gallery-button {
  position: relative;
}

.badge {
  position: absolute;
  top: -5px;
  right: -5px;
  box-sizing: border-box;
  min-width: 18px;
  padding: 0 4px;
  border-radius: 9px;
  background-color: var(--str-button-font-active);
  color: var(--bg-panel-background);
  font-family: Roboto;
  font-weight: 700;
  font-size: 12px;
  line-height: 18px;
  text-align: center;
  pointer-events: none;
}
</style>
