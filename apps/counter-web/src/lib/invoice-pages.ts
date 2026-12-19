import type { components } from '@karaoke/api-client';
import { api, requireData } from './api';

type Filter = {
  fromBusinessDate?: string;
  toBusinessDate?: string;
  paymentMethod?: components['schemas']['PaymentMethod'];
};

export async function* invoicePages(filter: Filter, signal?: AbortSignal) {
  const visited = new Set<string>();
  let cursor: string | null = null;
  do {
    const result: components['schemas']['InvoicePage'] = requireData(
      await api.GET('/invoices', {
        params: { query: { ...filter, limit: 100, ...(cursor ? { cursor } : {}) } },
        ...(signal ? { signal } : {}),
      }),
    );
    yield result.data;
    cursor = result.page.nextCursor;
    if (cursor && visited.has(cursor)) throw new Error('Không thể tải tiếp danh sách hóa đơn.');
    if (cursor) visited.add(cursor);
  } while (cursor);
}

export async function findPaidInvoice(rootId: string) {
  for await (const page of invoicePages({})) {
    const invoice = page.find((row) => row.billingRootSessionId === rootId);
    if (invoice) return invoice;
  }
  return null;
}
