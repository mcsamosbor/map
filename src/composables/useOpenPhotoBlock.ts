import { repoManager } from "@/main";
import { useBlocksStore } from "@/stores/blocks";
import { useCanvasContextStore } from "@/stores/canvasContext";
import { usePhotosStore } from "@/stores/photos";
import type { PhotoData } from "@/types/photo";

/** Закрыть галерею и показать на карте блок, где сделан скрин. */
export const useOpenPhotoBlock = () => {
  const photosStore = usePhotosStore();
  const blocksStore = useBlocksStore();
  const canvasStore = useCanvasContextStore();

  return async (photo: PhotoData) => {
    photosStore.viewer = undefined;
    photosStore.galleryTab = undefined;
    // Модератор мог открыть скрин с другой карты
    await repoManager.changeMap(photo.map_id);
    const block = blocksStore.getBlock(photo.block_id);
    if (block) canvasStore.openBlock(block);
  };
};
