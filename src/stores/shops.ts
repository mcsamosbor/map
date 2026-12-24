import { defineStore } from "pinia";
import type { ShopRepository } from "@/repository/shop/repo";
import type { BlockUid } from "@/types/block";
import type { ShopData } from "@/types/shop";

/** Торгоматы, записанные модом. Загружаются по одному блоку, когда открывают его карточку. */
export const useShopsStore = defineStore("shops", {
  state: () => ({
    repository: null as ShopRepository | null,
    byBlock: {} as Record<BlockUid, ShopData[]>,
    /** Торгоматы у постов по всем картам; undefined — ещё не загружены. */
    postShops: undefined as ShopData[] | undefined,
    /** Блоки, торгоматы которых загрузить не удалось. */
    failed: {} as Record<BlockUid, boolean>,
  }),
  getters: {
    isLoaded:
      (state) =>
      (blockId: BlockUid): boolean =>
        state.byBlock[blockId] !== undefined,
    getShops:
      (state) =>
      (blockId: BlockUid): ShopData[] =>
        state.byBlock[blockId] ?? [],
  },
  actions: {
    setRepository(newRepo: ShopRepository) {
      this.repository = newRepo;
      this.byBlock = {};
      this.postShops = undefined;
      this.failed = {};
    },
    /** Загрузить товары постов (один раз). */
    async loadPostShops() {
      const repository = this.repository;
      if (!repository || this.postShops) return;
      try {
        const shops = await repository.getPostShops();
        if (this.repository === repository) this.postShops = shops;
      } catch {
        // Останется undefined — загрузим при следующем открытии магазина
      }
    },
    /** Загрузить торгоматы блока. Уже загруженные видны, пока идёт обновление. */
    async load(blockId: BlockUid) {
      const repository = this.repository;
      if (!repository) return;
      try {
        const shops = await repository.getBlockShops(blockId);
        // Пока грузили, источник данных могли переключить
        if (this.repository !== repository) return;
        this.byBlock[blockId] = shops;
        this.failed[blockId] = false;
      } catch {
        if (this.repository === repository) this.failed[blockId] = true;
      }
    },
  },
});
