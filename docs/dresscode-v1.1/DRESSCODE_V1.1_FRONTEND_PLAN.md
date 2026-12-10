# WOLFARI — KẾ HOẠCH FRONTEND DRESSCODE V1.1

> Cập nhật 11/12/2026: luồng quản lý Dresscode bắt buộc **Hủy → Đã hủy → Xóa**. Mọi bản chưa hủy, kể cả đã chốt, chỉ có **Hủy Dresscode** kèm xác nhận. Hủy ngừng áp dụng, rời danh sách mặc định và vẫn xem được trong **Bộ lọc → Đã hủy**. Chỉ bản đã hủy có **Xóa Dresscode**. Quyết định này thay thế mô tả ngừng/xóa bản đang áp dụng trong snapshot bên dưới.

> Cập nhật 11/12/2026: [Quy tắc phương án bình chọn](POLL_OPTION_POLICY.md) thay thế các quy định cũ về khóa sau phiếu đầu. Sau khi tạo cuộc bình chọn, phương án đã thêm không được sửa/xóa; vẫn được thêm phương án mới khi đang mở mà giữ nguyên phiếu.

> Snapshot kế hoạch. Tiến độ và bằng chứng triển khai hiện tại: [Implementation status](IMPLEMENTATION_STATUS.md).

**Ngày lập:** 09/12/2026\
**Repository đích:** `Wolfari-web-new`\
**Nhánh triển khai:** `feature/dresscode-v1.1`\
**HEAD cơ sở:** `c5799269e68f53544012d758631872058a923a39`\
**Trạng thái:** Kế hoạch triển khai; chưa thay đổi mã ứng dụng, chạy code generation, migration hoặc kiểm thử chức năng mới.\
**Cơ sở nghiệp vụ:** [writing-block.md — v1.3](../../../writing-block.md) và các quyết định bổ sung trong phiên làm việc ngày 09/12/2026. Tên nhánh/tài liệu giữ `v1.1` theo yêu cầu; không dùng tên này để quay về các quy tắc đã bị thay thế.\
**Tài liệu liên quan:** [Kế hoạch Backend](DRESSCODE_V1.1_BACKEND_PLAN.md) · [Roadmap BE–FE](DRESSCODE_V1.1_IMPLEMENTATION_ROADMAP.md).

## 1. Mục tiêu và giới hạn

Bổ sung luồng Dresscode mới vào website hiện có: một màu chính và kiểu trang phục độc lập, bốn phạm vi, nháp chung, gợi ý theo hoạt động, đề xuất bằng ảnh, bình chọn, chốt và bình chọn lại. Người xem cần trả lời nhanh ba câu: **mặc gì, màu gì, áp dụng khi nào**.

Giữ route, workspace, navigation, hệ thống token, font, component và phong cách của `Wolfari-web-new`. Chỉ nâng nội dung trang Dresscode và thêm điểm đọc hiệu lực trong lịch trình. Không lấy `Wolfari-web` cũ làm chuẩn thiết kế, không thiết kế lại sidebar, header, dashboard hay card lịch trình.

Tài liệu này là kế hoạch, không phải bằng chứng tính năng đã hoạt động. Những file/component/API ghi là “dự kiến” chưa được tạo hoặc thay đổi. Những kiểm thử ở phần sau là công việc phải thực hiện khi triển khai; hiện đều **NOT_RUN** đối với nâng cấp này.

### 1.1. Trạng thái Git dùng làm cơ sở

| Repository | Nhánh/HEAD                                                                         | Trạng thái và cách sử dụng                                                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend   | `feature/dresscode-v1.1` tại `c5799269e68f53544012d758631872058a923a39`            | Đã được tạo từ `main` đã xác minh; working tree sạch tại thời điểm khảo sát. Không chỉnh mã ứng dụng trong bước lập kế hoạch.                                   |
| Backend    | `feat/dresscode-outfit-suggestions` tại `788177c954e08f092ef75313da414e71db17bd5b` | Giữ nguyên nhánh và 30 file modified + 2 file untracked đã ghi nhận trong phiên. Kế hoạch dựa trên cả nội dung working tree liên quan; không chỉ dựa trên HEAD. |

Các thao tác đọc Git, đọc source và tính SHA-256 không xác nhận tính năng chạy được. Theo yêu cầu bổ sung, ba bản sao kế hoạch được commit vào `Wolfari-web-new/docs/dresscode-v1.1/` trên nhánh mới; các bản ở workspace root vẫn được giữ. Không commit mã ứng dụng, push, deployment, thay đổi dependency hoặc database trong bước này.

## 2. Các quyết định nghiệp vụ phải giữ

| Chủ đề                         | Quy tắc để triển khai                                                                                                                                                                                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phạm vi                        | `TRIP`, `DAY`, `SESSION`, `ACTIVITY`; ưu tiên hiệu lực hoạt động → buổi → ngày → chuyến, riêng cho từng thuộc tính.                                                                                                                                                                                              |
| Một màu chính                  | `FIXED` có đúng một màu chính/tên/HEX. `FREE` và `INHERIT` là lựa chọn có nghĩa riêng. Nhiều phương án màu để bỏ phiếu không phải bảng nhiều màu trong một phương án.                                                                                                                                            |
| Trang phục                     | `REQUIRED`, `RECOMMENDED`, `FREE`, `INHERIT`; cho tập biến thể được chấp nhận. Không có quy trình ngoại lệ cá nhân.                                                                                                                                                                                              |
| Hai nội dung                   | Màu và trang phục bình chọn độc lập; không tạo tổ hợp màu × trang phục. Đề xuất chỉ đổi một thuộc tính giữ nguyên thuộc tính còn lại.                                                                                                                                                                            |
| Đề xuất chung hỏi hai nội dung | **Chờ cả hai kết quả**. Không chốt riêng màu khi trang phục của cùng đề xuất chưa có kết quả. Áp dụng mọi thuộc tính muốn đổi trong một lần xác nhận nguyên tử.                                                                                                                                                  |
| Một nội dung thiếu kết quả     | Giữ kết quả đã sẵn sàng ở trạng thái chờ; chỉ mở vòng mới cho câu hỏi còn thiếu. Không bỏ hoặc tự áp dụng phần đã có kết quả.                                                                                                                                                                                    |
| Quyền                          | Chủ chuyến chốt mọi quy ước. Plan Editors quản lý nháp chung, mở/hủy bình chọn. Thành viên hiện tại được thêm phương án/ảnh trước phiếu đầu tiên theo phạm vi quyền được backend trả về.                                                                                                                         |
| Kết thúc để chốt               | Đã tới hạn **hoặc** 100% thành viên đủ điều kiện đã bỏ phiếu. Không có ngưỡng tham gia/đồng thuận tối thiểu.                                                                                                                                                                                                     |
| Đạt 100% trước hạn             | Không tự đóng. Vẫn OPEN, vẫn cho đổi phiếu; chủ chuyến nhấn xác nhận thì backend kiểm tra lại dưới lock. Hết hạn là ranh giới chấm dứt quyền bỏ phiếu.                                                                                                                                                           |
| Phương án được chốt            | Chỉ phương án có số phiếu hợp lệ cao nhất; hòa thì chủ chuyến chọn một phương án đồng dẫn đầu hoặc mở bình chọn lại. Không chốt phương án ít phiếu hơn.                                                                                                                                                          |
| Không có phiếu                 | Không có phương án thắng. Proposal chỉ đổi một thuộc tính có thể mở vòng mới hoặc chủ chuyến dùng Lưu ngay nếu không ghi đè nội dung đã được bình chọn trước đó. Common proposal hai nội dung không dùng direct fallback cho phần thiếu; giữ kết quả đã sẵn sàng và mở vòng mới chỉ hỏi phần thiếu.              |
| Thành viên khi OPEN            | Tập thành viên hiện tại; người mới được tham gia, phiếu của người đã rời chuyến bị loại khỏi tally hiện hành.                                                                                                                                                                                                    |
| Khi CLOSED                     | Snapshot cố định. Hết hạn dùng cutoff là hạn đã công bố; kết thúc sớm dùng instant backend xử lý xác nhận của chủ chuyến. Thay đổi thành viên sau cutoff không sửa kết quả đã đóng.                                                                                                                              |
| Tính lại trước xác nhận        | Nếu mất điều kiện 100% do có thành viên mới hoặc thay đổi hợp lệ khác, từ chối kết thúc sớm, refetch và giải thích ngắn. Không coi dữ liệu vừa hiện trên FE là thẩm quyền chốt.                                                                                                                                  |
| Khóa phương án                 | Phiếu đầu ở bất kỳ câu hỏi nào khóa toàn round, kể cả câu hỏi còn 0 phiếu, gồm chữ, ảnh, biến thể, mức yêu cầu và phạm vi; không có ngoại lệ sửa lỗi chữ trong lần phát hành này. Voter rời nhóm/tally về 0 không mở khóa. Thay đổi phải tạo vòng/phiên bản mới; phiếu cũ giữ trong lịch sử, không chuyển phiếu. |
| Nguồn xác nhận                 | Theo **từng thuộc tính**. Thuộc tính chốt trực tiếp được chủ chuyến sửa và thông báo; thuộc tính đã chốt qua vote phải bình chọn lại. Không dùng xóa/tạo mới/ghi đè cấp dưới để vượt quy tắc.                                                                                                                    |
| Bản thay thế                   | Mỗi scope có một đề xuất thay thế chung đang xử lý. Bản đang hiệu lực tiếp tục áp dụng tới khi bản mới được chủ chuyến xác nhận; hủy đề xuất không làm mất bản cũ.                                                                                                                                               |
| Buổi                           | Mỗi hoạt động thuộc tối đa một buổi theo phân loại đã xác nhận; hệ thống gợi ý, người có quyền chuẩn bị lựa chọn. Hoạt động chưa có giờ và chưa được gán thì chưa thuộc buổi nào; không tự gán buổi sáng vì thiếu dữ liệu.                                                                                       |
| Phạm vi chọn một phần          | Với DAY/SESSION, hiệu lực là giao của danh sách được chọn và hoạt động hiện thuộc ngày/buổi đó. Chuyển hoạt động sang ngày/buổi khác làm mất quy tắc ngày/buổi cũ, theo phạm vi đích. Dresscode ACTIVITY vẫn theo đúng itinerary item/lần ghé.                                                                   |
| Ảnh                            | Tham khảo; nhiều ảnh một phương án; ảnh thành viên được đưa trực tiếp trước phiếu đầu tiên. Không suy giới tính, mức bắt buộc hoặc màu chính từ ảnh.                                                                                                                                                             |
| Giới hạn ảnh dự kiến           | Engineering default đã thống nhất cho phần mới: tối đa **6 ảnh/phương án**, JPEG/PNG, tối đa **2 MiB/ảnh**. Đây là giới hạn dự kiến, không phải năng lực sáu ảnh đang có. Không suy ra giới hạn sáu phương án bình chọn.                                                                                         |
| Giới hạn phương án ban đầu     | Dùng lại giới hạn kỹ thuật hiện có tối đa **10 phương án/câu hỏi** theo BE-13, không coi đây là quyết định nghiệp vụ mới của người dùng. Sau khóa yêu cầu chờ/vòng mới; không bổ sung quota riêng theo thành viên, dedup, inbox vòng sau, tự nhóm ảnh hoặc hàng duyệt trước đăng.                                |
| Xử lý ảnh không phù hợp        | Thành viên có thể báo cáo; chỉ chủ chuyến được ẩn asset minh họa không phù hợp với audit và placeholder. Không sửa chữ, option hoặc phiếu, không xóa evidence và không dùng moderation làm quyền sửa nội dung đã khóa.                                                                                           |
| Thư viện                       | Có thể rỗng ở lần phát hành đầu. Chọn ảnh tải lên/nhập tay vẫn phải hoạt động.                                                                                                                                                                                                                                   |
| Sự phù hợp                     | Chủ chuyến rà soát; chỉ hiển thị cảnh báo có căn cứ. Không giả lập bộ máy phán đoán thẩm mỹ hoặc tự sửa kết quả để “phù hợp”.                                                                                                                                                                                    |
| Dữ liệu cũ                     | Quy ước legacy đã chốt không bị tự sửa. Poll legacy chưa chốt được hủy theo quy trình chuyển đổi, giữ lịch sử và chuẩn bị typed draft để rà soát. Không suy mô tả mơ hồ thành REQUIRED.                                                                                                                          |

