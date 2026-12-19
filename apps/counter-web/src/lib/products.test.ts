import { afterEach, expect, it, vi } from 'vitest';
import { listAllProducts } from './products';

vi.hoisted(() => vi.stubEnv('VITE_API_URL', 'http://localhost/api/v1'));
afterEach(() => vi.unstubAllGlobals());

it('includes product 101 in selection lists and preserves filters on the next page', async () => {
  const requests: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      requests.push(url);
      const more = !url.searchParams.has('cursor');
      const ids = more ? Array.from({ length: 100 }, (_, index) => String(index + 1)) : ['101'];
      return Response.json({
        data: ids.map((id) => ({ id })),
        page: { nextCursor: more ? 'next-page' : null },
      });
    }),
  );
  const result = await listAllProducts(
    { active: true, query: 'bia' },
    new AbortController().signal,
  );
  expect(result.data).toHaveLength(101);
  expect(result.data.at(-1)?.id).toBe('101');
  expect(requests).toHaveLength(2);
  expect(Object.fromEntries(requests[1]?.searchParams ?? [])).toMatchObject({
    cursor: 'next-page',
    active: 'true',
    query: 'bia',
  });
});
