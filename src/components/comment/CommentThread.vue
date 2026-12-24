<script setup lang="ts">
import { computed } from "vue";
import type { CommentData, CommentTreeNode } from "@/types/comment";
import CommentNode from "./CommentNode.vue";

/** Комментарии с ответами. Все ответы стоят на одном отступе, иначе в узкой панели не остаётся места. */
const props = defineProps<{ roots: CommentTreeNode[] }>();

type Reply = { comment: CommentData; to?: string };

/** Ответы по порядку; `to` — кому, если отвечали не на первый комментарий. */
const flatten = (node: CommentTreeNode, isRoot: boolean): Reply[] =>
  node.children.flatMap((child) => [
    { comment: child.comment, to: isRoot ? undefined : node.comment.author_name },
    ...flatten(child, false),
  ]);

const threads = computed(() =>
  props.roots.map((root) => ({ root: root.comment, replies: flatten(root, true) })),
);
</script>

<template>
  <div class="comment-threads">
    <div v-for="{ root, replies } in threads" :key="root.id" class="thread">
      <CommentNode :comment="root"></CommentNode>
      <div v-if="replies.length > 0" class="replies">
        <CommentNode
          v-for="{ comment, to } in replies"
          :key="comment.id"
          :comment="comment"
          :to="to"
          small
        ></CommentNode>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.comment-threads {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.thread,
.replies {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.replies {
  /* Вровень с текстом первого комментария */
  padding-left: 36px;
}
</style>
