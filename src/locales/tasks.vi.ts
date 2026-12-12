/** Trip to-dos (mock-only until the backend has tasks), Vietnamese. */
export const tasksVi = {
  title: 'Việc cần làm',
  progress: 'Đã xong {{done}}/{{total}} việc',
  localOnly:
    'Danh sách này chỉ lưu trên trình duyệt của bạn, chưa đồng bộ với cả nhóm vì máy chủ chưa hỗ trợ việc cần làm.',
  add: 'Thêm việc',
  fields: {
    title: 'Việc cần làm',
    titlePlaceholder: 'Ví dụ: Đặt vé cáp treo',
    assignee: 'Người làm',
    due: 'Hạn',
  },
  nobody: 'Chưa ai nhận',
  you: 'Bạn',
  noDue: 'Không có hạn',
  filters: { label: 'Lọc việc', open: 'Chưa xong', mine: 'Của tôi', done: 'Đã xong' },
  empty: {
    open: 'Không còn việc nào. Thêm việc mới ở trên.',
    mine: 'Bạn chưa nhận việc nào.',
    done: 'Chưa có việc nào xong.',
  },
  listLabel: 'Danh sách việc',
  complete: 'Đánh dấu xong: {{title}}',
  reopen: 'Mở lại: {{title}}',
  take: 'Tôi nhận',
  remove: 'Xoá việc: {{title}}',
  due: 'Hạn {{date}}',
  late: 'Quá hạn {{date}}',
  removed: 'Đã xoá “{{title}}”',
  failed: 'Chưa lưu được thay đổi. Thử lại nhé.',
};
