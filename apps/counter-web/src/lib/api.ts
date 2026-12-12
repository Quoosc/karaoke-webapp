import {
  createApiClient,
  csrfHeaders,
  idempotencyHeaders,
  type ProblemDetails,
  versionHeaders,
} from '@karaoke/api-client';

const configuredBaseUrl = import.meta.env.VITE_API_URL?.trim();

export const apiBaseUrl = configuredBaseUrl || '/api/v1';
export const api = createApiClient({
  baseUrl: apiBaseUrl,
  fetch: async (input, init) => {
    const response = await globalThis.fetch(input, init);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (response.status === 401 && !url.endsWith('/auth/me') && !url.endsWith('/auth/login')) {
      notifyAuthRequired();
    }
    return response;
  },
});

let csrfToken = '';

export class ApiProblemError extends Error {
  constructor(readonly problem: ProblemDetails) {
    super(problem.detail || problem.title || problem.code);
    this.name = 'ApiProblemError';
  }
}

export function rememberCsrf(value: string | undefined) {
  csrfToken = value ?? '';
}

function csrfFromCookie() {
  if (typeof document === 'undefined') return '';
  const entry = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('karaoke_csrf='));
  return entry ? decodeURIComponent(entry.slice('karaoke_csrf='.length)) : '';
}

type HeaderBag = Record<string, string>;

export const authRequiredEvent = 'karaoke:auth-required';

export function notifyAuthRequired() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(authRequiredEvent));
}

export function newIdempotencyKey() {
  return crypto.randomUUID();
}

export function commandHeaders(options: {
  idempotent: true;
  idempotencyKey?: string;
  version: number;
}): HeaderBag & { 'Idempotency-Key': string; 'If-Match': string };
export function commandHeaders(options: {
  idempotent: true;
  idempotencyKey?: string;
  version?: never;
}): HeaderBag & { 'Idempotency-Key': string };
export function commandHeaders(options: {
  idempotent?: boolean;
  version: number;
}): HeaderBag & { 'If-Match': string };
export function commandHeaders(options?: { idempotent?: false; version?: never }): HeaderBag;
export function commandHeaders(
  options: { idempotent?: boolean; idempotencyKey?: string; version?: number } = {},
) {
  const token = csrfToken || csrfFromCookie();
  const headers: Record<string, string> = { ...csrfHeaders(token) };
  if (options.idempotent)
    Object.assign(headers, idempotencyHeaders(options.idempotencyKey ?? newIdempotencyKey()));
  if (options.version !== undefined) Object.assign(headers, versionHeaders(options.version));
  return headers;
}

