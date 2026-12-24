/**
 * Что это за предмет, если игра скрыла название от игрока без нужного разряда.
 * Ключ — модель предмета. Список совпадает с `models` в `shop_words.json` мода Samosbor Nav.
 */
export const HiddenGoodNames: Readonly<Record<string, string>> = {
  ak74: "АК-74",
  mosin: "Винтовка Мосина",
  pistol: "Пистолет",
  ak_clip: "Магазин для АК",
  pistol_clip: "Магазин для пистолета",
  blood_checker: "Прибор для проверки крови",
  liquidator_uniform: "Форма ликвидатора",
};