Các quyết định trên có ưu tiên hơn những ví dụ cũ trong test/mock hiện tại. Không dùng nội dung fixture như “tông màu: vàng, trắng, be” để tái đưa phối nhiều màu vào chức năng tạo mới.

## 3. Hiện trạng frontend đã quan sát

### 3.1. Route, workspace và màn hình

| Module          | Hiện trạng quan sát                                                                                           | Hướng xử lý                                                                                | Nguồn                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Routing         | Đã có `/app/trips/:tripId/dress-code`, lazy-load `DressCodePage`.                                             | Giữ route; nâng page hiện có làm entry cho workflow mới.                                   | [router.tsx](../../src/app/router.tsx), route `dress-code`.                                                                               |
| Workspace       | Tab `dress-code` dùng `Shirt`, ở nhóm lập kế hoạch. Sidebar desktop có chế độ thu gọn; mobile là thanh ngang. | Không thêm một chức năng Theme hoặc một tab Dresscode thứ hai.                             | [trip-workspace-page.tsx](../../src/features/trips/pages/trip-workspace-page.tsx), `TABS`, `Sidebar`, `visibleTabs`, `TripWorkspacePage`. |
| Trang Dresscode | Photo-card grid, lọc ALL/TRIP/DAY/ACTIVITY, CRUD qua Plan.                                                    | Nâng riêng nội dung trang thành danh sách phẳng có trạng thái/poll; giữ ngôn ngữ thiết kế. | [dress-code-page.tsx](../../src/features/plan/pages/dress-code-page.tsx), `DressCodePage`, `LookCard`.                                    |
| Quyền hiện tại  | `canEdit` lấy từ `plan.permissions.can_edit` và `dress_codes_write`; editor có sửa/xóa.                       | Tách quyền soạn, thêm option, vote, chốt; owner-only cho chốt và bảo vệ theo provenance.   | Cùng file, `DressCodePage`, `LookCard`.                                                                                                   |
| Form            | Ba scope; tên/mô tả, một ảnh; không có nháp workflow, typed mode màu/đồ, poll.                                | Tận dụng bố cục, grouping hoạt động, Field và preview ảnh; thay submit/data model.         | [dress-code-dialog.tsx](../../src/features/plan/components/dress-code-dialog.tsx), `DressCodeDialog`, `DressForm`.                        |
| Lịch trình      | `ActivityRow` có title/time/place/description/warnings, DnD và nút complete/edit/move/delete.                 | Thêm chip Dresscode đọc hiệu lực, không đổi card hoặc luồng DnD.                           | [day-plan.tsx](../../src/features/plan/components/day-plan.tsx), `ActivityRow`, `DayPlan`.                                                |
| Tổng quan       | Overview tái dùng dữ liệu Plan; chưa phải một màn hình quản lý Dresscode thứ hai.                             | Chỉ thêm liên kết/tóm tắt nhỏ nếu cần; cùng effective projection với lịch trình.           | [overview-page.tsx](../../src/features/trips/pages/overview-page.tsx).                                                                    |

### 3.2. Data layer, gợi ý, ảnh và kiểm thử hiện có

| Module          | Hiện trạng quan sát                                                                                                        | Điểm cần xử lý                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Plan contract   | `DressCode` được lấy từ generated `plan.ts`; scope chỉ TRIP/DAY/ACTIVITY, dữ liệu tên/mô tả/ảnh legacy.                    | Không thêm modes bằng cách nhét vào `description`; dùng contract Dresscode mới.                                        |
| Repository      | `PlanRepository` có `createDressCode`, `updateDressCode`, `deleteDressCode`, `uploadDressCodeImage`, `dressCodeImage`.     | Giữ tương thích đọc legacy; không để các đường update/delete cũ vượt luật đã vote.                                     |
| Query           | `usePlanWrite` đọc Plan version và invalidate Plan khi kết thúc; `useSaveDressCode` upload rồi attach.                     | Workflow mới cần scope/question/membership revisions và đối soát kết quả chưa rõ; không chỉ tái dùng một Plan version. |
| Client          | `apiRequest`/`apiBlob`, same-origin `/api/v1`, access token trong memory, refresh single-flight khi 401.                   | Tái sử dụng; không thêm fetch trực tiếp trong component.                                                               |
| Mock            | `createMockPlanRepository` có bộ dữ liệu và CRUD riêng; mock crew dựa trên mock trips.                                     | Mock workflow mới phải chia sẻ member/Plan state, phản ánh vào/rời nhóm và chuyển hoạt động.                           |
| Gợi ý local     | `dress-ideas.ts` suy vùng/tháng, keyword thành phố; `DressIdeasPicker` dùng cả Plan cho scope không phải ACTIVITY.         | Không coi đó là nguồn xác thực cho quy ước mới; chỉ dùng gợi ý có ngữ cảnh hoạt động phù hợp.                          |
| Palette từ chữ  | `splitPalette` bóc màu từ mô tả; `ideaText` hiện có thể sinh chuỗi nhiều màu.                                              | Chỉ giữ như hiển thị nội dung legacy nếu cần; official single color phải là field có kiểu.                             |
| Gợi ý server cũ | `SuggestionsPanel.add` gọi apply, tạo DressCode ngay vào Plan.                                                             | Dresscode mới “Dùng gợi ý” chỉ điền draft/option; không dùng callback apply cũ để chốt. Packing giữ hành vi hiện có.   |
| Ảnh             | `FilePreview`, `DressImage`, `DressCover` có object URL cleanup, ảnh private bằng Blob; upload hiện JPEG/PNG tối đa 2 MiB. | Mở rộng asset theo option, tối đa sáu ảnh như default mới; nhãn tham khảo và ownership/access do BE xác nhận.          |
| Generated       | `generated/README.md` ghi ref `a1fa74d`; chưa có module generated dresscode.                                               | Chốt OpenAPI mới rồi regenerate, kiểm provenance thực của nguồn như phần 9.                                            |
| Tests           | Vitest + Testing Library/jsdom trong `vite.config.ts`; đã có dresscode/ideas/suggestions/itinerary/workspace tests.        | Mở rộng semantic workflow; không coi jsdom là bằng chứng responsive/browser hoặc live BE.                              |

Nguồn đọc chính:

- [plan-repository.ts](../../src/features/plan/plan-repository.ts): `DressCodeInput`, `PlanRepository`, `dressBody`, `createApiPlanRepository`.
- [plan-repository.mock.ts](../../src/features/plan/plan-repository.mock.ts): `createMockPlanRepository`.
- [queries.ts](../../src/features/plan/queries.ts): `usePlanWrite`, `useSaveDressCode`, `useDeleteDressCode`, `useDressCodeImage`, `usePreviewSuggestions`, `useApplySuggestions`.
- [repositories.tsx](../../src/app/repositories.tsx): `Repositories`, `createRepositories`, `RepositoriesProvider`.
- [client.ts](../../src/lib/api/client.ts): `apiRequest`, `apiBlob`, `ApiError`, `refreshSession`.
- [dress-ideas.ts](../../src/features/plan/dress-ideas.ts), [dress-ideas-picker.tsx](../../src/features/plan/components/dress-ideas-picker.tsx), [dress-style.ts](../../src/features/plan/dress-style.ts).
- [suggestions-dialog.tsx](../../src/features/plan/components/suggestions-dialog.tsx): `SuggestionsButton`, `SuggestionsPanel.add`.
- [dress-image.tsx](../../src/features/plan/components/dress-image.tsx): `FilePreview`, `DressImage`, `DressCover`.

## 4. Phương án UI/UX trên website hiện có

### 4.1. Thành phần và token tái sử dụng

| Thành phần                                                                        | Cách dùng                                                                                                                                                   |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Button](../../src/components/ui/button.tsx)                                      | Giữ button tròn, variants primary/outline/ghost/danger, loading và disabled. Các hành động Lưu/Tạo bình chọn/Chốt có nhãn rõ.                               |
| [Field/Input/Textarea](../../src/components/ui/input.tsx)                         | Giữ label, hint/error, `aria-describedby`, `aria-invalid`; không dùng placeholder thay label.                                                               |
| [DialogContent](../../src/components/ui/dialog.tsx)                               | Mobile bottom sheet hiện có, tối đa `92dvh`; desktop dialog. `variant="panel"` cho form/chi tiết nhiều nội dung; body cuộn, footer hành động luôn đọc được. |
| [Badge/Skeleton](../../src/components/ui/card.tsx)                                | Badge ngắn cho status/mức ràng buộc; skeleton đúng vùng đang tải.                                                                                           |
| [DropdownMenu](../../src/components/ui/dropdown-menu.tsx)                         | Menu ba chấm cho sửa/bình chọn lại/ngừng/hủy; không tạo các nút nổi riêng cho mọi hành động.                                                                |
| [ErrorState/EmptyState](../../src/components/ui/states.tsx)                       | Dùng error envelope đã dịch, correlation ID và nút thử lại. Phân biệt chưa có Dresscode với lỗi không đọc được.                                             |
| [Toaster](../../src/components/ui/toaster.tsx)                                    | Báo thành công ngắn; thông báo nghiệp vụ quan trọng vẫn hiện tại màn hình liên quan.                                                                        |
| [PlanConflictNotice](../../src/features/plan/components/plan-conflict-notice.tsx) | Tái dùng mẫu trình bày lỗi version; workflow có message riêng cho member/question/scope revision.                                                           |
| [Token CSS](../../src/styles/index.css)                                           | Giữ `bg-surface`, `bg-background`, `text-ink`, primary xanh, cream, tone trạng thái, Be Vietnam Pro/Fraunces, radius/shadow và dark mode.                   |

