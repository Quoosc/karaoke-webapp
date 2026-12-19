# Hoàn thiện giao diện quầy theo thiết kế Karaoke Nam Phong

Bạn là frontend engineer tiếp quản bản refactor đang có trong `D:\karaoke-webapp-recovered\apps\counter-web`. Hãy trực tiếp sửa giao diện và chạy nghiệm thu. Bản thiết kế để đối chiếu nằm ở `D:\project karaoke`. Người dùng muốn giữ phong cách của bản đã thiết kế và đầy đủ chức năng của ứng dụng đang hoạt động.

## Bắt đầu từ bằng chứng

Đọc AGENTS.md ở repo đích, bảng route trong `docs/ui-ux/nam-phong-visual-restoration.md`, `apps/counter-web/src/app.tsx`, hai stylesheet `index.css`, `nam-phong.css` và các primitive trong `components/ui.tsx`. Đọc các component tương ứng trong `D:\project karaoke\src\App.tsx` và token trong `src\index.css`. Chạy hai ứng dụng song song. Dùng hai vai trò thật trên DB UAT biệt lập. Giữ các thay đổi nghiệp vụ chưa commit trong workspace.

Ảnh đối chiếu đã có ở `C:\Users\admin\.codex\visualizations\2026\12\12\01a268e6-2396-7c30-91e4-d7909470f806\nam-phong-review`. Các ảnh `compare-*.jpg` đặt mẫu bên trái và sản phẩm bên phải. Dùng PNG gốc để đo khoảng cách. Bộ ảnh dùng danh mục thử nhỏ, vì vậy hãy so sánh kích thước và thứ bậc của cùng một thành phần. Chụp lại với số lượng phòng và món tương đương khi nghiệm thu mật độ.

## Thứ tự sửa

1. **Shell và đăng nhập.** Giữ sidebar desktop Cashier 185 px, Owner 220 px, drawer mobile, trạng thái SSE và điều hướng theo quyền. Đặt lại nhận diện Owner, breadcrumb, tiêu đề topbar và nhịp khoảng cách theo hai shell mẫu. Ở login desktop, chỉnh họa tiết khối nối liền, chiều cao thẻ thương hiệu, cỡ chữ “NAM PHONG”, khoảng cách nội dung và gradient. Giữ form mobile đã sửa, focus ring, hiển thị mật khẩu bằng bàn phím và hành vi ghi nhớ đúng tên đăng nhập.
2. **Sơ đồ phòng.** Đặt bộ lọc và tìm kiếm theo RoomMapScreen, giảm khoảng trống giữa topbar và lưới. Khớp chiều rộng thẻ, vị trí đơn giá, giờ, nhãn và màu nút thao tác theo RoomCard. Trong mẫu, phòng đang hát có nút xanh lá. Giữ trạng thái chờ thanh toán, bộ lọc loại phòng, thời điểm báo giá, phòng bảo trì và dọn phòng. Kiểm với ít phòng, nhiều hơn một hàng, tên dài và tất cả bộ lọc.
3. **Phiên POS.** Mẫu ActiveSessionScreen đặt tìm món, nhóm món và lưới ở trái; phải có tiêu đề phòng gọn, dòng món, số lượng, tổng và thao tác dễ tìm ngay trong viewport desktop. Bản hiện tại dành nhiều chiều cao cho metadata khiến tổng và nút thao tác trôi xuống. Sắp lại metadata theo mức ưu tiên, giữ truy cập đến mọi trường và chuyển/ghép/trả món. Khi đang checkout, giữ cảnh báo và giới hạn nghiệp vụ. Kiểm khi giỏ dài, phiên gộp, đã cập nhật báo giá và khi gọi API thất bại. Giữ F9 và chặn kích hoạt qua modal.
4. **Checkout, hóa đơn và đóng ca.** Dùng CheckoutScreen, ConfirmPaymentModal, PaymentSuccessScreen và CloseShiftReconcile. Chỉnh cột chi tiết tiền và cột thu tiền, đưa số phải thu lên thẻ xanh nổi bật, thể hiện phương thức đã chọn và CTA xác nhận rõ ràng. Giữ thông tin đã có về chỉnh giờ, tiền thô, làm tròn và xác nhận đã nhận đủ. Nếu bổ sung chi tiết phòng/món thì lấy từ các API hiện có. Kiểm hóa đơn dài bằng print preview, bản đầu, bản sao và thao tác quay lại khi đang ghi nhận lượt in.
5. **Dashboard và báo cáo Owner.** Dashboard đã có hai hàng chỉ số. Khớp lề, chiều cao hàng, viền nhấn, cụm ca đang mở, bảng và kích thước chữ với OwnerDashboard. Trên OwnerReports, gom bộ lọc ngày/phương thức thành toolbar desktop và dùng `byBusinessDate` để hiển thị doanh thu theo ngày kèm giá trị đọc được bằng bàn phím hoặc dạng bảng. Làm trạng thái kỳ rỗng. Hiển thị VND với helper chính xác hiện có, giữ đơn vị cơ sở và hàng bán không theo dõi tồn. Chỉ dựng phân tích theo phòng nếu contract thực sự cung cấp số liệu đó. Ghi rõ phần thiếu dữ liệu trong bản bàn giao.
6. **Các route còn lại.** Duyệt từng dòng trong bảng route. Bao gồm ca và chi tiết ca, hóa đơn và chi tiết, kho, tài khoản, giám sát chỉ đọc, nhân viên, cấu hình phòng, danh mục, phụ thu, feature flags, audit và 404. Với trang chi tiết thiếu mẫu, chỉ ra màn nào cung cấp shell, bảng, form, dialog và trạng thái. Nghiệm thu cả loading, empty, error, offline, retry, phân trang và khóa nút trong khi gửi.

