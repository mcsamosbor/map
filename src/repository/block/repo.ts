// repositories/BlockRepository.ts
import type { BlockData, BlockUid } from "@/types/block";
import type { BlocksStore } from "@/stores/blocks"; // тип стора (см. ниже)
import type { MapId } from "@/types/map";

export interface BlockRepository {
  /** Инициализация: загрузка блоков карты mapId и подписка на обновления */
  init(store: BlocksStore, mapId: MapId): Promise<void>;
  /** Отписка от realtime-канала и очистка */
  destroy(): void;
  /** Создать новый блок (на карте, переданной в init) */
  addBlock(block: Omit<BlockData, "id">): Promise<BlockData>;
  /** Обновить существующий блок */
  updateBlock(block: BlockData): Promise<void>;
  /** Удалить блок */
  deleteBlock(id: BlockUid): Promise<void>;
}