Không tạo palette giao diện mới. HEX của trang phục là dữ liệu, được phép inline `backgroundColor`; không dùng dữ liệu này làm màu chữ/nền trạng thái của toàn giao diện.

### 4.2. Danh sách quản lý: phẳng, ít chữ

Desktop dùng một danh sách/bảng gọn; từng dòng gồm ảnh nhỏ hoặc Shirt, tên, phạm vi, swatch, nhãn kiểu đồ, trạng thái/tiến độ và menu. Không đưa gallery ảnh lớn vào mỗi dòng. Trên mobile, cùng dữ liệu thành dòng hai/ba hàng, không ép người dùng cuộn ngang bảng nhiều cột.

“Chờ thay thế” là bộ lọc/nhãn của bản chính thức đang có một đề xuất mới. Không tạo trạng thái mâu thuẫn với DRAFT/OPEN/CLOSED/CONFIRMED của backend. Khi một quy ước đang áp dụng có bản thay thế, dòng chính vẫn nói rõ nội dung hiện hành; bản mới chỉ xuất hiện là đang chuẩn bị/chờ chốt.

```text
Trang phục                                             [+ Tạo]
[Đã chốt] [Bình chọn 2] [Nháp] [Chờ thay thế]
[Phạm vi v] [Ngày v] [Tìm Dresscode, hoạt động...]

Tên                   Phạm vi       Màu      Trang phục       Trạng thái        ⋯
▣ Đại Nội             Ngày 1 · ĐN    Tự do    Áo dài           Đã chốt
                                             Bắt buộc
♧ Màu nhóm            Cả chuyến     ● Tím    Theo quy ước     8/12 · còn 2 giờ
▣ Áo nhóm             Ngày 2        ● Vàng   Áo thun          Có bản thay thế
```

```text
Mobile
Trang phục                                  [+ Tạo]
[Đã chốt] [Bình chọn] [Nháp] [Thay thế]
[Lọc] [Tìm...]

▣ Đại Nội                                     ⋯
  Ngày 1 · Đại Nội         [Đã chốt]
  Shirt Áo dài · Bắt buộc   Màu: Tự do

● Màu nhóm                                    ⋯
  Cả chuyến                8/12 · còn 2 giờ
```

### 4.3. Tạo mới và xem trước

Tạo từ hoạt động thì điền sẵn ACTIVITY và occurrence tương ứng. Tạo từ trang Dresscode mặc định bắt đầu với lựa chọn phạm vi rõ; không gán mẫu áo dài toàn chuyến chỉ vì tên chuyến có Huế. Chọn scope rộng mặc định toàn phạm vi; “Chỉ một số hoạt động” mở danh sách lựa chọn khi cần.

Hai vùng “Màu” và “Trang phục” độc lập. Khi đang chỉnh sửa, thuộc tính không thay đổi tự giữ nguyên; không biến “Giữ nguyên” thành mode thứ tư cạnh FREE/INHERIT/FIXED. Với tạo mới cấp dưới, “Theo quy ước chung” hiển thị giá trị đang có, ví dụ “Theo ngày 1 · Tím”.

```text
Tạo Dresscode / Đề xuất thay đổi                         [×]
[Cả chuyến] [Ngày] [Buổi] [Hoạt động]
[Ngày/buổi/hoạt động]
[Toàn phạm vi] [Chỉ một số hoạt động v]

Màu           [Theo chung] [Chọn màu ● #6F4BA3] [Tự do]
Trang phục    [Theo chung] [Khuyến khích] [Bắt buộc] [Tự do]
[Tên kiểu đồ]             [Biến thể được chấp nhận +]
[Ảnh tham khảo +]         [Dùng gợi ý]

[Xem trước: 3 hoạt động · thay yêu cầu áo nhóm v]
[Lưu nháp] [Lưu ngay] [Tạo bình chọn]
```

Lưu ngay chỉ xuất hiện/khả dụng cho chủ chuyến, khi không vượt quy ước từng được nhóm bình chọn và không chuyển vòng đang nhận phiếu sang chốt trực tiếp. Form hiển thị thao tác đúng với nguồn từng thuộc tính; không chỉ khóa cả đối tượng theo một `source` tổng.

### 4.4. Bình chọn và kết quả hai nội dung

```text
Bình chọn · Đại Nội                  8/12 hoàn tất · còn 2 giờ
Màu
(●) ● Tím             5 phiếu
( ) ● Vàng            3 phiếu
( ) Tự do màu         0 phiếu

Trang phục
(●) [ảnh] Áo dài · Bắt buộc
          Truyền thống / Cách tân              6 phiếu
( ) [ảnh] Sơ mi · Khuyến khích                 2 phiếu

[Lưu phiếu / Đổi phiếu]
Owner: [Chốt kết quả — chưa đủ điều kiện]
```

Khi đủ 100% trước hạn, không chuyển sang CLOSED trên frontend. Người dùng vẫn có thể đổi phiếu trong lúc OPEN; chủ chuyến có thể yêu cầu xác nhận, và server sẽ kiểm tra lại điều kiện tại instant xử lý. Nếu có thành viên mới chưa vote, nút không còn khả dụng sau refetch; thao tác gửi từ giao diện cũ phải bị backend từ chối an toàn.

```text
Đề xuất hỏi cả màu và trang phục          Chờ đủ kết quả
Màu          ● Tím · 5 phiếu              Đã có kết quả
Trang phục   Không có phiếu hợp lệ        Chưa có kết quả

[Mở lại bình chọn trang phục]
[Chốt Dresscode — chưa khả dụng]
Màu và trang phục sẽ được áp dụng cùng lúc.
```

Kết quả màu ở ví dụ trên là snapshot của vòng đã đóng. Vòng bổ sung chỉ hỏi trang phục, tính thành viên hiện tại cho vòng mới; không chuyển phiếu cũ sang vòng đó. Một đề xuất chỉ đổi màu không phải chờ một cuộc bình chọn trang phục không tồn tại.

### 4.5. Chi tiết và thay thế

```text
Đại Nội · Ngày 1 · Đã chốt                               [⋯] [×]
Shirt Áo dài                          [Bắt buộc]
Màu: Tự do
Áp dụng: Đại Nội · 09:00

[ảnh] [ảnh] [ảnh]                      Ảnh tham khảo
Biến thể: Truyền thống · Cách tân
[Nguồn quy ước v] [Lưu ý chuẩn bị v] [Lịch sử bình chọn v]
```

```text
Đang áp dụng
● Tím · Áo thun nhóm

Đề xuất thay đổi
Màu          ● Vàng                     Đã có kết quả
Trang phục   Áo dài / Sơ mi              Cần bình chọn lại

[Bình chọn lại trang phục] [Hủy đề xuất]
[Áp dụng thay đổi — chưa khả dụng]
```

Ngừng áp dụng mở preview quy ước sẽ quay về kế thừa. Với nội dung từng chốt qua vote, đây là đề xuất thay đổi cần lấy phiếu; không phải nút xóa ngay.

### 4.6. Icon, responsive và accessibility

| Icon Lucide dự kiến        | Ý nghĩa                                  |
| -------------------------- | ---------------------------------------- |
| `Shirt`                    | Trang phục, mở chi tiết trong lịch trình |
| `Palette`                  | Màu, kèm swatch và tên/HEX               |
| `Clock3`                   | Hạn bình chọn, thời gian áp dụng         |
| `Check`                    | Lựa chọn hiện tại/đã xác nhận            |
| `Lock`                     | Nội dung đã khóa, quyền xem              |
| `ImagePlus`                | Thêm ảnh                                 |
| `Sparkles`                 | Gợi ý tham khảo                          |
| `MoreHorizontal`           | Menu dòng                                |
| `Pencil`, `Plus`, `Trash2` | Sửa nháp, tạo/thêm, hủy/gỡ theo ngữ cảnh |

Tiếp tục dùng `lucide-react` đã có; kiểm tra export khi typecheck. Không thêm icon font hoặc dependency UI mới.

- Desktop: giữ khoảng nội dung và typography của trang hiện tại; danh sách dễ quét, panel không che mất khả năng hiểu scope.
- Mobile: dùng bottom sheet từ `DialogContent`, body cuộn; các trường tuần tự, footer không bị bàn phím che. Gallery mở ảnh theo nhu cầu.
- Form không có bước bắt buộc chỉ để chọn ảnh; thư viện rỗng hoặc thiếu ảnh không cản nhập tay.
- Radio/checkbox native có label; nhóm chọn màu/kiểu đồ có `fieldset/legend`.
- Swatch có tên/HEX, viền nhìn thấy với màu trắng/đen; không truyền nghĩa bằng màu đơn thuần.
- Icon-only có accessible name; hành động quan trọng có nhãn bằng chữ. Tooltip chỉ bổ sung, không thay nội dung bắt buộc.
- Dialog phải giữ focus trap, Escape, focus return của primitive; cảnh báo không chỉ xuất hiện khi hover.
- Giữ focus-visible, reduced motion, dark mode. Không tự đổi token vì một ảnh/phương án có màu khó nhìn.
- Cập nhật aria-live ngắn cho kết quả vote, lỗi quyền/điều kiện chốt; không đọc lại countdown mỗi giây.
- Kiểm tra 360/390/768/1440 px và zoom 200% trong browser khi triển khai; jsdom không chứng minh các tiêu chí này.

## 5. Cấu trúc mã nguồn dự kiến

Giữ entry route [features/plan/pages/dress-code-page.tsx](../../src/features/plan/pages/dress-code-page.tsx), chuyển phần workflow sang feature độc lập để không tiếp tục làm phình `PlanRepository`.

```text
src/features/dresscode/
  dresscode-repository.ts
  dresscode-repository.mock.ts
  dresscode-model.ts
  dresscode-queries.ts
  components/
    dresscode-board.tsx
    dresscode-row.tsx
    dresscode-editor.tsx
    scope-picker.tsx
    color-field.tsx
    outfit-field.tsx
    reference-gallery.tsx
    outfit-suggestions.tsx
    photo-proposal-dialog.tsx
    color-ballot.tsx
    outfit-ballot.tsx
    decision-panel.tsx
    dresscode-detail.tsx
    replacement-preview.tsx
    effective-dresscode-chip.tsx
```

Đây là phân chia trách nhiệm dự kiến, có thể gộp component nhỏ khi triển khai. Không cần một page route mới cho từng FE-01…FE-10; đó là các khả năng trong trang/panel hiện có.

Các thay đổi chung:

