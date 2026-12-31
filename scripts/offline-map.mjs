// @ts-check
/**
 * Карта для игроков, у которых не открывается база: архив с файлами, которые мод Samosbor Nav
 * и так хранит у себя в `config`. При запуске мод сначала читает их, а сеть пробует потом.
 *
 * Имена файлов и поля должны совпадать с модом (`MapData.saveCache`, `ShopBook.cache`).
 *
 * Запуск: npm run map:offline. На GitHub это раз в день делает `.github/workflows/offline-map.yml`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadEnv, ROOT_DIR } from "./backup-lib.mjs";

const OUT_DIR = path.join(ROOT_DIR, "offline-map");
const MAP_IDS = ["main", "pve"];
const PAGE = 500;
/** Постоянная ссылка на свежий архив, её выкладывает `.github/workflows/offline-map.yml`. */
const DOWNLOAD_URL =
  "https://github.com/mcsamosbor/map/releases/download/offline-map/samosbor-map.zip";

const BLOCK_COLUMNS = "id,data,position_x,position_y,layer";
const TRANSITION_COLUMNS =
  "id,from_block_id,to_block_id,from_floor,from_position,to_floor,to_position";
const SHOP_COLUMNS = "map_id,x,y,z,layer,level,goods,block_id,post,seen_at";

/**
 * Все строки таблицы. Недокачанную таблицу считает ошибкой: неполная карта хуже старой.
 * @param {string} query  Таблица с параметрами запроса.
 * @returns {Promise<unknown[]>}
 */
async function readAll(query) {
  const key = process.env.VITE_SUPABASE_ANON_KEY ?? "";
  /** @type {unknown[]} */
  const rows = [];
  for (;;) {
    const response = await fetch(`${process.env.VITE_SUPABASE_URL}/rest/v1/${query}&order=id.asc`, {
      headers: {
        apikey: key,
        Range: `${rows.length}-${rows.length + PAGE - 1}`,
        Prefer: "count=exact",
      },
    });
    if (!response.ok) throw new Error(`${query}: HTTP ${response.status} ${await response.text()}`);
    /** @type {unknown[]} */
    const page = await response.json();
    rows.push(...page);
    const total = Number(response.headers.get("content-range")?.split("/")[1]);
    if (rows.length === total) return rows;
    if (!page.length) throw new Error(`${query}: получено ${rows.length} строк из ${total}`);
  }
}

loadEnv();
if (!process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_ANON_KEY) {
  throw new Error("В .env нужны VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY");
}

/** @type {Record<string, unknown>} */
const files = {};
for (const id of MAP_IDS) {
  const blocks = await readAll(`blocks?select=${BLOCK_COLUMNS}&map_id=eq.${id}`);
  const transitions = await readAll(`transitions?select=${TRANSITION_COLUMNS}&map_id=eq.${id}`);
  if (!blocks.length) throw new Error(`На карте ${id} нет ни одного блока`);
  files[`samosbor-nav-map-${id}.json`] = { blocks, transitions };
  console.log(`${id}: блоков ${blocks.length}, переходов ${transitions.length}`);
}
const shops = await readAll(`shops?select=${SHOP_COLUMNS}`);
files["samosbor-nav-shops.json"] = shops;
console.log(`торгоматов: ${shops.length}`);

const day = new Date().toLocaleDateString("sv-SE");
const work = path.join(OUT_DIR, "tmp");
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(path.join(work, "config"), { recursive: true });
for (const [name, content] of Object.entries(files)) {
  fs.writeFileSync(path.join(work, "config", name), JSON.stringify(content));
}
fs.writeFileSync(
  path.join(work, "README.txt"),
  "\uFEFF" +
    [
      `Карта для мода Samosbor Nav от ${day}. Работает без доступа к базе карты.`,
      "",
      "1. Закройте Minecraft.",
      "2. Откройте папку игры, в которой лежит папка mods.",
      "3. Распакуйте туда архив и согласитесь заменить файлы:",
      "   файлы samosbor-nav-*.json должны оказаться в папке config.",
      "4. Запустите игру, зайдите на сервер и нажмите K.",
      "",
      "Нужен мод версии 1.5.1. Чтобы обновить карту, повторите то же с новым архивом:",
      DOWNLOAD_URL,
      "",
    ].join("\r\n"),
);

const zip = path.join(OUT_DIR, "samosbor-map.zip");
fs.rmSync(zip, { force: true });
if (process.platform === "win32") {
  // Не просто "tar": в Git Bash это GNU tar, он не умеет zip
  const tar = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
  execFileSync(tar, ["-a", "-cf", zip, "-C", work, "README.txt", "config"]);
} else {
  execFileSync("zip", ["-qr", zip, "README.txt", "config"], { cwd: work });
}
fs.rmSync(work, { recursive: true, force: true });
console.log(`Готово: ${path.relative(ROOT_DIR, zip)}`);
