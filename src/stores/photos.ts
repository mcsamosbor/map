import { defineStore } from "pinia";
import { useReasonDialog } from "@/composables/useReasonDialog";
import { FEED_PAGE, type PhotoRepository } from "@/repository/photo/repo";
import { useAuthorization } from "@/stores/authorization";
import type { BlockUid } from "@/types/block";
import type { MapId } from "@/types/map";
import type { MutedUser, MyPhotoStatus, PhotoData, PhotoId, QueuedPhoto } from "@/types/photo";
import { preparePhoto } from "@/utils/photos";

const PHOTO_REASONS = ["Не из игры", "Оскорбления", "Реклама", "Ничего не видно"] as const;
const MUTE_REASONS = ["Спам", "Оскорбления", "Реклама"] as const;

export type GalleryTab = "feed" | "queue" | "muted";

export const getErrorText = (error: unknown): string => {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : "Что-то пошло не так";
};

export const usePhotosStore = defineStore("photos", {
  state: () => ({
    repository: null as PhotoRepository | null,
    byBlock: {} as Record<BlockUid, PhotoData[]>,
    myStatus: null as MyPhotoStatus | null,

    galleryTab: undefined as GalleryTab | undefined,
    feed: [] as PhotoData[],
    feedMapId: undefined as MapId | undefined,
    feedEnded: false,
    feedLoading: false,

    queue: [] as QueuedPhoto[],
    mutedUsers: [] as MutedUser[],

    /** Скрин на весь экран и соседние, между которыми можно листать. */
    viewer: undefined as { photos: PhotoData[]; index: number } | undefined,
    /** Последняя ошибка, её показывают открытые окна. */
    error: null as string | null,
  }),
  getters: {
    getPhotos:
      (state) =>
      (blockId: BlockUid): PhotoData[] =>
        state.byBlock[blockId] ?? [],
    getUrl:
      (state) =>
      (photo: PhotoData, size: "full" | "thumb"): string =>
        state.repository?.getUrl(photo, size) ?? "",
    isMuted: (state): boolean => {
      const until = state.myStatus?.muted_until;
      return !!until && (until === "infinity" || Date.parse(until) > Date.now());
    },
  },
  actions: {
    setRepository(repository: PhotoRepository) {
      this.repository = repository;
      this.byBlock = {};
      this.feed = [];
      this.feedMapId = undefined;
      this.queue = [];
      this.mutedUsers = [];
      this.viewer = undefined;
      this.galleryTab = undefined;
      void this.loadMine();
    },
    /** Перечитать то, что зависит от вошедшего игрока. Вызывать и при входе или выходе. */
    async loadMine() {
      const authorization = useAuthorization();
      this.myStatus = null;
      this.queue = [];
      const repository = this.repository;
      if (!repository || !authorization.logged) return;
      try {
        const status = await repository.getMyStatus();
        if (this.repository === repository) this.myStatus = status;
        if (authorization.isModerator) await this.loadQueue();
      } catch {
        // Без статуса сайт просто не покажет мут заранее: запрет всё равно проверит база
      }
    },
    async loadBlock(blockId: BlockUid) {
      const repository = this.repository;
      if (!repository) return;
      try {
        const photos = await repository.getBlockPhotos(blockId);
        if (this.repository === repository) this.byBlock[blockId] = photos;
      } catch {
        // Карточка полезна и без скринов
      }
    },
    /** Начать ленту заново или, если карта та же, догрузить следующую порцию. */
    async loadFeed(mapId: MapId, restart = false) {
      const repository = this.repository;
      if (!repository || this.feedLoading) return;
      if (restart || this.feedMapId !== mapId) {
        this.feed = [];
        this.feedMapId = mapId;
        this.feedEnded = false;
      }
      if (this.feedEnded) return;
      this.feedLoading = true;
      this.error = null;
      try {
        const page = await repository.getFeed(mapId, this.feed.at(-1)?.published_at ?? undefined);
        if (this.repository !== repository || this.feedMapId !== mapId) return;
        this.feed.push(...page);
        this.feedEnded = page.length < FEED_PAGE;
      } catch (error) {
        this.error = getErrorText(error);
      } finally {
        this.feedLoading = false;
      }
    },
    async loadQueue() {
      if (this.repository) this.queue = await this.repository.getQueue();
    },
    async loadMutedUsers() {
      if (this.repository) this.mutedUsers = await this.repository.getMutedUsers();
    },

    async upload(blockId: BlockUid, file: File): Promise<PhotoData> {
      if (!this.repository) throw new Error("Сайт ещё загружается");
      const photo = await this.repository.upload(blockId, await preparePhoto(file));
      this.byBlock[blockId] = [photo, ...this.getPhotos(blockId)];
      if (photo.status === "approved" && this.feedMapId === photo.map_id) this.feed.unshift(photo);
      return photo;
    },

    /** Убрать скрин из всех открытых списков. */
    forget(id: PhotoId) {
      const keep = (photo: PhotoData) => photo.id !== id;
      for (const key of Object.keys(this.byBlock)) {
        const blockId = Number(key);
        this.byBlock[blockId] = this.getPhotos(blockId).filter(keep);
      }
      this.feed = this.feed.filter(keep);
      this.queue = this.queue.filter(keep);
      if (this.viewer) {
        const photos = this.viewer.photos.filter(keep);
        const index = Math.min(this.viewer.index, photos.length - 1);
        this.viewer = photos.length > 0 ? { photos, index } : undefined;
      }
    },
    /** Выполнить действие и показать ошибку, если база его отклонила. */
    async attempt(action: (repository: PhotoRepository) => Promise<void>): Promise<boolean> {
      if (!this.repository) return false;
      this.error = null;
      try {
        await action(this.repository);
        return true;
      } catch (error) {
        this.error = getErrorText(error);
        return false;
      }
    },

    async remove(photo: PhotoData) {
      const isOwn = photo.author_id === useAuthorization().user?.id;
      let reason: string | undefined;
      if (isOwn) {
        if (!window.confirm("Удалить скрин?")) return;
      } else {
        const answer = await useReasonDialog().ask({
          title: `Удалить скрин игрока ${photo.author_name}`,
          confirm: "Удалить",
          presets: PHOTO_REASONS,
        });
        if (!answer) return;
        reason = answer.reason;
      }
      if (await this.attempt((repository) => repository.remove(photo.id, reason))) {
        this.forget(photo.id);
      }
    },
    /** Возвращает true, если жалоба отправлена. */
    async report(photo: PhotoData): Promise<boolean> {
      const answer = await useReasonDialog().ask({
        title: "Что не так со скрином?",
        confirm: "Пожаловаться",
        presets: PHOTO_REASONS,
      });
      return !!answer && this.attempt((repository) => repository.report(photo.id, answer.reason));
    },
    async approve(photo: PhotoData) {
      if (await this.attempt((repository) => repository.review(photo.id))) {
        this.forget(photo.id);
        void this.loadBlock(photo.block_id);
        this.feedMapId = undefined;
      }
    },
    async reject(photo: PhotoData) {
      const answer = await useReasonDialog().ask({
        title: "Почему скрин не подходит? Автор увидит причину",
        confirm: "Отклонить",
        presets: PHOTO_REASONS,
      });
      if (!answer) return;
      if (await this.attempt((repository) => repository.review(photo.id, answer.reason))) {
        this.forget(photo.id);
        void this.loadBlock(photo.block_id);
      }
    },
    async dismissReports(photo: PhotoData) {
      if (await this.attempt((repository) => repository.dismissReports(photo.id))) {
        this.queue = this.queue.filter(({ id }) => id !== photo.id);
      }
    },
    async mute(userId: string, name: string) {
      const answer = await useReasonDialog().ask({
        title: `Запретить игроку ${name} скрины и комментарии`,
        confirm: "Замутить",
        presets: MUTE_REASONS,
        withDuration: true,
      });
      if (!answer) return;
      const { days, reason } = answer;
      if (await this.attempt((repository) => repository.mute(userId, days, reason))) {
        await this.loadMutedUsers();
      } else {
        window.alert(this.error);
      }
    },
    async unmute(userId: string) {
      if (await this.attempt((repository) => repository.unmute(userId))) {
        this.mutedUsers = this.mutedUsers.filter((user) => user.author_id !== userId);
      }
    },
  },
});
