<script setup lang="ts">
import { computed, ref } from "vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { useAuthorization } from "@/stores/authorization";
import { useCommentsStore } from "@/stores/comments";
import { usePhotosStore } from "@/stores/photos";
import type { CommentData } from "@/types/comment";
import { formatCommentDate, formatTimeLeft, getTemporaryExpiry } from "@/utils/comments";
import CommentInput from "./CommentInput.vue";

const props = defineProps<{
  comment: CommentData;
  /** Кому отвечают, если это не ясно из порядка. */
  to?: string;
  /** Ответ: аватарка поменьше. */
  small?: boolean;
}>();

const authorization = useAuthorization();
const commentsStore = useCommentsStore();
const photosStore = usePhotosStore();

const isReplying = ref(false);
/** На телефоне навести нельзя: действия показываются у комментария, на который нажали. */
const isSelected = ref(false);

const isOwn = computed(() => authorization.user?.id === props.comment.author_id);
const canReply = computed(() => authorization.logged && !photosStore.isMuted);
const canDelete = computed(
  () => authorization.logged && (isOwn.value || authorization.isModerator),
);
const canMute = computed(() => authorization.isModerator && !isOwn.value);

const sendReply = async (text: string, isTemporary: boolean) => {
  await commentsStore.addComment({
    text,
    parent_id: props.comment.id,
    expires_at: isTemporary ? getTemporaryExpiry() : null,
  });
};

const remove = async () => {
  if (!window.confirm("Удалить комментарий? Ответы на него тоже удалятся.")) return;
  try {
    await commentsStore.deleteComment(props.comment.id);
  } catch {
    window.alert("Не удалось удалить комментарий");
  }
};
</script>

<template>
  <article class="comment" :class="{ selected: isSelected }" @click="isSelected = !isSelected">
    <UserAvatar
      :name="comment.author_name"
      :url="comment.author_avatar_url"
      :size="small ? 20 : 28"
    ></UserAvatar>
    <div class="body">
      <div class="head">
        <span class="author">{{ comment.author_name }}</span>
        <span v-if="to" class="meta">→ {{ to }}</span>
        <time class="meta date" :datetime="comment.created_at">
          {{ formatCommentDate(comment.created_at)
          }}<template v-if="comment.expires_at"
            >, {{ formatTimeLeft(comment.expires_at) }}</template
          >
        </time>
      </div>
      <p class="text">{{ comment.text }}</p>
      <div v-if="canReply || canDelete || canMute" class="actions">
        <button v-if="canReply" type="button" @click="isReplying = !isReplying">Ответить</button>
        <button
          v-if="canMute"
          type="button"
          @click="photosStore.mute(comment.author_id, comment.author_name)"
        >
          Мут
        </button>
        <button v-if="canDelete" type="button" class="danger" @click="remove">Удалить</button>
      </div>
      <CommentInput
        v-if="isReplying"
        @click.stop
        :placeholder="`Ответ: ${comment.author_name}`"
        :send="sendReply"
        closable
        @close="isReplying = false"
      ></CommentInput>
    </div>
  </article>
</template>

<style lang="scss" scoped>
.comment {
  display: flex;
  flex-direction: row;
  gap: 8px;
  font-family: Roboto;
}

.body {
  display: flex;
  position: relative;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.head {
  display: flex;
  flex-flow: row wrap;
  align-items: baseline;
  column-gap: 6px;
  color: var(--str-button-font);
  font-size: 12px;
}

.author {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.meta {
  opacity: 0.8;
}

/* Текст — главное, поэтому он светлее имени и даты */
.text {
  margin: 0;
  color: #d0d0d0;
  font-size: 14px;
  line-height: 18px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.actions {
  display: none;
  flex-direction: row;
  gap: 16px;

  button {
    all: unset;
    padding: 6px 0;
    font-size: 14px;
    color: var(--str-button-font-active);
    cursor: pointer;

    &:hover,
    &:focus-visible {
      text-decoration: underline;
    }

    &.danger {
      color: #ff8a8a;
    }
  }
}

.selected .actions {
  display: flex;
}

/* С мышкой действия появляются поверх строки, когда на неё навели, и не занимают места */
@media (hover: hover) {
  .actions,
  .selected .actions {
    position: absolute;
    top: 0;
    right: 0;
    display: flex;
    gap: 8px;
    padding-left: 10px;
    background-color: var(--bg-panel-background);
    opacity: 0;
    pointer-events: none;

    button {
      padding: 0;
      font-size: 12px;
    }
  }

  .comment:hover .actions,
  .actions:focus-within {
    opacity: 1;
    pointer-events: auto;
  }
}
</style>
