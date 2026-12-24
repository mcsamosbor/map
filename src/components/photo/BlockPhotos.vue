<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import MuteNotice from "@/components/photo/MuteNotice.vue";
import PhotoTile from "@/components/photo/PhotoTile.vue";
import { useAuthorization } from "@/stores/authorization";
import { getErrorText, usePhotosStore } from "@/stores/photos";
import type { BlockUid } from "@/types/block";

/** Скрины в карточке блока и их загрузка. */
const props = defineProps<{ blockId: BlockUid }>();

/** Столько миниатюр видно в карточке, остальные листаются на весь экран. */
const VISIBLE = 3;

const authorization = useAuthorization();
const photosStore = usePhotosStore();

const photos = computed(() => photosStore.getPhotos(props.blockId));
const visible = computed(() => photos.value.slice(0, VISIBLE));
const hiddenCount = computed(() => photos.value.length - visible.value.length);

const isUploading = ref(false);
const message = ref<string>();

watch(
  [() => props.blockId, () => authorization.user?.id, () => photosStore.repository],
  () => void photosStore.loadBlock(props.blockId),
  { immediate: true },
);
watch(
  () => props.blockId,
  () => {
    message.value = undefined;
  },
);

const input = useTemplateRef("input");
const upload = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  // Иначе тот же файл не выбрать второй раз
  target.value = "";
  if (!file || isUploading.value) return;
  const { blockId } = props;
  isUploading.value = true;
  message.value = undefined;
  let result: string | undefined;
  try {
    const photo = await photosStore.upload(blockId, file);
    if (photo.status === "pending") {
      result = "Скрин отправлен на проверку. После первого одобренного следующие появятся сразу";
    }
  } catch (error) {
    result = getErrorText(error);
  } finally {
    isUploading.value = false;
  }
  // Пока грузили, могли открыть другой блок
  if (props.blockId === blockId) message.value = result;
};

const open = (index: number) => {
  photosStore.viewer = { photos: photos.value, index };
};
</script>

<template>
  <div v-if="photos.length > 0 || authorization.logged" class="block-photos">
    <span class="line"></span>
    <div v-if="photos.length > 0" class="tiles">
      <PhotoTile
        v-for="(photo, index) in visible"
        :key="photo.id"
        :photo="photo"
        @open="open(index)"
      >
        <span v-if="hiddenCount > 0 && index === VISIBLE - 1" class="more">
          +{{ hiddenCount }}
        </span>
      </PhotoTile>
    </div>
    <template v-if="authorization.logged">
      <MuteNotice v-if="photosStore.isMuted"></MuteNotice>
      <template v-else>
        <button type="button" class="add" :disabled="isUploading" @click="input?.click()">
          {{ isUploading ? "Загружается…" : "Добавить скрин" }}
        </button>
        <input ref="input" class="file" type="file" accept="image/*" @change="upload" />
      </template>
    </template>
    <span v-if="message" class="message" role="status">{{ message }}</span>
  </div>
</template>

<style scoped lang="scss">
.block-photos {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.line {
  flex: none;
  height: 2px;
  background-color: var(--line-color);
}

.tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 5px;
}

.more {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgb(0 0 0 / 60%);
  color: #ffffff;
  font-family: Roboto;
  font-weight: 600;
  font-size: 18px;
}

.add {
  all: unset;
  box-sizing: border-box;
  padding: 7px 10px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-button-font-active);
  font-weight: 600;
  font-size: 14px;
  text-align: center;
  cursor: pointer;

  &:hover:not(:disabled) {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  &:disabled {
    color: var(--str-button-font);
    cursor: progress;
  }
}

.file {
  display: none;
}

.message {
  font-size: 12px;
}
</style>
