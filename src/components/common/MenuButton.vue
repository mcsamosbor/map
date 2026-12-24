<script setup lang="ts">
import Icon from "./Icon.vue";

defineProps<{
  iconName?: string;
  iconSize?: [number, number];
  active?: boolean;
  enabled?: boolean;
}>();
const emit = defineEmits<{
  (e: "click"): void;
}>();
</script>

<template>
  <button class="menu-button" :class="{ active: active, enabled: enabled }" @click="emit('click')">
    <slot><Icon v-if="iconName && iconSize" :name="iconName" :size="iconSize"></Icon></slot>
  </button>
</template>
<style>
.menu-button {
  all: unset;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;

  width: 40px;
  height: 38px;
  background-color: var(--bg-button-color);
  color: var(--str-button-font);
  fill: currentColor;
  font-family: Roboto;
  font-weight: 600;
  font-size: 14px;

  border-radius: var(--radius-button);

  cursor: pointer;
}

.menu-button:hover {
  filter: brightness(1.2);
}

.menu-button:focus-visible {
  outline: 2px solid var(--str-button-font-active);
}

.menu-button.enabled {
  background-color: var(--bg-button-color-enabled);
  color: var(--str-button-font-active);
}

.menu-button.active {
  color: var(--str-button-font-active);
}
</style>
