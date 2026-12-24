import type { BlockUid } from "@/types/block";
import type { MapId } from "@/types/map";

export type PhotoId = number;

/** pending — ждёт проверки, rejected — отклонён; оба видит только автор (и модератор в очереди). */
export type PhotoStatus = "uploading" | "pending" | "approved" | "rejected";

/** Скрин блока в том виде, в каком его отдают RPC (`photo_card` в миграции add_block_photos.sql). */
export interface PhotoData {
  id: PhotoId;
  block_id: BlockUid;
  block_name: string;
  map_id: MapId;
  /** Путь в хранилище; миниатюра лежит рядом, см. `PhotoRepository.getUrl`. */
  path: string;
  width: number;
  height: number;
  status: PhotoStatus;
  created_at: string;
  published_at: string | null;
  reject_reason: string | null;
  author_id: string;
  author_name: string;
  author_avatar_url: string | null;
}

/** Скрин в очереди модератора: непроверенный или с жалобами. */
export interface QueuedPhoto extends PhotoData {
  reports: string[];
}

/** Срок мута в днях; null — навсегда. Список продублирован в `mute_user`. */
export const MuteDays = [1, 7, 30, null] as const;
export type MuteDays = (typeof MuteDays)[number];

export interface MyPhotoStatus {
  /** ISO-дата или `infinity`. */
  muted_until: string | null;
  mute_reason: string | null;
  /** Скрины публикуются сразу, без проверки. */
  trusted: boolean;
}

export interface MutedUser {
  author_id: string;
  author_name: string;
  author_avatar_url: string | null;
  muted_until: string;
  mute_reason: string | null;
}

/** Картинка, подготовленная к загрузке: сжатая и с миниатюрой. */
export interface PreparedPhoto {
  image: Blob;
  thumb: Blob;
  width: number;
  height: number;
}
