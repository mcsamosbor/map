<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import Icon from "@/components/common/Icon.vue";
import PhotoTile from "@/components/photo/PhotoTile.vue";
import { useOpenPhotoBlock } from "@/composables/useOpenPhotoBlock";
import { useAuthorization } from "@/stores/authorization";
import { useMapStore } from "@/stores/map";
import { getErrorText, usePhotosStore, type GalleryTab } from "@/stores/photos";
import { MapNames } from "@/types/map";
import type { PhotoData } from "@/types/photo";
import { formatMuteEnd } from "@/utils/photos";

/** Общая лента скринов карты; у модератора ещё проверка и список мутов. */
const authorization = useAuthorization();
const mapStore = useMapStore();
const photosStore = usePhotosStore();
const openBlock = useOpenPhotoBlock();

const dialog = useTemplateRef("dialog");
watch(dialog, (element) => element?.showModal(), { flush: "post" });

const isLoading = ref(false);
watch(
  () => photosStore.galleryTab,
  async (tab) => {
    if (!tab) return;
    photosStore.error = null;
    if (tab === "feed") return void photosStore.loadFeed(mapStore.mapId, true);
    isLoading.value = true;
    try {
      await (tab === "queue" ? photosStore.loadQueue() : photosStore.loadMutedUsers());
    } catch (error) {
      photosStore.error = getErrorText(error);
    } finally {
      isLoading.value = false;
    }
  },
);

const tabs = computed<{ id: GalleryTab; label: string }[]>(() => [
  { id: "feed", label: "Лента" },
  {
    id: "queue",
    label: photosStore.queue.length > 0 ? `Проверка ${photosStore.queue.length}` : "Проверка",
  },
  { id: "muted", label: "Муты" },
]);

const close = () => {
  photosStore.galleryTab = undefined;
};
const view = (photos: PhotoData[], index: number) => {
  photosStore.viewer = { photos, index };
};
</script>

<template>
  <dialog
    v-if="photosStore.galleryTab"
    ref="dialog"
    class="gallery"
    aria-label="Скрины"
    @cancel.prevent="close"
    @click.self="close"
  >
    <div class="body">
      <header class="head">
        <span class="title">Скрины, {{ MapNames[mapStore.mapId] }}</span>
        <div v-if="authorization.isModerator" class="tabs" role="tablist">
          <button
            v-for="{ id, label } in tabs"
            :key="id"
            class="button"
            :class="{ active: photosStore.galleryTab === id }"
            role="tab"
            :aria-selected="photosStore.galleryTab === id"
            @click="photosStore.galleryTab = id"
          >
            {{ label }}
          </button>
        </div>
        <button class="button close" aria-label="Закрыть" @click="close">
          <Icon name="cross" :size="[18, 18]"></Icon>
        </button>
      </header>
      <span v-if="photosStore.error" class="error" role="alert">{{ photosStore.error }}</span>

      <div class="content-area">
        <template v-if="photosStore.galleryTab === 'feed'">
          <div class="grid">
            <figure v-for="(photo, index) in photosStore.feed" :key="photo.id" class="item">
              <PhotoTile :photo="photo" @open="view(photosStore.feed, index)"></PhotoTile>
              <figcaption class="caption">
                <button class="link" title="Показать на карте" @click="openBlock(photo)">
                  {{ photo.block_name }}
                </button>
                <span class="author">{{ photo.author_name }}</span>
              </figcaption>
            </figure>
          </div>
          <span v-if="photosStore.feedLoading" class="empty">Загрузка…</span>
          <span v-else-if="photosStore.feed.length === 0 && !photosStore.error" class="empty">
            Скринов пока нет. Откройте блок на карте и добавьте первый
          </span>
          <button
            v-else-if="!photosStore.feedEnded"
            class="button"
            @click="photosStore.loadFeed(mapStore.mapId)"
          >
            Показать ещё
          </button>
        </template>

        <template v-else-if="photosStore.galleryTab === 'queue'">
          <div class="grid wide">
            <figure v-for="(photo, index) in photosStore.queue" :key="photo.id" class="item">
              <PhotoTile
                :photo="{ ...photo, status: 'approved' }"
                @open="view(photosStore.queue, index)"
              >
              </PhotoTile>
              <figcaption class="caption">
                <button class="link" title="Показать на карте" @click="openBlock(photo)">
                  {{ photo.block_name }}
                </button>
                <span class="author">{{ photo.author_name }}</span>
              </figcaption>
              <span v-if="photo.reports.length > 0" class="reports">
                Жалобы: {{ photo.reports.join("; ") }}
              </span>
              <div class="actions">
                <template v-if="photo.status === 'pending'">
                  <button class="button active" @click="photosStore.approve(photo)">
                    Одобрить
                  </button>
                  <button class="button" @click="photosStore.reject(photo)">Отклонить</button>
                </template>
                <template v-else>
                  <button class="button active" @click="photosStore.dismissReports(photo)">
                    Оставить
                  </button>
                  <button class="button" @click="photosStore.remove(photo)">Удалить</button>
                </template>
                <button
                  class="button"
                  @click="photosStore.mute(photo.author_id, photo.author_name)"
                >
                  Мут
                </button>
              </div>
            </figure>
          </div>
          <span v-if="photosStore.queue.length === 0" class="empty">
            {{ isLoading ? "Загрузка…" : "Проверять нечего" }}
          </span>
        </template>

        <template v-else>
          <div v-for="user in photosStore.mutedUsers" :key="user.author_id" class="muted-user">
            <div class="muted-info">
              <span class="muted-name">{{ user.author_name }}</span>
              <span class="author">
                {{ formatMuteEnd(user.muted_until) }}, {{ user.mute_reason }}
              </span>
            </div>
            <button class="button" @click="photosStore.unmute(user.author_id)">Снять</button>
          </div>
          <span v-if="photosStore.mutedUsers.length === 0" class="empty">
            {{ isLoading ? "Загрузка…" : "Никто не в муте" }}
          </span>
        </template>
      </div>
    </div>
  </dialog>
