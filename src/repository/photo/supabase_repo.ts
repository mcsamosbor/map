import { FEED_PAGE, type PhotoRepository } from "@/repository/photo/repo";
import { supabase } from "@/supabase";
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

const BUCKET = "block-photos";
/** Файлы не меняются: у каждого скрина свой путь. */
const CACHE_SECONDS = "31536000";

const thumbPath = (path: string): string => `${path}_thumb`;

const call = async <T>(name: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
};

export class SupabasePhotoRepository implements PhotoRepository {
  getUrl({ path }: PhotoData, size: "full" | "thumb"): string {
    const name = size === "thumb" ? thumbPath(path) : path;
    return supabase.storage.from(BUCKET).getPublicUrl(name).data.publicUrl;
  }

  async getBlockPhotos(blockId: BlockUid): Promise<PhotoData[]> {
    return (await call<PhotoData[] | null>("get_block_photos", { p_block_id: blockId })) ?? [];
  }

  async getFeed(mapId: MapId, before?: string): Promise<PhotoData[]> {
    const args = { p_map_id: mapId, p_before: before ?? null, p_limit: FEED_PAGE };
    return (await call<PhotoData[] | null>("get_photo_feed", args)) ?? [];
  }

  getMyStatus(): Promise<MyPhotoStatus> {
    return call<MyPhotoStatus>("get_my_photo_status");
  }

  async upload(blockId: BlockUid, photo: PreparedPhoto): Promise<PhotoData> {
    // База сначала выдаёт путь: в хранилище можно положить только файлы по нему
    const created = await call<PhotoData>("create_block_photo", {
      p_block_id: blockId,
      p_width: photo.width,
      p_height: photo.height,
    });
    const put = async (name: string, blob: Blob) => {
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(name, blob, { contentType: blob.type, cacheControl: CACHE_SECONDS });
      if (error) throw error;
    };
    try {
      await Promise.all([
        put(created.path, photo.image),
        put(thumbPath(created.path), photo.thumb),
      ]);
      return await call<PhotoData>("finish_block_photo", { p_id: created.id });
    } catch (error) {
      // Недогруженный скрин занимал бы место в лимите игрока
      await this.remove(created.id).catch(() => undefined);
      throw error;
    }
  }

  async remove(id: PhotoId, reason?: string): Promise<void> {
    await call("remove_block_photo", { p_id: id, p_reason: reason ?? null });
    this.sweep();
  }

  async report(id: PhotoId, reason: string): Promise<void> {
    await call("report_block_photo", { p_id: id, p_reason: reason });
  }

  async getQueue(): Promise<QueuedPhoto[]> {
    // Заодно стираем файлы скринов, которые исчезли вместе с удалённым блоком
    this.sweep();
    return (await call<QueuedPhoto[] | null>("get_photo_queue")) ?? [];
  }

  async review(id: PhotoId, rejectReason?: string): Promise<void> {
    await call("review_block_photo", {
      p_id: id,
      p_approve: rejectReason === undefined,
      p_reason: rejectReason ?? null,
    });
    if (rejectReason !== undefined) this.sweep();
  }

  async dismissReports(id: PhotoId): Promise<void> {
    await call("dismiss_photo_reports", { p_id: id });
  }

  async getMutedUsers(): Promise<MutedUser[]> {
    return (await call<MutedUser[] | null>("get_muted_users")) ?? [];
  }

  async mute(userId: string, days: MuteDays, reason: string): Promise<void> {
    await call("mute_user", { p_user_id: userId, p_days: days, p_reason: reason });
  }

  async unmute(userId: string): Promise<void> {
    await call("unmute_user", { p_user_id: userId });
  }

  /** Стереть файлы удалённых скринов: из SQL это сделать нельзя. Не вышло — заберёт следующий вызов. */
  private sweep(): void {
    void (async () => {
      const names = await call<string[] | null>("sweep_photo_trash");
      if (names?.length) await supabase.storage.from(BUCKET).remove(names);
    })().catch(() => undefined);
  }
}
