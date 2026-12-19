import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { OwnerCatalogPage } from './owner-pages';
import { rememberCsrf } from '../lib/api';

vi.hoisted(() => vi.stubEnv('VITE_API_URL', 'http://localhost/api/v1'));
afterEach(() => {
  cleanup();
  rememberCsrf(undefined);
  vi.unstubAllGlobals();
});

it('keeps the old SKU after a rejected edit and sends two separate units for a new beer SKU', async () => {
  rememberCsrf('owner-test');
  const old = {
    id: 'beer',
    version: 2,
    sku: 'B24',
    name: 'Bia 24',
    categoryId: 'cat',
    baseUnitId: 'can',
    salePricePerBaseUnitVnd: '15000',
    active: true,
    stockPolicy: 'BEER_SEALED_CASE',
    units: [
      {
        unitId: 'can',
        factorToBase: '1',
        base: true,
        canAllocateToRoom: false,
        sealedPackage: false,
        active: true,
      },
      {
        unitId: 'pack',
        factorToBase: '24',
        base: false,
        canAllocateToRoom: true,
        sealedPackage: true,
        active: true,
      },
    ],
  };
  const writes: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (req: Request) => {
      const url = new URL(req.url);
      if (req.method === 'GET') {
        if (url.pathname.endsWith('/units'))
          return Response.json({
            data: [
              { id: 'can', name: 'Lon', active: true },
              { id: 'pack', name: 'Thùng', active: true },
            ],
          });
        if (url.pathname.endsWith('/categories'))
          return Response.json({ data: [{ id: 'cat', name: 'Bia', active: true }] });
        return Response.json({ data: [old], page: { nextCursor: null } });
      }
      writes.push(await req.json());
      return req.method === 'PATCH'
        ? Response.json({ status: 422, code: 'INVALID_PRODUCT_UNIT' }, { status: 422 })
        : Response.json({ id: 'new' }, { status: 201 });
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <OwnerCatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Đổi quy cách' }));
  let form = within(await screen.findByRole('dialog'));
  const size = form.getByRole('textbox', { name: /Số đơn vị cơ sở/ });
  await userEvent.clear(size);
  await userEvent.type(size, '20');
  await userEvent.click(form.getByRole('button', { name: 'Lưu quy cách' }));
  expect(await form.findByRole('alert')).toHaveTextContent('tạo mã sản phẩm mới');
  await userEvent.click(form.getByRole('button', { name: 'Đóng' }));
  await userEvent.click(screen.getByRole('button', { name: 'Thêm mới' }));
  form = within(await screen.findByRole('dialog'));
  await userEvent.type(form.getByLabelText('SKU'), 'B20');
  await userEvent.type(form.getByLabelText('Tên sản phẩm'), 'Bia 20');
  await userEvent.selectOptions(form.getByLabelText('Nhóm hàng'), 'cat');
  await userEvent.selectOptions(form.getByLabelText('Đơn vị cơ sở'), 'can');
  await userEvent.selectOptions(form.getByLabelText('Chính sách kho'), 'BEER_SEALED_CASE');
  await userEvent.selectOptions(form.getByLabelText('Đơn vị thùng nguyên'), 'pack');
  await userEvent.type(form.getByRole('textbox', { name: /Số đơn vị cơ sở/ }), '20');
  await userEvent.click(form.getByRole('button', { name: 'Lưu' }));
  expect(writes).toHaveLength(2);
  expect(writes[0]).toMatchObject({
    sku: 'B24',
    units: [{ factorToBase: '1' }, { factorToBase: '20' }],
  });
  expect(writes[1]).toMatchObject({
    sku: 'B20',
    units: [
      { unitId: 'can', canAllocateToRoom: false },
      { unitId: 'pack', sealedPackage: true, factorToBase: '20' },
    ],
  });
});