## Yêu cầu Tailwind CSS

- Dùng Tailwind hiện có trong monorepo. Định nghĩa các token màu, font, spacing, radius, shadow và trạng thái theo mẫu ở một nơi. Dùng utility responsive, focus-visible, hover, active, disabled, motion-reduce và print cho layout và tương tác. Dùng variant chung cho Button, StatusChip, Card, Field, TableScroll, Modal và toast. Làm từng cụm rồi loại bỏ selector cũ mà cụm đó đã thay. Tránh thêm một lớp override thứ ba.
- Dành CSS riêng cho những phần thực sự cần, như họa tiết nhận diện hoặc phân trang giấy in. Kiểm hiệu lực của cascade và specificity khi cùng một phần tử có cả utility và class cũ. Dùng font hỗ trợ tiếng Việt; báo font thực tế mà trình duyệt render trên máy nghiệm thu.
- Giữ API, router, exact money, ngày nghiệp vụ, múi giờ, phân quyền và dữ liệu thật. Prototype chỉ cung cấp code trình bày. Không nhập dữ liệu mẫu, role selector, cách tính tiền, số phòng giả hoặc thao tác giả từ prototype. Đặc biệt bảo toàn việc tách trạng thái giữa hai phiên checkout và chặn kết quả in tới muộn.

## Bàn giao

Chụp từng route ở cùng trạng thái, cùng zoom, theo cặp 1440×900 và 1280×800. Ở 390×844 kiểm shell, POS, checkout, bảng và dialog bằng bàn phím. Kiểm overflow, tab order, focus trả về sau khi đóng modal, reduced-motion và in. Chạy một ca có dữ liệu thử từ mở phòng đến thu tiền, in lại rồi đóng ca. Kiểm Owner giám sát, báo cáo và audit sau ca đó. Dùng cả tiền mặt và chuyển khoản qua hai giao dịch riêng. Đối chiếu dữ liệu hiển thị với API cho hành vi vừa sửa.

Gửi bảng route gồm mẫu, ảnh trước/sau, thao tác đã chạy, khác biệt có lý do và phần còn thiếu. Chạy pnpm lint, pnpm typecheck, pnpm test có PostgreSQL và pnpm build. Báo riêng kết quả test tự động, UAT trình duyệt và những phần cần người dùng duyệt trên thiết bị thật. Không commit, push hay deploy.
