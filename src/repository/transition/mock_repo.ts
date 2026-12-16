import type { TransitionRepository } from "@/repository/transition/repo";
import type { TransitionData, TransitionId } from "@/types/transition";
import type { TransitionsStore } from "@/stores/transitions";
import type { MapId } from "@/types/map";

export class MockTransitionRepository implements TransitionRepository {
  private store!: TransitionsStore;
  private nextId = 1;
  /** Переходы каждой карты сохраняются между переключениями карт. */
  private readonly transitionsByMap = new Map<MapId, TransitionData[]>();
  private mapId!: MapId;

  async init(store: TransitionsStore, mapId: MapId): Promise<void> {
    this.store = store;
    this.mapId = mapId;
    // Стартуем с пустым списком (или с сохранённым при прошлом посещении карты)
    store.transitions = [...(this.transitionsByMap.get(mapId) ?? [])];
  }

  destroy(): void {
    // Запоминаем переходы карты перед переключением на другую карту/репозиторий
    if (this.store) this.transitionsByMap.set(this.mapId, [...this.store.transitions]);
  }

  async addTransition(data: Omit<TransitionData, "id">): Promise<TransitionData> {
    const newTransition: TransitionData = {
      ...data,
      id: this.nextId++,
    };
    this.store.transitions.push(newTransition);
    return newTransition;
  }

  async updateTransitionFloors(): Promise<void> {
    // Сохранять нечего: этажи уже изменены в самом сторе
  }

  async removeTransition(transitionId: TransitionId): Promise<void> {
    this.store.transitions = this.store.transitions.filter((t) => t.id !== transitionId);
  }
}
