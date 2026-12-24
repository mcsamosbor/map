/** От чего зависит цвет блока на карте: от первой буквы названия или от типа (`BlockType`). */
export const BlockColorings = ["letter", "type"] as const;
export type BlockColoring = (typeof BlockColorings)[number];

export const isBlockColoring = (value: unknown): value is BlockColoring =>
  BlockColorings.some((coloring) => coloring === value);
