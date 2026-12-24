<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";
import Icon from "@/components/common/Icon.vue";

const props = defineProps<{
  placeholder: string;
  /** Отправка. Если не удалась, набранный текст остаётся в поле. */
  send: (text: string, isTemporary: boolean) => Promise<void>;
  /** Поле открыли нажатием: сразу ставим курсор и даём закрыть. */
  closable?: boolean;
}>();
const emit = defineEmits<{ (e: "close"): void }>();

const text = ref("");
const temporary = ref(false);
const isSending = ref(false);
const failed = ref(false);
const hasText = computed(() => text.value.trim().length > 0);

const area = useTemplateRef("area");
onMounted(() => {
  if (props.closable) area.value?.focus();
});

const submit = async () => {
  if (!hasText.value || isSending.value) return;
  isSending.value = true;
  failed.value = false;
  try {
    await props.send(text.value.trim(), temporary.value);
    text.value = "";
    temporary.value = false;
    if (props.closable) emit("close");
  } catch {
    failed.value = true;
  } finally {
    isSending.value = false;
  }
};

const onEnter = (event: KeyboardEvent) => {
  // На телефоне Enter переносит строку: Shift там не зажать
  if (event.isComposing || event.shiftKey || !window.matchMedia("(hover: hover)").matches) return;
  event.preventDefault();
  void submit();
};
</script>

<template>
  <div class="comment-input">
    <div class="field">
      <textarea
        ref="area"
        v-model="text"
        rows="1"
        maxlength="2000"
        :placeholder="placeholder"
        :aria-label="placeholder"
        @keydown.enter="onEnter"
        @keydown.esc="closable && emit('close')"
      ></textarea>
      <button
        v-if="hasText"
        type="button"
        class="tool"
        :class="{ active: temporary }"
        :aria-pressed="temporary"
        title="Исчезнет через 24 часа"
        @click="temporary = !temporary"
      >
        <Icon name="clock" :size="[16, 16]"></Icon>
        <span v-if="temporary">24 ч</span>
      </button>
      <button
        v-if="hasText || !closable"
        type="button"
        class="tool"
        :class="{ active: hasText }"
        :disabled="!hasText || isSending"
        title="Отправить"
        @click="submit"
      >
        <Icon name="send" :size="[16, 16]"></Icon>
      </button>
      <button v-else type="button" class="tool" title="Закрыть" @click="emit('close')">
        <Icon name="cross" :size="[14, 14]"></Icon>
      </button>
    </div>
    <span v-if="failed" class="error" role="alert">Не отправилось, попробуйте ещё раз</span>
  </div>
</template>

<style lang="scss" scoped>
.comment-input {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  font-family: Roboto;
}

.field {
  display: flex;
  flex-direction: row;
  align-items: flex-end;
  box-sizing: border-box;
  padding: 3px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);

  &:focus-within {
    outline: 1px solid var(--str-button-font-active);
  }

  textarea {
    all: unset;
    box-sizing: border-box;
    flex: 1;
    min-width: 0;
    /* Растёт вместе с текстом, но не больше шести строк */
    field-sizing: content;
    max-height: 120px;
    padding: 5px 7px;
    overflow-y: auto;
    color: var(--str-value-font);
    font-size: 14px;
    line-height: 18px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    scrollbar-width: thin;

    &::placeholder {
      color: var(--str-button-font);
      opacity: 0.7;
    }
  }
}

/* iPhone приближает страницу, если в поле шрифт меньше 16px */
@media (hover: none) {
  .field textarea {
    font-size: 16px;
  }
}

.tool {
  all: unset;
  box-sizing: border-box;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  border-radius: var(--radius-field);
  color: var(--str-button-font);
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;

  &.active {
    color: var(--str-button-font-active);
  }

  &:hover:not(:disabled) {
    background-color: var(--bg-button-color-enabled);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  &:disabled {
    cursor: default;
  }
}

.error {
  color: #ff8a8a;
  font-size: 12px;
}
</style>
