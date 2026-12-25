// stores/canvasContext.ts
import { CELL_SIZE, getBlockSizes } from "@/const/rendering";
import type { MapRenderer } from "@/renderer/MapRenderer";
import { useBlocksStore } from "@/stores/blocks";
import { getMaxFloorSlot, isBlockVisible, type BlockData, type BlockUid } from "@/types/block";
import { defineStore } from "pinia";
import { nextTick, ref, shallowRef } from "vue";

/** Меню середины коридора: у какого блока и слота открыто и где на экране. */
export type FenceMenu = { blockId: BlockUid; floor: number; x: number; y: number };

export const useCanvasContextStore = defineStore("canvasContext", () => {
  // Мировые координаты последнего клика по пустоте
  const worldPos = ref<{ x: number; y: number } | null>(null);
  // Экранные координаты клика (для позиционирования HTML‑меню)
  const screenPos = ref<{ x: number; y: number } | null>(null);
  // Флаг видимости контекстного меню (desktop)
  const contextMenuVisible = ref(false);
  // Флаг показа голубого крестика (мобильные)
  const crossVisible = ref(false);
  // Определяем, тач‑устройство или нет (можно переопределять)
  const isTouchDevice = ref("ontouchstart" in window || navigator.maxTouchPoints > 0);
  // Запрос на фокусировку камеры на блоке (без изменения зума)
  const focusRequest = ref<{ x: number; y: number; blockId?: number } | null>(null);

  const fenceMenu = ref<FenceMenu | null>(null);

  const mapRenderer = shallowRef<MapRenderer | null>(null);

  /**
   * Правые края колонок панелей, закрывающих карту слева (в пикселях, слева направо).
   * Задаёт вид, у которого такие панели есть (`PCView.vue`).
   */
  const getPanelColumns = shallowRef<(() => number[]) | null>(null);

  function focusTo(x: number, y: number) {
    mapRenderer.value?.moveTo(x, y);
  }

  /** Поставить блок в центр свободной от панелей части карты. */
  async function focusBlock(block: BlockData) {
    // Панели могли только что открыться или закрыться — ждём, пока они встанут на место
    await nextTick();
    const [width, height] = getBlockSizes(block.direction);
    mapRenderer.value?.moveToVisible(
      block.position_x * CELL_SIZE + width / 2,
      -block.position_y * CELL_SIZE + height / 2,
      width,
      getPanelColumns.value?.() ?? [],
    );
  }

  /** Открыть блок: выделить, поставить в центр и показать слой, на котором он виден. */
  function openBlock(block: BlockData, layer?: number) {
    const blocksStore = useBlocksStore();
    if (layer !== undefined && isBlockVisible(block, layer)) {
      blocksStore.layer = layer;
    } else if (!isBlockVisible(block, blocksStore.layer)) {
      blocksStore.layer = block.layer + getMaxFloorSlot(block);
    }
    const previousId = blocksStore.selectedBlockId;
    if (previousId !== undefined && previousId !== block.id) {
      void blocksStore.flushBlock(previousId);
    }
    blocksStore.selectedBlockId = block.id;
    void focusBlock(block);
  }

  function showContextMenu(worldX: number, worldY: number, screenX: number, screenY: number) {
    worldPos.value = { x: worldX, y: worldY };
    screenPos.value = { x: screenX, y: screenY };
    contextMenuVisible.value = true;
    crossVisible.value = false; // убираем крестик, если был
  }

  function showCross(worldX: number, worldY: number) {
    worldPos.value = { x: worldX, y: worldY };
    crossVisible.value = true;
    contextMenuVisible.value = false;
  }

  function showFenceMenu(menu: FenceMenu) {
    hideAll();
    fenceMenu.value = menu;
  }

  function hideAll() {
    fenceMenu.value = null;
    worldPos.value = null;
    screenPos.value = null;
    contextMenuVisible.value = false;
    crossVisible.value = false;
  }

  return {
    mapRenderer,
    getPanelColumns,
    worldPos,
    screenPos,
    contextMenuVisible,
    crossVisible,
    isTouchDevice,
    focusRequest,
    focusTo,
    focusBlock,
    openBlock,
    fenceMenu,
    showFenceMenu,
    showContextMenu,
    showCross,
    hideAll,
  };
});
