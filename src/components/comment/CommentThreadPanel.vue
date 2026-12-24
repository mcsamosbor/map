<script setup lang="ts">
import { computed } from "vue";
import { useCommentsStore } from "@/stores/comments";
import { getTemporaryExpiry } from "@/utils/comments";
import CommentsPanel from "./CommentsPanel.vue";

/** Комментарии, оставленные в точке карты: открываются нажатием на значок. */
const commentsStore = useCommentsStore();

const roots = computed(() => commentsStore.openThreadRoots);
const tree = computed(() => roots.value.flatMap(({ id }) => commentsStore.threadTreeFor(id)));
const count = computed(() =>
  roots.value.reduce((sum, { id }) => sum + (commentsStore.threads[id]?.length ?? 0), 0),
);

/** Общее поле — только для одного треда: когда рядом несколько, отвечают на конкретный. */
const send = computed(() => {
  const [root, ...others] = roots.value;
  if (!root || others.length > 0) return undefined;
  return async (text: string, isTemporary: boolean) => {
    await commentsStore.addComment({
      text,
      parent_id: root.id,
      expires_at: isTemporary ? getTemporaryExpiry() : null,
    });
  };
});
</script>

<template>
  <CommentsPanel
    v-if="roots.length > 0"
    :key="roots[0]?.id"
    title="На карте"
    :count="count"
    :roots="tree"
    placeholder="Ответить"
    :send="send"
    closable
    @close="commentsStore.closeThread()"
  ></CommentsPanel>
</template>
