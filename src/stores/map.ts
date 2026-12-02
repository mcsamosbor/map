import { defineStore } from "pinia";
import { getMapIdFromUrl, type MapId } from "@/types/map";

/**
 * Текущая карта (мир). Переключение выполняет RepositoryManager.changeMap(),
 * стор только хранит состояние для интерфейса.
 */
export const useMapStore = defineStore("map", {
  state: () => ({
    /** Отображаемая карта; начальное значение берётся из адресной строки (`?map=pve`). */
    mapId: getMapIdFromUrl() as MapId,
    /** Идёт переключение карты (загрузка данных). */
    switching: false,
  }),
});
