export function formatMoney(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') return '—';
  return `${formatExact(value)} ₫`;
}

export function formatExact(value: string | null | undefined) {
  if (value === null || value === undefined) return '—';
  const [integer = '', fraction] = value.split('.');
  let grouped = integer;
  try {
    grouped = new Intl.NumberFormat('vi-VN').format(BigInt(integer || '0'));
    if (integer === '-0') grouped = '-0';
  } catch {
    // Preserve the server value when it is not an integer-like decimal component.
  }
  return fraction ? `${grouped},${fraction}` : grouped;
}

// The counter displays and edits Vietnamese civil time (UTC+07:00), including milliseconds.
export function toCounterDateTimeInput(value: string) {
  return new Date(Date.parse(value) + 7 * 60 * 60_000).toISOString().slice(0, 23);
}

export function fromCounterDateTimeInput(value: string) {
  return new Date(value + '+07:00').toISOString();
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

export function formatBusinessDate(value: string | null | undefined) {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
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

export function inventoryMovementLabel(value: string) {
  return (
    {
      PURCHASE_IN: 'Nhập hàng',
      ALLOCATE_TO_ROOM: 'Cấp vào phòng',
      RETURN_TO_MAIN: 'Trả kho chính',
      RETURN_TO_LOOSE: 'Trả kho lẻ',
      SALE: 'Ghi nhận bán',
      INTERNAL_USE: 'Sử dụng nội bộ',
      DAMAGE: 'Hư hỏng',
      LOSS: 'Thất thoát',
      STOCKTAKE_ADJUSTMENT: 'Điều chỉnh kiểm kê',
    }[value] || value
  );
}

export function inventoryLocationLabel(value: string | null | undefined) {
  if (!value) return '—';
  return (
    {
      MAIN_STOCK: 'Kho chính',
      ROOM_ALLOCATED: 'Đã cấp vào phòng',
      LOOSE_STOCK: 'Kho lẻ',
    }[value] || value
  );
}
