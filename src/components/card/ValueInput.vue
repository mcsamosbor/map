<script lang="ts" setup generic="T">
const value = defineModel<T>();
defineProps<{
  enabled?: boolean;
}>();
const emit = defineEmits<{
  (e: "blur"): void;
}>();
</script>
<template>
  <div class="value-input" :class="{ enabled: enabled }">
    <input v-model="value" :disabled="!enabled" @blur="emit('blur')" />
  </div>
</template>
<style lang="scss" scoped>
.value-input {
  display: flex;
  justify-content: center;
  align-items: center;
  color: var(--str-value-font);
  background-color: var(--bg-button-color);
  border-radius: var(--radius-field);
  font-family: Roboto;
  font-weight: 600;
  line-height: 1;

  &.enabled {
    color: var(--str-button-font-active);
    cursor: text;
  }

  input {
    all: unset;
    cursor: inherit;
    display: flex;
    justify-content: center;
    align-items: center;
    text-align: center;
    width: 100%;
    height: 100%;
  }
}
</style>
