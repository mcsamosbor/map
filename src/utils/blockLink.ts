import type { BlockData, BlockUid } from "@/types/block";
import { DEFAULT_MAP_ID, MAP_QUERY_PARAM, type MapId } from "@/types/map";

/** Query-параметры ссылки на блок (`?block=101&layer=6`), карта — как обычно в `?map=`. */
const BLOCK_QUERY_PARAM = "block";
const LAYER_QUERY_PARAM = "layer";

export type BlockLink = {
  blockId: BlockUid;
  /** Слой, который был открыт у того, кто поделился ссылкой. */
  layer?: number;
};

const parseInteger = (value: string | null): number | undefined =>
  value !== null && /^-?\d+$/.test(value) ? Number(value) : undefined;

/** Ссылка, по которой карта откроется на этом блоке. */
export const createBlockLink = (block: BlockData, mapId: MapId, layer: number): string => {
  const url = new URL(window.location.pathname, window.location.origin);
  if (mapId !== DEFAULT_MAP_ID) url.searchParams.set(MAP_QUERY_PARAM, mapId);
  url.searchParams.set(BLOCK_QUERY_PARAM, String(block.id));
  url.searchParams.set(LAYER_QUERY_PARAM, String(layer));
  return url.toString();
};

/** Блок из адресной строки, если открыли ссылку на блок. */
export const getBlockLinkFromUrl = (): BlockLink | undefined => {
  const params = new URLSearchParams(window.location.search);
  const blockId = parseInteger(params.get(BLOCK_QUERY_PARAM));
  if (blockId === undefined) return undefined;
  return { blockId, layer: parseInteger(params.get(LAYER_QUERY_PARAM)) };
};

/**
 * Убрать блок из адреса, когда ссылка уже открыта: дальше пользователь ходит по карте сам.
 * Вызывать после старта роутера, иначе он вернёт исходный адрес.
 */
export const clearBlockLinkInUrl = (): void => {
  const url = new URL(window.location.href);
  url.searchParams.delete(BLOCK_QUERY_PARAM);
  url.searchParams.delete(LAYER_QUERY_PARAM);
  window.history.replaceState(window.history.state, "", url);
};
