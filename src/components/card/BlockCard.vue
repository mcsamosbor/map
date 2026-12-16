<script setup lang="ts">
import { computed, ref, watch } from "vue";
import HeaderButton from "./HeaderButton.vue";
import ValueInput from "./ValueInput.vue";
import TextAreaInput from "./TextAreaInput.vue";
import Icon from "../common/Icon.vue";
import Button from "./Button.vue";
import FlightDisplay from "./FlightDisplay.vue";
import PosComponent from "./PosComponent.vue";
import Checkbox from "./Checkbox.vue";
import FloorHeightButton from "./FloorHeightButton.vue";
import Select from "./ValueSelect.vue";
import {
  BlockDirections,
  FlightTypes,
  IsSafePlace,
  ProfessionPlaces,
  getFloorDisplayBySlot,
  getFloorHeight,
  type BlockType,
  type BlockUid,
  type FloorHeight,
  type PlaceType,
} from "@/types/block";
import { useAuthorization } from "@/stores/authorization.ts";
import PlaceInput from "./PlaceInput.vue";
import PlacesInput from "./PlacesInput.vue";
import { useBlocksStore } from "@/stores/blocks";
import { useShopItemsStore } from "@/stores/shopItems";
import { nextValue, pluralize } from "@/utils";
import type { ItemData, ItemId } from "@/types/item";
import ItemIcon from "../shop/ItemIcon.vue";
import TagFilter from "../shop/TagFilter.vue";

const blocksStore = useBlocksStore();
const blockData = computed(() => blocksStore.getBlock(props.blockId));

const isEditor = computed(() => authorization.isEditor);
const isEditing = ref(false);
const toggleEditing = async () => {
  if (isEditing.value && blockData.value) {
    // Выключаем редактирование — отправляем изменения блока на сервер
    await blocksStore.flushBlock(blockData.value.id);
  }
  isEditing.value = !isEditing.value;
};

