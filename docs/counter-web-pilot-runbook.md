# Runbook chạy thử Counter Web V1

Phạm vi: Nội bộ Owner/Cashier. Không bật Public Web, booking, VOID, refund, reversal hoặc hủy phiên. Dùng dữ liệu giả cho diễn tập. Trạng thái chấp thuận và bằng chứng xem [checklist release](counter-web-release-checklist.md).

## Chuẩn bị môi trường

- Chọn hostname và máy staging. Dùng hai image đã duyệt, tham chiếu đúng tag bất biến hoặc digest. Build Counter với `VITE_API_URL=/api/v1`; thay image không được đổi origin. Đặt `KARAOKE_COUNTER_HOST` chỉ gồm hostname, không gồm scheme hoặc path.
- Dùng riêng `compose.production.yml` (không merge với `compose.yml`). Kiểm cấu hình bằng `docker compose -f compose.production.yml config --quiet`. Chỉ Caddy công bố 80/443. PostgreSQL chỉ ở mạng dữ liệu nội bộ; Counter không nối mạng đó. Swagger không được proxy công khai.
- Cấp `KARAOKE_API_IMAGE`, `KARAOKE_COUNTER_IMAGE`, `KARAOKE_DB_ADMIN`, tên DB theo môi trường và đường dẫn hai tệp bí mật ngoài repo qua secret manager. Tệp `KARAOKE_DB_ADMIN_PASSWORD_FILE` là mật khẩu khởi tạo PostgreSQL; tệp `KARAOKE_DB_RUNTIME_URL_FILE` là URL riêng của ứng dụng, không dùng tài khoản admin. Đặt quyền đọc tệp tối thiểu để đúng UID dịch vụ đọc được; cấu hình Compose không xác nhận được quyền đọc thực tế trên máy đích.
- Nhờ người quản trị DB cấp riêng role migration và role runtime. Migration/seed là job chủ động bằng role được duyệt, không chạy từ API. Role runtime phải đăng nhập và truy vấn/mutate được các bảng cần thiết, nhưng không có quyền owner, superuser, ALTER/CREATE schema hoặc đọc bảng lịch sử migration. Không tái sử dụng mật khẩu giữa các role. Việc cấp quyền trên máy đích cần được duyệt riêng.
- Chỉ sau khi có DNS và certificate chuẩn, xác minh HTTP chuyển HTTPS, health/Swagger đúng policy, SSE không buffer, cookie session có `Secure; HttpOnly; SameSite=Strict`, và mutation thiếu CSRF bị từ chối. Không gửi cookie/session vào log. Chỉ khởi động runtime sau khi migration và bootstrap Owner đã được duyệt.
- Với bản sửa thứ tự outbox, dừng toàn bộ writer dùng bản cũ trước khi khởi động toàn bộ writer bản mới. Không rolling hai bản writer trên cùng DB. Nếu quay về bản cũ thì lỗi thứ tự SSE có thể trở lại; không dùng làm phương án vận hành lâu dài.

## Backup, restore và phương án quay lại

1. Ghi thời điểm, image digest, DB version, migration status. Tạo dump dạng custom bằng `pg_dump -Fc -d "$BACKUP_DATABASE_URL" -f "$BACKUP_FILE"` từ job vận hành. Bảo vệ quyền truy cập và mã hóa nơi lưu; không đặt dump trong repo.
2. Tạo DB trống tách biệt trên PostgreSQL cùng major. Restore bằng `pg_restore --exit-on-error --no-owner --no-privileges -d "$RESTORE_DATABASE_URL" "$BACKUP_FILE"`. Xác thực lại role riêng trên DB restore; không restore trực tiếp lên DB quầy.
3. So sánh đếm hóa đơn, tổng tiền hóa đơn, đếm ca và chênh lệch, số lượng và tổng tồn chia theo vị trí. Chạy health, đăng nhập và đọc một hóa đơn đã biết. Ghi thời gian dump, restore, smoke, điểm dữ liệu mới nhất khôi phục được và ngưỡng Owner chấp nhận.
4. Nếu chỉ lỗi ứng dụng và schema vẫn tương thích, khóa thao tác mới, dùng image digest đã duyệt và smoke trước khi mở lại. Không tự down-migrate và không ghi đè dữ liệu mới bằng dump. Nếu không tương thích, giữ quầy dừng để Owner và DB admin quyết định với bản sao đã xác thực.

## Cảnh báo và xử lý tại quầy

| Tín hiệu                                  | Thao tác                                                                                                                                 | Bằng chứng đóng                                                                                                           |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/health` lỗi hoặc DB không up | Xem health của API/DB, tài nguyên, log đã che bí mật. Dừng mở phòng mới; không xác nhận thanh toán nếu trạng thái không rõ.              | Từ hệ thống giám sát staging, gây fail probe cô lập, người trực nhận sự kiện đúng kênh và xác nhận cả thông báo phục hồi. |
| Lỗi HTTP, auth hoặc SSE tăng bất thường   | Đối chiếu thời gian, request ID và release digest; không thu cookie, Authorization hay mật khẩu. Kiểm tra Caddy, DB và trạng thái phiên. | Owner biết ai nhận cảnh báo. Có mã sự cố, giờ nhận và giờ xác nhận; không có credential trong mẫu đã rà.                  |
| Gửi lệnh nhưng mất phản hồi               | Không tạo thanh toán hoặc lệnh in mới khi kết quả chưa rõ. Nối lại, đọc ca/hóa đơn và dùng đường thử lại của cùng thao tác.              | Đối chiếu được một hóa đơn hoặc lượt in đã hồi đáp, không thêm bản ghi khi replay cùng khóa.                              |
| Bản in thất bại sau PAID                  | Hóa đơn vẫn PAID. Mở lại chi tiết và dùng nút in lại.                                                                                    | Phiếu giấy có mã hóa đơn, tổng đúng và nhãn bản sao hoặc số lượt.                                                         |

## Kịch bản pilot trọn ca

1. Owner chuẩn bị ba phòng và sản phẩm thử có tồn. Cashier đăng nhập, thử gate khi chưa mở ca và nhập tiền đầu ca. Owner xác nhận màn giám sát chỉ đọc.
2. Mở phòng, cấp/thêm món và trả một phần đúng kho. Chuyển phòng giữ nguyên phiên; thử gộp hai phiên tương thích trước checkout. So sánh tồn kho và mốc giờ đã lưu.
3. Checkout, kiểm tạm tính, xác nhận một hóa đơn tiền mặt và một hóa đơn chuyển khoản. Đọc lại hai hóa đơn, đối chiếu tổng với checkout. Thử hai thiết bị và ngắt/kết nối lại một thiết bị; kiểm không tăng tiền, tồn hoặc thao tác hiển thị trùng.
4. In và in lại tại máy quầy trên hóa đơn nhiều dòng. Xác nhận tiếng Việt, tổng, mã, khổ giấy và nhãn bản sao. Thử hủy hộp thoại; phân biệt lượt đã ghi nhận với xác nhận giấy in ra.
5. Dọn phòng, xem trước đóng ca, đếm tiền và đối chiếu. Owner xác nhận doanh thu, chuyển khoản, chênh lệch, tồn và nhật ký. Cashier xác nhận đóng ca và đăng xuất được.

Biên bản cần có: người thao tác Cashier, người xác nhận Owner, người trực vận hành, giờ bắt đầu/kết thúc, thiết bị và máy in, hostname, image digest, mã các hóa đơn thử, chênh lệch, tình huống gián đoạn và quyết định Go/No-Go. Không ghi thông tin đăng nhập.
