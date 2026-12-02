// repositories/MockBlockRepository.ts
import type { BlockRepository } from "./repo";
import type { BlockData, BlockUid } from "@/types/block";
import type { BlocksStore } from "@/stores/blocks";
import { generateBlocks } from "@/repository/block/blocks_mock";
import { DEFAULT_MAP_ID, type MapId } from "@/types/map";

export class MockBlockRepository implements BlockRepository {
  private store!: BlocksStore;
  private nextId = 1;
  private readonly initialBlocks?: BlockData[];
  /** Блоки каждой карты сохраняются между переключениями карт. */
  private readonly blocksByMap = new Map<MapId, BlockData[]>();

  constructor(initialBlocks?: BlockData[]) {
    this.initialBlocks = initialBlocks;
  }

  async init(store: BlocksStore, mapId: MapId): Promise<void> {
    this.store = store;
    let blocks = this.blocksByMap.get(mapId);
    if (!blocks) {
      blocks =
        mapId === DEFAULT_MAP_ID && this.initialBlocks ? this.initialBlocks : generateBlocks(600);
      // id уникальны между картами, как в БД
      const offset = this.nextId - 1;
      if (offset > 0) blocks = blocks.map((b) => ({ ...b, id: b.id + offset }));
      this.blocksByMap.set(mapId, blocks);
    }
    // Массив карты отдаётся стору как есть: правки стора попадают в него же
    this.store.blocks = blocks;
    this.nextId = Math.max(this.nextId, ...blocks.map((b) => b.id + 1));
  }

  destroy(): void {
    // нечего очищать
  }

  async addBlock(block: Omit<BlockData, "id">): Promise<BlockData> {
    const newBlock: BlockData = { id: this.nextId++, ...block };
    this.store.blocks.push(newBlock);
    return newBlock;
  }

  async updateBlock(block: BlockData): Promise<void> {
    const index = this.store.blocks.findIndex((b) => b.id === block.id);
    if (index === -1) throw new Error(`Block ${block.id} not found`);
  }

  async deleteBlock(id: BlockUid): Promise<void> {
    const index = this.store.blocks.findIndex((b) => b.id === id);
    if (index === -1) throw new Error(`Block ${id} not found`);
    this.store.blocks.splice(index, 1);
  }
}