const props = defineProps<{
  blockId: BlockUid;
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

// При редактировании карточки отмечаем блок изменённым (локально).
// Отправка на сервер происходит при выключении режима, смене блока или закрытии карточки.
watch(
  blockData,
  () => {
    if (isEditing.value && blockData.value) {
      blocksStore.markBlockEdited(blockData.value.id);
    }
  },
  { deep: true },
);

const floorHeight = computed<FloorHeight>({
  get: () => {
    if (!blockData.value) return 1;
    const slot = blocksStore.layer - blockData.value.layer;
    const display = getFloorDisplayBySlot(slot, blockData.value);
    return getFloorHeight(blockData.value, display.floor);
  },
  set: (newValue) => {
    if (!blockData.value || !isEditing.value) return;
    const slot = blocksStore.layer - blockData.value.layer;
    const display = getFloorDisplayBySlot(slot, blockData.value);
    const floor = display.floor;
    blockData.value.double_floors ??= [];
    blockData.value.triple_floors ??= [];
    const doubles = blockData.value.double_floors;
    const triples = blockData.value.triple_floors;
    const doubleIndex = doubles.indexOf(floor);
    const tripleIndex = triples.indexOf(floor);
    if (doubleIndex !== -1) doubles.splice(doubleIndex, 1);
    if (tripleIndex !== -1) triples.splice(tripleIndex, 1);
    if (newValue === 2) {
      doubles.push(floor);
    } else if (newValue === 3) {
      triples.push(floor);
    }
  },
});

const blockType = computed({
  get: () => blocksStore.getBlock(props.blockId)?.type,
  set: (newType) => {
    const block = blocksStore.getBlock(props.blockId);
    if (block) {
      block.type = newType;
    }
  },
});
const blockTypeOptions: { label: string; value: BlockType }[] = [
  { label: "Жилой", value: "residential" },
  { label: "Разрушенный", value: "destroyed" },
  { label: "Мясной", value: "infected" },
  { label: "Ледяной", value: "frozen" },
  { label: "Грибной", value: "mushroom" },
];

const canCreateOptions: { label: string; value: boolean | undefined }[] = [
  { label: "Неизвестно", value: undefined },
  { label: "Да", value: true },
  { label: "Нет", value: false },
];

const directionToDegree = {
  up: 0,
  right: 90,
  down: 180,
  left: 270,
} as const;
const changeRotation = () => {
  if (!blockData.value || !isEditing.value) return;
  const nextDir = nextValue(BlockDirections, blockData.value.direction);
  console.log(blockData.value.direction, nextDir);
  blockData.value.direction = nextDir;
};
/** Оставлять проходы и переходы на прежних слоях карты при смене слоя блока. */
const keepPassages = ref(true);
watch(
  () => props.blockId,
  () => {
    keepPassages.value = true;
  },
);
const changeLayer = (layer: number | undefined) => {
  if (!blockData.value || !isEditing.value || layer === undefined) return;
  blocksStore.changeBlockLayer(blockData.value.id, layer, keepPassages.value);
};
const changePosition = (x: number, y: number) => {
  if (!blockData.value || !isEditing.value) return;
  blockData.value.position_x += x;
  blockData.value.position_y += y;
};

const authorization = useAuthorization();

const shopItemsStore = useShopItemsStore();

const isShopOpen = ref(false);
const toggleShop = () => {
  isShopOpen.value = !isShopOpen.value;
};

/** Предметы, которые продаются в этом блоке, с данными из глобального справочника. */
const saleItems = computed<ItemData[]>(() => {
  const types = blockData.value?.sale_items ?? [];
  return types
    .map((id) => shopItemsStore.getItem(id))
    .filter((item): item is ItemData => item !== undefined);
});

const talonWord = (count: number): string => pluralize(count, ["талон", "талона", "талонов"]);

const isSaleItem = (id: ItemId): boolean => blockData.value?.sale_items?.includes(id) ?? false;

/** Добавить/убрать предмет в списке продаваемых (работает в режиме редактирования карточки). */
const toggleSaleItem = (id: ItemId) => {
  const block = blockData.value;
  if (!block || !isEditing.value) return;
  block.sale_items ??= [];
  const index = block.sale_items.indexOf(id);
  if (index === -1) {
    block.sale_items.push(id);
  } else {
    block.sale_items.splice(index, 1);
  }
};

/** Выбранные теги фильтра при вкл/выкл продажи (в режиме редактирования). */
const shopTagFilter = ref<string[]>([]);

/** Все предметы справочника для вкл/выкл продажи, с учётом фильтра по тегам. */
const shopEditItems = computed<ItemData[]>(() => {
  const filter = shopTagFilter.value;
  if (filter.length === 0) return shopItemsStore.items;
  return shopItemsStore.items.filter((item) => item.tags.some((tag) => filter.includes(tag)));
});

const changeFlight = (what: "left_flight" | "right_flight" | "middle_flight") => {
  if (!blockData.value || !isEditing.value) return;
  blockData.value[what] ??= { type: "stairs", status: "free" };
  blockData.value[what].type = nextValue(FlightTypes, blockData.value[what].type);
};

const changeIsMiddleFlight = () => {
  if (!blockData.value || !isEditing.value) return;
  console.log(blockData.value.is_middle_flight);
  blockData.value.is_middle_flight = !blockData.value.is_middle_flight;
  blockData.value.middle_flight ??= {
    type: "stairs",
  };
};

const safePlaces = computed(() =>
  blockData.value?.type === "residential"
    ? (blockData.value?.places
        ?.filter(({ type }) => IsSafePlace(type))
        .map(({ floor }) => floor)
        .sort((a, b) => b - a) ?? [])
    : [],
);

const placeTypesExist = (types: readonly PlaceType[]) =>
  blockData.value?.places?.some(({ type }) => types.includes(type)) ?? false;

const hasRoofFloodBalcony = computed(
  () =>
    isEditing.value ||
    !!blockData.value?.has_roof ||
    blockData.value?.flood_floor != null ||
    !!blockData.value?.has_balcony,
);

const hasProfessions = computed(() => isEditing.value || placeTypesExist(ProfessionPlaces));

const hasEntertainment = computed(
  () =>
    isEditing.value ||
    safePlaces.value.length > 0 ||
    placeTypesExist(["theatre", "hospital", "party"]),
);

const hasAmenities = computed(
  () =>
    isEditing.value ||
    placeTypesExist([
      "laundry",
      "shower",
      "toilet",
      "postal",
      "gym",
      "overview",
      "racing",
      "hockey",
      "spleef",
      "pool",
      "warehouse",
      "gallery",
    ]),
);

const floodFloor = computed<number | null | string>({
  get: () => blockData.value?.flood_floor ?? null,
  set: (newValue) => {
    if (!blockData.value || !isEditing.value) return;
    if (newValue === "" || newValue === null || newValue === undefined) {
      blockData.value.flood_floor = null;
      return;
    }
    const parsed = typeof newValue === "number" ? newValue : Number(newValue);
    blockData.value.flood_floor = Number.isNaN(parsed) ? null : parsed;
  },
});
</script>

<template>
  <div class="block-card" v-if="blockData">
    <div class="header-buttons">
      <HeaderButton
        name="shop"
        :size="[22.5, 20]"
        :active="isShopOpen"
        @click="toggleShop"
      ></HeaderButton>
      <HeaderButton
        v-if="isEditor"
        name="trash"
        :size="[20, 23]"
        :active="true"
        @click="blocksStore.deleteBlock(blockData.id)"
      ></HeaderButton>
      <HeaderButton
        v-if="isEditor"
        name="pen"
        :size="[20, 20]"
        :active="true"
        @click="() => toggleEditing()"
      ></HeaderButton>
      <HeaderButton
        name="cross"
        :size="[20, 20]"
        :active="true"
        @click="emit('close')"
      ></HeaderButton>
    </div>
    <span class="line"></span>
    <div class="short-info">
      <div class="info">
        <div class="main-info">
          <div class="block-name">
            <ValueInput
              v-model="blockData.name"
              class="block-name-input"
              :enabled="isEditing"
            ></ValueInput>
          </div>
          <div class="floors-info">
            <div class="max-floor">
              <Icon name="circle_up" :size="[18, 18]"></Icon>
              <div class="floor-input">
                <ValueInput v-model.number="blockData.max_floor" :enabled="isEditing"></ValueInput>
              </div>
            </div>
            <div class="min-floor">
              <Icon name="circle_down" :size="[18, 18]"></Icon>
              <div class="floor-input">
                <ValueInput v-model.number="blockData.min_floor" :enabled="isEditing"></ValueInput>
              </div>
            </div>
          </div>
        </div>
        <div class="flights-info">
          <div class="left-flight-button">
            <Button
              v-show="isEditing"
              name="arrow_left"
              :size="[13.2, 22]"
              :enabled="isEditing"
              @click="changeIsMiddleFlight"
            ></Button>
          </div>
          <div v-if="blockData.is_middle_flight" class="middle-flight">
            <FlightDisplay
              :type="blockData.middle_flight?.type ?? 'ladder_elevator'"
              :enabled="isEditing"
              @click="changeFlight('middle_flight')"
            ></FlightDisplay>
          </div>
          <div v-else class="side-flights">
            <div class="left-flight">
              <Icon :style="{ rotate: '-90deg' }" name="circle_up" :size="[18, 18]"></Icon>
              <FlightDisplay
                :type="blockData.left_flight?.type ?? 'ladder_elevator'"
                :enabled="isEditing"
                @click="changeFlight('left_flight')"
              ></FlightDisplay>
            </div>
            <div class="right-flight">
              <FlightDisplay
                :type="blockData.right_flight?.type ?? 'stairs'"
                :enabled="isEditing"
                @click="changeFlight('right_flight')"
              ></FlightDisplay>
              <Icon :style="{ rotate: '90deg' }" name="circle_up" :size="[18, 18]"></Icon>
            </div>
          </div>

          <div class="right-flight-button">
            <Button
              v-show="isEditing"
              name="arrow_left"
              :size="[13.2, 22]"
              :enabled="isEditing"
              @click="changeIsMiddleFlight"
              :icon-style="{ rotate: '180deg' }"
            ></Button>
          </div>
        </div>
      </div>
      <span class="line vertical"></span>
      <div class="extra-buttons">
        <HeaderButton name="copy" :size="[18, 22]"></HeaderButton>
        <HeaderButton name="path" :size="[20, 20]"></HeaderButton>
      </div>
    </div>
    <template v-if="isShopOpen">
      <span class="line"></span>
      <template v-if="isEditing">
        <div class="shop-edit-header">
          <span class="shop-edit-title">Продажа предметов</span>
          <span class="shop-edit-count"
            >выбрано {{ saleItems.length }}
            {{ pluralize(saleItems.length, ["предмет", "предмета", "предметов"]) }}</span
          >
        </div>
        <TagFilter v-model="shopTagFilter" :tags="shopItemsStore.allTags"></TagFilter>
        <div class="shop-edit-list">
          <div
            v-for="item in shopEditItems"
            :key="item.id"
            class="shop-edit-item"
            :class="{ selected: isSaleItem(item.id) }"
            title="Включить/выключить продажу"
            @click="toggleSaleItem(item.id)"
          >
            <Checkbox :model-value="isSaleItem(item.id)" :enabled="true" mini></Checkbox>
            <ItemIcon :icon="item.icon" :size="[20, 20]"></ItemIcon>
            <span class="shop-edit-name" :title="item.name">{{ item.name }}</span>
            <span class="shop-list-count">{{ item.count }}x</span>
            <span class="shop-list-price">- {{ item.price }} {{ talonWord(item.price) }}</span>
          </div>
          <span v-if="shopEditItems.length === 0" class="shop-list-empty">Нет предметов</span>
        </div>
      </template>
      <div v-else class="shop-list">
        <div v-for="item in saleItems" :key="item.id" class="shop-list-item">
          <span class="shop-list-count">{{ item.count }}x</span>
          <ItemIcon :icon="item.icon" :size="[24, 24]"></ItemIcon>
          <span class="shop-list-price">- {{ item.price }} {{ talonWord(item.price) }}</span>
        </div>
        <span v-if="saleItems.length === 0" class="shop-list-empty">Магазин пуст</span>
      </div>
    </template>
    <template v-else>
      <template v-if="isEditor">
        <span class="line"></span>
        <div class="structure-info">
          <div class="position-info">
            <PosComponent
              label="X"
              :enabled="isEditing"
              v-model="blockData.position_x"
            ></PosComponent>
            <PosComponent
              label="Y"
              :enabled="isEditing"
              v-model="blockData.position_y"
            ></PosComponent>
            <PosComponent
              label="L"
              :enabled="isEditing"
              :model-value="blockData.layer"
              @update:model-value="changeLayer"
            ></PosComponent>
            <div
              v-if="isEditing"
              class="keep-passages"
              title="Включено: при смене L проходы и переходы остаются на своих слоях карты (блок перенумеровали). Выключено: блок сдвигается целиком, вместе с ними."
            >
              <Checkbox v-model="keepPassages" :enabled="true" mini></Checkbox>
              <span>Проходы на месте</span>
            </div>
          </div>
          <div class="rotation-info" :class="{ enabled: isEditing }">
            <div class="controller-row">
              <Icon name="circle_up" :size="[30, 30]" @click="changePosition(0, 1)"></Icon>
            </div>
            <div class="controller-row">
              <Icon
                name="circle_up"
                :size="[30, 30]"
                :style="{ rotate: '-90deg' }"
                @click="changePosition(-1, 0)"
              ></Icon>
              <Icon
                name="v_arrow"
                :size="[30, 30]"
                :style="{ rotate: `${directionToDegree[blockData.direction]}deg` }"
                @click="changeRotation"
              ></Icon>
              <Icon
                name="circle_up"
                :size="[30, 30]"
                :style="{ rotate: '90deg' }"
                @click="changePosition(1, 0)"
              ></Icon>
            </div>
            <div class="controller-row">
              <Icon
                name="circle_up"
                :size="[30, 30]"
                :style="{ rotate: '180deg' }"
                @click="changePosition(0, -1)"
              ></Icon>
            </div>
          </div>
          <div class="type-info">
            <div class="type-info-item">
              <Icon name="double_floor" :size="[30, 30]"></Icon>
              <FloorHeightButton v-model="floorHeight" :enabled="isEditing"></FloorHeightButton>
            </div>
            <div class="type-info-item">
              <Icon name="pipe" :size="[30, 30]"></Icon>
              <Checkbox v-model="blockData.is_pipe" :enabled="isEditing"></Checkbox>
            </div>
          </div>
        </div>
        <div class="editor-info">
          <span class="editor-info-label">Заметка</span>
          <TextAreaInput
            v-model="blockData.editor_info"
            :enabled="isEditing"
            class="editor-info-input"
          ></TextAreaInput>
        </div>
      </template>
      <span class="line"></span>
      <div class="block-type-info">
        <span>Тип блока: </span>
        <Select
          v-model="blockType"
          :options="blockTypeOptions"
          :enabled="isEditing"
          placeholder="Выберите..."
        />
      </div>
      <div class="block-type-info">
        <span>Можно создать блок: </span>
        <Select
          v-model="blockData.can_create_block"
          :options="canCreateOptions"
          :enabled="isEditing"
          placeholder="Выберите..."
        />
      </div>
      <span class="line"></span>
      <div class="places-row">
        <PlaceInput
          :what="'generator'"
          :size="[14, 18]"
          v-model="blockData.places"
          :enabled="isEditing"
        ></PlaceInput>
        <PlaceInput
          :what="'board'"
          :size="[18, 18]"
          v-model="blockData.places"
          :enabled="isEditing"
        ></PlaceInput>
        <PlacesInput
          :what="'mail'"
          :size="[18, 16]"
          v-model="blockData.places"
          :enabled="isEditing"
          horizontal
        ></PlacesInput>
      </div>
      <template v-if="hasRoofFloodBalcony">
        <span class="line"></span>
        <div class="places-row">
          <div class="place-input" v-if="blockData.has_roof || isEditing">
            <Icon :name="'roof'" :size="[18, 15]" />
            <Checkbox
              v-if="isEditing"
              v-model="blockData.has_roof"
              :enabled="isEditing"
              :mini="true"
            ></Checkbox>
            <ValueInput
              v-else
              class="place-floor-input"
              :model-value="blockData.has_roof ? (blockData.max_floor ?? 0) + 1 : undefined"
            />
          </div>
          <div class="place-input" v-if="blockData.flood_floor != null || isEditing">
            <Icon :name="'flood'" :size="[18, 15]" />
            <ValueInput class="place-floor-input" :enabled="isEditing" v-model="floodFloor" />
          </div>
          <div class="place-input" v-if="blockData.has_balcony || isEditing">
            <Icon :name="'balcony'" :size="[17, 18]"></Icon>
            <Checkbox
              v-if="isEditing"
              v-model="blockData.has_balcony"
              :enabled="isEditing"
              :mini="true"
            ></Checkbox>
          </div>
        </div>
      </template>
      <template v-if="hasProfessions">
        <span class="line"></span>
        <div class="professions-row">
          <PlacesInput
            :what="'liquidator'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'repairman'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'cleaner'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'plumber'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
        </div>
      </template>
      <template v-if="hasEntertainment">
        <span class="line"></span>
        <div class="places-row">
          <div v-if="safePlaces.length > 0" class="places-input">
            <Icon name="safe" :size="[24, 24]" />
            <ValueInput
              v-for="(value, index) in safePlaces"
              :key="index"
              class="place-floor-input"
              v-bind:model-value="value?.toString()"
            />
          </div>
          <PlacesInput
            :what="'theatre'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'hospital'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'party'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
        </div>
      </template>
      <template v-if="hasAmenities">
        <span class="line"></span>
        <div class="amenities-row">
          <PlacesInput
            :what="'laundry'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'shower'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'toilet'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'postal'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'gym'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'overview'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'racing'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'hockey'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'spleef'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'pool'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'warehouse'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
          <PlacesInput
            :what="'gallery'"
            :size="[24, 24]"
            v-model="blockData.places"
            :enabled="isEditing"
          ></PlacesInput>
        </div>
      </template>
      <span class="line"></span>
    </template>
  </div>
</template>
<style lang="scss" scoped>
.block-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 15px;
  color: var(--str-button-font);
  font-family: Roboto;
  overflow-y: auto;
  scrollbar-width: none;
  min-height: 0;
}

