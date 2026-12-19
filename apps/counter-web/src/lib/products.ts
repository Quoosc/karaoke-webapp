import type { components } from '@karaoke/api-client';

import { api, requireData } from './api';

type ProductFilter = { active?: boolean; categoryId?: string; query?: string };

export async function listAllProducts(filter: ProductFilter, signal: AbortSignal) {
  const products = new Map<string, components['schemas']['Product']>();
  const visited = new Set<string>();
  let cursor: string | null = null;
  do {
    const page: components['schemas']['ProductPage'] = requireData(
      await api.GET('/products', {
        params: { query: { ...filter, limit: 100, ...(cursor ? { cursor } : {}) } },
        signal,
      }),
    );
    for (const product of page.data) products.set(product.id, product);
    cursor = page.page.nextCursor;
    if (cursor && visited.has(cursor)) throw new Error('Không thể tải tiếp danh mục sản phẩm.');
    if (cursor) visited.add(cursor);
  } while (cursor);
  return { data: [...products.values()] };
}