1. Thêm `DresscodeRepository` vào [app/repositories.tsx](../../src/app/repositories.tsx), có implementation API/mock cùng interface.
2. Dùng type từ OpenAPI đã thống nhất; adapter view model chỉ phục vụ trình bày, không tự bổ sung luật tally/hiệu lực.
3. Giữ đọc legacy có kiểm soát trong Plan; loại mọi đường sửa/xóa/apply cũ có thể vượt owner/provenance guard.
4. Bổ sung locale `dresscode.vi.ts`/`dresscode.en.ts` và ghép vào [vi.ts](../../src/locales/vi.ts)/[en.ts](../../src/locales/en.ts), hoặc mở rộng namespace hiện tại nếu tránh được trùng nghĩa.
5. Mock dùng chung trip/member/Plan state với các repository hiện có. Không tái tạo một danh sách thành viên độc lập trong dresscode mock.

## 6. Danh mục triển khai FE-01 đến FE-10

Mức độ: S nhỏ, M vừa, L lớn; là độ phức tạp tương đối, không phải cam kết thời gian. Phụ thuộc backend được mô tả theo khả năng hợp đồng; mã công việc backend và thứ tự phát hành được đối chiếu tại [Roadmap](DRESSCODE_V1.1_IMPLEMENTATION_ROADMAP.md).

### FE-01 — Quản lý Dresscode

**Ưu tiên:** P0 · **Độ phức tạp:** M.

- **Hiện tại:** `DressCodePage` dùng `LookCard` photo grid, ba scope, dữ liệu `plan.dress_codes`; chưa có board draft/poll/replacement.
- **Mục tiêu:** Danh sách phẳng theo wireframe phần 4, lọc status/scope/ngày/tìm kiếm. Bản đang áp dụng và đề xuất đang xử lý được phân biệt rõ; một scope không hiện hai bản như cùng có hiệu lực.
- **File dự kiến:** page entry hiện tại; `dresscode-board.tsx`, `dresscode-row.tsx`, `dresscode-model.ts`, `dresscode-queries.ts`, locale.
- **Dữ liệu cần:** danh sách quy ước/đề xuất/poll; active/pending relationship; scope; modes; per-attribute effective summary; action permissions; cursor nếu contract phân trang.
- **Phụ thuộc:** contract read workflow từ BE-01/02 và effective resolver BE-04; mapping legacy BE-15 trước cutover. Task này bao gồm nền tảng repository/query, không cần chờ các màn hình khác.
- **Rủi ro:** coi active+pending là hai official rows; dùng fixture fallback khi API lỗi; lọc ngày sai timezone; bỏ quên SESSION.
- **Tests:** status/scope/day/search; một active với một pending; scope không có hoạt động; legacy chưa rõ; 403/404/network/refetch; empty khác error.
- **Nghiệm thu:** board đọc đúng cùng nguồn với detail/itinerary, không lộ hành động chốt cho non-owner, không đưa bản nháp vào hiệu lực.

### FE-02 — Tạo Dresscode, lưu nháp và chốt trực tiếp

**Ưu tiên:** P0 · **Độ phức tạp:** L.

- **Hiện tại:** `DressForm` chỉ có tên/mô tả/ảnh/scope và submit CRUD.
- **Mục tiêu:** scope đầy đủ, subset, một buổi/hoạt động, hai nhóm modes, biến thể, gallery, preview tác động, nháp chung. Từ activity điền đúng itinerary occurrence.
- **File dự kiến:** nâng/điều phối `dress-code-dialog.tsx`; `dresscode-editor.tsx`, `scope-picker.tsx`, `color-field.tsx`, `outfit-field.tsx`, `reference-gallery.tsx`.
- **Dữ liệu/API:** create/update typed draft; preview effective/impact; direct confirm; scope/Plan revisions; quyền soạn và xác nhận; xuất xứ từng thuộc tính.
- **Phụ thuộc:** FE-01; BE-03/04/05/06 về scope/preview, source/owner và nháp chung.
- **Rủi ro:** gán màu từ description; quên giữ thuộc tính không đổi; Lưu ngay vượt voted ancestor; stale subset/Plan; upload thành công nhưng attach chưa thành công.
- **Tests:** áo dài REQUIRED + FREE color; FIXED color + FREE outfit; kế thừa chưa có nguồn; HEX hợp lệ/không hợp lệ; save/reopen draft; sửa chung có conflict; editor soạn nhưng không chốt; owner direct save được phép; không chuyển poll OPEN sang direct.
- **Nghiệm thu:** mọi field có nghĩa được ghi rõ, đúng một main color, các thuộc tính độc lập, preview không tự thay đổi Plan; chỉ backend success mới hiện official.

### FE-03 — Gợi ý trang phục

**Ưu tiên:** P1 · **Độ phức tạp:** M.

- **Hiện tại:** local presets dựa keyword/vùng/tháng và server suggestions cũ có nút apply trực tiếp.
- **Mục tiêu:** ảnh/tên ngắn theo các hoạt động thực thuộc scope; chọn nhanh chỉ điền draft/option. Tách gợi ý màu, kiểu đồ và lưu ý. Thiếu căn cứ thì nhập tay; library rỗng vẫn sử dụng được.
- **File dự kiến:** `outfit-suggestions.tsx`; chỉnh `dress-ideas-picker.tsx`, `dress-ideas.ts`, `suggestions-dialog.tsx` ở nhánh Dresscode; giữ Packing không đổi.
- **Dữ liệu/API:** recommendation theo scope/selected activity IDs/Plan version; warnings/reasons có căn cứ; asset references; expiry/TTL nếu được BE áp dụng.
- **Phụ thuộc:** FE-02; BE-14 và asset contract BE-12. Picker gợi ý đọc ảnh từ contract.
- **Rủi ro:** mặc định áo dài từ tên Huế; weather theo mùa bị trình bày như forecast; gợi ý DAY lấy nhầm cả chuyến; apply recommendation cũ trở thành đường chốt thứ hai.
- **Tests:** DAY chỉ hoạt động trong ngày, subset đúng; ACTIVITY theo occurrence; biển chưa xác nhận bơi; thiếu data/library; stale response sau đổi scope; chọn gợi ý không tạo official.
- **Nghiệm thu:** không tự nâng gợi ý/lưu ý thành REQUIRED; chủ chuyến tự rà soát với warning có căn cứ; không cần AI tạo ảnh hay nhận biết màu chuẩn.

### FE-04 — Thành viên đề xuất bằng ảnh

**Ưu tiên:** P1 · **Độ phức tạp:** M.

- **Hiện tại:** upload một ảnh lên legacy DressCode qua form của Plan editor.
- **Mục tiêu:** thành viên gửi tên/mô tả và nhiều ảnh tham khảo vào một phương án trước phiếu đầu tiên. Tối đa sáu ảnh/phương án, JPEG/PNG ≤2 MiB/ảnh theo default mới; một ảnh không tự tạo một option mới.
- **File dự kiến:** `photo-proposal-dialog.tsx`, `reference-gallery.tsx`, mở rộng/reuse `FilePreview`, asset hooks trong feature mới.
- **Dữ liệu/API:** staged asset IDs; attach/detach theo option; permission current member; upload/commit status; immutable option version/lock; library read có thể trả rỗng.
- **Phụ thuộc:** FE-02; BE-12/13 về asset và member contribution, cùng guard khóa phương án BE-08.
- **Rủi ro:** duplicate submission do upload/attach retry; ảnh bị đọc ngoài membership; ảnh khác màu bị hiểu sai; file đến trong lúc người khác bỏ phiếu đầu tiên.
- **Tests:** 1–6 ảnh, ảnh thứ bảy, sai MIME/size, retry upload/attach, xóa file trước submit, member rời chuyến, lock race, unauthorized asset, object URL revoke, ảnh nhiều màu với FREE color; sửa/thêm/thay ảnh sau lock bị từ chối; owner ẩn ảnh vi phạm giữ placeholder/audit/chữ/phiếu, non-owner không được ẩn.
- **Nghiệm thu:** không cần organizer duyệt trước; option chỉ được thêm khi BE chấp nhận trước lock; ảnh luôn có nhãn tham khảo, không quy định giới tính hoặc mức ràng buộc. Sau lock chỉ có owner moderation ẩn asset không phù hợp, không đổi nội dung.

### FE-05 — Bình chọn màu

**Ưu tiên:** P0 · **Độ phức tạp:** M.

- **Hiện tại:** chưa có ballot workflow trong new-web.
- **Mục tiêu:** radio option swatch/tên/HEX hoặc FREE/INHERIT, phiếu của tôi, số phiếu. Cho vote/đổi phiếu khi OPEN và còn hạn; giữ independent dimension.
- **File dự kiến:** `color-ballot.tsx`, `dresscode-model.ts`, `dresscode-queries.ts`, locale.
- **Dữ liệu/API:** color question/round; options typed; vote; valid tally; my vote; current eligibility; server now/deadline; lock status.
- **Phụ thuộc:** FE-01; BE-07/08/09 về câu hỏi/phiếu, khóa phương án và current-member tally.
- **Rủi ro:** dùng màu trắng như FREE; biểu diễn nhiều màu một option; dùng member query cũ của workspace để quyết định eligibility; timer FE cho bỏ phiếu sau deadline.
- **Tests:** fixed/free/inherit; vote/change; vote exactly cutoff; mới vào nhóm, người rời nhóm; phiếu người rời bị loại khi OPEN; CLOSED snapshot không đổi; stable idempotent retry.
- **Nghiệm thu:** một main color/option; không có tổ hợp màu × đồ; không tự chốt; kết quả/tally sau response là nguồn chính thức.

### FE-06 — Bình chọn trang phục

**Ưu tiên:** P0 · **Độ phức tạp:** M.

- **Hiện tại:** photo card chỉ đọc một mô tả legacy; chưa có mode/variants/vote.
- **Mục tiêu:** option ảnh + nhãn kiểu đồ + REQUIRED/RECOMMENDED/FREE/INHERIT + tập biến thể. Gallery mở khi cần; không buộc chọn theo giới tính. Cùng proposal có thể hỏi hai nội dung nhưng không sinh cross-product options.
- **File dự kiến:** `outfit-ballot.tsx`, `reference-gallery.tsx`, `photo-proposal-dialog.tsx`, locale.
- **Dữ liệu/API:** garment question/round/options/assets/variants; mode và vote riêng.
- **Phụ thuộc:** FE-01; BE-07/08/09 và typed garment contract. Asset contract BE-12 cung cấp phần ảnh khi khả dụng; ballot không ảnh vẫn có nhãn/mode/biến thể đầy đủ.
- **Rủi ro:** vote trên ảnh nhưng không thấy mức bắt buộc; đổi color làm mất outfit vote; ảnh gợi ý bị coi là màu bắt buộc; thêm option sau first vote.
- **Tests:** REQUIRED khác RECOMMENDED; FREE/INHERIT; biến thể chung; nhiều ảnh cùng option; đổi phiếu; content lock; zero garment votes không nhận winner từ color question.
- **Nghiệm thu:** thành viên hiểu quy ước bỏ phiếu bằng nhãn ngắn, ảnh chỉ minh họa; hai câu hỏi giữ độc lập dữ liệu.

