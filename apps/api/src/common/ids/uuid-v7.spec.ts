import { createUuidV7 } from './uuid-v7';

describe('createUuidV7', () => {
  it('sets UUIDv7 version and RFC4122 variant bits', () => {
    const id = createUuidV7(1_700_000_000_000);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