</template>

<style scoped lang="scss">
.gallery {
  box-sizing: border-box;
  width: min(1000px, calc(100vw - 20px));
  max-width: none;
  height: calc(100dvh - 40px);
  max-height: none;
  padding: 0;
  border: none;
  border-radius: var(--radius-button);
  background-color: var(--bg-panel-background);
  color: var(--str-value-font);
  font-family: Roboto;
  overflow: hidden;

  &::backdrop {
    background-color: rgb(0 0 0 / 60%);
  }
}

.body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
  height: 100%;
  padding: 15px;
}

.head {
  display: flex;
  flex: none;
  flex-flow: row wrap;
  align-items: center;
  gap: 10px;
}

.title {
  font-weight: 600;
  font-size: 18px;
}

.tabs {
  display: flex;
  gap: 5px;
}

.button {
  all: unset;
  box-sizing: border-box;
  padding: 7px 10px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-button-font);
  font-weight: 600;
  font-size: 14px;
  text-align: center;
  cursor: pointer;

  &.active {
    background-color: var(--bg-button-color-enabled);
    color: var(--str-button-font-active);
  }

  &:hover {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  &.close {
    order: 1;
    margin-left: auto;
    color: var(--str-button-font-active);
  }
}

.content-area {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 15px;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: thin;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(220px, 45%), 1fr));
  gap: 15px 10px;

  &.wide {
    grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
  }
}

.item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  margin: 0;
}

.caption {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.link {
  all: unset;
  flex: none;
  color: var(--str-button-font-active);
  font-weight: 600;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    text-decoration: underline;
  }
}

.author {
  min-width: 0;
  overflow: hidden;
  color: var(--str-button-font);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.reports {
  font-size: 14px;
  overflow-wrap: anywhere;
}

.actions {
  display: flex;
  gap: 5px;
}

.muted-user {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.muted-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.muted-name {
  font-weight: 600;
}

.empty {
  padding: 20px;
  color: var(--str-button-font);
  text-align: center;
}

.error {
  color: #ff8a8a;
  font-size: 14px;
}
</style>
