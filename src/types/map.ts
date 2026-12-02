/**
 * Карты (миры) сервера. У каждой карты свои блоки, переходы и комментарии к точкам карты;
 * справочник предметов магазинов общий.
 * Список продублирован в check-констрейнтах БД (миграция add_maps.sql) —
 * при добавлении карты нужно обновить оба места.
 */
export const MapIds = ["main", "pve"] as const;
export type MapId = (typeof MapIds)[number];

export const DEFAULT_MAP_ID: MapId = "main";

export const MapNames: Record<MapId, string> = {
  main: "Основная",
  pve: "PvE",
};

export const isMapId = (value: unknown): value is MapId =>
  typeof value === "string" && (MapIds as readonly string[]).includes(value);

/** Query-параметр ссылки, в котором хранится выбранная карта (`?map=pve`). */
export const MAP_QUERY_PARAM = "map";

/** Карта из адресной строки (или карта по умолчанию). */
export const getMapIdFromUrl = (): MapId => {
  const value = new URLSearchParams(window.location.search).get(MAP_QUERY_PARAM);
  return isMapId(value) ? value : DEFAULT_MAP_ID;
};

/** Записать карту в адресную строку без перезагрузки (основная карта — без параметра). */
export const setMapIdToUrl = (mapId: MapId): void => {
  const url = new URL(window.location.href);
  if (mapId === DEFAULT_MAP_ID) {
    url.searchParams.delete(MAP_QUERY_PARAM);
  } else {
    url.searchParams.set(MAP_QUERY_PARAM, mapId);
  }
  window.history.replaceState(window.history.state, "", url);
};