.header-buttons {
  width: 100%;
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
}

.line {
  height: 2px;
  width: 100%;
  background-color: var(--bg-icon-button);
}
.line.vertical {
  width: 2px;
  height: 100%;
}

.short-info {
  display: flex;
  flex-direction: row;
  gap: 5px;
  width: 100%;
}

.info {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  justify-content: center;
  align-items: center;
}

.main-info {
  display: flex;
  flex-direction: row;
  gap: 6px;
}

.structure-info {
  display: flex;
  flex-direction: row;
  justify-content: space-evenly;
}

.position-info {
  display: flex;
  flex-direction: column;
  gap: 20px;
  justify-content: center;
}

.keep-passages {
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: 100px;
  font-family: Roboto;
  font-weight: 600;
  font-size: 12px;
  color: var(--str-button-font-active);
}

.rotation-info {
  display: flex;
  flex-direction: column;
  gap: 10px;
  justify-content: center;
  align-items: center;
  color: var(--str-button-font);
  &.enabled {
    color: var(--str-button-font-active);
    cursor: pointer;
  }
}

.controller-row {
  display: flex;
  flex-direction: row;
  gap: 10px;
  justify-content: center;
  align-items: center;
}

.block-name {
  width: 152px;
  height: 51px;
  font-size: 44px;
}

