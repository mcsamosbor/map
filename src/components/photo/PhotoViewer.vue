<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import Icon from "@/components/common/Icon.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { useOpenPhotoBlock } from "@/composables/useOpenPhotoBlock";
import { useAuthorization } from "@/stores/authorization";
import { usePhotosStore } from "@/stores/photos";
import { formatCommentDate } from "@/utils/comments";

/** Скрин на весь экран: листается стрелками, свайпом и клавишами. */
const authorization = useAuthorization();
const photosStore = usePhotosStore();
const openBlock = useOpenPhotoBlock();

const viewer = computed(() => photosStore.viewer);
const photo = computed(() => viewer.value?.photos[viewer.value.index]);
const isOwn = computed(() => photo.value?.author_id === authorization.user?.id);

const reported = ref(false);
watch(
  () => photo.value?.id,
  () => {
    reported.value = false;
    photosStore.error = null;
  },
);

const dialog = useTemplateRef("dialog");
watch(dialog, (element) => element?.showModal(), { flush: "post" });

const close = () => {
  photosStore.viewer = undefined;
};
const canMove = (delta: number): boolean => !!viewer.value?.photos[viewer.value.index + delta];
const move = (delta: number) => {
  if (viewer.value && canMove(delta)) viewer.value.index += delta;
};
const onKey = (event: KeyboardEvent) => {
  if (event.key === "ArrowLeft") move(-1);
  if (event.key === "ArrowRight") move(1);
};

const SWIPE = 50;
let swipeStart: number | undefined;
const onPointerUp = (event: PointerEvent) => {
  if (swipeStart === undefined) return;
  const delta = event.clientX - swipeStart;
  swipeStart = undefined;
  if (Math.abs(delta) > SWIPE) move(delta > 0 ? -1 : 1);
};

const report = async () => {
  if (photo.value) reported.value = await photosStore.report(photo.value);
};
</script>

<template>
  <dialog
    v-if="photo"
    ref="dialog"
    class="photo-viewer"
    aria-label="Скрин"
    @cancel.prevent="close"
    @keydown="onKey"
  >
    <div
      class="stage"
      @click.self="close"
      @pointerdown="swipeStart = $event.clientX"
      @pointerup="onPointerUp"
      @pointercancel="swipeStart = undefined"
    >
      <span v-if="photo.status === 'rejected'" class="rejected">
        Скрин отклонён: {{ photo.reject_reason }}
      </span>
      <img
        v-else
        :key="photo.id"
        :src="photosStore.getUrl(photo, 'full')"
        :width="photo.width"
        :height="photo.height"
        :alt="`Скрин блока ${photo.block_name}`"
        draggable="false"
      />
    </div>
    <button v-if="canMove(-1)" class="arrow left" aria-label="Предыдущий" @click="move(-1)">
      <Icon name="arrow_left" :size="[13, 22]"></Icon>
    </button>
    <button v-if="canMove(1)" class="arrow right" aria-label="Следующий" @click="move(1)">
      <Icon name="arrow_left" :size="[13, 22]"></Icon>
    </button>
    <button class="arrow close" aria-label="Закрыть" @click="close">
      <Icon name="cross" :size="[20, 20]"></Icon>
    </button>
    <footer class="bar">
      <UserAvatar :name="photo.author_name" :url="photo.author_avatar_url" :size="32"></UserAvatar>
      <div class="info">
        <span class="author">{{ photo.author_name }}</span>
        <span class="date">
          {{ formatCommentDate(photo.published_at ?? photo.created_at) }}
          <template v-if="photo.status === 'pending'"> · на проверке</template>
        </span>
      </div>
      <div class="actions">
        <button class="action active" @click="openBlock(photo)">{{ photo.block_name }}</button>
        <template v-if="authorization.logged">
          <button
            v-if="!isOwn && photo.status === 'approved'"
            class="action"
            :disabled="reported || photosStore.isMuted"
            @click="report"
          >
            {{ reported ? "Жалоба отправлена" : "Пожаловаться" }}
          </button>
          <button
            v-if="authorization.isModerator && !isOwn"
            class="action"
            @click="photosStore.mute(photo.author_id, photo.author_name)"
          >
            Мут
          </button>
          <button
            v-if="isOwn || authorization.isModerator"
            class="action"
            @click="photosStore.remove(photo)"
          >
            Удалить
          </button>
        </template>
      </div>
      <span v-if="photosStore.error" class="error" role="alert">{{ photosStore.error }}</span>
    </footer>
  </dialog>
</template>

<style scoped lang="scss">
.photo-viewer {
  box-sizing: border-box;
  width: 100vw;
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: none;
  background-color: rgb(0 0 0 / 92%);
  color: var(--str-value-font);
  font-family: Roboto;

  &[open] {
    display: flex;
    flex-direction: column;
  }
}

.stage {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  min-height: 0;
  touch-action: pan-y pinch-zoom;
  user-select: none;

  img {
    max-width: 100%;
    max-height: 100%;
    width: auto;
    height: auto;
    object-fit: contain;
  }
}

.rejected {
  padding: 20px;
  text-align: center;
}

.arrow {
  all: unset;
  position: absolute;
  top: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-button);
  background-color: var(--bg-button-color);
  color: var(--str-button-font-active);
  cursor: pointer;

  &:hover {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  &.left {
    left: 10px;
  }

  &.right {
    right: 10px;
    rotate: 180deg;
  }

  &.close {
    top: 10px;
    right: 10px;
  }
}

.bar {
  display: flex;
  flex: none;
  flex-flow: row wrap;
  align-items: center;
  gap: 10px;
  padding: 10px;
  background-color: var(--bg-panel-background);
}

.info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 100px;
}

.author {
  color: var(--str-button-font-active);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.date {
  color: var(--str-button-font);
  font-size: 12px;
}

.actions {
  display: flex;
  flex-flow: row wrap;
  gap: 5px;
}

.action {
  all: unset;
  padding: 7px 10px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-button-font);
  font-weight: 600;
  font-size: 14px;
  cursor: pointer;

  &.active {
    color: var(--str-button-font-active);
  }

  &:hover:not(:disabled) {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }
}

.error {
  width: 100%;
  color: #ff8a8a;
  font-size: 14px;
}
</style>
