# Điều kiện thay đổi Dresscode đã chốt — 11/12/2026

Quyết định triển khai của người dùng ngày 11/12/2026 bổ sung điều kiện áp dụng đề xuất thay thế Dresscode đang có hiệu lực. Không thay quy tắc chốt Dresscode lần đầu.

- Một phương án mới cần ít nhất `floor(N / 2) + 1` người đồng ý. `N` là toàn bộ thành viên có quyền bầu tại thời điểm hết hạn của vòng bình chọn, gồm cả người không bỏ phiếu. Chủ chuyến có một phiếu như các thành viên khác.
- Thành viên gia nhập/rời nhóm được xét theo lịch sử tham gia tại hạn cuối. Xác nhận kết quả muộn không thay đổi mẫu số đã được xác định tại hạn đó.
- Cùng một nhóm thành viên phải thực sự chọn toàn bộ phương án màu/trang phục đang đề xuất. Không ghép hai nhóm đa số khác nhau của hai nội dung thành đa số cho một bộ phối.
- Bình chọn thay thế tự có hạn 24 giờ kể từ lúc công bố. Lưu nháp không bắt đầu đồng hồ. Thêm phương án không đặt lại thời gian.
- Chỉ xét thay đổi tại hoặc sau hạn đã công bố, kể cả khi toàn bộ thành viên đã bỏ phiếu. Vòng cũ đã đóng sớm theo quy tắc 100% trước đây cũng phải chờ hạn của nó.
- Hòa, không đủ đa số, kết quả giữ nguyên hoặc nguồn Dresscode đã thay đổi không tạo quyết định thay thế mới. Bản đang áp dụng tiếp tục có hiệu lực.
- Kết quả đủ đa số vẫn đi qua lệnh áp dụng có kiểm tra quyền, version, cơ sở thay thế và tính nguyên tử hiện hành. Không tự tạo Dresscode đã chốt khi lưu đề xuất hoặc đọc danh sách.
- Mỗi vòng thay thế mới phải hỏi toàn bộ nội dung cần thay đổi trong cùng một lượt. Với dữ liệu cũ gom kết quả từ nhiều vòng bổ sung hoặc đã đóng sớm, phải chờ hạn cũ rồi mở một vòng đầy đủ mới trong 24 giờ; không sửa hoặc chuyển phiếu lịch sử.
- Ngưỡng và số người cùng chọn một phương án được hiển thị trên giao diện. Phần trăm của phương án thay thế dùng toàn bộ thành viên làm mẫu số.

Ví dụ: nhóm 4 người cần 3; nhóm 6 người cần 4; nhóm 10 người cần 6 người chọn cùng một phương án mới. Hai người trong nhóm 10 người cùng bỏ phiếu cho một phương án vẫn không đủ.

Các phương án đã công bố tiếp tục tuân theo [quy tắc bất biến và thêm mới](POLL_OPTION_POLICY.md).
