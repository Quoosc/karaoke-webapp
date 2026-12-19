# Khôi phục giao diện Karaoke Nam Phong theo bản thiết kế đã duyệt

Bạn phụ trách frontend ứng dụng quầy karaoke. Hãy trực tiếp sửa mã nguồn, chạy ứng dụng và kiểm chứng kết quả. Dùng `D:\project karaoke` làm bản thiết kế chỉ đọc. Sửa giao diện thực trong `D:\karaoke-webapp-recovered\apps\counter-web`. Mục tiêu là khi thu ngân hoặc chủ quán mở một màn hình quen thuộc, họ nhận ra ngay đúng bố cục và phong cách đã thiết kế, đồng thời làm được tất cả thao tác của sản phẩm hiện tại.

## Đọc và lập bản đối chiếu

1. Đọc AGENTS.md của repo đích. Chụp trạng thái Git trước khi sửa và giữ các thay đổi nghiệp vụ đang làm song song. Đọc file hiện tại ngay trước mỗi patch vào file dùng chung.
2. Chạy riêng bản thiết kế và ứng dụng thật. Đọc toàn bộ `src/App.tsx`, `src/index.css` của bản thiết kế, kiểm tra các asset trong `src/imports`, rồi đọc ghi chú `src/imports/pasted_text`. Dùng màn hình thực sự render làm chuẩn khi ghi chú cũ và prototype khác nhau. Các ảnh tham khảo lịch sử cần được xác định vai trò trước khi dùng.
3. Duyệt từng route trong `apps/counter-web/src/app.tsx` bằng đúng vai trò. Lập bảng gồm route, component tham chiếu, thao tác và dữ liệu thật phải giữ, khác biệt thị giác, trạng thái cần chụp. Ghi rõ màn hình nào thiếu mẫu. Trang public Next.js là ứng dụng riêng, bản thiết kế này mô tả POS nội bộ.

## Bản đồ màn hình

| Trong sản phẩm                                      | Mẫu ở src/App.tsx của thiết kế                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Đăng nhập, mở ca                                    | LoginBrandBackground, LoginScreen, OpenShiftGate                                      |
| Shell, sơ đồ phòng, mở phòng, xác nhận dọn xong     | Sidebar, Topbar, AppShell, RoomMapScreen, RoomCard, OpenRoomModal                     |
| Phiên đang hát và checkout                          | ActiveSessionScreen, CheckoutScreen, ConfirmPaymentModal, PaymentSuccessScreen        |
| Ca hiện tại, xem trước đóng ca, đối soát            | CurrentShiftScreen, CloseShiftPreview, CloseShiftReconcile                            |
| Hóa đơn, tồn kho, tài khoản thu ngân                | InvoicesScreen, InventoryScreen, AccountScreen                                        |
| Dashboard, giám sát, ca và hóa đơn Owner            | OwnerShell, OwnerSidebar, OwnerDashboard, OwnerOperations, OwnerShifts, OwnerInvoices |
| Nhân viên, phòng, danh mục, kho, phụ thu, tính năng | OwnerStaff, OwnerRooms, OwnerCatalog, OwnerInventory, OwnerSurcharge, OwnerFeatures   |
| Báo cáo, audit, tài khoản Owner                     | OwnerReports, OwnerAudit, OwnerAccount                                                |

Với trang chi tiết, trạng thái hoặc biểu mẫu chỉ có ở ứng dụng thật, dùng shell của đúng vai trò, header và nhịp bảng/form/modal của màn hình tương ứng. Giữ toàn bộ trường, bộ lọc, phân trang, thao tác, cảnh báo và thông tin đối soát hiện có.

## Cách triển khai

- Bắt đầu từ token và shell trước khi sửa từng trang. CSS của mẫu có primary #0052FF, active #003ecc, canvas #ffffff, surface #f7f7f7, hairline #dee1e6, ink #0a0b0d, chữ phụ #5b616e, Inter và JetBrains Mono. Đo font thực tế, chiều cao, khoảng cách, radius, shadow, kích thước icon và độ rộng cột trên mẫu. Ánh xạ thành theme/tokens dùng chung trong Tailwind CSS của repo. Kiểm tra cascade ở cuối stylesheet và từng breakpoint.
- Sidebar Cashier trong mẫu rộng 185px trên desktop, gradient 175° từ #1e40af đến #0e7490 và họa tiết khối hình mờ. Đối chiếu riêng sidebar Owner, topbar, trạng thái active, cụm tài khoản, breadcrumb và cách cuộn. Màn đăng nhập cần tái hiện panel nhận diện và tương quan kích thước với form. Chọn font có đủ dấu tiếng Việt và kiểm khi tài nguyên font tải chậm.
- Sao chép có chọn lọc phần trình bày từ thiết kế, tách component dùng chung khi cần. Với thẻ phòng, khớp màu nền, đường viền, vạch trạng thái và nhãn theo STATUS trong mẫu. Với POS, giữ khu tìm/thêm món bên trái và thông tin phiên, đơn, tiền bên phải ở desktop. Giữ trạng thái thanh toán, ca, đơn vị hàng, thời điểm báo giá và số lượt in từ server.
- Khớp trạng thái hover, pressed, focus-visible, disabled, pending và chuyển động có trong mẫu. Toast báo kết quả thật, có thông báo cho trình đọc màn hình và tránh che nút thao tác. Lỗi cần hành động phải còn nhìn thấy sau khi toast biến mất. Hỗ trợ reduced-motion, bàn phím, focus khi đóng dialog và giao diện in.
- Giữ router, query/mutation, phiên đăng nhập, phân quyền backend, SSE, idempotency, exact money và các sửa lỗi mới. Dữ liệu giả, bộ chọn vai trò, phép tính tiền mẫu và các thao tác giả trong src/data.ts hoặc App.tsx chỉ phục vụ chạy prototype. Không đưa chúng vào code sản phẩm. Tránh ghi đè toàn bộ file trang hoặc thay framework. Đặc biệt kiểm lại in khi chuyển trang, báo giá sơ đồ phòng và chọn sản phẩm ngoài trang đầu sau khi sửa JSX.

## Nghiệm thu

1. Chụp ảnh mẫu và ứng dụng cùng viewport, zoom 100%, cùng vai trò và dữ liệu thử tương đương. So cạnh nhau tối thiểu tại 1440×900 và 1280×800. Kiểm thêm 390×844 cho điều hướng, bàn phím, modal, bảng cuộn ngang và POS. Với màn chưa có mẫu, ghi rõ component nguồn dùng để mở rộng.
2. Kiểm lần lượt đăng nhập → mở ca → mở phòng → thêm món → tạm tính → checkout → thanh toán → in lại → đối soát ca. Kiểm Owner giám sát, danh mục, tồn kho, báo cáo và audit. Dùng DB thử và phiên theo vai trò thật. Chụp thêm lỗi, rỗng, đang tải, mất kết nối và hóa đơn dài ở print preview.
3. Chạy pnpm lint, pnpm typecheck, pnpm test, pnpm build. Báo cáo route đã kiểm, ảnh đối chiếu, những khác biệt có chủ đích vì nghiệp vụ hoặc responsive, kết quả các lệnh và những phần chưa có bằng chứng. Hoàn thành bằng mã chạy được. Không commit, push hay deploy.
