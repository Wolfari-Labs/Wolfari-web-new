# Bản đồ biển đảo Việt Nam

Hai ứng dụng dùng cùng bộ dữ liệu `vn-33-2024-v1`. Web và Expo Web gọi `vietnamStyle` trước khi tạo MapLibre. Bản Android/iOS nhúng kết quả này vào HTML khi chạy `node scripts/build-trip-map.mjs` trong kho Mobile. Mỗi ứng dụng tự xây dựng được từ kho mã riêng.

## Nguồn và giới hạn

- Tên và tọa độ lấy từ mục B và C, trang 139–144 của [Phụ lục Thông tư 33/2024/TT-BTNMT](https://mae.gov.vn/noidung/Lists/VBQPPL/Attachments/514/1_DanhMuc_TT_DiaDanh_BanHanh.pdf#page=139), ban hành ngày 15/12/2024. Đối chiếu ngày 28/12/2026 với [bản đồ hành chính VNSDI](https://vnsdi.mae.gov.vn/bandohanhchinh/). Không phân phối ảnh nền của VNSDI.
- Mỗi hàng trong `places` gồm mã nhóm kèm số thứ tự gốc, tên, loại ký hiệu, kinh độ và vĩ độ. Có 50 mục Hoàng Sa và 133 mục Trường Sa. Tọa độ VN-2000 được đổi sang WGS 84 bằng [EPSG 6960](https://epsg.io/6960). Tên hai quần đảo dùng điểm tham chiếu của danh mục ở tỷ lệ 1/6.000.000. Tọa độ đặt chữ Biển Đông phục vụ bố cục.
- Tất cả các mục bổ sung đều là điểm địa danh. Chỉ đảo, hòn và cồn có ký hiệu chấm. Hình bờ và mặt đất ở mức chi tiết đến từ [OpenFreeMap](https://openfreemap.org/) trên nền [OpenStreetMap](https://www.openstreetmap.org/copyright). Các đa giác lọc không phải biên giới và không được đưa lên bản đồ. Bản đồ du lịch không dùng để phân định ranh giới hoặc dẫn đường hàng hải.
- Cấu hình nền lưu từ [Positron](https://tiles.openfreemap.org/styles/positron), bỏ nguồn ảnh không sử dụng, điều chỉnh ưu tiên tên tiếng Việt, lọc lớp và bổ sung địa danh. Thiết kế gốc của Stamen và Paul Norman cho CartoDB, phát triển bởi MapTiler và cộng đồng OpenMapTiles. Xem [giấy phép và ghi công](Positron-LICENSE.txt). Giữ ghi công nguồn dữ liệu trên bản đồ.

## Khi cập nhật

1. Rà soát tài liệu chính thức, điều kiện sử dụng, tọa độ và tỷ lệ. Không tự thêm đường ranh giới hoặc cập nhật tự động từ một kiểu hiển thị trực tuyến.
2. Đánh giá thay đổi của từng lớp. Kiểm tra cả các đường cắt qua vùng và các địa danh trùng tên bên ngoài. Không dùng ảnh có nhãn in sẵn làm dự phòng.
3. Sau khi duyệt dữ liệu, cập nhật phiên bản, mã kiểm tra trong `basemap.mjs` và SHA-256 của kiểu hiển thị trong kiểm thử hai kho. Đồng bộ tệp, tạo lại HTML Mobile và chạy kiểm thử. Không thay mã kiểm tra chỉ để vượt qua lỗi.
4. Đối chiếu toàn cảnh, từng quần đảo, các điểm chi tiết, hai giao diện Mobile, lỗi mạng và thử lại. Nghiệm thu riêng trên Android và iOS thật trước khi phát hành. Khi nguồn không còn phù hợp, quay lại bộ dữ liệu được duyệt hoặc tạm ngừng hiển thị nền và giữ danh sách địa điểm.
