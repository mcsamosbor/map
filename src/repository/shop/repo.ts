import type { BlockUid } from "@/types/block";
import type { ShopData } from "@/types/shop";

/** Торгоматы только читаются: записывает их мод через RPC `save_shops`. */
export interface ShopRepository {
  getBlockShops(blockId: BlockUid): Promise<ShopData[]>;
  /** Свежие торгоматы у постов каждого вида с любых карт: по ним известны товары остальных постов. */
  getPostShops(): Promise<ShopData[]>;
}
