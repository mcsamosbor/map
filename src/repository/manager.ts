import { useBlocksStore } from "@/stores/blocks";
import { useTransitionsStore } from "@/stores/transitions";
import { useCommentsStore } from "@/stores/comments";
import { useShopItemsStore } from "@/stores/shopItems";
import { useShopsStore } from "@/stores/shops";
import { usePhotosStore } from "@/stores/photos";
import { useMapStore } from "@/stores/map";
import { useSearchStore } from "@/stores/search";
import { setMapIdToUrl, type MapId } from "@/types/map";
import { MockBlockRepository } from "@/repository/block/mock_repo";
import type { BlockRepository } from "@/repository/block/repo";
import { SupabaseBlockRepository } from "@/repository/block/supabase_repo";
import { MockTransitionRepository } from "@/repository/transition/mock_repo";
import type { TransitionRepository } from "@/repository/transition/repo";
import { SupabaseTransitionRepository } from "@/repository/transition/supabase_repo";
import { MockCommentRepository } from "@/repository/comment/mock_repo";
import type { CommentRepository } from "@/repository/comment/repo";
import { SupabaseCommentRepository } from "@/repository/comment/supabase_repo";
import { MockShopItemsRepository } from "@/repository/shop_items/mock_repo";
import type { ShopItemsRepository } from "@/repository/shop_items/repo";
import { SupabaseShopItemsRepository } from "@/repository/shop_items/supabase_repo";
import { MockPhotoRepository } from "@/repository/photo/mock_repo";
import { SupabasePhotoRepository } from "@/repository/photo/supabase_repo";
import { MockShopRepository } from "@/repository/shop/mock_repo";
import { SupabaseShopRepository } from "@/repository/shop/supabase_repo";

export type RepositoryType = "mock" | "supabase";

export class RepositoryManager {
  private currentType: RepositoryType | null = null;
  /** Карта, для которой сейчас инициализированы репозитории. */
  private currentMapId: MapId | null = null;

  private mockBlockRepo?: MockBlockRepository;
  private supabaseBlockRepo?: SupabaseBlockRepository;
  private mockTransitionRepo?: MockTransitionRepository;
  private supabaseTransitionRepo?: SupabaseTransitionRepository;
  private mockCommentRepo?: MockCommentRepository;
  private supabaseCommentRepo?: SupabaseCommentRepository;
  private mockShopItemsRepo?: MockShopItemsRepository;
  private supabaseShopItemsRepo?: SupabaseShopItemsRepository;

  /** Лениво получить или создать MockBlockRepository */
  private getMockBlockRepo(): MockBlockRepository {
    if (!this.mockBlockRepo) {
      this.mockBlockRepo = new MockBlockRepository();
    }
    return this.mockBlockRepo;
  }

  /** Лениво получить или создать SupabaseBlockRepository */
  private getSupabaseBlockRepo(): SupabaseBlockRepository {
    if (!this.supabaseBlockRepo) {
      this.supabaseBlockRepo = new SupabaseBlockRepository();
    }
    return this.supabaseBlockRepo;
  }

  /** Лениво получить или создать MockTransitionRepository */
  private getMockTransitionRepo(): MockTransitionRepository {
    if (!this.mockTransitionRepo) {
      this.mockTransitionRepo = new MockTransitionRepository();
    }
    return this.mockTransitionRepo;
  }

  /** Лениво получить или создать SupabaseTransitionRepository */
  private getSupabaseTransitionRepo(): SupabaseTransitionRepository {
    if (!this.supabaseTransitionRepo) {
      this.supabaseTransitionRepo = new SupabaseTransitionRepository();
    }
    return this.supabaseTransitionRepo;
  }

  /** Лениво получить или создать MockCommentRepository */
  private getMockCommentRepo(): MockCommentRepository {
    if (!this.mockCommentRepo) {
      this.mockCommentRepo = new MockCommentRepository();
    }
    return this.mockCommentRepo;
  }

  /** Лениво получить или создать SupabaseCommentRepository */
  private getSupabaseCommentRepo(): SupabaseCommentRepository {
    if (!this.supabaseCommentRepo) {
      this.supabaseCommentRepo = new SupabaseCommentRepository();
    }
    return this.supabaseCommentRepo;
  }

