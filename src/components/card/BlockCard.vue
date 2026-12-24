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
  PlaceTypes,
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
import PlaceFloors from "./PlaceFloors.vue";
import BlockPhotos from "../photo/BlockPhotos.vue";
import { BlockTypeNames, PlaceNames } from "@/const/places";
import { useBlocksStore } from "@/stores/blocks";
import { useMapStore } from "@/stores/map";
import { useShopItemsStore } from "@/stores/shopItems";
import { useShopsStore } from "@/stores/shops";
import { nextValue, pluralize } from "@/utils";
import { createBlockLink } from "@/utils/blockLink";
import { ShopPosts } from "@/utils/shopGoods";
import type { ItemData, ItemId } from "@/types/item";
import ItemIcon from "../shop/ItemIcon.vue";
import BlockShops from "../shop/BlockShops.vue";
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
const blockTypeOptions = (Object.entries(BlockTypeNames) as [BlockType, string][]).map(
  ([value, label]) => ({ label, value }),
);

const canCreateOptions: { label: string; value: boolean | undefined }[] = [
  { label: "Неизвестно", value: undefined },
  { label: "Да", value: true },
  { label: "Нет", value: false },
];

const blockTypeLabel = computed(() =>
  blockData.value?.is_pipe ? "Трубный" : BlockTypeNames[blockData.value?.type ?? "residential"],
);
const canCreateLabel = computed(
  () => canCreateOptions.find(({ value }) => value === blockData.value?.can_create_block)?.label,
);

const removeBlock = async () => {
  const block = blockData.value;
  if (!block) return;
  if (!window.confirm(`Удалить блок ${block.name}? Вернуть его будет нельзя.`)) return;
  await blocksStore.deleteBlock(block.id);
  // Удалённый блок отправлять на сервер уже не нужно
  blocksStore.editedBlocks.delete(block.id);
  emit("close");
};

const mapStore = useMapStore();
/** Ссылка только что скопирована — кнопка ненадолго подсвечивается. */
const linkCopied = ref(false);
let linkCopiedTimer: number | undefined;
const copyLink = async () => {
  if (!blockData.value) return;
  const link = createBlockLink(blockData.value, mapStore.mapId, blocksStore.layer);
  try {
    await navigator.clipboard.writeText(link);
  } catch {
    // Браузер не дал доступ к буферу — показываем ссылку, чтобы скопировать вручную
    window.prompt("Ссылка на блок", link);
    return;
  }
  linkCopied.value = true;
  window.clearTimeout(linkCopiedTimer);
  linkCopiedTimer = window.setTimeout(() => {
    linkCopied.value = false;
  }, 1500);
};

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

const shopsStore = useShopsStore();
watch(
  () => props.blockId,
  (blockId) => void shopsStore.load(blockId),
  { immediate: true },
);
/** Есть ли в блоке торгоматы (записанные или у постов) — тогда кнопка магазина голубая. */
const hasGoods = computed(
  () =>
    saleItems.value.length > 0 ||
    shopsStore.getShops(props.blockId).length > 0 ||
    ShopPosts.some((post) => getPlaceFloors(post).length > 0),
);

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

type PlaceView = {
  key: string;
  icon: string;
  size: [number, number];
  name: string;
  floors: number[];
};

const getPlaceFloors = (type: PlaceType): number[] =>
  (blockData.value?.places ?? []).filter((p) => p.type === type).map((p) => p.floor);

/** Верхний ряд просмотра: то, что есть почти в каждом блоке, и особенности самого блока. */
const mainPlaces = computed<PlaceView[]>(() => {
  const block = blockData.value;
  if (!block) return [];
  const places: PlaceView[] = [
    { key: "generator", size: [14, 18], floors: getPlaceFloors("generator") },
    { key: "board", size: [18, 18], floors: getPlaceFloors("board") },
    { key: "mail", size: [18, 16], floors: getPlaceFloors("mail") },
  ]
    .filter(({ floors }) => floors.length > 0)
    .map(({ key, size, floors }) => ({
      key,
      icon: key,
      size: size as [number, number],
      name: PlaceNames[key as PlaceType],
      floors,
    }));
  if (block.has_roof) {
    const floors = [(block.max_floor ?? 0) + 1];
    places.push({ key: "roof", icon: "roof", size: [18, 15], name: PlaceNames.roof, floors });
  }
  if (typeof block.flood_floor === "number") {
    const floors = [block.flood_floor];
    places.push({ key: "flood", icon: "flood", size: [18, 15], name: PlaceNames.flood, floors });
  }
  if (block.has_balcony) {
    const name = PlaceNames.balcony;
    places.push({ key: "balcony", icon: "balcony", size: [17, 18], name, floors: [] });
  }
  return places;
});

