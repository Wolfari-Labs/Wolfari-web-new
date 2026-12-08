/** Trip roles explained on the crew page, Vietnamese. */
export const crewRolesVi = {
  title: 'Ai làm được gì',
  intro: 'Mỗi người có thể giữ nhiều vai trò. Máy chủ kiểm tra quyền ở từng thao tác.',
  yours: 'Bạn',
  roles: {
    owner: {
      name: 'Chủ chuyến',
      summary: 'Người tạo chuyến, quản lý cả nhóm.',
      can: [
        'Sửa tên, ngày đi, ảnh bìa và ngân sách của chuyến',
        'Mời bạn bè, thu hồi lời mời và mời thành viên ra khỏi chuyến',
        'Chọn ai được sửa kế hoạch',
        'Bật quỹ chung và chọn thủ quỹ',
        'Kết thúc hoặc lưu trữ chuyến đi',
      ],
    },
    holder: {
      name: 'Thủ quỹ',
      summary: 'Giữ tiền của quỹ chung.',
      can: [
        'Nhận tiền vào tài khoản của mình và xác nhận tiền đã về',
        'Tạo đợt thu, sửa hoặc miễn khoản góp',
        'Duyệt hoặc từ chối khoản chi',
        'Đối soát thanh toán, hoàn tiền và chốt quỹ cuối chuyến',
        'Bàn giao quỹ cho người khác khi cần',
      ],
    },
    editor: {
      name: 'Người sửa kế hoạch',
      summary: 'Được chủ chuyến cho phép sửa kế hoạch.',
      can: [
        'Thêm, sửa, xếp lại hoạt động trong lịch trình',
        'Chọn điểm đến và sắp thứ tự đường đi',
        'Soạn danh sách hành lý và trang phục',
        'Mời thêm bạn bè vào chuyến',
      ],
    },
    member: {
      name: 'Thành viên',
      summary: 'Mọi người trong chuyến.',
      can: [
        'Xem toàn bộ lịch trình, quỹ và lịch sử thay đổi',
        'Góp quỹ, báo đã chuyển khoản và đề nghị khoản chi',
        'Tích các món hành lý được giao cho mình',
        'Rời chuyến khi không còn khoản góp dở hay đang giữ quỹ',
      ],
    },
  },
};
