<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useReasonDialog } from "@/composables/useReasonDialog";
import { MuteDays } from "@/types/photo";

const { current, close } = useReasonDialog();

const reason = ref("");
const days = ref<MuteDays>(1);
const canConfirm = computed(() => reason.value.trim().length > 0);

const dialog = useTemplateRef("dialog");
watch(
  dialog,
  (element) => {
    if (!element) return;
    reason.value = "";
    days.value = 1;
    element.showModal();
  },
  { flush: "post" },
);

const dayLabel = (value: MuteDays): string => {
  if (value === null) return "Навсегда";
  return value === 1 ? "1 день" : `${value} дней`;
};

const confirm = () => {
  if (canConfirm.value) close({ reason: reason.value.trim(), days: days.value });
};
</script>

<template>
  <dialog
    v-if="current"
    ref="dialog"
    class="reason-dialog"
    @cancel.prevent="close()"
    @click.self="close()"
  >
    <form class="body" @submit.prevent="confirm">
      <span class="title">{{ current.title }}</span>
      <div v-if="current.withDuration" class="options">
        <button
          v-for="value in MuteDays"
          :key="String(value)"
          type="button"
          class="option"
          :class="{ active: days === value }"
          @click="days = value"
        >
          {{ dayLabel(value) }}
        </button>
      </div>
      <div class="options">
        <button
          v-for="preset in current.presets"
          :key="preset"
          type="button"
          class="option"
          :class="{ active: reason === preset }"
          @click="reason = preset"
        >
          {{ preset }}
        </button>
      </div>
      <input
        v-model="reason"
        class="input"
        type="text"
        maxlength="300"
        placeholder="Причина"
        aria-label="Причина"
      />
      <div class="actions">
        <button type="button" class="option" @click="close()">Отмена</button>
        <button type="submit" class="option active" :disabled="!canConfirm">
          {{ current.confirm }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped lang="scss">
.reason-dialog {
  box-sizing: border-box;
  width: min(400px, calc(100vw - 30px));
  padding: 0;
  border: none;
  border-radius: var(--radius-button);
  background-color: var(--bg-panel-background);
  color: var(--str-value-font);
  font-family: Roboto;

  &::backdrop {
    background-color: rgb(0 0 0 / 60%);
  }
}

.body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 15px;
}

.title {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.options {
  display: flex;
  flex-flow: row wrap;
  gap: 5px;
}

.option {
  all: unset;
  padding: 6px 10px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-button-font);
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;

  &.active {
    background-color: var(--bg-button-color-enabled);
    color: var(--str-button-font-active);
  }

  &:hover:not(:disabled) {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
}

.input {
  box-sizing: border-box;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-value-font);
  font-family: Roboto;
  /* Меньше 16px — и iPhone приближает страницу при вводе */
  font-size: 16px;

  &:focus {
    outline: 1px solid var(--str-button-font-active);
  }
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 5px;
}
</style>
