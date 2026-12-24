import type { ShopRepository } from "@/repository/shop/repo";
import { supabase } from "@/supabase";
import type { BlockUid } from "@/types/block";
import type { ShopData, ShopGood } from "@/types/shop";
import { ShopPosts } from "@/utils/shopGoods";

interface DbShopRow {
  id: number;
  block_id: number | null;
  layer: number;
  level: number;
  goods: ShopGood[];
  post: string | null;
  seen_at: string;
}

// Права выданы на отдельные колонки: select("*") база отклонит
const COLUMNS = "id, block_id, layer, level, goods, post, seen_at";
/** Несколько записей на вид поста: в одной название может быть скрыто, а в другой нет. */
const SHOPS_PER_POST = 5;

const toShops = (data: unknown): ShopData[] =>
  ((data ?? []) as DbShopRow[]).map((row) => ({
    id: row.id,
    blockId: row.block_id ?? undefined,
    layer: row.layer,
    level: row.level,
    goods: row.goods,
    post: row.post ?? undefined,
    seenAt: row.seen_at,
  }));

export class SupabaseShopRepository implements ShopRepository {
  async getBlockShops(blockId: BlockUid): Promise<ShopData[]> {
    const { data, error } = await supabase
      .from("shops")
      .select(COLUMNS)
      .eq("block_id", blockId)
      .order("id");
    if (error) throw error;
    return toShops(data);
  }

  async getPostShops(): Promise<ShopData[]> {
    const lists = await Promise.all(
      ShopPosts.map(async (post) => {
        const { data, error } = await supabase
          .from("shops")
          .select(COLUMNS)
          .eq("post", post)
          .order("seen_at", { ascending: false })
          .limit(SHOPS_PER_POST);
        if (error) throw error;
        return toShops(data);
      }),
    );
    return lists.flat();
  }
}
