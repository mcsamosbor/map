<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef, watch } from "vue";
import { MapRenderer } from "@/renderer/MapRenderer";
import { useBlocksStore } from "@/stores/blocks";
import { useCommentsStore } from "@/stores/comments";
import { useTransitionsStore } from "@/stores/transitions";
import { useCanvasContextStore } from "@/stores/canvasContext";
import { getMaxFloorSlot, isBlockVisible } from "@/types/block";
import { clearBlockLinkInUrl, getBlockLinkFromUrl } from "@/utils/blockLink";

const canvasHolder = useTemplateRef("canvasHolder");

const blocksStore = useBlocksStore();
const transitionsStore = useTransitionsStore();
const commentsStore = useCommentsStore();
const canvasStore = useCanvasContextStore();

let observer: ResizeObserver | null = null;
/** Карта именно этого компонента: в сторе может быть уже карта другого вида (ПК/телефон). */
let ownRenderer: MapRenderer | null = null;
let unmounted = false;

// Открыли ссылку на блок: как только загрузятся и карта, и блоки, выделяем его и ставим в центр
let blockLink = getBlockLinkFromUrl();
watch(
  [() => canvasStore.mapRenderer, () => blocksStore.blocks.length],
  ([renderer, blockCount]) => {
    if (!blockLink || !renderer || blockCount === 0) return;
    const { blockId, layer } = blockLink;
    blockLink = undefined;
    clearBlockLinkInUrl();
    const block = blocksStore.getBlock(blockId);
    if (!block) return;
    if (layer !== undefined && isBlockVisible(block, layer)) {
      blocksStore.layer = layer;
    } else if (!isBlockVisible(block, blocksStore.layer)) {
      blocksStore.layer = block.layer + getMaxFloorSlot(block);
    }
    blocksStore.selectedBlockId = block.id;
    canvasStore.focusBlock(block);
  },
  { flush: "post" },
);

const onResize = () => {
  if (!ownRenderer || !canvasHolder.value) return;
  ownRenderer.resize(canvasHolder.value.clientWidth, canvasHolder.value.clientHeight);
};

onMounted(async () => {
  const holder = canvasHolder.value;
  if (!holder) return;

  observer = new ResizeObserver(onResize);
  observer.observe(holder);

  const renderer = await MapRenderer.create(holder);
  if (unmounted) {
    // Пока карта создавалась, вид успели сменить — она не должна вытеснить из стора новую
    renderer.destroy();
    return;
  }
  ownRenderer = renderer;
  canvasStore.mapRenderer = renderer;
  onResize();

  // Первичная загрузка маркеров комментариев (если репозиторий уже установлен).
  void commentsStore.loadMapRoots(blocksStore.layer);
});

onUnmounted(() => {
  unmounted = true;
  observer?.disconnect();
  observer = null;
  if (canvasStore.mapRenderer === ownRenderer) canvasStore.mapRenderer = null;
  ownRenderer?.destroy();
  ownRenderer = null;
});

watch(
  () => blocksStore.layer,
  (layer) => {
    canvasStore.mapRenderer?.setLayer(layer);
    void commentsStore.loadMapRoots(layer);
  },
);

watch(
  () => blocksStore.isEditing,
  (editing) => canvasStore.mapRenderer?.setEditing(editing),
);

watch(
  () => blocksStore.selectedBlockId,
  (blockId) => canvasStore.mapRenderer?.setSelected(blockId),
);

watch(
  [() => blocksStore.blocks, () => transitionsStore.transitions],
  () => canvasStore.mapRenderer?.setData(),
  {
    deep: true,
  },
);

watch(
  () => commentsStore.mapRoots,
  () => canvasStore.mapRenderer?.setCommentMarkers(),
  {
    deep: true,
  },
);
</script>

<template>
  <div ref="canvasHolder" class="pixi-map" @contextmenu.prevent></div>
</template>

<style scoped>
.pixi-map {
  width: 100%;
  height: 100%;
  overflow: hidden;
  position: absolute;
}
</style>
