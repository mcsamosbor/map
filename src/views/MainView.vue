<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import MobileView from "./mobile/MobileView.vue";
import PCView from "./pc/PCView.vue";

// Вид выбираем сразу, а не после монтирования: иначе на телефоне сперва создаётся карта вида для ПК
const mediaQuery = window.matchMedia("(max-width: 767px)");
const isMobile = ref(mediaQuery.matches);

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
</template>
