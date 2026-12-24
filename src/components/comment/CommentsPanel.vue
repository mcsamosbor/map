<script setup lang="ts">
import Icon from "@/components/common/Icon.vue";
import MuteNotice from "@/components/photo/MuteNotice.vue";
import { useAuthorization } from "@/stores/authorization";
import { usePhotosStore } from "@/stores/photos";
import type { CommentTreeNode } from "@/types/comment";
import CommentInput from "./CommentInput.vue";
import CommentThread from "./CommentThread.vue";

/** Панель комментариев: заголовок, список и поле ввода внизу. */
defineProps<{
  title: string;
  count: number;
  roots: CommentTreeNode[];
  placeholder: string;
  /** Нет — общего поля ввода не будет, ответить можно на конкретный комментарий. */
  send?: (text: string, isTemporary: boolean) => Promise<void>;
  closable?: boolean;
}>();
defineEmits<{ (e: "close"): void }>();

const authorization = useAuthorization();
const photosStore = usePhotosStore();
</script>

<template>
  <section class="comments-panel" :aria-label="title">
    <header v-if="count > 0 || closable" class="head">
      <span class="title">
        {{ title }} <span class="count">{{ count }}</span>
      </span>
      <button v-if="closable" type="button" class="close" title="Закрыть" @click="$emit('close')">
        <Icon name="cross" :size="[14, 14]"></Icon>
      </button>
    </header>
    <div v-if="count > 0" class="list">
      <CommentThread :roots="roots"></CommentThread>
    </div>
    <template v-if="authorization.logged">
      <MuteNotice v-if="photosStore.isMuted"></MuteNotice>
      <CommentInput v-else-if="send" :placeholder="placeholder" :send="send"></CommentInput>
    </template>
  </section>
</template>

<style lang="scss" scoped>
.comments-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  min-height: 0;
  max-height: 100%;
  padding: 12px;
  border-radius: var(--radius-button);
  background-color: var(--bg-panel-background);
  font-family: Roboto;

  > * {
    flex: none;
  }

  > .list {
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--str-button-font) transparent;
  }
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.title {
  color: var(--str-value-font);
  font-weight: 600;
  font-size: 14px;
}

.count {
  color: var(--str-button-font);
}

.close {
  all: unset;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-button-font-active);
  cursor: pointer;

  &:hover {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }
}
</style>
