<script setup lang="ts" generic="T extends string">
defineProps<{
  options: readonly { value: T; label: string }[];
  modelValue: T;
  /** Что переключается — для чтения с экрана. */
  label: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  (e: "update:modelValue", value: T): void;
}>();
</script>

<template>
  <div class="segmented-switch" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      class="segment"
      :class="{ enabled: modelValue === option.value }"
      :aria-pressed="modelValue === option.value"
      :disabled="disabled"
      @click="emit('update:modelValue', option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<style lang="scss" scoped>
.segmented-switch {
  display: flex;
  flex-direction: row;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background-color: var(--bg-button-color);
}

.segment {
  all: unset;
  box-sizing: border-box;
  flex: 1;
  text-align: center;
  padding: 6px 10px;
  border-radius: 8px;
  cursor: pointer;

  font-family: Roboto;
  font-weight: 600;
  font-size: 15px;
  color: var(--str-button-font);

  &:hover:not(:disabled) {
    color: var(--str-value-font);
  }

  &.enabled {
    background-color: var(--bg-button-color-enabled);
    color: var(--str-button-font-active);
  }

  &:disabled {
    cursor: progress;
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }
}
</style>
