import { FEED_PAGE, type PhotoRepository } from "@/repository/photo/repo";
import { useAuthorization } from "@/stores/authorization";
import { useBlocksStore } from "@/stores/blocks";
import { useMapStore } from "@/stores/map";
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

type MockPhoto = { data: PhotoData; full: string; thumb: string; reports: string[] };

/** Тестовые скрины живут до перезагрузки страницы. Правила те же, что в базе, но без лимитов. */
export class MockPhotoRepository implements PhotoRepository {
  private photos: MockPhoto[] = [];
  private readonly trusted = new Set<string>();
  private readonly muted = new Map<string, MutedUser>();
  private nextId = 1;

  private get userId(): string {
    return useAuthorization().user?.id ?? "me";
  }

  private find(id: PhotoId): MockPhoto {
    const photo = this.photos.find(({ data }) => data.id === id);
    if (!photo) throw new Error("Скрин не найден");
    return photo;
  }

  getUrl({ id }: PhotoData, size: "full" | "thumb"): string {
    return this.photos.find(({ data }) => data.id === id)?.[size] ?? "";
  }

  async getBlockPhotos(blockId: BlockUid): Promise<PhotoData[]> {
    return this.photos
      .map(({ data }) => data)
      .filter((p) => p.block_id === blockId)
      .filter((p) => p.status === "approved" || p.author_id === this.userId)
      .map((p) => ({ ...p }))
      .reverse();
  }

  async getFeed(mapId: MapId, before?: string): Promise<PhotoData[]> {
    return this.photos
      .map(({ data }) => data)
      .filter((p) => p.map_id === mapId && p.published_at !== null)
      .filter((p) => before === undefined || p.published_at! < before)
      .sort((a, b) => b.published_at!.localeCompare(a.published_at!))
      .slice(0, FEED_PAGE)
      .map((p) => ({ ...p }));
  }

  async getMyStatus(): Promise<MyPhotoStatus> {
    const mute = this.muted.get(this.userId);
    return {
      muted_until: mute?.muted_until ?? null,
      mute_reason: mute?.mute_reason ?? null,
      trusted: this.isTrusted(),
    };
  }

  private isTrusted(): boolean {
    return (
      useAuthorization().hasAnyRole(["editor", "moderator", "admin"]) ||
      this.trusted.has(this.userId)
    );
  }

  async upload(blockId: BlockUid, photo: PreparedPhoto): Promise<PhotoData> {
    if (this.muted.has(this.userId)) throw new Error("Вам временно нельзя загружать скрины");
    const authorization = useAuthorization();
    const now = new Date().toISOString();
    const approved = this.isTrusted();
    const id = this.nextId++;
    const data: PhotoData = {
      id,
      block_id: blockId,
      block_name: useBlocksStore().getBlock(blockId)?.name ?? "",
      map_id: useMapStore().mapId,
      path: `${blockId}/${id}`,
      width: photo.width,
      height: photo.height,
      status: approved ? "approved" : "pending",
      created_at: now,
      published_at: approved ? now : null,
      reject_reason: null,
      author_id: this.userId,
      author_name: authorization.user ? authorization.username : "Игрок",
      author_avatar_url: authorization.userAvatarUrl ?? null,
    };
    this.photos.push({
      data,
      full: URL.createObjectURL(photo.image),
      thumb: URL.createObjectURL(photo.thumb),
      reports: [],
    });
    return { ...data };
  }

  async remove(id: PhotoId): Promise<void> {
    const { full, thumb } = this.find(id);
    URL.revokeObjectURL(full);
    URL.revokeObjectURL(thumb);
    this.photos = this.photos.filter(({ data }) => data.id !== id);
  }

  async report(id: PhotoId, reason: string): Promise<void> {
    this.find(id).reports.push(reason);
  }

  async getQueue(): Promise<QueuedPhoto[]> {
    return this.photos
      .filter(({ data, reports }) => data.status === "pending" || reports.length > 0)
      .map(({ data, reports }) => ({ ...data, reports: [...reports] }))
      .sort((a, b) => Number(b.reports.length > 0) - Number(a.reports.length > 0));
  }

  async review(id: PhotoId, rejectReason?: string): Promise<void> {
    const { data } = this.find(id);
    const approved = rejectReason === undefined;
    data.status = approved ? "approved" : "rejected";
    data.published_at = approved ? new Date().toISOString() : null;
    data.reject_reason = rejectReason ?? null;
    if (approved) this.trusted.add(data.author_id);
    else this.trusted.delete(data.author_id);
  }

  async dismissReports(id: PhotoId): Promise<void> {
    this.find(id).reports = [];
  }

  async getMutedUsers(): Promise<MutedUser[]> {
    return [...this.muted.values()];
  }

  async mute(userId: string, days: MuteDays, reason: string): Promise<void> {
    const author = this.photos.find(({ data }) => data.author_id === userId)?.data;
    this.muted.set(userId, {
      author_id: userId,
      author_name: author?.author_name ?? "Игрок",
      author_avatar_url: author?.author_avatar_url ?? null,
      muted_until:
        days === null ? "infinity" : new Date(Date.now() + days * 86_400_000).toISOString(),
      mute_reason: reason,
    });
  }

  async unmute(userId: string): Promise<void> {
    this.muted.delete(userId);
  }
}