.block-name-input {
  border-radius: 8px;
}

.floors-info {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.max-floor,
.min-floor {
  display: flex;
  flex-direction: row;
  justify-content: center;
  align-items: center;
  gap: 3px;
}

.floor-input {
  width: 32px;
  height: 20px;
  font-size: 18px;
}

.flights-info {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

.left-flight-button,
.right-flight-button {
  width: 19px;
  height: 28px;
  display: flex;
}

.side-flights {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex: 1;
  padding-right: 5px;
  padding-left: 5px;
}

.left-flight,
.right-flight,
.middle-flight {
  display: flex;
  gap: 5px;
}

.type-info {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: center;
  align-items: center;
}

.type-info-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.block-type-info {
  display: flex;
  flex-direction: row;
  gap: 5px;
  align-items: center;
  justify-content: center;
  font-weight: 600;
}

.editor-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
}

.editor-info-label {
  font-weight: 600;
}

.editor-info-input {
  width: 100%;
  min-height: 32px;
  padding: 4px 8px;

  textarea {
    text-align: left;
    padding: 4px;
  }
}

.places-row {
  display: flex;
  flex-direction: row;
  align-items: start;
  justify-content: space-evenly;
}

.amenities-row {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: start;
  justify-content: start;
  gap: 10px;

  > * {
    flex: 0 0 calc((100% - 50px) / 6);
  }
}

.place-input {
  display: flex;
  align-items: center;
  gap: 5px;
}

.places-input {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.place-floor-input {
  width: 32px;
  height: 20px;
}

.professions-row {
  display: flex;
  flex-direction: row;
  justify-content: space-evenly;
  align-items: start;
}

.shop-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.shop-list-item {
  display: flex;
  align-items: center;
  gap: 4px;
  background-color: var(--bg-button-color);
  border-radius: 6px;
  padding: 4px 8px;
}

.shop-list-count,
.shop-list-price {
  font-weight: 600;
}

.shop-list-empty {
  opacity: 0.7;
}

.shop-edit-header {
  display: flex;
  flex-direction: row;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.shop-edit-title {
  font-weight: 600;
}

.shop-edit-count {
  font-size: 12px;
  opacity: 0.7;
}

.shop-edit-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 30dvh;
  overflow-y: auto;
  scrollbar-width: thin;
}

.shop-edit-item {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  border-radius: 5px;
  padding: 2px 4px;

  &:hover {
    background-color: var(--bg-button-color);
  }

  &.selected {
    background-color: var(--bg-button-color-enabled);
  }
}

.shop-edit-name {
  flex: 1 1 auto;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shop-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.shop-editor-title {
  font-weight: 600;
}

.shop-editor-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.shop-editor-item {
  display: flex;
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background-color: var(--bg-button-color);
  color: var(--str-button-font);
  cursor: pointer;
  border: 2px solid transparent;

  &:hover {
    color: var(--str-button-font-active);
  }

  &.selected {
    color: var(--str-button-font-active);
    border-color: var(--bg-icon-button-active);
    background-color: var(--bg-button-color-enabled);
  }
}
</style>
<style>
.places-row .icon {
  color: var(--str-button-font);
}
</style>
