<script setup lang="ts">
import { computed } from "vue";
import Icon from "../common/Icon.vue";
import { useBlocksStore } from "@/stores/blocks";
import {
  displayFloorToIndex,
  getFloorDisplayBySlot,
  isBlockVisible,
  type BlockData,
} from "@/types/block";

/** Значок места и его этажи при просмотре карточки. Нажатие на этаж открывает его на карте. */
const props = defineProps<{
  icon: string;
  size: [number, number];
  /** Название места, показывается при наведении. */
  name: string;
  floors: number[];
  block: BlockData;
  /** Этажи справа от значка, а не под ним. */
  horizontal?: boolean;
}>();

const blocksStore = useBlocksStore();

/** Этаж блока, открытый сейчас на карте. */
const currentFloor = computed<number | undefined>(() =>
  isBlockVisible(props.block, blocksStore.layer)
    ? getFloorDisplayBySlot(blocksStore.layer - props.block.layer, props.block).floor
    : undefined,
);

const items = computed(() =>
  [...new Set(props.floors)]
    .sort((a, b) => b - a)
    .map((floor) => {
      const layer = props.block.layer + displayFloorToIndex(floor, props.block);
      return { floor, layer, reachable: isBlockVisible(props.block, layer) };
    }),
);
</script>

<template>
  <div class="place" :class="{ horizontal }" :title="name">
    <Icon :name="icon" :size="size"></Icon>
    <div v-if="items.length > 0" class="floors">
      <button
        v-for="{ floor, layer, reachable } in items"
        :key="floor"
        type="button"
        class="floor"
        :class="{ current: floor === currentFloor }"
        :disabled="!reachable"
        :aria-label="`${name}, этаж ${floor}`"
        @click="blocksStore.layer = layer"
      >
        {{ floor }}
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.place {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 0;

  &.horizontal {
    flex-direction: row;
  }
}

.floors {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
}

.floor {
  all: unset;
  box-sizing: border-box;
  width: 32px;
  height: 20px;
  border-radius: var(--radius-field);
  background-color: var(--bg-button-color);
  color: var(--str-value-font);
  font-weight: 600;
  line-height: 20px;
  text-align: center;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }

  &:hover:not(:disabled) {
    filter: brightness(1.2);
  }

  &:focus-visible {
    outline: 2px solid var(--str-button-font-active);
  }

  &.current {
    background-color: var(--bg-button-color-enabled);
    color: var(--str-button-font-active);
  }
}
</style>
