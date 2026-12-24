<script setup lang="ts">
import { computed, ref } from "vue";
import PlaceFloors from "@/components/card/PlaceFloors.vue";
import ShopSection from "@/components/shop/ShopSection.vue";
import { PlaceNames } from "@/const/places";
import { useShopsStore } from "@/stores/shops";
import { getFloorDisplayBySlot, type BlockData } from "@/types/block";
import type { ShopGood } from "@/types/shop";
import {
  getPostGoods,
  MAX_SHOP_LEVEL,
  ShopPosts,
  splitShopGoods,
  type ShopPost,
} from "@/utils/shopGoods";

/**
 * Что продают торгоматы блока. Товары сгруппированы по тому, от чего они зависят: блок, пост, все торгоматы.
 * Поэтому товары постов известны и там, где торгомат ещё не открывали.
 */
const props = defineProps<{ block: BlockData }>();

const shopsStore = useShopsStore();
void shopsStore.loadPostShops();

const shops = computed(() => shopsStore.getShops(props.block.id));
const failed = computed(() => shopsStore.failed[props.block.id] ?? false);
const isLoading = computed(
  () => !failed.value && (!shopsStore.isLoaded(props.block.id) || !shopsStore.postShops),
);

const toFloor = (layer: number): number =>
  getFloorDisplayBySlot(layer - props.block.layer, props.block).floor;

type PostSection = { post: ShopPost; floors: number[]; goods: ShopGood[]; note?: string };

const postSections = computed<PostSection[]>(() => {
  const postByFloor = new Map<number, ShopPost>();
  // С конца, чтобы на этаже с двумя постами остался первый
  for (const post of [...ShopPosts].reverse()) {
    for (const place of props.block.places ?? []) {
      if (place.type === post) postByFloor.set(place.floor, post);
    }
    for (const shop of shops.value) {
      if (shop.post === post) postByFloor.set(toFloor(shop.layer), post);
    }
  }
  return ShopPosts.map((post) => {
    const floors = [...postByFloor].filter(([, p]) => p === post).map(([floor]) => floor);
    const own = getPostGoods(shops.value, post);
    const goods = getPostGoods([...shops.value, ...(shopsStore.postShops ?? [])], post);
    let note: string | undefined;
    if (goods.length === 0) note = "Товары этого поста ещё не записаны";
    else if (own.length === 0) note = "Здесь не открывали, но у таких постов товары одинаковые";
    return { post, floors, goods, note };
  }).filter(({ floors }) => floors.length > 0);
});

const blockGoods = computed(() => {
  if (shops.value.length === 0) return undefined;
  const levels = shops.value.map((shop) => shop.level);
  const best = shops.value.reduce((a, b) => (b.level > a.level ? b : a));
  const seen = new Date(Math.max(...shops.value.map((shop) => Date.parse(shop.seenAt))));
  const min = Math.min(...levels);
  const level = min === best.level ? `${min}` : `${min}–${best.level}`;
  return {
    goods: splitShopGoods(best).block,
    minLevel: min,
    note: `Уровень ${level} из ${MAX_SHOP_LEVEL}, записано ${seen.toLocaleDateString("ru-RU")}`,
  };
});

/** Все этажи, где есть торгомат: записанные и у постов. */
const shopFloors = computed(() => [
  ...shops.value.map((shop) => toFloor(shop.layer)),
  ...postSections.value.flatMap(({ floors }) => floors),
]);

/** Одинаковое во всех торгоматах. */
const commonGoods = computed<ShopGood[]>(() => {
  const any = shops.value[0] ?? shopsStore.postShops?.[0];
  if (!any) return [];
  const { essentials, games } = splitShopGoods(any);
  return [...essentials, ...games];
});
const isCommonOpen = ref(false);
</script>

<template>
  <div class="block-shops">
    <span v-if="failed" class="shop-message">Не удалось загрузить торгоматы</span>
    <span v-else-if="isLoading" class="shop-message">Загрузка…</span>
    <span v-else-if="shopFloors.length === 0" class="shop-message">
      Торгоматов в этом блоке пока не нашли
    </span>
    <template v-else>
      <ShopSection
        title="Товары блока"
        :note="blockGoods?.note ?? 'Ещё не записаны: в этом блоке не открывали торгомат'"
        :goods="blockGoods?.goods ?? []"
        :min-level="blockGoods?.minLevel"
      >
        <PlaceFloors
          icon="shop"
          :size="[20, 18]"
          name="Торгоматы"
          :floors="shopFloors"
          :block="block"
          horizontal
        ></PlaceFloors>
      </ShopSection>
      <template v-for="{ post, floors, goods, note } in postSections" :key="post">
        <span class="line"></span>
        <ShopSection :title="PlaceNames[post]" :note="note" :goods="goods">
          <PlaceFloors
            :icon="post"
            :size="[20, 20]"
            :name="PlaceNames[post]"
            :floors="floors"
            :block="block"
            horizontal
          ></PlaceFloors>
        </ShopSection>
      </template>
      <template v-if="commonGoods.length > 0">
        <span class="line"></span>
        <ShopSection title="В любом торгомате" :goods="isCommonOpen ? commonGoods : []">
          <button
            type="button"
            class="toggle"
            :aria-expanded="isCommonOpen"
            @click="isCommonOpen = !isCommonOpen"
          >
            {{ isCommonOpen ? "Свернуть" : "Показать" }}
          </button>
        </ShopSection>
      </template>
    </template>
  </div>
</template>

<style scoped lang="scss">
.block-shops {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.line {
  flex: none;
  height: 2px;
  background-color: var(--line-color);
}

.shop-message {
  text-align: center;
}

.toggle {
  all: unset;
  padding: 2px 8px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-button-font-active);
  font-size: 14px;
  cursor: pointer;

  &:hover {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }
}
</style>
