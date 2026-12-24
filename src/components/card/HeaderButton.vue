<script setup lang="ts">
import Button from "./Button.vue";

const props = defineProps<{
  name: string;
  size: [number, number];
  active?: boolean;
  enabled?: boolean;
}>();

const emit = defineEmits<{
  (e: "click"): void;
}>();
</script>

<template>
  <div class="header-button">
    <Button
      :name="name"
      :size="size"
      :active="active"
      :enabled="enabled"
      @click="emit('click')"
    ></Button>
  </div>
</template>
<style lang="scss" scoped>
.header-button {
  --button-radius: var(--radius-button);
  width: 40px;
  height: 38px;
  display: flex;
  justify-content: center;
  align-items: center;
}
</style>