### FE-07 — Chốt kết quả, hòa phiếu và vòng còn thiếu

**Ưu tiên:** P0 · **Độ phức tạp:** L.

- **Hiện tại:** new-web chưa có gate deadline/100%, winner-only hoặc owner confirm.
- **Mục tiêu:** `DecisionPanel` hiện trạng thái sẵn sàng, số người hoàn tất, deadline, winner/tie/zero. Chỉ chủ chuyến xác nhận. Đủ 100% không tự đóng; vẫn OPEN và được đổi phiếu tới owner action/deadline. Proposal hai nội dung chỉ áp dụng khi mọi thuộc tính muốn đổi đã có kết quả hợp lệ.
- **File dự kiến:** `decision-panel.tsx`, `dresscode-queries.ts`, `dresscode-model.ts`, error/locale mapping.
- **Dữ liệu/API:** backend action eligibility, winner IDs, tally snapshot/current tally, question readiness, deadline/server now, membership/question/scope revisions, một confirm command kiểm tra lại dưới lock và áp dụng atomic.
- **Phụ thuộc:** FE-05/06; BE-10/11 về winner, close snapshot, reopen missing question và atomic decision trong cùng pending proposal.
- **Rủi ro:** UI nhìn thấy 100% rồi người mới vào; owner chọn winner cũ sau đổi phiếu; close và decide hai request tạo khoảng hở; dùng điều kiện “all” với eligible rỗng; áp dụng riêng color khi garment zero; overwrite result đã đóng do member query mới.
- **Tests:** deadline chỉ một phiếu; 12 người/3 phiếu; zero; 100% trước hạn không auto-close; 99% blocked; tie owner chọn joint leader; chọn thấp hơn bị reject; non-owner; join/leave/change vote race; deadline snapshot dùng cutoff đã công bố; early100% dùng instant transaction; không sửa cutoff để bypass; request kết quả chưa rõ được reconcile.
- **Tests hai nội dung bắt buộc:** color có winner + garment zero → chưa apply; mở lại chỉ garment; giữ ready color snapshot; garment hoàn tất → owner confirm cả hai một lần; hủy proposal trước confirm vẫn giữ rule cũ.
- **Nghiệm thu:** chỉ winner hợp lệ được xác nhận; không ngưỡng/quorum; zero không được coi tie winner. Direct fallback zero chỉ khi không ghi đè voted attribute và không áp dụng lẻ một phần của common proposal đang chờ đủ kết quả.

### FE-08 — Chi tiết Dresscode và lịch sử

**Ưu tiên:** P0 · **Độ phức tạp:** M.

- **Hiện tại:** thông tin chính nằm trên photo card và form sửa; chưa có effective/provenance detail.
- **Mục tiêu:** panel trả lời mặc gì/màu gì/khi nào, nguồn từng thuộc tính, gallery, lưu ý có căn cứ; lịch sử vote/versions thu gọn.
- **File dự kiến:** `dresscode-detail.tsx`, `reference-gallery.tsx`, formatter/model, asset/history queries.
- **Dữ liệu/API:** effective color/outfit + source scope/decision/method; affected occurrence IDs; read history/snapshot; legacy presentation.
- **Phụ thuộc:** FE-01; BE-04/05/12 về effective/provenance/history/assets.
- **Rủi ro:** chỉ hiển thị scope trực tiếp mà thiếu rule kế thừa; legacy nhiều màu bị tự rút thành một màu; hiển thị pending như official; gallery không cùng permission/cache identity.
- **Tests:** kết quả phối từ nhiều cấp; FREE ghi đè; chưa có official source; draft/confirmed distinction; nguồn màu voted/đồ direct; legacy đã chốt unchanged; private image loading/error; snapshot lịch sử ổn định.
- **Nghiệm thu:** cùng activity trên mọi entry mở cùng effective result; ảnh và lịch sử không lấn nội dung chính; không tự đoán REQUIRED từ text.

### FE-09 — Sửa trực tiếp, bình chọn lại và thay thế

**Ưu tiên:** P0 · **Độ phức tạp:** L.

- **Hiện tại:** Plan editor sửa/xóa legacy trực tiếp qua dropdown và `useSaveDressCode`/`useDeleteDressCode`.
- **Mục tiêu:** theo nguồn từng thuộc tính: direct → owner có thể sửa/thông báo; voted → đề xuất thay đổi và revote. Một common pending replacement/scope. `ReplacementPreview` so sánh phần đổi; giữ rule cũ; common two-question replacement chờ đủ kết quả, retry chỉ missing question, apply cùng lúc.
- **File dự kiến:** `replacement-preview.tsx`, editor/detail/board, repository/query commands; kiểm soát đường legacy mutation trong `plan-repository.ts`, `queries.ts`, `suggestions-dialog.tsx`.
- **Dữ liệu/API:** per-attribute method; base decision/scope versions; replacement target; pending ownership; stop/fallback preview; round history/ready result; cancellation; atomic confirmation.
- **Phụ thuộc:** FE-02/07/08; BE-11/15 về replacement/common pending và bảo toàn/chuyển tiếp legacy, trên nền provenance BE-05.
- **Rủi ro:** owner xóa rồi tạo để bypass; lower scope FREE xóa rule voted ancestor; vòng zero mở đường direct-overwrite; lần sửa màu bị coi là sửa cả đồ; supersede một phần common proposal.
- **Tests:** màu voted/đồ direct; thay đổi chỉ một field; ancestor override; stop về inherit; cancel giữ active; same-scope pending conflict; no-vote replacement giữ voted old rule; both-ready atomic; direct edit trả notification result đúng; retry command không tạo hai replacements.
- **Nghiệm thu:** không có đường sửa ngầm nội dung đã vote; không xóa official trước khi revote; ready result chỉ là pending cho tới final atomic confirm.

### FE-10 — Tích hợp lịch trình và các nơi đọc

**Ưu tiên:** P0 · **Độ phức tạp:** M.

- **Hiện tại:** `ActivityRow` không có Dresscode hiệu lực; Plan/dates phục vụ sắp xếp hiện tại đã có.
- **Mục tiêu:** thêm `EffectiveDresscodeChip` gồm Shirt/swatch/nhãn ngắn, nhấn mở FE-08. Dùng effective map của cả Plan, không N request/row. Không sửa layout, drag handle hoặc completion flow. Overview nếu đọc Dresscode phải dùng cùng projection; PDF tiếp tục lấy từ BE.
- **File dự kiến:** `day-plan.tsx`, `itinerary-page.tsx`, `effective-dresscode-chip.tsx`; overview/todos nếu có tóm tắt; query invalidation; không tạo export PDF Dresscode riêng trên FE.
- **Dữ liệu/API:** effective-by-activity map gắn Plan revision; typed session/current scope membership; invalidation sau move/time/decision/membership; export revision nếu hiển thị freshness.
- **Phụ thuộc:** FE-08; BE-16 về Plan effective projection và export sync; kiểm tra xuyên luồng hoàn tất cùng BE-18.
- **Rủi ro:** frontend tự áp cây kế thừa khác BE; dùng place ID thay itinerary item; hàng loạt requests; optimistic DnD hiển thị stale official rule như đã xác nhận.
- **Tests:** subset giao current day/session; chuyển ngày bỏ rule ngày cũ theo đích; activity-specific giữ đúng lần ghé; hai lần ghé cùng địa điểm; thiếu giờ; một session/activity; delete occurrence; DnD/edit/complete không hỏng; board/detail/itinerary/PDF cùng official version.
- **Nghiệm thu:** chip chỉ phản ánh quy ước đã xác nhận, không lộ candidate color; pending effect không tự áp; không redesign timeline card.

## 7. User flows xuyên màn hình

| Luồng                     | Các bước và điều kiện                                                                                                                                                                                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tạo trực tiếp             | Owner mở tạo → chọn scope/modes → preview tác động → backend xác nhận direct hợp lệ → board/itinerary refetch. Thuộc tính từng vote hoặc rule ancestor voted bị đổi thì chuyển đề xuất lấy phiếu, không Lưu ngay.                                                                   |
| Nháp chung                | Plan Editor/owner mở tạo hoặc tiếp tục draft → lưu → editor khác mở theo version mới → conflict thì giữ nội dung đang nhập và tải lại để đối chiếu.                                                                                                                                 |
| Thành viên thêm phương án | Mở proposal chưa có phiếu → tên/mô tả/ảnh → gửi trực tiếp → server kiểm member và lock → option xuất hiện; không cần duyệt trước.                                                                                                                                                   |
| Vote                      | Thành viên đọc câu hỏi và mode → chọn color/garment độc lập → gửi → hiển thị my vote/tally mới. Đủ 100% vẫn OPEN, không tự chốt.                                                                                                                                                    |
| Owner chốt sớm            | 100% hiện tại → owner yêu cầu confirm → BE lock/revalidate → đóng snapshot. Chỉ apply một lần nguyên tử khi mọi thuộc tính bắt buộc của đề xuất cùng READY; nếu còn phần thiếu thì giữ ready result và chờ vòng bổ sung, hoặc từ chối do điều kiện đã đổi và yêu cầu refetch.       |
| Hết hạn                   | UI dừng quyền vote theo deadline → server dùng cutoff deadline để đóng snapshot → owner chọn winner/joint leader hợp lệ → confirm khi common proposal đủ mọi kết quả.                                                                                                               |
| Một câu hỏi zero          | Round đã đóng → giữ ready result của câu hỏi kia → mở vòng mới chỉ missing question → đủ kết quả → owner atomic confirm. Không auto-apply ready result.                                                                                                                             |
| Toàn bộ zero              | Không có winner. Với proposal một thuộc tính, mở vòng mới hoặc tạo direct draft theo quyền/provenance guard; không gọi đó là kết quả vote và không ghi đè official voted rule. Common proposal hai nội dung tiếp tục các vòng cần thiết, không dùng direct fallback cho phần thiếu. |
| Bình chọn lại             | Đề xuất đổi field đã vote → common pending scope → rule cũ giữ → lấy phiếu field đổi → final owner confirm → history giữ cả bản cũ/vòng cũ.                                                                                                                                         |
| Ngừng áp dụng             | Preview fallback/inherit → nếu ảnh hưởng nội dung từng vote, lấy phiếu → owner confirm hợp lệ → resolver tính lại → các nơi đọc refetch.                                                                                                                                            |
| Đổi lịch trình            | Plan write trả revision mới → invalidate effective → DAY/SESSION subset giao phạm vi hiện tại; ACTIVITY vẫn occurrence cũ → thông báo ảnh hưởng có căn cứ.                                                                                                                          |

## 8. Data layer, cache, quyền và kết quả chưa rõ

### 8.1. Repository và query

`DresscodeRepository` mới là điểm gọi API workflow; `createRepositories` chọn API hoặc mock theo `VITE_DATA_MODE`. Không dùng local fixture để bù lỗi API production.

