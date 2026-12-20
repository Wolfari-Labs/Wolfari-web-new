import type { ValidationError, Warning } from './validation-model';

type Copy = readonly [vi: string, en: string];
const reasons: Record<string, Copy> = {
  OVERLAP: ['Hai hoạt động trùng giờ.', 'These activities overlap.'],
  ORDER_TIME_MISMATCH: [
    'Thứ tự đã lưu khác thứ tự theo giờ bắt đầu.',
    'The saved order conflicts with the start times.',
  ],
  AMBIGUOUS_ORDER: [
    'Cần xem lại thứ tự trước khi tính thời gian đi.',
    'Check the order before estimating travel time.',
  ],
  MISSING_ACTIVITY_TIME: [
    'Cần thêm giờ bắt đầu và kết thúc để kiểm tra chặng này.',
    'Add start and end times to check this leg.',
  ],
  TRAVEL_MODE_NOT_PROVIDED: [
    'Chọn phương tiện để kiểm tra thời gian di chuyển.',
    'Choose a travel mode to check travel times.',
  ],
  INSUFFICIENT_TRAVEL_TIME: [
    'Không đủ thời gian di chuyển.',
    'There is not enough time to travel.',
  ],
  STALE_ROUTE_EVIDENCE: [
    'Dữ liệu đường đi đã cũ. Thời gian chỉ để tham khảo.',
    'Route data is out of date. Times are estimates only.',
  ],
  MOCK_ROUTE_EVIDENCE: ['Chặng này dùng dữ liệu mô phỏng.', 'This leg uses simulated data.'],
  MISSING_COORDINATE: [
    'Cần thêm địa điểm có tọa độ cho chặng này.',
    'Add a location with coordinates to check this leg.',
  ],
  SUSPECT_COORDINATE: [
    'Kiểm tra lại vị trí ghim trên bản đồ.',
    'Check the pin locations on the map.',
  ],
  SNAP_TOO_FAR: [
    'Có điểm cách quá xa đường đi. Hãy kiểm tra vị trí ghim.',
    'A stop is too far from the road. Check its pin.',
  ],
  ROUTE_UNAVAILABLE: [
    'Chưa tìm được đường đi giữa hai điểm.',
    'No route was found between these stops.',
  ],
  PROVIDER_NOT_CONFIGURED: [
    'Chưa hỗ trợ phương tiện này trên chặng đã chọn.',
    'This travel mode is unavailable for this leg.',
  ],
  PROVIDER_RESPONSE_INVALID: [
    'Chưa xác nhận được thời gian từ nguồn chỉ đường.',
    'The routing estimate could not be verified.',
  ],
  PROVIDER_UNAVAILABLE: [
    'Nguồn chỉ đường tạm thời không phản hồi.',
    'The routing provider is temporarily unavailable.',
  ],
  TRAVEL_UNAVAILABLE: [
    'Dịch vụ chỉ đường tạm thời không phản hồi.',
    'The routing service is temporarily unavailable.',
  ],
  DEADLINE_EXCEEDED: [
    'Hết thời gian chờ chỉ đường. Hãy thử lại.',
    'The routing request timed out. Try again.',
  ],
  CANCELLED: ['Đã hủy kiểm tra chặng này.', 'The check for this leg was cancelled.'],
};

const errors: Record<ValidationError, Copy> = {
  expired: [
    'Kết quả đã hết hạn. Hãy kiểm tra lại lịch.',
    'These results have expired. Check the schedule again.',
  ],
  changed: [
    'Lịch đã thay đổi. Hãy kiểm tra lại sau khi tải lịch mới.',
    'The schedule changed. Check it again after refreshing.',
  ],
  invalid: [
    'Các trang kết quả không khớp. Hãy kiểm tra lại lịch.',
    'The results could not be verified. Check the schedule again.',
  ],
  input: [
    'Yêu cầu kiểm tra chưa hợp lệ. Hãy chọn lại phạm vi và thử lại.',
    'The check request was invalid. Review the selected dates and try again.',
  ],
  scope: [
    'Phạm vi vượt quá 500 hoạt động, tính cả hoạt động qua đêm. Hãy chọn một ngày ít hoạt động hơn.',
    'This selection exceeds 500 activities, including overnight visits. Choose a less busy day.',
  ],
  denied: [
    'Không thể truy cập lần kiểm tra này. Hãy tải lại lịch trình.',
    'This check is no longer accessible. Reload the itinerary.',
  ],
  unavailable: [
    'Chưa kiểm tra được lịch. Hãy thử lại sau.',
    'The schedule could not be checked. Try again later.',
  ],
  busy: [
    'Có quá nhiều yêu cầu. Vui lòng chờ một lát rồi thử lại.',
    'Too many requests. Wait a moment and try again.',
  ],
};

export function validationMessage(error: ValidationError, en: boolean) {
  return errors[error][en ? 1 : 0];
}

export function reasonText(warning: Pick<Warning, 'reason' | 'missing_ms'>, en: boolean) {
  if (warning.reason === 'INSUFFICIENT_TRAVEL_TIME' && warning.missing_ms) {
    const minutes = Math.ceil(warning.missing_ms / 60_000);
    return en
      ? 'Allow ' + minutes + (minutes === 1 ? ' more minute' : ' more minutes') + ' for travel.'
      : 'Thiếu ' + minutes + ' phút di chuyển.';
  }
  return (
    reasons[warning.reason]?.[en ? 1 : 0] ??
    (en ? 'Review this part of the schedule.' : 'Cần xem lại đoạn lịch trình này.')
  );
}
