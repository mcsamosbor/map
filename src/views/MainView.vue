<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import MobileView from "./mobile/MobileView.vue";
import PCView from "./pc/PCView.vue";
import GalleryPanel from "@/components/photo/GalleryPanel.vue";
import PhotoViewer from "@/components/photo/PhotoViewer.vue";
import ReasonDialog from "@/components/photo/ReasonDialog.vue";
import { useAuthorization } from "@/stores/authorization";
import { usePhotosStore } from "@/stores/photos";

// Вид выбираем сразу, а не после монтирования: иначе на телефоне сперва создаётся карта вида для ПК
const mediaQuery = window.matchMedia("(max-width: 767px)");
const isMobile = ref(mediaQuery.matches);

// Вошли, вышли или загрузились роли — мут и очередь модератора другие
const authorization = useAuthorization();
watch(
  () => [authorization.user?.id, authorization.isModerator],
  () => void usePhotosStore().loadMine(),
);

const handleChange = (e: MediaQueryListEvent) => {
  isMobile.value = e.matches;
};

onMounted(() => {
  mediaQuery.addEventListener("change", handleChange);
});

onBeforeUnmount(() => {
  mediaQuery.removeEventListener("change", handleChange);
});
</script>

<template>
  <MobileView v-if="isMobile"></MobileView>
  <PCView v-else></PCView>
  <!-- Порядок важен: просмотр открывается поверх ленты, а причина — поверх просмотра -->
  <GalleryPanel></GalleryPanel>
  <PhotoViewer></PhotoViewer>
  <ReasonDialog></ReasonDialog>
</template>