Các nhóm key dự kiến:

- `dresscode/state/{trip}/{user}`: workflow, permissions, active/pending.
- `dresscode/effective/{trip}/{planRevision}`: resolved-by-activity.
- `dresscode/proposal/{trip}/{proposal}/{revision}`: detail/questions/history.
- `dresscode/asset/{trip}/{asset}/{revision}`: private Blob; không gắn với tally revision.
- `dresscode/preview/{trip}/{scope}/{planRevision}`: xem trước/gợi ý theo đúng phạm vi.

Đây là grouping logic, không phải tên field contract đã tồn tại. Final keys phải bảo đảm không dùng cache của user trước sau logout, owner transfer hoặc thay membership.

App hiện đặt `refetchOnWindowFocus: false` trong [app.tsx](../../src/app/app.tsx). Hook poll mới cần refetch khi quay lại trang/tab và polling chỉ lúc có OPEN round đang xem. Nhịp polling là lựa chọn kỹ thuật được điều chỉnh theo tải; không phải SLA nghiệp vụ. Tránh refetch ảnh vì mỗi vote.

Sau mutation thành công, invalidate workflow và effective/Plan liên quan; membership changes cần refresh eligibility/tally. Màn hình lịch trình không tự tính lại rule từ candidate/draft. Không optimistic official confirmation hoặc chuyển hiệu lực trước backend success.

### 8.2. Phân quyền giao diện

| Hành động                              | Owner                        | Plan Editor         | Thành viên hiện tại khác                    |
| -------------------------------------- | ---------------------------- | ------------------- | ------------------------------------------- |
| Xem quy ước, poll, ảnh được phép       | Có                           | Có                  | Có                                          |
| Quản lý nháp chung                     | Có                           | Có                  | Không tự mở rộng thành quyền sửa toàn draft |
| Mở/hủy poll, hủy đề xuất               | Có                           | Có                  | Không                                       |
| Đề xuất option/ảnh trước phiếu đầu     | Có nếu eligible              | Có nếu eligible     | Có nếu eligible                             |
| Báo cáo ảnh không phù hợp              | Có                           | Có                  | Có                                          |
| Ẩn asset vi phạm với audit/placeholder | Có, không đổi nội dung/phiếu | Không               | Không                                       |
| Vote/đổi phiếu OPEN                    | Theo eligibility BE          | Theo eligibility BE | Theo eligibility BE                         |
| Chốt direct hoặc kết quả vote          | Có, tuân guard               | Không               | Không                                       |
| Xác nhận ngừng/ghi đè official         | Có, tuân provenance/revote   | Không               | Không                                       |

Role chỉ quyết định affordance sơ bộ. BE vẫn kiểm quyền current member/owner, trip state, option lock và revisions tại mọi command. Không dùng `plan.permissions.can_edit` để suy ra quyền chốt.

### 8.3. Mutation idempotency và lỗi

Tái dùng [api/client.ts](../../src/lib/api/client.ts), không tạo transport/session mới. Pattern request ID giữ qua unknown outcome đã có tại [trips/queries.ts](../../src/features/trips/queries.ts), `useTripLifecycle`; có thể tái dùng nguyên tắc đó cho workflow.

| Trạng thái                              | Cách hiển thị/xử lý                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Initial loading                         | Skeleton vùng board hoặc panel; không hiện “chưa có Dresscode”.                                                                      |
| Empty                                   | CTA theo quyền; library empty có tải ảnh/nhập tay, không chặn form.                                                                  |
| Pending mutation                        | Nút loading/disabled chống submit lặp, giữ nội dung form.                                                                            |
| 403/quyền đổi                           | Refetch quyền, vô hiệu hành động không còn được phép, giữ nội dung chưa gửi.                                                         |
| 409 Plan/scope/question/member revision | Cảnh báo ngắn, tải workflow/Plan mới, xem lại diff; không tự retry với version mới theo ý cũ.                                        |
| Mất 100%                                | “Có thành viên mới chưa bỏ phiếu. Kết quả chưa được chốt.” Refetch và disable chốt sớm; poll vẫn OPEN nếu chưa hết hạn.              |
| First-vote lock race                    | “Danh sách phương án đã khóa.” Không attach option mới vào vòng đang vote; cho trở về draft/luồng mới phù hợp.                       |
| Network/server unknown outcome          | Giữ cùng request ID, đối soát state/outcome trước khi tạo command khác; không báo thất bại chắc chắn hoặc tạo lại proposal/poll mới. |
| Image error                             | Placeholder/lỗi tải lại; không âm thầm dùng stock image như ảnh chính thức đúng màu.                                                 |
| Backend chưa hỗ trợ                     | Thông báo capability thiếu; không tạo local official state để giả thành công.                                                        |

Confirmation hai nội dung cần một API command/transaction BE bảo đảm atomicity. Nếu transport vẫn có endpoint close và decisions riêng, contract phải xác định transaction/outcome semantics; FE không tự ghép hai HTTP success thành cam kết nguyên tử.

## 9. Mapping API và provenance OpenAPI

### 9.1. Endpoint đã quan sát và nhu cầu nâng hợp đồng

Đường dẫn dưới đây được đọc từ [dresscode.openapi.json](../../../Wolfari-backend/docs/api/dresscode.openapi.json), không phải API đã đáp ứng v1.3. Client đang dùng `/api/v1` làm base; cần giữ nhất quán envelope/auth/version của backend.

| UI/chức năng         | Endpoint hiện có                                                                        | Nhu cầu thay đổi/chuẩn hóa trước integration                                                                                                 |
| -------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Board/detail         | `GET /trips/{tripId}/dresscode`                                                         | Hai thuộc tính, active/pending, typed scope, quyền/action eligibility, current tally hoặc closed snapshot, provenance mỗi thuộc tính.        |
| Gợi ý màu/đồ         | `POST /trips/{tripId}/dresscode/recommendations`                                        | Scope/subset hiện hành, không mặc định traditional city; options gợi ý có kiểu, image refs, căn cứ và freshness.                             |
| Lưu ý                | `POST /trips/{tripId}/dresscode/clothing-notices/preview`                               | Phân biệt notices và rule official; chỉ warning có căn cứ; chọn đúng activity membership.                                                    |
| Nháp                 | `POST .../dresscode/proposals`                                                          | Typed color/garment modes, scope/subset/session, options/variants/assets, nguồn/replacement target; save draft không tự mở/chốt.             |
| Sửa nháp/thay thế    | `PATCH .../dresscode/proposals/{proposalId}`                                            | Revision/source guard, một common pending/scope, không sửa nội dung đã vote.                                                                 |
| Hủy                  | `DELETE .../dresscode/proposals/{proposalId}`                                           | Phân biệt cancel pending với stop official; không xóa để vô hiệu vote.                                                                       |
| Thêm option          | `POST .../dresscode/proposals/{proposalId}/options`                                     | Dimension riêng, member proposals trước first vote, asset association, lock guard.                                                           |
| Mở vòng              | `POST .../dresscode/polls`                                                              | Questions được hỏi, deadline cố định, hỗ trợ mở lại chỉ missing question và giữ ready result.                                                |
| Vote/đổi phiếu       | `PUT .../dresscode/polls/{pollId}/vote`                                                 | Dimension/round rõ; current-member eligible; loại leaver OPEN; lock/tally/revision.                                                          |
| Close                | `POST .../dresscode/polls/{pollId}/close`                                               | Deadline hoặc owner confirm đủ 100%; cutoff chính xác, immutable snapshot; không auto-close lúc 100%.                                        |
| Confirm              | `POST .../dresscode/decisions`                                                          | Owner-only, winner-only/tie choice, zero guard, revalidate dưới lock, common proposal all-ready và atomic apply; stable idempotency/outcome. |
| Ảnh proposal hiện có | `GET .../dresscode/proposals/{proposalId}/reference-image`                              | Mở rộng gallery/asset IDs theo option, private access, version; không chỉ một image cho cả proposal.                                         |
| Ảnh legacy           | `/trips/{tripId}/dress-code-images`, `/trips/{tripId}/dress-codes/{id}/reference-image` | Kế thừa khả năng nhận file/read Blob khi phù hợp; không giả rằng contract hiện có hỗ trợ sáu ảnh/option.                                     |
| Effective/impact     | Đọc Plan hiện tại và workflow; DTO mới cần thống nhất                                   | Ưu tiên batch projection theo activity gắn Plan revision; preview impacts/fallback. Không tự đặt endpoint chưa được BE phê duyệt.            |

Contract phải cung cấp đủ:

1. `color`/`garment` modes có kiểu, một main color, tập biến thể.
2. Scope selector, selected occurrence IDs, một session/activity, effective-by-activity.
3. Source method và base decision/version riêng cho mỗi thuộc tính.
4. Một pending proposal chung/scope; target changed attributes; question rounds/ready snapshots.
5. Eligible/current completed count, current tally khi OPEN; snapshot/cutoff khi CLOSED.
6. Winner IDs, tie/zero/readiness, capability/action permissions và lý do không thể confirm.
7. Membership/scope/question/Plan revisions cần để revalidate.
8. Gallery metadata/private read, upload limits và staged attachment outcome.
9. History của legacy poll đã hủy, typed draft để rà soát; legacy official unchanged.
10. Direct-edit notification/impact outcome để FE báo chính xác; việc phát thông báo nhóm thuộc BE, không do FE tự gửi riêng.

### 9.2. Code generation không được hiểu nhầm là pin commit

[scripts/gen-api.mjs](../../scripts/gen-api.mjs) đọc **file trong filesystem** tại `WOLFARI_BACKEND_DIR/docs/api`. Biến `WOLFARI_BACKEND_REF` chỉ ghi nhãn vào header/README, không chạy `git show`, không checkout và không chứng minh nội dung tương ứng với commit mang nhãn đó.

Vì backend đang có working tree thay đổi:

- Ghi base HEAD, branch và trạng thái dirty.
- Lưu manifest SHA-256 của **mọi** OpenAPI source thực được generator đọc, không chỉ dresscode.
- Nhãn ref phải trung thực, ví dụ base SHA kèm `working-tree`/mã manifest; không ghi một SHA thuần rồi kết luận generated content đúng commit đó.
- Khi contract mới được chỉnh trong giai đoạn triển khai, tính lại manifest trước codegen; manifest khảo sát dưới đây không đại diện cho các file sau khi sửa.
- Script hiện tái tạo toàn bộ generated directory. Review mọi diff, kể cả module ngoài Dresscode; không sửa generated bằng tay.
- Chưa chạy generator ở bước lập kế hoạch.

Manifest khảo sát ngày 09/12/2026, nguồn `Wolfari-backend/docs/api` trong working tree nói trên:

