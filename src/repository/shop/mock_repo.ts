import type { ShopRepository } from "@/repository/shop/repo";
import type { ShopData } from "@/types/shop";

export class MockShopRepository implements ShopRepository {
  async getBlockShops(): Promise<ShopData[]> {
    return [];
  }

  async getPostShops(): Promise<ShopData[]> {
    return [];
  }
}