export function problemMessage(error: unknown) {
  if (error instanceof ApiProblemError) {
    const messages: Record<string, string> = {
      AUTH_REQUIRED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      INVALID_CREDENTIALS: 'Tên đăng nhập hoặc mật khẩu không đúng.',
      ACCOUNT_LOCKED: 'Tài khoản đã bị khóa. Vui lòng liên hệ Owner.',
      VALIDATION_FAILED: 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường đã nhập.',
      CSRF_INVALID: 'Phiên bảo mật đã thay đổi. Vui lòng tải lại trang.',
      FORBIDDEN: 'Tài khoản không có quyền thực hiện thao tác này.',
      NOT_FOUND: 'Không tìm thấy dữ liệu yêu cầu hoặc dữ liệu đã bị thay đổi.',
      IDEMPOTENCY_KEY_REUSED: 'Yêu cầu này đã được dùng cho một nội dung khác. Vui lòng thử lại.',
      REQUEST_IN_PROGRESS:
        'Yêu cầu đang được máy chủ xử lý. Vui lòng chờ và kiểm tra lại trạng thái.',
      VERSION_MISMATCH: 'Dữ liệu đã được cập nhật ở quầy khác. Vui lòng tải lại.',
      CONCURRENT_MODIFICATION: 'Dữ liệu vừa thay đổi. Vui lòng kiểm tra lại.',
      TOTAL_CHANGED: 'Tổng tiền đã thay đổi trên máy chủ. Vui lòng xác nhận lại.',
      SHIFT_NOT_OPEN: 'Chưa có ca làm việc đang mở.',
      SHIFT_ALREADY_OPEN: 'Đang có một ca làm việc mở.',
      SHIFT_ALREADY_CLOSED: 'Ca làm việc này đã đóng.',
      ACTIVE_SESSIONS_BLOCK_SHIFT_CLOSE:
        'Không thể đóng ca khi còn phiên hoạt động hoặc checkout chờ thanh toán.',
      OPEN_SHIFT_LOGOUT_BLOCKED: 'Hãy đóng ca trước khi đăng xuất tài khoản Thu ngân.',
      OPENING_CASH_LOCKED: 'Tiền đầu ca đã bị khóa sau giao dịch đầu tiên.',
      ROOM_UNAVAILABLE: 'Phòng hiện không sẵn sàng.',
      ROOM_NOT_AVAILABLE: 'Phòng không còn ở trạng thái trống. Vui lòng tải lại sơ đồ.',
      ROOM_IN_MAINTENANCE: 'Phòng đang bảo trì và không thể mở phiên.',
      ROOM_CLEANING: 'Phòng đang dọn và chưa thể mở phiên.',
      CHECKOUT_ALREADY_STARTED: 'Phiên đã bắt đầu thanh toán.',
      CHECKOUT_NOT_STARTED: 'Phiên chưa bắt đầu tính tiền.',
      SESSION_NOT_ACTIVE: 'Phiên không còn hoạt động.',
      ALREADY_PAID: 'Nhóm phiên đã được thanh toán.',
      CHECK_IN_IN_FUTURE: 'Giờ vào không được nằm trong tương lai.',
      CHECK_IN_TOO_EARLY: 'Giờ vào vượt quá giới hạn điều chỉnh cho phép.',
      CHECK_IN_BEFORE_PREVIOUS_SESSION_END: 'Giờ vào trùng với phiên sử dụng phòng trước đó.',
      CHECKOUT_TIME_OUT_OF_RANGE: 'Giờ checkout vượt quá giới hạn điều chỉnh cho phép.',
      CHECKOUT_TIME_IN_FUTURE: 'Giờ checkout không được nằm trong tương lai.',
      NEGATIVE_SESSION_DURATION: 'Khoảng thời gian sử dụng phòng không hợp lệ.',
      INVALID_MERGE_TARGET: 'Nhóm phiên được chọn không thể gộp.',
      SURCHARGE_SNAPSHOT_MISMATCH:
        'Không thể gộp các phiên có phụ thu khác nhau. Vui lòng giữ hai hóa đơn riêng.',
      INSUFFICIENT_STOCK: 'Tồn kho không đủ cho số lượng yêu cầu.',
      INVALID_PRODUCT_UNIT: 'Đơn vị sản phẩm không hợp lệ hoặc đã ngừng sử dụng.',
      INVALID_RETURN_DISPOSITION: 'Nơi trả hàng không phù hợp với chính sách của sản phẩm.',
      LOOSE_STOCK_NOT_ALLOCATABLE: 'Kho lẻ không được dùng để cấp mới vào phòng.',
      STOCK_BALANCE_WOULD_BE_NEGATIVE: 'Thao tác sẽ làm tồn kho âm và đã bị từ chối.',
      FEATURE_DISABLED: 'Tính năng này chưa được bật.',
    };
    return messages[error.problem.code] || 'Máy chủ từ chối yêu cầu. Vui lòng tải lại và thử lại.';
  }
  return error instanceof TypeError
    ? 'Không thể kết nối tới máy chủ. Khóa yêu cầu được giữ để có thể kiểm tra và thử lại an toàn.'
    : 'Không thể hoàn tất yêu cầu. Vui lòng tải lại dữ liệu và thử lại.';
}

export function problemCode(error: unknown) {
  return error instanceof ApiProblemError ? error.problem.code : undefined;
}

export function isAmbiguousNetworkError(error: unknown) {
  return error instanceof TypeError && !(error instanceof ApiProblemError);
}

export function requireData<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.error) throw new ApiProblemError(result.error as ProblemDetails);
  if (result.data === undefined) {
    throw new Error(`API returned ${result.response.status} without a response body`);
  }
  return result.data;
}

export function requireOk(result: { error?: unknown; response: Response }) {
  if (result.error) throw new ApiProblemError(result.error as ProblemDetails);
  if (!result.response.ok) throw new Error(`API returned ${result.response.status}`);
}
