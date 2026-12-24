import { HiddenGoodNames } from "@/const/shops";
import type { PlaceType } from "@/types/block";
import type { ShopData, ShopGood } from "@/types/shop";

/**
 * Посты, у которых торгомат стоит всегда. Порядок важен: если на этаже два таких места,
 * товары поста относятся к первому (так же считает мод, `ShopList.POSTS`).
 */
export const ShopPosts = [
  "liquidator",
  "repairman",
  "cleaner",
  "plumber",
  "hospital",
] as const satisfies readonly PlaceType[];
export type ShopPost = (typeof ShopPosts)[number];

/** Уровень, на котором торгомат больше не улучшается. */
export const MAX_SHOP_LEVEL = 5;

/** Столько товаров первой необходимости стоит в начале каждого торгомата. */
const ESSENTIAL_COUNT = 3;
/** С этого товара начинаются игры и лотерея, они есть во всех торгоматах. */
const FIRST_GAME = "Игральная кость";
/** Кнопка меню, а не товар. */
const UPGRADE = "Улучшить автомагазин";
const TALON = "Продовольственный талон";

export type ShopSections = {
  /** Товары первой необходимости — одни во всех торгоматах. */
  essentials: ShopGood[];
  /** Товары блока — одни у всех его торгоматов, их столько, какой уровень. */
  block: ShopGood[];
  /** Товары поста — одни у всех постов этого вида. Пусто, если торгомат стоит не у поста. */
  post: ShopGood[];
  /** Игры и лотерея — одни во всех торгоматах. */
  games: ShopGood[];
};

/** Игра всегда показывает товары в одном порядке, по нему видно, от чего зависит каждый. */
export const splitShopGoods = ({ goods: all, level }: ShopData): ShopSections => {
  const goods = all.filter((good) => good.name !== UPGRADE);
  const firstGame = goods.findIndex((good) => good.name?.startsWith(FIRST_GAME));
  const gamesStart = firstGame === -1 ? goods.length : firstGame;
  const postStart = Math.min(ESSENTIAL_COUNT + level, gamesStart);
  return {
    essentials: goods.slice(0, ESSENTIAL_COUNT),
    block: goods.slice(ESSENTIAL_COUNT, postStart),
    post: goods.slice(postStart, gamesStart),
    games: goods.slice(gamesStart),
  };
};

/** Название товара; если игра его скрыла — по модели, а если и так не понять — undefined. */
export const getGoodName = (good: ShopGood): string | undefined =>
  good.name ?? HiddenGoodNames[good.key.match(/@([^#]+)/)?.[1] ?? ""];

const formatPart = (price: number, currency = TALON): string =>
  currency.startsWith(TALON) ? `${price} тал.` : `${price} × ${currency}`;

const formatPrice = ({ price, currency, extra }: ShopGood): string =>
  formatPart(price, currency) + (extra ? ` + ${formatPart(extra.count, extra.name)}` : "");

export type GoodRow = {
  id: string;
  name: string;
  count: number;
  /** Один товар можно купить за разное: каждая цена — отдельный способ. */
  prices: string[];
  /** Нужный разряд профессии. */
  rank?: number;
  /** С какого уровня торгомата продаётся (только у товаров блока). */
  level?: number;
};

/** Строки списка: один и тот же товар с разными ценами — одна строка. */
export const toGoodRows = (goods: readonly ShopGood[]): GoodRow[] => {
  const rows = new Map<string, GoodRow>();
  for (const good of goods) {
    const name = getGoodName(good);
    if (name === undefined) continue;
    const id = `${name}|${good.count}`;
    const price = formatPrice(good);
    const row = rows.get(id);
    if (!row) rows.set(id, { id, name, count: good.count, prices: [price], rank: good.rank });
    else if (!row.prices.includes(price)) row.prices.push(price);
  }
  return [...rows.values()];
};

/** Товары, о которых известен только нужный разряд: сколько их и какие разряды. */
export const getHiddenGoods = (
  goods: readonly ShopGood[],
): { count: number; ranks: number[] } | undefined => {
  const hidden = goods.filter((good) => getGoodName(good) === undefined);
  if (hidden.length === 0) return undefined;
  const ranks = new Set(hidden.map((good) => good.rank).filter((rank) => rank !== undefined));
  return {
    count: new Set(hidden.map((good) => good.key)).size,
    ranks: [...ranks].sort((a, b) => a - b),
  };
};

/**
 * Товары поста по записям таких же постов: берётся самая свежая, а названия, скрытые в ней игрой,
 * дополняются из остальных.
 */
export const getPostGoods = (shops: readonly ShopData[], post: ShopPost): ShopGood[] => {
  const lists = shops
    .filter((shop) => shop.post === post)
    .sort((a, b) => Date.parse(b.seenAt) - Date.parse(a.seenAt))
    .map((shop) => splitShopGoods(shop).post)
    .filter((goods) => goods.length > 0);
  const [newest = [], ...older] = lists;
  return newest.map((good) => {
    if (good.name) return good;
    const known = older.flat().find((g) => g.name && g.key === good.key && g.price === good.price);
    return known ? { ...good, name: known.name } : good;
  });
};
