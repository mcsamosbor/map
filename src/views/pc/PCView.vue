<script setup lang="ts">
import { computed, onMounted, onUnmounted, useTemplateRef } from "vue";
import MainCanvas from "@/components/canvas/MainCanvas.vue";
import BlockCard from "@/components/card/BlockCard.vue";
import BlockCommentsPanel from "@/components/comment/BlockCommentsPanel.vue";
import CommentThreadPanel from "@/components/comment/CommentThreadPanel.vue";
import MapSwitcher from "@/components/common/MapSwitcher.vue";
import MenuButton from "@/components/common/MenuButton.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import GalleryButton from "@/components/photo/GalleryButton.vue";
import ShopItemsSettings from "@/components/shop/ShopItemsSettings.vue";
import SearchBlock from "@/components/search/SearchBlock.vue";
import SearchResults from "@/components/search/SearchResults.vue";
import { repoManager } from "@/main";
import { useAuthorization } from "@/stores/authorization";
import { useBlocksStore } from "@/stores/blocks";
import { useCanvasContextStore } from "@/stores/canvasContext";
import { useCommentsStore } from "@/stores/comments";
import { useShopItemsStore } from "@/stores/shopItems";
import { useTransitionsStore } from "@/stores/transitions";

const authorization = useAuthorization();
const blocksStore = useBlocksStore();
const commentsStore = useCommentsStore();
const transitionsStore = useTransitionsStore();
const shopItemsStore = useShopItemsStore();
const canvasStore = useCanvasContextStore();

const leftMenu = useTemplateRef("leftMenu");
const commentsSlot = useTemplateRef("commentsSlot");

/** Правые края колонок, в которые сейчас сложились панели, слева направо. */
const getPanelColumns = (): number[] => {
  const slot = commentsSlot.value;
  const panels = [...(leftMenu.value?.children ?? [])].filter((panel) => panel !== slot);
  if (slot) {
    const blockId = blocksStore.selectedBlockId;
    const isLoading = blockId !== undefined && commentsStore.blockComments[blockId] === undefined;
    // Комментарии ещё грузятся — считаем их место занятым, иначе они закроют блок
    panels.push(...(isLoading ? [slot] : slot.children));
  }
  const columns = new Map<number, number>();
  for (const panel of panels) {
    const { left, right } = panel.getBoundingClientRect();
    columns.set(left, Math.max(right, columns.get(left) ?? 0));
  }
  return [...columns.values()].sort((a, b) => a - b);
};

onMounted(() => {
  canvasStore.getPanelColumns = getPanelColumns;
});
onUnmounted(() => {
  if (canvasStore.getPanelColumns === getPanelColumns) canvasStore.getPanelColumns = null;
});

/** Сколько высоты нужно комментариям, чтобы их было удобно читать: на пустые хватит поля ввода. */
const commentsHeight = computed(() => {
  const blockId = blocksStore.selectedBlockId;
  const inBlock = blockId === undefined ? 0 : (commentsStore.blockComments[blockId]?.length ?? 0);
  const onMap = commentsStore.openThreadRootIds.length;
  return `${Math.min(220, 60 + (inBlock + onMap) * 50)}px`;
});

const toggleGlobalEditing = async () => {
  blocksStore.isEditing = !blocksStore.isEditing;
  if (!blocksStore.isEditing) {
    // Выключаем режим общего редактирования — отправляем накопленные изменения на сервер
    await blocksStore.endEditing();
    await transitionsStore.flushPending();
    await shopItemsStore.flushItems();
  }
};

const closeCard = async () => {
  if (blocksStore.selectedBlockId) {
    await blocksStore.flushBlock(blocksStore.selectedBlockId);
  }
  blocksStore.selectedBlockId = undefined;
};
</script>

