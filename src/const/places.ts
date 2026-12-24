import type { BlockType, SearchPlaceType } from "@/types/block";

/** Подписи мест и особенностей блока. */
export const PlaceNames: Record<SearchPlaceType, string> = {
  generator: "Генератор",
  board: "Доска объявлений",
  mail: "Почта",
  postal: "Пневмопочта",
  liquidator: "Ликвидаторы",
  repairman: "Ремонтники",
  cleaner: "Уборщики",
  plumber: "Завод",
  hospital: "Больница",
  party: "Партийка",
  laundry: "Прачечная",
  shower: "Душ",
  toilet: "Туалет",
  warehouse: "Склад",
  theatre: "Театр",
  gym: "Спортзал",
  pool: "Бассейн",
  gallery: "Галерея",
  overview: "Смотровая",
  racing: "Гонки",
  hockey: "Хоккей",
  spleef: "Сплиф",
  flood: "Затопление",
  roof: "Крыша",
  balcony: "Есть балконы",
};

export const BlockTypeNames: Record<BlockType, string> = {
  residential: "Жилой",
  destroyed: "Разрушенный",
  infected: "Мясной",
  frozen: "Ледяной",
  mushroom: "Грибной",
};
