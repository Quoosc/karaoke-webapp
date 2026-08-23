export function formatMoney(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') return '—';
  const integer = value.split('.')[0] || '0';
  try {
    return `${new Intl.NumberFormat('vi-VN').format(BigInt(integer))} ₫`;
  } catch {
    return `${value} ₫`;
  }
}

export function formatExact(value: string | null | undefined) {
  if (value === null || value === undefined) return '—';
  const [integer = '', fraction] = value.split('.');
  let grouped = integer;
  try {
    grouped = new Intl.NumberFormat('vi-VN').format(BigInt(integer || '0'));
  } catch {
    // Preserve the server value when it is not an integer-like decimal component.
  }
  return fraction ? `${grouped},${fraction}` : grouped;
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

export function roomStateLabel(state: string) {
  return (
    {
      AVAILABLE: 'Trống',
      IN_USE: 'Đang hát',
      CLEANING: 'Đang dọn',
      MAINTENANCE: 'Bảo trì',
    }[state] || state
  );
}
