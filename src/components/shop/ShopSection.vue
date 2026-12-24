<script setup lang="ts">
import { computed } from "vue";
import type { ShopGood } from "@/types/shop";
import { getHiddenGoods, toGoodRows, type GoodRow } from "@/utils/shopGoods";
import { pluralize } from "@/utils";

/** Группа товаров торгомата: заголовок (справа — этажи из слота) и строки «товар — цена». */
const props = defineProps<{
  title: string;
  /** Пояснение под заголовком. */
  note?: string;
  goods: ShopGood[];
  /** Для товаров блока: самый низкий уровень его торгоматов — товары выше него есть не везде. */
  minLevel?: number;
}>();

const rows = computed<GoodRow[]>(() => {
  const { minLevel } = props;
  if (minLevel === undefined) return toGoodRows(props.goods);
  return props.goods.flatMap((good, index) =>
    toGoodRows([good]).map((row) => ({ ...row, level: index >= minLevel ? index + 1 : undefined })),
  );
});

const hiddenText = computed(() => {
  const hidden = getHiddenGoods(props.goods);
  if (!hidden) return undefined;
  const words = pluralize(hidden.count, ["товар скрыт", "товара скрыты", "товаров скрыты"]);
  const ranks = hidden.ranks.length > 0 ? `, нужен разряд ${hidden.ranks.join(", ")}` : "";
  return `Ещё ${hidden.count} ${words}${ranks}`;
});
</script>

<template>
  <section class="shop-section">
    <header class="section-head">
      <span class="section-title">{{ title }}</span>
      <slot></slot>
    </header>
    <span v-if="note" class="note">{{ note }}</span>
    <ul v-if="rows.length > 0" class="goods">
      <li v-for="row in rows" :key="row.id" class="good">
        <span class="good-name">
          {{ row.name }}<template v-if="row.count > 1"> ×{{ row.count }}</template>
          <span v-if="row.rank" class="note">разряд {{ row.rank }}</span>
          <span v-if="row.level" class="note">с {{ row.level }} уровня</span>
        </span>
        <span class="good-prices">
          <span v-for="(price, index) in row.prices" :key="price">
            <template v-if="index > 0">или </template>{{ price }}
          </span>
        </span>
      </li>
    </ul>
    <span v-if="hiddenText" class="note">{{ hiddenText }}</span>
  </section>
</template>

<style scoped lang="scss">
.shop-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.section-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 20px;
}

.section-title {
  flex: none;
  color: var(--str-value-font);
  font-weight: 600;
}

.note {
  color: var(--str-button-font);
  font-size: 12px;
}

.goods {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.good {
  display: flex;
  flex-direction: row;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  font-size: 14px;
}

.good-name {
  min-width: 0;
  color: var(--str-value-font);
  overflow-wrap: anywhere;

  .note {
    margin-left: 6px;
  }
}

.good-prices {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  max-width: 50%;
  text-align: right;
}
</style>