| File                                  | SHA-256                                                            |
| ------------------------------------- | ------------------------------------------------------------------ |
| `dresscode.openapi.json`              | `d28fb80f78ec07157d494da80a8abfc0830945d0cb318bd1f5a4444c59e69275` |
| `finance-bank-transfers.openapi.json` | `40ec8a52c21dc971abe6b3f22e6a5a97d1a0ff31977643526a19fd166a69594e` |
| `finance-closures.openapi.json`       | `fe933e4590d677dfc09d33c61c0f85f75f46b12023eca494444e87cfc3545513` |
| `finance-contributions.openapi.json`  | `074bba8c24375c6b38958416ac6b14ee0daa14ddba74108d6ce54e20e534f1c8` |
| `finance-expenses.openapi.json`       | `22df0a9f68c03f630f05c038695ea11ac9991da90d6a36874611ea8bbffd9ba6` |
| `finance-fund.openapi.json`           | `82c61460a723f18f17b5bc628c393a27fd8a9382878adb5120d5e427532447e7` |
| `finance-handovers.openapi.json`      | `f4c535e6f48f34c4f537114680abfff80ef47ea094f18ca98849c65271bcfaf2` |
| `finance-history.openapi.json`        | `092e78f0131a2ef10efb7e6ebc20d4cb771d5c01294adb6826ac37704439fd07` |
| `finance-notes.openapi.json`          | `4f8002a41e18a70d1f276756ae7498069eb9883d00cdc922b6272808590b28c9` |
| `finance-payments.openapi.json`       | `8e4158a9128e99c18e5bcf6fe3c9faf3a71cb05f9f19104f4d491b2233db60b3` |
| `finance-payos.openapi.json`          | `e0ad0884b1524303968f36fa39ac1a3930a79cee8a60bb181a288dc3fdc354ce` |
| `finance-receipts.openapi.json`       | `a207bdbfd7146818b2236e44dca0b43b01421c1c997728f6ff65634eca877263` |
| `finance-refunds.openapi.json`        | `eafb89a8df2ecee7607c45ac01c9b7f123e5c22ed06f04b1ea6df58a7e404dbe` |
| `identity.openapi.yaml`               | `07bb746a014b99843b8ae61cf5bf8ce8276365c1693a749551ff4b8c5280ee85` |
| `mobile-completion.openapi.json`      | `c2794859d4a898fd854bd18463e1cd262f0d51ac8ea3972656a0b20087f4db06` |
| `notification.openapi.yaml`           | `72ef2d73d09fa17e535d85f7fef97a2c0bd51e83d2347a215bf6a592fd026e96` |
| `places.openapi.json`                 | `744f70b7c38131a0948ecab66aa57b41080ac676cdbdbbf2adc6273f4fd6b342` |
| `plan.openapi.json`                   | `473061402775ea814e25c4c36d51c3dda66bc1fe207f53610b7f379bf3e365d8` |
| `plan-items.openapi.json`             | `20f74028147d064cce0917df79fd308bb1a5f09fbe70a7b5240b41ec125164fa` |
| `poi-images.openapi.json`             | `6643ee08a1377c9f63f10a2cefea6d5a13755cebbfd07bf6362550ac50d5bb74` |
| `price-watch.openapi.yaml`            | `741a55abc0da9b603df17ecd187300a71a3deff3057a5953403c6088b25412cf` |
| `qr-sandbox.openapi.json`             | `92d551cb81cb362155d6b78f6b8fbcbbcc487df4d288eda61052146d58554234` |
| `recommendations.openapi.json`        | `78cbd4c3622b8edb613849202a61b2c5c75907bf13c13d16a7323da29a46f242` |
| `travel-dss.openapi.json`             | `b74aa55989213458daf074fc8efe161fde946958a559b56267b05a8f494102dc` |
| `travel-places.openapi.json`          | `6ff6d78d565c729d5b933bdaa4f4dee0078a7915761f1429acd1f763351a44eb` |
| `travel-route.openapi.json`           | `5c565f3114c9c8e0619eb2a3b7623158cf3942f1dd4de89b89be7ba14a3d9032` |
| `travel-weather.openapi.json`         | `6e0329e62dc1625f1a505be78cccd1c8a8d827bd636fbde4af5a38553f29bf4a` |
| `trip-core.openapi.yaml`              | `d9e0506f15cf53a55800054a7245c53f7e7fc2707bb2f477c541c7d38b203575` |
| `trip-invitations.openapi.json`       | `54d393e8d48f0103497544da968025a9f3694022ea5f0ca9bb6459d671a9e6ca` |
| `trip-member-lifecycle.openapi.json`  | `2ec397c4dd413861811ab06c686a25ebf5992a0805a38975812be09bdd5e66c3` |

## 10. File dự kiến tác động và đường cũ phải kiểm soát

| Nhóm                          | File/điểm tích hợp                                                                                                  | Loại thay đổi dự kiến                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Feature mới                   | `src/features/dresscode/**`                                                                                         | Model/view components/repository/query/tests theo phần 5/6.                                         |
| DI                            | `src/app/repositories.tsx`                                                                                          | Đăng ký API/mock workflow, chia sẻ store mock đúng.                                                 |
| Entry page                    | `src/features/plan/pages/dress-code-page.tsx`                                                                       | Nâng trang hiện có, giữ route/workspace.                                                            |
| Form legacy                   | `src/features/plan/components/dress-code-dialog.tsx`                                                                | Bridge hoặc thay điều phối; giữ đọc legacy, không còn submit vượt luật mới.                         |
| Plan DTO/repo                 | `src/features/plan/plan-repository.ts`, `plan-repository.mock.ts`                                                   | Effective projection/compatibility; khóa đúng đường old update/delete/apply.                        |
| Query Plan                    | `src/features/plan/queries.ts`                                                                                      | Invalidation liên thông; không sao chép toàn workflow vào Plan hook cũ.                             |
| Gợi ý                         | `src/features/plan/components/suggestions-dialog.tsx`, `dress-ideas-picker.tsx`, `dress-ideas.ts`, `dress-style.ts` | Dresscode prefill thay apply-direct; scoped suggestions; legacy text giữ nguyên khi chưa rõ.        |
| Ảnh                           | `src/features/plan/components/dress-image.tsx`                                                                      | Reuse preview/Blob cleanup; mở rộng asset adapter nếu phù hợp.                                      |
| Lịch trình                    | `src/features/plan/components/day-plan.tsx`, `pages/itinerary-page.tsx`                                             | Chip effective, detail entry, batch read; giữ DnD/card.                                             |
| Workspace/overview            | `src/features/trips/workspace-badges.ts`, `pages/overview-page.tsx`, workspace page                                 | Chỉ nếu thêm count/tóm tắt; giữ shell/navigation hiện có.                                           |
| Lifecycle/member invalidation | `src/features/trips/queries.ts`, crew queries liên quan                                                             | Refetch quyền/eligibility/effective sau thay member/owner/archived state; không đổi nghiệp vụ crew. |
| Locale                        | `src/locales/{dresscode.vi,dresscode.en}.ts` dự kiến; `vi.ts`, `en.ts`                                              | Copy ngắn và lỗi nghiệp vụ có ý nghĩa; đầy đủ interpolation hai ngôn ngữ.                           |
| Generated                     | `src/lib/api/generated/**`                                                                                          | Regenerate từ source manifest đã chốt; review mọi module thay đổi.                                  |
| Tests                         | Feature tests mới và các test hiện có được nêu ở phần 11                                                            | Giữ regression coverage, bỏ giả định nghiệp vụ đã bị thay thế.                                      |

Không để tồn tại các đường sau như giải pháp thay thế không kiểm soát:

1. `LookCard` xóa ngay từ dropdown khi `plan.permissions.can_edit`.
2. `useSaveDressCode` cập nhật voted rule chỉ dựa Plan version.
3. `SuggestionsPanel.add` apply tạo Dresscode official cho editor.
4. `splitPalette` biến mô tả thành màu chính mới mà không xác nhận.
5. Tạo scope con FREE/khác màu để bỏ qua voted ancestor.
6. Zero-vote round chuyển thành direct overwrite nội dung từng được vote.

Dữ liệu legacy đã xác nhận vẫn được bảo toàn; kiểm soát các thao tác ghi không có nghĩa tự viết lại bản legacy.

## 11. Kế hoạch kiểm thử và nghiệm thu

### 11.1. Test hiện có cần mở rộng

| Test hiện có                                                                                                                                   | Thay đổi cần kiểm                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [dress-code.test.tsx](../../src/features/plan/dress-code.test.tsx)                                                                             | Route/nav, legacy read; thay giả định editor CRUD và multi-color official bằng workflow owner/provenance/ballot. |
| [dress-style.test.ts](../../src/features/plan/dress-style.test.ts)                                                                             | Parser chỉ phục vụ legacy presentation, không là dữ liệu main color chính thức.                                  |
| [plan-tools-model.test.ts](../../src/features/plan/plan-tools-model.test.ts)                                                                   | Gợi ý ngữ cảnh, không suy dữ liệu không đủ căn cứ; giữ các test order/pin ngoài phạm vi.                         |
| [suggestions.test.tsx](../../src/features/plan/suggestions.test.tsx)                                                                           | Dresscode prefill không apply official; Packing không regression.                                                |
| [itinerary.test.tsx](../../src/features/plan/itinerary.test.tsx), [itinerary-tools.test.tsx](../../src/features/plan/itinerary-tools.test.tsx) | Chip không phá DnD/complete/edit/move; update effective sau schedule changes.                                    |
| [workspace.test.tsx](../../src/features/trips/workspace.test.tsx), [overview.test.tsx](../../src/features/trips/overview.test.tsx)             | Tab/layout/entry đúng; không redesign; summary đồng bộ.                                                          |
| [plan-pdf.test.tsx](../../src/features/trips/plan-pdf.test.tsx)                                                                                | Luồng tải PDF giữ nguyên; nội dung effective trong PDF cần integration BE riêng.                                 |
| [locales.test.ts](../../src/locales/locales.test.ts)                                                                                           | Key vi/en và interpolation khớp, không chuỗi rỗng.                                                               |
| [tokens.test.ts](../../src/styles/tokens.test.ts)                                                                                              | Token/contrast theme không regression; data swatch có accessible text.                                           |
| [client.test.ts](../../src/lib/api/client.test.ts)                                                                                             | Không hỏng refresh/idempotency/envelope; thêm repository HTTP tests đúng payload.                                |

### 11.2. Ma trận kiểm thử mới bắt buộc

