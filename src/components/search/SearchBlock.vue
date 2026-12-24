<script setup lang="ts">
import { ref, computed, watch } from "vue";
import Icon from "@/components/common/Icon.vue";
import SegmentedSwitch from "@/components/common/SegmentedSwitch.vue";
import { useBlocksStore } from "@/stores/blocks";
import { useSearchStore } from "@/stores/search";
import { useSettingsStore } from "@/stores/settings";
import { PLACE_SEARCH_VARIANTS } from "@/search";
import { BlockTypeNames, PlaceNames } from "@/const/places";
import { BlockColoringNames } from "@/const/settings";
import { BlockTypes, type BlockType, type SearchPlaceType } from "@/types/block";
import { BlockColorings } from "@/types/settings";

const blocksStore = useBlocksStore();
const searchStore = useSearchStore();
const settingsStore = useSettingsStore();

const coloringOptions = BlockColorings.map((value) => ({
  value,
  label: BlockColoringNames[value],
}));

const debounceTimer = ref<number | null>(null);

const isActive = computed(() => searchStore.isActive);

// Фильтры занимают половину панели, поэтому уступают место открытой карточке блока
const filtersOpen = ref(blocksStore.selectedBlockId === undefined);
watch(
  () => blocksStore.selectedBlockId === undefined,
  (noCard) => {
    filtersOpen.value = noCard;
  },
);
const activeFilterCount = computed(
  () => searchStore.activeBlockTypes.size + searchStore.activePlaceTypes.size,
);

// Иконки-кнопки типов блоков (sprite-id по имени файла)
const blockTypeButtons = BlockTypes.map((type) => ({
  type,
  iconName: type,
  label: BlockTypeNames[type],
}));

// Кнопки всех мест (по порядку из PLACE_SEARCH_VARIANTS)
const placeTypeList = Object.keys(PLACE_SEARCH_VARIANTS) as SearchPlaceType[];

const search = () => {
  if (debounceTimer.value !== null) {
    window.clearTimeout(debounceTimer.value);
    debounceTimer.value = null;
  }
  searchStore.run(blocksStore.blocks, blocksStore.layer);
};

// Поиск с debounce при вводе текста
watch(
  () => searchStore.query,
  () => {
    if (debounceTimer.value !== null) window.clearTimeout(debounceTimer.value);
    debounceTimer.value = window.setTimeout(search, 200);
  },
);

function toggleBlockType(type: BlockType) {
  searchStore.toggleBlockType(type);
  search();
}

function togglePlaceType(type: SearchPlaceType) {
  searchStore.togglePlaceType(type);
  search();
}

function clearAll() {
  searchStore.clearAll();
}
</script>

<template>
  <div class="search-block">
    <div class="search-inputs">
      <input
        v-model="searchStore.query"
        class="search-input"
        type="text"
        placeholder="Поиск блока, места или этажа..."
      />
      <button v-if="isActive" class="clear-button" @click="clearAll">✕</button>
      <button
        class="filter-button"
        :class="{ active: filtersOpen || activeFilterCount > 0 }"
        title="Фильтры"
        :aria-expanded="filtersOpen"
        @click="filtersOpen = !filtersOpen"
      >
        <Icon name="filter" :size="[20, 20]" />
        <span v-if="!filtersOpen && activeFilterCount > 0">{{ activeFilterCount }}</span>
      </button>
    </div>

    <div v-if="filtersOpen" class="filters">
      <div class="filter-row">
        <span class="filter-label">Блок:</span>
        <button
          v-for="btn in blockTypeButtons"
          :key="btn.type"
          class="filter-button"
          :class="{ active: searchStore.activeBlockTypes.has(btn.type) }"
          :title="btn.label"
          @click="toggleBlockType(btn.type)"
        >
          <Icon :name="btn.iconName" :size="[24, 24]" />
        </button>
      </div>
      <div class="filter-row places">
        <span class="filter-label">Место:</span>
        <button
          v-for="type in placeTypeList"
          :key="type"
          class="filter-button"
          :class="{ active: searchStore.activePlaceTypes.has(type) }"
          :title="PlaceNames[type]"
          @click="togglePlaceType(type)"
        >
          <Icon :name="type" :size="[24, 24]" />
        </button>
      </div>
      <span class="filter-label">Цвет блоков:</span>
      <SegmentedSwitch
        label="Цвет блоков"
        :options="coloringOptions"
        :model-value="settingsStore.blockColoring"
        @update:model-value="settingsStore.setBlockColoring"
      ></SegmentedSwitch>
    </div>
  </div>
</template>

<style scoped lang="scss">
.search-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.search-inputs {
  display: flex;
  flex-direction: row;
  gap: 8px;
  align-items: center;
}

.search-input {
  background-color: var(--bg-button-color);
  border: none;
  border-radius: var(--radius-field);
  color: var(--str-button-font);
  padding: 8px 10px;
  outline: none;
  font-family: Roboto;
  font-size: 14px;
  flex: 1;
  min-width: 0;
  &::placeholder {
    color: var(--str-button-font);
    opacity: 0.6;
  }
  &:focus {
    outline: 1px solid var(--str-button-font-active);
  }
}

.clear-button {
  background: none;
  border: none;
  color: var(--str-button-font);
  cursor: pointer;
  font-size: 14px;
  padding: 4px 6px;
  border-radius: 50%;
  &:hover {
    background-color: var(--bg-button-color);
  }
}

.filters {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.filter-row {
  display: grid;
  grid-template-columns: repeat(9, 1fr);
  gap: 4px;

  .filter-button {
    width: 100%;
    padding: 0;
  }
}

.filter-label {
  grid-column: 1 / -1;
  font-family: Roboto;
  font-size: 12px;
  color: var(--str-button-font);
  opacity: 0.7;
}

.filter-button {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 40px;
  height: 38px;
  padding: 3px 6px;
  border-radius: var(--radius-button);
  border: 1px solid transparent;
  background-color: var(--bg-button-color);
  color: var(--str-button-font);
  cursor: pointer;
  font-family: Roboto;
  font-size: 12px;
  &.active {
    color: var(--str-button-font-active);
    border-color: var(--str-button-font-active);
    background-color: color-mix(in srgb, var(--str-button-font-active) 20%, transparent);
  }
  &:hover {
    filter: brightness(1.2);
  }
}
</style>