  /** Лениво получить или создать MockShopItemsRepository */
  private getMockShopItemsRepo(): MockShopItemsRepository {
    if (!this.mockShopItemsRepo) {
      this.mockShopItemsRepo = new MockShopItemsRepository();
    }
    return this.mockShopItemsRepo;
  }

  /** Лениво получить или создать SupabaseShopItemsRepository */
  private getSupabaseShopItemsRepo(): SupabaseShopItemsRepository {
    if (!this.supabaseShopItemsRepo) {
      this.supabaseShopItemsRepo = new SupabaseShopItemsRepository();
    }
    return this.supabaseShopItemsRepo;
  }

  /** Получить репозитории указанного типа. */
  private getRepositories(type: RepositoryType): {
    blockRepo: BlockRepository;
    transitionRepo: TransitionRepository;
    commentRepo: CommentRepository;
    shopItemsRepo: ShopItemsRepository;
  } {
    if (type === "mock") {
      return {
        blockRepo: this.getMockBlockRepo(),
        transitionRepo: this.getMockTransitionRepo(),
        commentRepo: this.getMockCommentRepo(),
        shopItemsRepo: this.getMockShopItemsRepo(),
      };
    }
    return {
      blockRepo: this.getSupabaseBlockRepo(),
      transitionRepo: this.getSupabaseTransitionRepo(),
      commentRepo: this.getSupabaseCommentRepo(),
      shopItemsRepo: this.getSupabaseShopItemsRepo(),
    };
  }

  /**
   * Переключает все сторы (blocks, transitions, comments, shopItems) на репозитории указанного типа.
   * Если тип уже установлен, повторного переключения не происходит.
   */
  async changeRepositories(type: RepositoryType) {
    if (this.currentType === type) return;

    const mapId = useMapStore().mapId;
    const { blockRepo, transitionRepo, commentRepo, shopItemsRepo } = this.getRepositories(type);

    useShopsStore().setRepository(
      type === "mock" ? new MockShopRepository() : new SupabaseShopRepository(),
    );
    usePhotosStore().setRepository(
      type === "mock" ? new MockPhotoRepository() : new SupabasePhotoRepository(),
    );
    await Promise.all([
      useBlocksStore().setRepository(blockRepo, mapId),
      useTransitionsStore().setRepository(transitionRepo, mapId),
      useCommentsStore().setRepository(commentRepo, mapId),
      useShopItemsStore().setRepository(shopItemsRepo),
    ]);

    this.currentType = type;
    this.currentMapId = mapId;
    console.log(`Репозитории переключены на ${type}`);
  }

  /**
   * Переключает карту (мир): перезагружает блоки, переходы и комментарии карты.
   * Справочник предметов магазинов общий для всех карт и не перезагружается.
   * Несохранённые правки текущей карты перед переключением отправляются на сервер.
   */
  async changeMap(mapId: MapId) {
    const mapStore = useMapStore();
    if (this.currentMapId === mapId || mapStore.switching) return;
    if (!this.currentType) {
      // Репозитории ещё не инициализированы — карта применится при инициализации
      mapStore.mapId = mapId;
      setMapIdToUrl(mapId);
      return;
    }

    const blocksStore = useBlocksStore();
    const transitionsStore = useTransitionsStore();
    const commentsStore = useCommentsStore();

    mapStore.switching = true;
    try {
      // Отправляем правки текущей карты, иначе они потеряются при перезагрузке сторов
      if (blocksStore.selectedBlockId !== undefined) {
        await blocksStore.flushBlock(blocksStore.selectedBlockId);
      }
      if (blocksStore.isEditing) {
        await blocksStore.endEditing();
        await transitionsStore.flushPending();
        await useShopItemsStore().flushItems();
      }

      const { blockRepo, transitionRepo, commentRepo } = this.getRepositories(this.currentType);
      mapStore.mapId = mapId;
      setMapIdToUrl(mapId);
      await Promise.all([
        blocksStore.setRepository(blockRepo, mapId),
        transitionsStore.setRepository(transitionRepo, mapId),
        commentsStore.setRepository(commentRepo, mapId),
      ]);
      this.currentMapId = mapId;

      // Результаты поиска ссылаются на блоки прежней карты — перезапускаем поиск
      const searchStore = useSearchStore();
      if (searchStore.hasSearched) searchStore.run(blocksStore.blocks, blocksStore.layer);
      console.log(`Карта переключена на ${mapId}`);
    } finally {
      mapStore.switching = false;
    }
  }
}
