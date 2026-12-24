<script lang="ts" setup>
import MapSwitcher from "@/components/common/MapSwitcher.vue";
import MenuButton from "@/components/common/MenuButton.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import GalleryButton from "@/components/photo/GalleryButton.vue";
import ExpandableFooter from "./ExpandableFooter.vue";
import ShopItemsSettings from "@/components/shop/ShopItemsSettings.vue";
import SearchBlock from "@/components/search/SearchBlock.vue";
import SearchResults from "@/components/search/SearchResults.vue";

import { useBlocksStore } from "@/stores/blocks.ts";
import { useTransitionsStore } from "@/stores/transitions";
import { useShopItemsStore } from "@/stores/shopItems";
import BlockCard from "@/components/card/BlockCard.vue";
import BlockCommentsPanel from "@/components/comment/BlockCommentsPanel.vue";
import CommentThreadPanel from "@/components/comment/CommentThreadPanel.vue";
import { useAuthorization } from "@/stores/authorization.ts";
import Canvas from "@/components/canvas/MainCanvas.vue";
import { repoManager } from "@/main.ts";
import { ref, watch } from "vue";

const blocksStore = useBlocksStore();
const transitionsStore = useTransitionsStore();
const shopItemsStore = useShopItemsStore();
const authorization = useAuthorization();

/** Высота нижней панели в процентах экрана (стадии ExpandableFooter: 15, 50, 100). */
const footerHeight = ref(blocksStore.selectedBlockId === undefined ? 15 : 50);
// Выбрали блок — приподнимаем свёрнутую панель, иначе карточку не видно
watch(
  () => blocksStore.selectedBlockId,
  (id) => {
    if (id !== undefined && !blocksStore.isEditing && footerHeight.value < 50) {
      footerHeight.value = 50;
    }
  },
);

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
  <div class="mobile-view">
    <Canvas></Canvas>
    <ExpandableFooter v-model="footerHeight">
      <BlockCard
        v-if="blocksStore.selectedBlockId"
        :block-id="blocksStore.selectedBlockId"
        @close="closeCard"
      ></BlockCard>
      <CommentThreadPanel class="comments" />
      <BlockCommentsPanel
        v-if="blocksStore.selectedBlockId !== undefined"
        class="comments"
        :block-id="blocksStore.selectedBlockId"
      />
      <SearchResults class="mobile-search-results"></SearchResults>
      <!-- тут поисковая строка и кнопки -->
      <div class="buttons">
        <MenuButton
          icon-name="user"
          :icon-size="[28, 28]"
          active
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
        <!-- <MenuButton icon-name="profile"></MenuButton> -->
        <!-- тут основные кнопки: профиль, инфо, закладки -->
      </div>
      <MapSwitcher></MapSwitcher>
      <SearchBlock></SearchBlock>
      <ShopItemsSettings
        v-if="blocksStore.isEditing"
        class="shop-settings-panel"
      ></ShopItemsSettings>
      <!-- <SearchInput></SearchInput> -->
      <!-- <div class="extra-search-buttons">
      </div> -->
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
    </ExpandableFooter>
  </div>
</template>

<style lang="scss" scoped>
.mobile-view {
  display: flex;
  flex-direction: column;
  flex: 1;
  height: 100dvh; // важно для корректной работы процентных высот
}

/* Здесь прокручивается вся нижняя панель, своя прокрутка и отступы не нужны */
.comments {
  flex: none;
  max-height: none;
  padding: 0;
}

.mobile-search-results {
  flex: 0 0 auto;
  max-height: 35dvh;
  overflow-y: auto;
  scrollbar-width: thin;
}

.shop-settings-panel {
  flex: 0 0 auto;
  max-height: 30dvh;
}

.searches,
.buttons,
.search-bar,
.extra-search-buttons,
.block-card {
  width: 100%;
  // остальные стили по вашему усмотрению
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

// Дополнительно можно скрыть overflow для footer, если внутри много контента
.footer {
  overflow-y: auto;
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