<template>
  <div class="pc-view">
    <div class="canvas-wrapper"><MainCanvas></MainCanvas></div>

    <div ref="leftMenu" class="left-menu">
      <div class="menu-content">
        <div class="buttons">
          <MenuButton
            icon-name="user"
            :icon-size="[28, 28]"
            active
            :enabled="authorization.logged"
            @click="authorization.signInDiscord()"
          ></MenuButton>
          <!-- <MenuButton icon-name="info" :icon-size="[24, 24]" active></MenuButton> -->
          <a href="https://github.com/mcsamosbor/map">
            <MenuButton icon-name="github" :icon-size="[24, 24]" active></MenuButton>
          </a>
          <a href="https://discord.gg/XcrkVjrSUz">
            <MenuButton icon-name="discord" :icon-size="[24, 24]" active></MenuButton>
          </a>
          <a href="https://www.donationalerts.com/r/apxutechtop" title="На развитие">
            <MenuButton icon-name="ruble" :icon-size="[24, 24]" active></MenuButton>
          </a>
          <GalleryButton></GalleryButton>
          <MenuButton
            v-if="authorization.isEditor"
            icon-name="edit"
            :icon-size="[20, 20]"
            active
            :enabled="blocksStore.isEditing"
            @click="toggleGlobalEditing"
          ></MenuButton>
          <MenuButton
            v-if="authorization.isEditor"
            @click="() => repoManager.changeRepositories('mock')"
            >test</MenuButton
          >
          <MenuButton
            v-if="authorization.isEditor"
            @click="() => repoManager.changeRepositories('supabase')"
            >real</MenuButton
          >
        </div>
        <MapSwitcher></MapSwitcher>
        <div v-if="authorization.logged" class="profile">
          <div class="user-description">
            <UserAvatar
              :name="authorization.username"
              :url="authorization.userAvatarUrl"
              :size="40"
            ></UserAvatar>
            <span class="username">{{ authorization.username }}</span>
          </div>

          <MenuButton
            :icon-name="'logout'"
            :icon-size="[24, 24]"
            active
            @click="authorization.signOut"
          ></MenuButton>
        </div>
        <SearchBlock></SearchBlock>
        <ShopItemsSettings
          v-if="blocksStore.isEditing"
          class="shop-settings-panel"
        ></ShopItemsSettings>
        <BlockCard
          v-if="blocksStore.selectedBlockId"
          :block-id="blocksStore.selectedBlockId"
          @close="closeCard"
        ></BlockCard>
      </div>
      <div
        v-if="
          blocksStore.selectedBlockId !== undefined || commentsStore.openThreadRootIds.length > 0
        "
        ref="commentsSlot"
        class="comments-slot"
        :style="{ '--needed-height': commentsHeight }"
      >
        <CommentThreadPanel />
        <BlockCommentsPanel
          v-if="blocksStore.selectedBlockId !== undefined"
          :block-id="blocksStore.selectedBlockId"
        />
      </div>
      <SearchResults class="pc-search-results"></SearchResults>
    </div>
  </div>
</template>
<style lang="scss" scoped>
.pc-view {
  display: flex;
  flex-direction: row;
  flex: 1;
  height: 100dvh;
  gap: 10px;
}
.canvas-wrapper {
  display: flex;
  width: 100%;
  height: 100%;
  position: fixed;
  z-index: 3;
}

.left-menu {
  display: flex;
  flex-direction: column;
  flex-wrap: wrap;
  padding: 10px;
  gap: 10px;
  z-index: 5;
  flex: 0;
  /* Между панелями и под ними карта остаётся доступной */
  pointer-events: none;

  > :not(.comments-slot),
  > .comments-slot > * {
    pointer-events: auto;
  }
}

.menu-content {
  display: flex;
  border-radius: 10px;
  background-color: var(--bg-panel-background);
  padding: 10px;
  gap: 10px;
  flex-direction: column;
  flex: none;
  box-sizing: border-box;
  width: 360px;
  max-height: 100%;
  overflow: hidden;

  > .block-card {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
  }

  > .shop-settings-panel {
    flex: 0 1 auto;
    max-height: 26dvh;
    min-height: 0;
  }
}

/* Место под комментарии: всё, что осталось под карточкой. Если осталось мало — колонка рядом */
.comments-slot {
  display: flex;
  flex: 1 1 var(--needed-height);
  flex-direction: column;
  gap: 10px;
  width: 360px;
  min-height: 0;
}

.pc-search-results {
  width: 280px;
  flex: 0 0 auto;
  max-height: 40dvh;
  overflow-y: auto;
}

.buttons {
  display: flex;
  flex-direction: row;
  gap: 10px;

  /* У редактора кнопок восемь: чтобы влезли в строку, сдвигаем их плотнее */
  &:has(> :nth-child(8)) {
    gap: 2px;
  }
}

.profile {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  background-color: var(--bg-button-color);
  padding: 5px;
  border-radius: 5px;
}
.user-description {
  display: flex;
  flex-direction: row;
  gap: 10px;
  align-items: center;
}
.username {
  font-family: Roboto;
  font-weight: 700;
  font-size: 26px;
  color: var(--str-button-font);
}
</style>
