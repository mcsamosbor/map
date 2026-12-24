import { shallowRef } from "vue";
import type { MuteDays } from "@/types/photo";

export type ReasonRequest = {
  title: string;
  /** Надпись на кнопке подтверждения. */
  confirm: string;
  /** Частые причины: подставляются нажатием. */
  presets: readonly string[];
  /** Спросить срок мута. */
  withDuration?: boolean;
};
export type ReasonAnswer = { reason: string; days: MuteDays };

type OpenRequest = ReasonRequest & { resolve: (answer: ReasonAnswer | undefined) => void };

const current = shallowRef<OpenRequest>();

const close = (answer?: ReasonAnswer) => {
  current.value?.resolve(answer);
  current.value = undefined;
};

/** Окно с причиной (`ReasonDialog.vue`, одно на сайт). Отмена — undefined. */
export const useReasonDialog = () => ({
  current,
  close,
  ask: (request: ReasonRequest): Promise<ReasonAnswer | undefined> => {
    close();
    return new Promise((resolve) => {
      current.value = { ...request, resolve };
    });
  },
});
