<script setup lang="ts">
import { computed, watch } from "vue";
import { RIGHT_END } from "@/const/rendering";
import { useBlocksStore } from "@/stores/blocks";
import { useCanvasContextStore } from "@/stores/canvasContext";
import { getHallStairsTop, type FenceType } from "@/types/block";

/** Что стоит посреди коридора: открывается нажатием на середину блока при правке карты. */
const blocksStore = useBlocksStore();
const canvasContext = useCanvasContextStore();

const menu = computed(() => canvasContext.fenceMenu);
const block = computed(() => menu.value && blocksStore.getBlock(menu.value.blockId));

// Меню относится к этажу, который был на экране
watch(
  () => [blocksStore.layer, blocksStore.isEditing],
  () => {
    canvasContext.fenceMenu = null;
  },
);

const current = computed<FenceType>(
  () => block.value?.floors_data?.[menu.value?.floor ?? 0]?.fence_type ?? "missing",
);
/** Лестница стоит этажом ниже, а здесь от неё спуск. */
const isPit = computed(
  () =>
    !!block.value &&
    !!menu.value &&
    !getHallStairsTop(block.value, menu.value.floor) &&
    !!getHallStairsTop(block.value, menu.value.floor - 1),
);

/** Стрелка в сторону торца на экране: блок может быть повёрнут. */
const endArrow = (end: "left" | "right"): string => {
  const [x, y] = RIGHT_END[block.value?.direction ?? "up"];
  const sign = end === "right" ? 1 : -1;
  if (x !== 0) return x * sign > 0 ? "→" : "←";
  return y * sign > 0 ? "↓" : "↑";
};

const options = computed<{ type: FenceType; label: string }[]>(() => [
  { type: "missing", label: "Ничего" },
  { type: "hole", label: "Решётка с проходом" },
  { type: "solid", label: "Глухая стена" },
  { type: "stairs_left", label: `Лестница наверх ${endArrow("left")}` },
  { type: "stairs_right", label: `Лестница наверх ${endArrow("right")}` },
]);

const select = (type: FenceType) => {
  if (!menu.value) return;
  blocksStore.setFenceType(menu.value.blockId, menu.value.floor, type);
  canvasContext.fenceMenu = null;
};
</script>

<template>
  <div
    v-if="menu && block"
    class="fence-menu"
    role="menu"
    aria-label="Посреди коридора"
    :style="{ '--x': `${menu.x}px`, '--y': `${menu.y}px` }"
  >
    <span v-if="isPit" class="hint">
      Сейчас спуск: лестница стоит этажом ниже. Если выбрать стену, решётку или «Ничего», она
      уберётся
    </span>
    <button
      v-for="{ type, label } in options"
      :key="type"
      type="button"
      role="menuitemradio"
      :aria-checked="!isPit && type === current"
      :class="{ current: !isPit && type === current }"
      @click="select(type)"
    >
      {{ label }}
    </button>
  </div>
</template>

<style scoped lang="scss">
.fence-menu {
  position: fixed;
  /* У края экрана меню сдвигается внутрь */
  top: clamp(5px, calc(var(--y) + 5px), calc(100dvh - 260px));
  left: clamp(5px, calc(var(--x) + 5px), calc(100vw - 225px));
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: 5px;
  box-sizing: border-box;
  width: 220px;
  padding: 10px;
  border-radius: var(--radius-button);
  background-color: var(--bg-panel-background);
  font-family: Roboto;

  button {
    all: unset;
    padding: 7px 10px;
    border-radius: var(--radius-field);
    background-color: var(--bg-button-color);
    color: var(--str-value-font);
    font-weight: 600;
    font-size: 14px;
    cursor: pointer;

    &:hover {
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
}

.hint {
  color: var(--str-button-font);
  font-size: 12px;
}
</style>
