import type { TransitionData, TransitionId } from "@/types/transition";
import type { TransitionsStore } from "@/stores/transitions";
import type { MapId } from "@/types/map";

export interface TransitionRepository {
  /**
   * Инициализация: загружает переходы карты mapId и (опционально) подписывается на обновления.
   * Входной параметр store используется для прямой записи в store.transitions.
   */
  init(store: TransitionsStore, mapId: MapId): Promise<void>;

  /** Отписка от realtime-канала (если используется) */
  destroy(): void;

  /**
   * Добавить новый переход.
   * Возвращает созданный переход (с реальным id из БД/хранилища).
   */
  addTransition(data: Omit<TransitionData, "id">): Promise<TransitionData>;

  /** Сохранить этажи перехода (остальные поля существующего перехода не меняются) */
  updateTransitionFloors(transition: TransitionData): Promise<void>;

  /** Удалить переход по id */
  removeTransition(transitionId: TransitionId): Promise<void>;
}