/** Остальные места просмотра — одной сеткой. */
const otherPlaces = computed<PlaceView[]>(() => {
  const toView = (type: PlaceType): PlaceView => ({
    key: type,
    icon: type,
    size: [24, 24],
    name: PlaceNames[type],
    floors: getPlaceFloors(type),
  });
  const safe: PlaceView = {
    key: "safe",
    icon: "safe",
    size: [24, 24],
    name: "Безопасные места",
    floors: safePlaces.value,
  };
  return [...ProfessionPlaces.map(toView), safe, ...PlaceTypes.map(toView)].filter(
    ({ floors }) => floors.length > 0,
  );
});

/** Группы полей при правке; новый вид места из PlaceTypes сам попадает в удобства. */
const EntertainmentPlaces: readonly PlaceType[] = ["theatre", "hospital", "party"];
const AmenityPlaces: readonly PlaceType[] = PlaceTypes.filter(
  (type) => !EntertainmentPlaces.includes(type),
);

const MAX_PLACE_COLUMNS = 6;
/** Колонок столько, чтобы ряды заполняли ширину и были одинаковой длины: 8 мест — 4 и 4, а не 6 и 2. */
const placeColumns = computed(() => {
  const count = otherPlaces.value.length;
  const rows = Math.ceil(count / MAX_PLACE_COLUMNS);
  return Math.ceil(count / Math.max(rows, 1));
});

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
        :active="hasGoods || isShopOpen"
        :enabled="isShopOpen"
        title="Торгоматы"
        @click="toggleShop"
      ></HeaderButton>
      <HeaderButton
        name="copy"
        :size="[18, 22]"
        :active="true"
        :enabled="linkCopied"
        :title="linkCopied ? 'Ссылка скопирована' : 'Скопировать ссылку на блок'"
        @click="copyLink"
      ></HeaderButton>
      <HeaderButton
        v-if="isEditor"
        name="pen"
        :size="[20, 20]"
        :active="true"
        :enabled="isEditing"
        @click="() => toggleEditing()"
      ></HeaderButton>
      <HeaderButton
        v-if="isEditor"
        name="trash"
        :size="[20, 23]"
        :active="true"
        @click="removeBlock"
      ></HeaderButton>
      <HeaderButton
        class="close-button"
        name="cross"
        :size="[20, 20]"
        :active="true"
        @click="emit('close')"
      ></HeaderButton>
    </div>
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
          <div v-if="isEditing || !blockData.is_pipe" class="floors-info">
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
        <div v-if="isEditing || !blockData.is_pipe" class="flights-info">
          <div v-show="isEditing" class="left-flight-button">
            <Button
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

          <div v-show="isEditing" class="right-flight-button">
            <Button
              name="arrow_left"
              :size="[13.2, 22]"
              :enabled="isEditing"
              @click="changeIsMiddleFlight"
              :icon-style="{ rotate: '180deg' }"
            ></Button>
          </div>
        </div>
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
      <BlockShops v-if="!isEditing" :block="blockData"></BlockShops>
      <div v-if="!isEditing && saleItems.length > 0" class="shop-list">
        <div v-for="item in saleItems" :key="item.id" class="shop-list-item">
          <span class="shop-list-count">{{ item.count }}x</span>
          <ItemIcon :icon="item.icon" :size="[24, 24]"></ItemIcon>
          <span class="shop-list-price">- {{ item.price }} {{ talonWord(item.price) }}</span>
        </div>
      </div>
    </template>
    <template v-else-if="!isEditing">
      <span class="line"></span>
      <div class="block-summary">
        <span>Тип блока:</span>
        <span class="summary-value">{{ blockTypeLabel }}</span>
        <span>Можно создать блок:</span>
        <span class="summary-value">{{ canCreateLabel }}</span>
      </div>
      <p v-if="isEditor && blockData.editor_info" class="editor-note">
        {{ blockData.editor_info }}
      </p>
      <span v-if="mainPlaces.length + otherPlaces.length > 0" class="line"></span>
      <div v-if="mainPlaces.length > 0" class="places-row">
        <PlaceFloors
          v-for="{ key, ...place } in mainPlaces"
          :key="key"
          v-bind="place"
          :block="blockData"
          horizontal
        ></PlaceFloors>
      </div>
      <div v-if="otherPlaces.length > 0" class="places-grid">
        <PlaceFloors
          v-for="{ key, ...place } in otherPlaces"
          :key="key"
          v-bind="place"
          :block="blockData"
        ></PlaceFloors>
      </div>
      <BlockPhotos :block-id="blockId"></BlockPhotos>
    </template>
    <template v-else>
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
      <span class="line"></span>
      <div class="places-row">
        <div class="place-input">
          <Icon :name="'roof'" :size="[18, 15]" />
          <Checkbox v-model="blockData.has_roof" :enabled="isEditing" :mini="true"></Checkbox>
        </div>
        <div class="place-input">
          <Icon :name="'flood'" :size="[18, 15]" />
          <ValueInput class="place-floor-input" :enabled="isEditing" v-model="floodFloor" />
        </div>
        <div class="place-input">
          <Icon :name="'balcony'" :size="[17, 18]"></Icon>
          <Checkbox v-model="blockData.has_balcony" :enabled="isEditing" :mini="true"></Checkbox>
        </div>
      </div>
      <span class="line"></span>
      <div class="edit-grid">
        <PlacesInput
          v-for="type in ProfessionPlaces"
          :key="type"
          v-model="blockData.places"
          :what="type"
          :size="[24, 24]"
          :title="PlaceNames[type]"
          enabled
        ></PlacesInput>
      </div>
      <span class="line"></span>
      <div class="edit-grid">
        <PlacesInput
          v-for="type in EntertainmentPlaces"
          :key="type"
          v-model="blockData.places"
          :what="type"
          :size="[24, 24]"
          :title="PlaceNames[type]"
          enabled
        ></PlacesInput>
      </div>
      <span class="line"></span>
      <div class="edit-grid amenities">
        <PlacesInput
          v-for="type in AmenityPlaces"
          :key="type"
          v-model="blockData.places"
          :what="type"
          :size="[24, 24]"
          :title="PlaceNames[type]"
          enabled
        ></PlacesInput>
      </div>
    </template>
  </div>
