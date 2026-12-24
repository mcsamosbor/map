<script setup lang="ts">
import { usePhotosStore } from "@/stores/photos";
import { formatMuteEnd } from "@/utils/photos";

/** Стоит вместо полей ввода, пока игрок в муте. */
const photosStore = usePhotosStore();
</script>

<template>
  <p class="mute-notice">
    Скрины и комментарии вам запрещены
    {{ formatMuteEnd(photosStore.myStatus?.muted_until ?? "infinity") }}.
    <template v-if="photosStore.myStatus?.mute_reason">
      Причина: {{ photosStore.myStatus.mute_reason }}
    </template>
  </p>
</template>

<style scoped lang="scss">
.mute-notice {
  margin: 0;
  color: var(--str-button-font);
  font-family: Roboto;
  font-size: 12px;
  overflow-wrap: anywhere;
}
</style>
