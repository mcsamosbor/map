import type { BlockUid } from "@/types/block";

/** Товар торгомата в том виде, в каком его записал мод Samosbor Nav (`shops.goods`). */
export interface ShopGood {
  /** Вид предмета и его модель: `crossbow@ak74`, `paper#144`. */
  key: string;
  /** Нет, если игра скрыла название от игрока без разряда. */
  name?: string;
  count: number;
  price: number;
  currency?: string;
  /** Вторая часть цены. */
  extra?: { name?: string; count: number };
  /** Нужный разряд профессии. */
  rank?: number;
}

/** Торгомат, записанный модом. */
export interface ShopData {
  id: number;
  /** Нет, если блок с тех пор удалили. */
  blockId?: BlockUid;
  /** Слой карты, а не этаж блока. */
  layer: number;
  level: number;
  goods: ShopGood[];
  /** Вид поста рядом (`PlaceType`). */
  post?: string;
  /** Когда торгомат открывали в игре (ISO-дата). */
  seenAt: string;
}
