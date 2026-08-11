# Kiến trúc Karaoke Webapp

## Phạm vi Phase 0

Repository là một modular monolith dùng chung PostgreSQL. Phase 0 chỉ dựng nền tảng chạy được, không tạo model, migration hay module nghiệp vụ giả. Ba bề mặt triển khai là:

- `api`: NestJS/Fastify cung cấp REST, Swagger và health check.
- `counter-web`: React SPA cho `OWNER` và `CASHIER`; không cần SSR.
- `public-web`: Next.js App Router cho nội dung công khai cần SSR/SEO.

Các package dùng chung phải nhỏ và có chủ đích. `contracts` chỉ chứa contract thật sự dùng chung; `api-client` là biên transport tối thiểu; `ui` chỉ nhận component trung lập đã được cả hai web dùng; `config` chứa cấu hình kỹ thuật.

## Hướng phát triển backend

Các module dự kiến là `auth`, `staff`, `shifts`, `rooms`, `sessions`, `bookings`, `catalog`, `inventory`, `checkout`, `invoices`, `reports`, `audit` và `realtime-outbox`. Chỉ tạo module khi bắt đầu use case thật. Bên trong một module có thể tách `domain/`, `application/`, `infrastructure/` khi độ phức tạp cần đến; không tạo interface repository hoặc lớp chuyển tiếp chỉ để giống Clean Architecture.

REST là giao diện đồng bộ. NestJS sinh OpenAPI; typed client sẽ được sinh từ specification khi contract nghiệp vụ đầu tiên ổn định. Việc chọn generator được hoãn để tránh khóa toolchain trước khi có input thật. SSE sau này truyền cập nhật vận hành; Transactional Outbox là nguồn sự kiện bền vững và PostgreSQL `LISTEN/NOTIFY` chỉ đánh thức publisher.

## Quy tắc dữ liệu và nhất quán

- Tiền VND dùng `BIGINT` hoặc `NUMERIC(18,0)`, không dùng `float`/`double`. Giá trị `BIGINT` có thể được serialize thành chuỗi trong JSON.
- Timestamp nghiệp vụ dùng `TIMESTAMPTZ`; ngày kinh doanh dùng `DATE`.
- `JSONB` chỉ dành cho audit, metadata và Outbox; dữ liệu có cấu trúc cần cột/quan hệ rõ ràng.
- PostgreSQL constraint là lớp bảo vệ cuối cùng. Migration phải được commit và review; production không dùng schema auto-sync.
- Thanh toán, trừ tồn kho, chuyển phòng và chốt ca là transaction nguyên tử. Luồng cạnh tranh quan trọng có thể khóa hàng bằng `SELECT ... FOR UPDATE`.
- Hóa đơn ở trạng thái `PAID` và invoice lines của nó là bất biến.
- Thanh toán và public booking phải có `idempotency_key`.
- Khi có schema nghiệp vụ, dùng partial unique index để giới hạn tối đa một ca `OPEN` và tối đa một session hoạt động trên một phòng.
- Logic tiền, kho, ca, hóa đơn và phân quyền chỉ nằm ở backend.

Phase 0 không chuyển các quy tắc trên thành business table hoặc migration rỗng.

## Authentication và bảo mật dự kiến

Authentication chưa được triển khai. Hướng mặc định là session nhân viên lưu PostgreSQL, cookie `HttpOnly`, `Secure`, `SameSite`, mật khẩu Argon2id, RBAC `OWNER`/`CASHIER`, CSRF cho request thay đổi dữ liệu, CORS theo allowlist, rate limit cho login/Public API và audit log cho thao tác nhạy cảm. Không chọn JWT mặc định nếu chưa có ADR mới.

API hiện redaction header authorization/cookie trong log và giới hạn CORS bằng biến môi trường. Đây chưa phải là security implementation hoàn chỉnh.

## Triển khai

PostgreSQL 18 là nguồn dữ liệu chính. Compose mặc định chỉ khởi động database; profile `full` thêm ba app và Caddy. PostgreSQL chỉ map host port cho local development. Một cấu hình production sau này phải bỏ public port của PostgreSQL, quản lý secret bên ngoài repository và hoàn thiện TLS/domain.
