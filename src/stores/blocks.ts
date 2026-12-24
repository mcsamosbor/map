import { PostgrestError } from "@supabase/supabase-js";
import { defineStore } from "pinia";
import {
  type PassagePosition,
  type BlockData,
  type BlockUid,
  type FlightPosition,
  PassageTypes,
  FlightStatuses,
  getHallStairsTop,
  getLayerRange,
  shiftBlockFloors,
  validatePassage,
  type FenceType,
} from "@/types/block";
import { useTransitionsStore } from "./transitions";
import type { BlockRepository } from "@/repository/block/repo";
import { nextValue } from "@/utils";
import type { MapId } from "@/types/map";

export interface BlocksStore {
  blocks: BlockData[];
  layer: number;
  isEditing: boolean;
  loading: boolean;
  error: string | null;
  editedBlocks: Set<BlockUid>;
  selectedBlockId: BlockUid | undefined;
  // методы не включаем в интерфейс для репозитория
}

export const useBlocksStore = defineStore("blocks", {
  state: () => {
    return {
      repository: null as null | BlockRepository,
      blocks: [] as BlockData[],
      layer: 0,
      isEditing: false,
      loading: false,
      error: null as null | string,
      editedBlocks: new Set<BlockUid>(),
      selectedBlockId: undefined as BlockUid | undefined,
    };
  },
  getters: {
    getBlock: (state) => {
      return (blockId: BlockUid) => {
        return state.blocks.find((block) => block.id === blockId);
      };
    },
    selectedBlock: (state) => state.blocks.find((block) => block.id === state.selectedBlockId),
    /** Диапазон шкалы слоёв: расширяется под самые высокие/низкие блоки текущей карты. */
    layerRange: (state) => getLayerRange(state.blocks),
  },
  actions: {
    /** Установить репозиторий и загрузить блоки карты mapId. */
    async setRepository(newRepo: BlockRepository, mapId: MapId) {
      this.loading = true;
      this.error = null;

      // Отключаем старый репозиторий
      if (this.repository) {
        this.repository.destroy();
      }

      // Сбрасываем состояние редактирования
      this.editedBlocks.clear();
      this.isEditing = false;
      this.selectedBlockId = undefined;
      this.blocks = [];

      this.repository = newRepo;

      try {
        await this.repository.init(this, mapId); // передаём сам стор
      } catch (err) {
        if (err instanceof PostgrestError) {
          this.error = err.message;
        }
      } finally {
        // У другой карты диапазон слоёв может быть уже — не остаёмся за его пределами
        const { min, max } = this.layerRange;
        this.layer = Math.min(max, Math.max(min, this.layer));
        this.loading = false;
      }
    },
    startEditing() {},
    async endEditing() {
      if (!this.repository) return;
      const promises: Promise<void>[] = [];
      for (const id of this.editedBlocks) {
        const block = this.getBlock(id);
        if (!block) continue;
        promises.push(this.repository.updateBlock(block));
      }
      await Promise.all(promises);
      await useTransitionsStore().flushMoved();
      this.editedBlocks.clear();
    },
    /**
     * Пометить блок как изменённый (локально, без отправки на сервер).
     * Используется при редактировании карточки блока.
     */
    markBlockEdited(blockId: BlockUid) {
      this.editedBlocks.add(blockId);
    },
    /**
     * Сменить слой блока (слой, на котором находится его этаж 0).
     *
     * Проходы и переходы хранят номер этажа внутри блока, а не слой карты, поэтому
     * при смене одного только `layer` они уезжают вместе с блоком.
     *  - keepPassages = true: блок перенумеровали — сдвигаем их этажи в обратную
     *    сторону, чтобы они остались на прежних слоях карты;
     *  - keepPassages = false: блок стоял не на том слое — двигаем его целиком.
     */
    changeBlockLayer(blockId: BlockUid, layer: number, keepPassages: boolean) {
      const block = this.getBlock(blockId);
      // Пока значение набирается в поле, из него приходят и строки ("", "-")
      if (!block || !Number.isInteger(layer) || layer === block.layer) return;
      const delta = block.layer - layer;
      block.layer = layer;
      if (keepPassages) {
        shiftBlockFloors(block, delta);
        useTransitionsStore().shiftFloors(blockId, delta);
      }
      this.markBlockEdited(blockId);
    },
    /**
     * Отправить изменения конкретного блока на сервер.
     * Вызывается при выключении редактирования карточки, смене выбранного
     * блока или закрытии карточки.
     */
    async flushBlock(blockId: BlockUid) {
      if (!this.repository) return;
      if (!this.editedBlocks.has(blockId)) return;
      const block = this.getBlock(blockId);
      if (!block) return;
      await this.repository.updateBlock(block);
      await useTransitionsStore().flushMoved();
      this.editedBlocks.delete(blockId);
    },
    async toggleEditing() {
      this.isEditing = !this.isEditing;
      if (this.isEditing) {
        this.startEditing();
      } else {
        await this.endEditing();
      }
    },
    changePassageType(blockId: BlockUid, floorIndex: number, position: PassagePosition) {
      if (!this.isEditing) return;
      const block_data = this.blocks.find((block) => block.id === blockId);
      if (!block_data) return;
      const floor = floorIndex;
      block_data.floors_data ??= {};
      const currentType = block_data.floors_data[floor]?.passages_data?.[position] ?? "noway";

      block_data.floors_data[floor] ??= {};
      block_data.floors_data[floor].passages_data ??= {};
      const passagesData = block_data.floors_data[floor].passages_data;
      const newType = nextValue(PassageTypes, currentType);
      passagesData[position] = newType;
      this.editedBlocks.add(blockId);
    },
    /**
     * Открыть закрытый (`noway`) проход — сделать его обычным (`normal`).
     * Вызывается при создании перехода через закрытые проходы; открытые не трогает.
     */
    openPassage(blockId: BlockUid, floorIndex: number, position: PassagePosition) {
      if (!this.isEditing) return;
      const block_data = this.getBlock(blockId);
      if (!block_data) return;
      const currentType = validatePassage(
        block_data.floors_data?.[floorIndex]?.passages_data?.[position],
        position,
      );
      if (currentType !== "noway") return;

      block_data.floors_data ??= {};
      block_data.floors_data[floorIndex] ??= {};
      block_data.floors_data[floorIndex].passages_data ??= {};
      const passagesData = block_data.floors_data[floorIndex].passages_data;
      passagesData[position] = "normal";
      this.editedBlocks.add(blockId);
    },
    /**
     * Поставить что-то посреди коридора. Яма от лестницы этажом ниже не хранится на этом этаже,
     * поэтому вместе с ней перегородки не бывает: выбрали перегородку — лестница снизу убирается.
     */
    setFenceType(blockId: BlockUid, floorIndex: number, type: FenceType) {
      if (!this.isEditing) return;
      const block = this.getBlock(blockId);
      if (!block) return;
      block.floors_data ??= {};
      const floors = block.floors_data;
      floors[floorIndex] ??= {};
      floors[floorIndex].fence_type = type;
      const isStairs = type === "stairs_left" || type === "stairs_right";
      const below = floors[floorIndex - 1];
      if (!isStairs && below && getHallStairsTop(block, floorIndex - 1)) {
        below.fence_type = "missing";
      }
      this.editedBlocks.add(blockId);
    },
    changeFlightStatus(blockId: BlockUid, floorIndex: number, flightPos: FlightPosition) {
      if (!this.isEditing) return;
      const block_data = this.blocks.find((block) => block.id === blockId);
      if (!block_data) return;
      const floor = floorIndex;
      block_data.floors_data ??= {};
      const currentStatus = block_data.floors_data[floor]?.flight_statuses?.[flightPos] ?? "free";

      block_data.floors_data[floor] ??= {};
      block_data.floors_data[floor].flight_statuses ??= {};
      const newStatus = nextValue(FlightStatuses, currentStatus);
      block_data.floors_data[floor].flight_statuses![flightPos] = newStatus;
      this.editedBlocks.add(blockId);
    },
    async addBlock(block: Omit<BlockData, "id">) {
      if (!this.repository) throw new Error("Repository not set");
      return this.repository.addBlock(block);
    },
    async updateBlock(block: BlockData) {
      if (!this.repository) throw new Error("Repository not set");
      await this.repository.updateBlock(block);
    },
    async deleteBlock(id: BlockUid) {
      if (!this.repository) throw new Error("Repository not set");
      await this.repository.deleteBlock(id);
    },
  },
});
