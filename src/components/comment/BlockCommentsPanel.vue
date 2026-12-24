<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useAuthorization } from "@/stores/authorization";
import { useCommentsStore } from "@/stores/comments";
import type { BlockUid } from "@/types/block";
import { getTemporaryExpiry } from "@/utils/comments";
import CommentsPanel from "./CommentsPanel.vue";

const props = defineProps<{ blockId: BlockUid }>();

const authorization = useAuthorization();
const commentsStore = useCommentsStore();

const count = computed(() => commentsStore.blockComments[props.blockId]?.length ?? 0);

const isLoaded = ref(false);
watch(
  () => props.blockId,
  async (blockId) => {
    isLoaded.value = commentsStore.blockComments[blockId] !== undefined;
    await commentsStore.loadBlockComments(blockId);
    if (props.blockId === blockId) isLoaded.value = true;
  },
  { immediate: true },
);

/** Гостю пустая панель ничего не даёт: написать он не может. */
const isShown = computed(() => count.value > 0 || (isLoaded.value && authorization.logged));

const send = async (text: string, isTemporary: boolean) => {
  await commentsStore.addComment({
    text,
    block_id: props.blockId,
    parent_id: null,
    expires_at: isTemporary ? getTemporaryExpiry() : null,
  });
};
</script>

<template>
  <CommentsPanel
    v-if="isShown"
    :key="blockId"
    title="Комментарии"
    :count="count"
    :roots="commentsStore.blockCommentsTree(blockId)"
    placeholder="Комментарий к блоку"
    :send="send"
  ></CommentsPanel>
</template>