</template>
<style lang="scss" scoped>
.block-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 5px 0;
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
  gap: 10px;
  align-items: center;
}

.close-button {
  margin-left: auto;
}

.line {
  height: 2px;
  width: 100%;
  flex: none;
  background-color: var(--line-color);
}

.short-info {
  display: flex;
  flex-direction: row;
  gap: 10px;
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
  gap: 10px;
  width: 100%;
}

.structure-info {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
}

.position-info {
  display: flex;
  flex-direction: column;
  gap: 15px;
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
  flex: 1;
  min-width: 0;
  height: 51px;
  font-size: 44px;
}

.block-name-input {
  height: 100%;
  border-radius: var(--radius-button);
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

  .value-input {
    flex: 1;
    height: 100%;
  }
}

.flights-info {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-height: 28px;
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
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  font-weight: 600;
  white-space: nowrap;

  /* Одинаковая ширина ставит значения обеих строк друг под другом */
  .custom-select {
    flex: none;
    width: 160px;
  }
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

.block-summary {
  display: grid;
  grid-template-columns: auto auto;
  justify-content: space-between;
  gap: 8px 10px;
  font-weight: 600;
}

.summary-value {
  color: var(--str-value-font);
  text-align: right;
}

.editor-note {
  margin: 0;
  color: var(--str-value-font);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.places-row {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: start;
  justify-content: space-evenly;
  gap: 10px;
}

.places-grid {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  justify-content: center;
  row-gap: 14px;
  margin-top: 4px;

  > * {
    width: calc(100% / v-bind(placeColumns));
  }
}

/* Ряды полей при правке: колонки делят ширину поровну */
.edit-grid {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  align-items: start;

  &.amenities {
    grid-auto-flow: row;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    row-gap: 10px;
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
</style>
