import { isApiError } from '@/lib/api/client';
import type { FormIssue } from './optimize-model';
import { reasonText } from './validation-copy';

export type Say = (vi: string, en: string) => string;
export const words =
  (language: string): Say =>
  (vi, en) =>
    language.startsWith('en') ? en : vi;
type Pair = [string, string];
const issues: Record<FormIssue, Pair> = {
  mode: ['Chọn phương tiện để tính thời gian đi.', 'Choose how you will travel.'],
  region: ['Chọn ít nhất một khu vực.', 'Choose at least one region.'],
  noDays: ['Chọn ít nhất một ngày.', 'Choose at least one day.'],
  empty: [
    'Chọn hoạt động hoặc thêm lượt ghé từ điểm đã lưu.',
    'Choose an activity or add a visit to a saved place.',
  ],
  capacity: ['Mỗi ngày được chọn tối đa 50 lượt ghé.', 'Choose up to 50 visits per day.'],
  total: [
    'Mỗi lần xếp được tối đa 100 lượt. Hãy chia thành ít ngày hơn.',
    'Choose up to 100 visits. Try fewer days.',
  ],
  window: [
    'Nhập giờ bắt đầu và kết thúc hợp lệ trong cùng ngày.',
    'Enter valid start and end times for the same day.',
  ],
  overlap: ['Các khoảng giờ rảnh không được trùng nhau.', 'Available windows cannot overlap.'],
  outside: [
    'Khung giờ phải nằm trong thời gian chuyến đi.',
    'Choose a time window within the trip.',
  ],
  duration: ['Thời lượng phải lớn hơn 0 phút.', 'Enter a positive duration in minutes.'],
  changed: [
    'Hoạt động hoặc địa điểm đã thay đổi. Hãy chọn lại.',
    'The activity or place changed. Review your selection.',
  ],
  unscheduled: [
    'Chọn cả thứ tự và giờ để xếp mục chưa có ngày.',
    'Choose order and times to schedule an undated activity.',
  ],
};
export const issueText = (issue: FormIssue, s: Say) => s(...issues[issue]);

