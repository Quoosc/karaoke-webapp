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
  fetch: (input, init) => globalThis.fetch(input, init),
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

export function commandHeaders(options: {
  idempotent: true;
  version: number;
}): HeaderBag & { 'Idempotency-Key': string; 'If-Match': string };
export function commandHeaders(options: {
  idempotent: true;
  version?: never;
}): HeaderBag & { 'Idempotency-Key': string };
export function commandHeaders(options: {
  idempotent?: boolean;
  version: number;
}): HeaderBag & { 'If-Match': string };
export function commandHeaders(options?: { idempotent?: false; version?: never }): HeaderBag;
export function commandHeaders(options: { idempotent?: boolean; version?: number } = {}) {
  const token = csrfToken || csrfFromCookie();
  const headers: Record<string, string> = { ...csrfHeaders(token) };
  if (options.idempotent) Object.assign(headers, idempotencyHeaders(crypto.randomUUID()));
  if (options.version !== undefined) Object.assign(headers, versionHeaders(options.version));
  return headers;
}

export function problemMessage(error: unknown) {
  if (error instanceof ApiProblemError) {
    const messages: Record<string, string> = {
      AUTH_REQUIRED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      CSRF_INVALID: 'Phiên bảo mật đã thay đổi. Vui lòng tải lại trang.',
      FORBIDDEN: 'Tài khoản không có quyền thực hiện thao tác này.',
      VERSION_MISMATCH: 'Dữ liệu đã được cập nhật ở quầy khác. Vui lòng tải lại.',
      CONCURRENT_MODIFICATION: 'Dữ liệu vừa thay đổi. Vui lòng kiểm tra lại.',
      TOTAL_CHANGED: 'Tổng tiền đã thay đổi trên máy chủ. Vui lòng xác nhận lại.',
      SHIFT_NOT_OPEN: 'Chưa có ca làm việc đang mở.',
      ROOM_UNAVAILABLE: 'Phòng hiện không sẵn sàng.',
      CHECKOUT_ALREADY_STARTED: 'Phiên đã bắt đầu thanh toán.',
    };
    return messages[error.problem.code] || error.message;
  }
  return error instanceof Error ? error.message : 'Không thể hoàn tất yêu cầu.';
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