| Mã    | Tình huống                                                                              | Kết quả mong đợi                                                                                                                                                             |
| ----- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FT-01 | Áo dài REQUIRED + FREE color trong scope con                                            | Không kế thừa màu chuyến; hiển thị đúng mode, owner/source guards.                                                                                                           |
| FT-02 | Chỉ sửa màu hoặc chỉ sửa đồ                                                             | Field còn lại và provenance không đổi.                                                                                                                                       |
| FT-03 | FREE khác INHERIT và chưa có source                                                     | Ba trường hợp được trình bày đúng, không suy thiếu dữ liệu thành FREE.                                                                                                       |
| FT-04 | Deadline chỉ một người vote                                                             | Owner có thể chốt leader, không yêu cầu quorum.                                                                                                                              |
| FT-05 | Deadline không có phiếu                                                                 | Không winner; round mới/direct theo source guard; old voted rule không bị ghi đè.                                                                                            |
| FT-06 | 100% vote trước hạn                                                                     | Vẫn OPEN, có thể đổi phiếu; không auto-close; owner confirm revalidate.                                                                                                      |
| FT-07 | Chưa hạn, dưới 100%                                                                     | Nút confirm sớm không khả dụng; stale command bị BE reject.                                                                                                                  |
| FT-08 | Hòa dẫn đầu                                                                             | Owner chọn joint leader hoặc mở vòng mới; không chọn lower-ranked.                                                                                                           |
| FT-09 | Non-owner confirm                                                                       | Không có affordance và request bị từ chối.                                                                                                                                   |
| FT-10 | New join trước owner confirm                                                            | Eligible tăng, mất điều kiện 100% nếu chưa vote; informative refetch.                                                                                                        |
| FT-11 | Voter rời nhóm khi OPEN                                                                 | Phiếu bị loại khỏi current tally, eligibility cập nhật.                                                                                                                      |
| FT-12 | Join/leave sau CLOSED                                                                   | Snapshot không đổi; expiry cutoff là deadline, early confirm cutoff là server transaction instant.                                                                           |
| FT-13 | Thêm/sửa option, chữ kể cả lỗi gõ, ảnh, biến thể, mức yêu cầu hoặc scope sau first vote | Không được; chỉ vòng/phiên bản mới nhận nội dung mới; không có ngoại lệ sửa chữ/ảnh trong lần phát hành này.                                                                 |
| FT-14 | Đổi phiếu OPEN và đúng deadline                                                         | Được trước cutoff; bị chặn sau cutoff bằng server rule.                                                                                                                      |
| FT-15 | Common proposal color winner + garment zero                                             | Giữ color pending, không apply riêng; reround chỉ garment.                                                                                                                   |
| FT-16 | Missing garment có winner sau reround                                                   | Owner atomic confirm cả color và garment; ready color không bị yêu cầu vote lại.                                                                                             |
| FT-17 | Một pending/scope                                                                       | Đề xuất thứ hai được hướng tới proposal chung hiện có; không overwrite.                                                                                                      |
| FT-18 | Direct color + voted garment                                                            | Source guard riêng; không cấm nhầm field direct hoặc mở quyền nhầm field voted.                                                                                              |
| FT-19 | Replacement draft/OPEN/cancel                                                           | Official cũ vẫn có hiệu lực; cancel không xóa official.                                                                                                                      |
| FT-20 | Delete-create/child override/stop bypass                                                | Không ghi đè voted rule ngoài revote.                                                                                                                                        |
| FT-21 | Parent đổi trong lúc child vote                                                         | Thông báo đúng thuộc tính; không xóa phiếu của nội dung độc lập không đổi.                                                                                                   |
| FT-22 | DAY/SESSION subset và move activity                                                     | Giao selected/current scope; theo rule đích; ACTIVITY vẫn đúng occurrence.                                                                                                   |
| FT-23 | Cùng nơi hai lần ghé                                                                    | Hai activity IDs độc lập; không gắn dresscode theo place name.                                                                                                               |
| FT-24 | Legacy confirmed và legacy poll chưa chốt                                               | Confirmed unchanged; poll cũ canceled/history + typed draft theo migration outcome; không tự official mới.                                                                   |
| FT-25 | Member photo 1–6 file, sai type/size, lock race và moderation                           | Đúng giới hạn, không sửa ảnh sau first vote; chỉ owner ẩn asset không phù hợp với audit/placeholder, giữ nguyên text/votes/evidence; asset privacy và retry không duplicate. |
| FT-26 | Library rỗng, gợi ý thiếu căn cứ                                                        | Nhập tay/upload hoạt động; không tạo gợi ý hoặc yêu cầu bịa.                                                                                                                 |
| FT-27 | Network unknown/409/403/owner transfer                                                  | Giữ form, reconcile/reuse key, refetch quyền và versions; không double apply.                                                                                                |
| FT-28 | Board/detail/itinerary/export                                                           | Cùng effective official revision; pending không xuất như official.                                                                                                           |
| FT-29 | Responsive/a11y                                                                         | Browser thực 360/390/768/1440, zoom 200%, keyboard, focus return, dark/light, reduced motion; có bằng chứng riêng.                                                           |

### 11.3. Gates dự kiến và tình trạng thực

| Hoạt động                                                                | Tình trạng trong bước lập kế hoạch |
| ------------------------------------------------------------------------ | ---------------------------------- |
| Đọc source thực, route, component, repo/query, generated script và tests | Đã thực hiện để lập kế hoạch       |
| Đọc Git branch/HEAD frontend                                             | Đã thực hiện; dữ liệu tại phần 1   |
| Tính manifest SHA-256 OpenAPI filesystem                                 | Đã thực hiện; phần 9               |
| Sửa mã app / dependency / generated                                      | Không thực hiện                    |
| `format:check`, `lint`, `typecheck`                                      | **NOT_RUN** cho nâng cấp           |
| Unit/component/repository tests                                          | **NOT_RUN** cho nâng cấp           |
| Build API và mock                                                        | **NOT_RUN** cho nâng cấp           |
| Browser responsive/a11y                                                  | **NOT_RUN**                        |
| Live BE, storage, notification, PDF effective integration                | **NOT_RUN**                        |

Khi triển khai, dùng scripts hiện có trong [package.json](../../package.json): `format:check`, `lint`, `typecheck`, `test`, `build`, `build:mock`. Ghi lệnh thực tế và kết quả; không ghi “PASS” cho kế hoạch hoặc test case chưa chạy.

Hiện repo có Vitest/jsdom trong [vite.config.ts](../../vite.config.ts), chưa có Playwright/E2E harness riêng được quan sát. Browser QA cần môi trường thực và evidence; nếu bổ sung công cụ kiểm thử thì là task riêng đã thống nhất, không mặc định cài dependency trong bước kế hoạch.

## 12. Thứ tự triển khai và các việc song song

1. **Chốt contract và transitions:** per-attribute typed model, common proposal/question rounds, member snapshot/cutoff, owner atomic confirm, single pending scope, effective map và media. Có thể dựng component với typed mock sau khi schema được review, không invent endpoint.
2. **FE nền tảng:** repository/API/mock/shared stores/query/error mapping, locale; song song với BE thực hiện schema đã chốt.
3. **FE-01/02/08:** read board/detail, create draft/direct preview và source guards.
4. **FE-05/06/07/09:** ballots, close/confirm races, replacement/missing-question workflow. Phải kiểm chứng cùng BE; mock không đủ cho transaction/cutoff.
5. **FE-03/04:** gợi ý/ảnh theo contract; library empty không chặn phát hành nếu upload/manual theo scope đã đầy đủ.
6. **FE-10:** hiệu lực lịch trình, move/session/subset và export consistency.
7. **Nghiệm thu:** test matrix, regression, build hai modes, browser/accessibility và integration. Không phát hành chỉ vì board nhìn đúng.

Có thể song song xây `color-ballot`, `outfit-ballot`, gallery và board presentation sau khi DTO ổn định. Không song song chốt source model với implement API theo payload tự đoán; không hoàn tất FE-07 trước khi BE chứng minh winner/revalidate/atomic confirmation.

## 13. Rủi ro chính và điều kiện sẵn sàng

| Rủi ro                                              | Cách kiểm soát                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Tên kế hoạch v1.1 bị hiểu là nghiệp vụ cũ           | Mọi task tham chiếu business v1.3 + session decisions; bảng phần 2 là baseline.                         |
| API generated header tạo cảm giác đã pin source     | Dùng actual source hash manifest và dirty provenance; regenerate có review.                             |
| New-web và backend có dữ liệu Dresscode khác thế hệ | Bridge có kiểm soát; legacy confirmed unchanged; pending legacy chuyển draft/history theo BE.           |
| Double submit/partial result làm apply sai          | Stable command ID, outcome reconciliation, common proposal atomic confirm.                              |
| Eligibility thay đổi giữa render và click           | BE current-member revalidation dưới lock; FE chỉ là affordance và refetch.                              |
| Ready result bị áp dụng lẻ                          | Contract readiness theo proposal; UI vô hiệu confirm tới all changed attributes ready; FT-15/16.        |
| Một feature mới làm đổi toàn website                | Giữ route/workspace/DS; scope thay đổi chỉ page/component được liệt kê; regression workspace/itinerary. |
| Ảnh/gợi ý thiếu dữ liệu thành blocker hoặc suy diễn | Manual entry/upload, library empty hợp lệ, nhãn tham khảo và grounded warnings.                         |
| DnD optimistic state làm rule sai                   | Không optimistic official Dresscode; effective gắn Plan revision; stale state báo chờ cập nhật.         |

Các quyết định đã khóa về quyền Plan Editors, một buổi/hoạt động, current-member OPEN, immutable CLOSED, cutoff, subset và chờ cả hai kết quả **không còn là câu hỏi mở**.

Các chi tiết còn cần hoàn thiện cùng backend trước tác vụ phụ thuộc:

- Payload/route cụ thể để reround chỉ missing question, giữ ready snapshot và atomic final apply; tên field không tự đặt là contract hiện hành.
- Định dạng grounded warning/owner review acknowledgement khi hai nội dung có lưu ý về khả năng thực hiện; không tự thêm thuật toán chặn theo suy đoán.
- Tên field/copy lỗi cho giới hạn ban đầu 10 phương án/câu hỏi và 6 ảnh/phương án. Không triển khai quota thành viên, dedup, inbox sau lock hoặc hàng duyệt trước; rate limiting bổ sung chỉ là tinh chỉnh sau nếu có nhu cầu riêng được duyệt.
- Payload và placeholder của owner moderation: chỉ ẩn asset vi phạm, có audit, giữ chữ/phiếu/evidence. Chính sách lock đã chốt, không còn câu hỏi về ngoại lệ sửa chữ/ảnh. Bản confirmed legacy không tự “làm sạch” để ép schema mới.
- Cách trình bày legacy dữ liệu chưa rõ/mô tả nhiều màu: giữ chữ gốc và trạng thái đã xác nhận; chỉ tạo mới/sửa hợp lệ theo một main color, không tự suy một màu thắng.
- Copy và vị trí cảnh báo khi lịch trình tự thay đổi membership scope; chủ động đổi voted scope vẫn bắt buộc revote.

Frontend sẵn sàng triển khai khi contract, source manifest và dependency tasks được liên kết rõ trong roadmap. Hoàn thành chỉ khi quy tắc mới chạy đúng trên API thật, các đường legacy không vượt guard, common proposal không áp dụng từng phần và các nơi đọc cùng hiển thị một quy ước có hiệu lực.
