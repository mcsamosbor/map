import { GraphicsContext } from "pixi.js";
import type { ColorSource } from "pixi.js";

/**
 * Кеш GraphicsContext'ов.
 *
 * Главная цель: при смене слоя или при перестроении сцены не пересоздавать
 * геометрию заново, а переиспользовать готовые контексты. Graphics с одинаковым
 * контекстом шарят одну геометрию в GPU — различаются только трансформации.
 */

const roundRectFillContexts = new Map<string, GraphicsContext>();
const roundRectStrokeContexts = new Map<string, GraphicsContext>();
const floorStaticContexts = new Map<string, GraphicsContext>();

const editZoneContexts = new Map<string, GraphicsContext>();

const colorToKey = (color: ColorSource) => {
  if (typeof color === "number") return color.toString(16);
  return String(color);
};

/** Скруглённый прямоугольник (0,0,w,h) с радиусом, залитый цветом. */
export const getRoundRectFillContext = (
  width: number,
  height: number,
  radius: number,
  color: ColorSource,
): GraphicsContext => {
  const key = `${width}x${height}:${radius}:${colorToKey(color)}`;
  let context = roundRectFillContexts.get(key);
  if (!context) {
    context = new GraphicsContext().roundRect(0, 0, width, height, radius).fill(color);
    roundRectFillContexts.set(key, context);
  }
  return context;
};

/** Скруглённый прямоугольник (0,0,w,h) с радиусом, только обводка. */
export const getRoundRectStrokeContext = (
  width: number,
  height: number,
  radius: number,
  strokeWidth: number,
  color: ColorSource,
): GraphicsContext => {
  const key = `${width}x${height}:${radius}:${strokeWidth}:${colorToKey(color)}`;
  let context = roundRectStrokeContexts.get(key);
  if (!context) {
    context = new GraphicsContext().roundRect(0, 0, width, height, radius).stroke({
      width: strokeWidth,
      color,
    });
    roundRectStrokeContexts.set(key, context);
  }
  return context;
};

/**
 * Получить (или собрать и закешировать) статичный «облик» этажа блока:
 * фон коридора, части, проходы, забор. Ключ описывает всё, от чего зависит
 * облик — направление, цвета, типы проходов, тип забора.
 */
export const getFloorStaticContext = (
  key: string,
  build: (context: GraphicsContext) => void,
): GraphicsContext => {
  let context = floorStaticContexts.get(key);
  if (!context) {
    context = new GraphicsContext();
    build(context);
    floorStaticContexts.set(key, context);
  }
  return context;
};

/** Голубой, как всё, что можно менять, в карточке блока. */
const EDIT_ZONE_COLOR = "#60a7d6";
const EDIT_ZONE_CASING = "#121212";
/** Отступ рамки от края зоны, чтобы она не сливалась с белыми стенами. */
const EDIT_ZONE_INSET = 5;
const EDIT_ZONE_DASH = 9;

/** Рамка из штрихов: на каждой стороне они начинаются и кончаются в углах. */
const traceDashedRect = (context: GraphicsContext, x: number, y: number, w: number, h: number) => {
  const side = (length: number, point: (offset: number) => [number, number]) => {
    const count = Math.max(1, Math.round((length / EDIT_ZONE_DASH - 1) / 2));
    const step = length / (count * 2 + 1);
    for (let i = 0; i <= count; i++) {
      context.moveTo(...point(i * 2 * step)).lineTo(...point((i * 2 + 1) * step));
    }
  };
  side(w, (offset) => [x + offset, y]);
  side(w, (offset) => [x + offset, y + h]);
  side(h, (offset) => [x, y + offset]);
  side(h, (offset) => [x + w, y + offset]);
};

/**
 * Подсветка места, которое можно нажать при правке карты.
 * Сплошная рамка — пройти можно, штриховая — закрыто; тёмная обводка видна на блоке любого цвета.
 */
export const getEditZoneContext = (
  width: number,
  height: number,
  open: boolean,
  hovered: boolean,
): GraphicsContext => {
  const key = `${width}x${height}:${open}:${hovered}`;
  let context = editZoneContexts.get(key);
  if (!context) {
    const w = width - EDIT_ZONE_INSET * 2;
    const h = height - EDIT_ZONE_INSET * 2;
    context = new GraphicsContext();
    // Без заливки цвета блока остаются своими; она появляется только под курсором
    if (hovered) {
      context
        .rect(EDIT_ZONE_INSET, EDIT_ZONE_INSET, w, h)
        .fill({ color: EDIT_ZONE_COLOR, alpha: 0.5 });
    }
    for (const [strokeWidth, color] of [
      [7, EDIT_ZONE_CASING],
      [3, EDIT_ZONE_COLOR],
    ] as const) {
      if (open) context.rect(EDIT_ZONE_INSET, EDIT_ZONE_INSET, w, h);
      else traceDashedRect(context, EDIT_ZONE_INSET, EDIT_ZONE_INSET, w, h);
      context.stroke({ width: strokeWidth, color });
    }
    editZoneContexts.set(key, context);
  }
  return context;
};

/** Очистить весь кеш (полезно при уничтожении рендерера). */
export const clearContextCache = () => {
  roundRectFillContexts.clear();
  roundRectStrokeContexts.clear();
  floorStaticContexts.clear();
  editZoneContexts.clear();
};
