import { defineStore } from "pinia";
import { isBlockColoring, type BlockColoring } from "@/types/settings";

const BLOCK_COLORING_KEY = "samosbor_map.block_coloring";

// Хранилище браузера бывает запрещено настройками: тогда настройка живёт до закрытия вкладки
const loadBlockColoring = (): BlockColoring => {
  try {
    const saved = localStorage.getItem(BLOCK_COLORING_KEY);
    return isBlockColoring(saved) ? saved : "letter";
  } catch {
    return "letter";
  }
};

/** Личные настройки вида карты. Хранятся в браузере, поэтому работают и без входа. */
export const useSettingsStore = defineStore("settings", {
  state: () => ({
    blockColoring: loadBlockColoring(),
  }),
  actions: {
    setBlockColoring(coloring: BlockColoring) {
      this.blockColoring = coloring;
      try {
        localStorage.setItem(BLOCK_COLORING_KEY, coloring);
      } catch (error) {
        console.warn("Не удалось запомнить раскраску:", error);
      }
    },
  },
});
