# Kiểm chứng thanh toán, quy cách bia và đối soát ca

Ngày 12/12/2026. Đã chạy trên PostgreSQL riêng và bản build ứng dụng quầy bằng Chromium. Hai thu ngân dùng hai phiên trình duyệt độc lập. Owner dùng tài khoản riêng để quản lý danh mục và đọc số liệu lịch sử ca.

## Ba tình huống đã kiểm chứng

| Tình huống                       | Kết quả TESTED                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mất phản hồi ngay sau thanh toán | Trình duyệt đã chuyển yêu cầu thật tới API, đợi máy chủ trả thành công rồi ngắt phản hồi gửi về trang. Quầy tìm lại đúng hóa đơn theo phiên gốc, kể cả sau khi tải lại. Đã ghi nhận lượt in đầu và bản sao. Bài kiểm thử PostgreSQL gửi lại cùng khóa và kiểm tra chỉ một hóa đơn, một bút toán bán 23 lon, đúng một hóa đơn tiền mặt trong số liệu đối soát.             |
| Trả hàng và thanh toán đồng thời | Test dùng khóa hàng PostgreSQL để buộc hai yêu cầu chờ nhau theo cả hai thứ tự. Nếu trả hàng trước, báo giá cũ bị từ chối với HTTP 412 và chưa có hóa đơn nào. Chromium hiển thị số tiền mới và đợi thu ngân xác nhận lại. Nếu thanh toán trước, lệnh trả đến sau nhận HTTP 409.                                                                                          |
| Thay thùng 24 bằng thùng 20      | API từ chối đổi quy cách khi chỉ còn bia ở kho chính hoặc chỉ còn bia trong phòng. Owner tạo được mã mới cho thùng 20 để bán song song. Sau khi kho chính và phòng đã hết, đổi quy cách thành công dù kho lẻ còn 1 lon. Lần nhập tiếp theo ghi 20 lon, hóa đơn cũ giữ nguyên toàn bộ nội dung. Phòng cấu hình mặc định 1 thùng mở được với đúng 20 lon theo quy cách mới. |

## Hai thay đổi trên màn hình đóng ca

- **Xử lý phòng đang chặn ca.** Mỗi dòng hiển thị tên phòng. Phiên đang hát mở trang phiên, phiên chờ thu tiền mở trang thanh toán. Với phòng đang sử dụng nhưng thiếu phiên, quầy hiển thị lý do và mở sơ đồ lọc đúng phòng đó. Trong bài thử với dữ liệu lệch được dựng riêng, nút đóng ca bị khóa và liên kết dẫn đúng phòng.
- **Đối chiếu tiền và hóa đơn.** Thu ngân xem tiền đầu ca, doanh thu tiền mặt, chuyển khoản, tiền mặt phải có, tiền kiểm đếm và chênh lệch. Có thể mở danh sách hóa đơn tiền mặt hoặc chuyển khoản. Danh sách đọc qua các trang và đối chiếu mã ca trên từng hóa đơn. Đã kiểm tra hai ca cùng ngày để phát hiện trường hợp lấy nhầm hóa đơn của ca trước.

### Số liệu ghi nhận trên PostgreSQL

| Ca thử đã đóng | Tiền đầu ca | Thu tiền mặt | Thu chuyển khoản | Tiền mặt phải có |  Thực đếm | Chênh lệch |
| -------------- | ----------: | -----------: | ---------------: | ---------------: | --------: | ---------: |
| 1              |   100.000 ₫ |     17.000 ₫ |         17.000 ₫ |        117.000 ₫ | 116.000 ₫ |   −1.000 ₫ |
| 2              |   100.000 ₫ |     17.000 ₫ |         17.000 ₫ |        117.000 ₫ | 116.000 ₫ |   −1.000 ₫ |

Mỗi ca có đúng một hóa đơn cho mỗi phương thức. Số tiền mặt phải có và chênh lệch trên màn hình khớp bản ghi ca đã đóng.

## Kiểm tra kỹ thuật và phạm vi

- 280/280 test đạt, gồm 250 API, 28 ứng dụng quầy và 2 API client. Các lệnh lint, typecheck, build và kiểm tra hợp đồng 61 thao tác OpenAPI đều đạt.
- Hồi quy nghiệp vụ nằm ở [test HTTP với PostgreSQL](../apps/api/src/phase3-flow.http.int.spec.ts). Các test quầy gồm [thanh toán và tải lại](../apps/counter-web/src/pages/checkout-navigation.test.tsx), [đóng ca](../apps/counter-web/src/pages/shift-reconciliation.test.tsx) và [quy cách bia](../apps/counter-web/src/pages/beer-packaging.test.tsx).
- Luồng tìm lại hóa đơn dùng API phân trang hiện có. Một hóa đơn cũ có thể cần nhiều lượt đọc. Lần này đã kiểm tra tính đúng qua nhiều trang, chưa đo độ trễ trên kho hóa đơn lớn.
- Bài in đã kiểm chứng số lượt in, dấu bản sao và dữ liệu phiếu. Việc xuất giấy trên máy in nhiệt tại quầy vẫn cần nghiệm thu với thiết bị thực tế.
