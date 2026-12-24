import type { BlockUid } from "@/types/block";
import type { MapId } from "@/types/map";
import type {
  MutedUser,
  MuteDays,
  MyPhotoStatus,
  PhotoData,
  PhotoId,
  PreparedPhoto,
  QueuedPhoto,
} from "@/types/photo";

/** Скрины блоков и модерация. Роли, муты и лимиты проверяет база. */
export interface PhotoRepository {
  getUrl(photo: PhotoData, size: "full" | "thumb"): string;

  getBlockPhotos(blockId: BlockUid): Promise<PhotoData[]>;
  /** Порция общей ленты; before — `published_at` последнего показанного скрина. */
  getFeed(mapId: MapId, before?: string): Promise<PhotoData[]>;
  getMyStatus(): Promise<MyPhotoStatus>;

  upload(blockId: BlockUid, photo: PreparedPhoto): Promise<PhotoData>;
  /** Свой скрин удаляется без причины, чужой — модератором и с причиной. */
  remove(id: PhotoId, reason?: string): Promise<void>;
  report(id: PhotoId, reason: string): Promise<void>;

  getQueue(): Promise<QueuedPhoto[]>;
  /** Одобрить (без причины) или отклонить. */
  review(id: PhotoId, rejectReason?: string): Promise<void>;
  dismissReports(id: PhotoId): Promise<void>;
  getMutedUsers(): Promise<MutedUser[]>;
  mute(userId: string, days: MuteDays, reason: string): Promise<void>;
  unmute(userId: string): Promise<void>;
}

/** Сколько скринов ленты приходит за раз. */
export const FEED_PAGE = 30;