const explanations: Record<string, Pair> = {
  NEEDS_DURATION: [
    'Thêm thời lượng ghé để xếp vào lịch.',
    'Add a visit duration to schedule this stop.',
  ],
  ADMIN_SCOPE_UNVERIFIED: [
    'Chưa xác định được tỉnh, thành của điểm này.',
    'The region of this place could not be verified.',
  ],
  OUTSIDE_SUPPORTED_REGION: [
    'Địa điểm nằm ngoài khu vực đã chọn hoặc được hỗ trợ.',
    'Outside the selected or supported regions.',
  ],
  NO_AVAILABLE_WINDOW: [
    'Không còn khoảng giờ rảnh phù hợp.',
    'There is no suitable time window left.',
  ],
  NO_FEASIBLE_INSERTION_FOUND: [
    'Không tìm được chỗ phù hợp giữa các hoạt động.',
    'No suitable gap was found between activities.',
  ],
  NOT_SELECTED_WITHIN_SEARCH_BUDGET: [
    'Chưa xếp được trong thời gian tính toán.',
    'The search ended before this visit could be placed.',
  ],
  OPENING_HOURS_UNVERIFIED: [
    'Chưa xác minh được giờ mở cửa.',
    'Opening hours have not been verified.',
  ],
  STALE_OPENING_HOURS: ['Giờ mở cửa có thể đã thay đổi.', 'Opening hours may have changed.'],
  CLOSED_FOR_DATE: ['Địa điểm đóng cửa ngày này.', 'This place is closed on this date.'],
  NO_OPEN_INTERVAL_LONG_ENOUGH: [
    'Thời gian mở cửa không đủ cho lượt ghé này.',
    'This visit does not fit within opening hours.',
  ],
  LAST_ADMISSION_PASSED: ['Đã quá giờ đón khách cuối.', 'The last admission time has passed.'],
  LAST_ADMISSION_UNVERIFIED: ['Chưa rõ giờ đón khách cuối.', 'Last admission time is unknown.'],
  START_ORIGIN_NOT_PROVIDED: [
    'Chưa tính đường đến điểm đầu.',
    'Travel to the first stop is excluded.',
  ],
  END_DESTINATION_NOT_PROVIDED: [
    'Chưa tính đường đi sau điểm cuối.',
    'Travel after the last stop is excluded.',
  ],
  START_ANCHOR_UNCHECKED: [
    'Chưa kiểm tra đường từ điểm khởi hành.',
    'Travel from your starting point is unchecked.',
  ],
  END_ANCHOR_UNCHECKED: [
    'Chưa kiểm tra đường tới điểm kết thúc.',
    'Travel to your end point is unchecked.',
  ],
  END_ANCHOR_UNREACHABLE: [
    'Không thể tới điểm kết thúc trong khung giờ.',
    'The end point cannot be reached in time.',
  ],
  ENTRANCE_UNVERIFIED: ['Chưa xác minh lối vào.', 'The entrance has not been verified.'],
  FIXED_INTERVAL_CONFLICT: ['Các hoạt động đã khóa giờ bị trùng.', 'Fixed activities overlap.'],
  UNTIMED_CONTEXT_BARRIER: [
    'Hoạt động chưa có giờ làm gián đoạn tuyến.',
    'An untimed activity interrupts this route.',
  ],
  POLICY_ESTIMATE: [
    'Thời lượng ước tính theo loại địa điểm.',
    'Duration estimated from the place category.',
  ],
  PROFILE_ESTIMATE: [
    'Thời gian đi là ước tính theo phương tiện.',
    'Travel time is estimated for this mode.',
  ],
  MISSING_COORDINATES: ['Địa điểm còn thiếu tọa độ.', 'This place has no coordinates.'],
};
export function explanation(reason: string, s: Say) {
  const key = reason.replace(/^RESULTING_PLAN_/, '');
  const pair = Object.hasOwn(explanations, key) ? explanations[key] : undefined;
  const message = pair ? s(...pair) : reasonText({ reason: key }, s('vi', 'en') === 'en');
  return key === reason ? message : s('Lịch sau khi lưu · ', 'Saved plan · ') + message;
}
export function failureText(error: unknown, s: Say) {
  if (isApiError(error)) {
    const details =
      error.details && typeof error.details === 'object'
        ? (error.details as Record<string, unknown>)
        : {};
    if (error.code === 'DSS_SCOPE_TOO_LARGE') {
      const count =
        typeof details.actual === 'number' && typeof details.limit === 'number'
          ? ' (' + details.actual + '/' + details.limit + ')'
          : '';
      return (
        s('Phạm vi quá lớn', 'The selection is too large') +
        count +
        s('. Hãy chọn ít ngày hoặc lượt ghé hơn.', '. Choose fewer days or visits.')
      );
    }
    if (error.code === 'UNSUPPORTED_DSS_SCOPE')
      return s('Chưa hỗ trợ khu vực này. Hãy chọn lại.', 'Choose a supported region.');
    if (error.status === 429) {
      const n = error.retryAfterSeconds;
      return n
        ? s(
            'Dịch vụ đang bận. Thử lại sau ' + n + ' giây.',
            'Busy right now. Try again in ' + n + ' seconds.',
          )
        : s('Dịch vụ đang bận. Vui lòng thử lại sau.', 'The service is busy. Try again later.');
    }
    if (error.status === 401) return s('Phiên đăng nhập đã hết hạn.', 'Your session has expired.');
    if (error.status === 403 || error.status === 404)
      return s(
        'Không còn quyền truy cập đề xuất này. Hãy tải lại lịch trình.',
        'Access to this suggestion has changed. Reload your itinerary.',
      );
    if (error.status === 409)
      return details.reason === 'EXPIRED'
        ? s('Đề xuất đã hết hạn. Hãy xem trước lại.', 'This preview expired. Request a new one.')
        : s(
            'Lịch trình đã thay đổi. Hãy tải lại trước khi xem đề xuất mới.',
            'Your itinerary changed. Refresh it before requesting a new preview.',
          );
    if (details.reason === 'OUTSIDE_TRIP') return issueText('outside', s);
    if (error.status === 400)
      return s(
        'Kiểm tra lại ngày, giờ và các lượt ghé đã chọn.',
        'Check the dates, times and selected visits.',
      );
    if (error.code === 'INVALID_DSS_RESPONSE')
      return s(
        'Không thể xác nhận kết quả. Hãy thử lại.',
        'The result could not be verified. Please retry.',
      );
    if (error.status === 0)
      return s('Mất kết nối. Kiểm tra mạng rồi thử lại.', 'Check your connection and try again.');
  }
  return s(
    'Dịch vụ tạm thời không phản hồi. Hãy thử lại sau.',
    'The service is not responding. Please try again later.',
  );
}
