# Dresscode V1.1 — trạng thái triển khai

Ngày 09/12/2026 (Asia/Saigon). Ba tài liệu `DRESSCODE_V1.1_*_PLAN/ROADMAP.md` là snapshot của bước lập kế hoạch. File này ghi tiến độ thực thi; không thay các quyết định nghiệp vụ đã chốt.

## Đầu ra

Backend `feat/dresscode-outfit-suggestions` triển khai schema additive V011–V015, REST `schema_version: 2`, typed rules và resolver dùng chung, draft/poll/atomic decisions, private media, legacy writer guards, Plan/PDF và thông báo. Chi tiết tại `Wolfari-backend/docs/dresscode-v1.1/IMPLEMENTATION_STATUS.md`.

Frontend `feature/dresscode-v1.1` triển khai board/editor/ballot/OWNER confirmation, vòng bổ sung phần thiếu, thay thế có giữ official, private media/moderation, empty/manual library, grounded notices, itinerary chip, manual session controls và API/mock parity. Route và shell hiện có được giữ lại.

Các điểm được bảo vệ bằng kiểm thử:

- Một màu chính, garment riêng; FREE khác INHERIT/UNSET.
- Chỉ OWNER xác nhận; hết hạn hoặc mọi người hiện tại hoàn tất tất cả câu hỏi; không tự đóng khi đủ 100%; chỉ top/tied winners.
- First vote khóa cả round vĩnh viễn; membership OPEN và frozen cutoff CLOSED khác nhau.
- Đề xuất hai thuộc tính chờ đủ và áp dụng atomic; không trực tiếp điền phần thiếu hay áp dụng riêng ready result.
- Nguồn POLL không bị sửa qua scope con, scope rỗng, legacy/PlanItems/Apply hay đổi shared subset trong proposal chỉ một thuộc tính.
- No-op gán buổi không tăng revision; thay lịch chỉ thông báo khi effective rule/source thay đổi.

## Kiểm chứng

Cập nhật UX ngày 09/12/2026:

- Chủ chuyến có hai nút riêng: **Thêm trực tiếp** và **Tạo bình chọn**. Luồng trực tiếp lưu draft rồi xác nhận một phương án mỗi thuộc tính, không mở poll.
- Màu được chọn bằng nút có ô màu và tên; không có dropdown hoặc tải ảnh màu. Nút **Gợi ý màu** mới mở/tải top 3 màu theo kết quả xếp hạng; không hiện thêm bảng màu cơ bản. Màu tự chọn vẫn dùng được trong cả hai luồng.
- Nút **Gợi ý trang phục** mới mở các ô chọn nhanh/thư viện và tải lưu ý theo hoạt động; vẫn cho nhập tên và dùng ảnh trang phục khi cần. Luồng trực tiếp cho chọn mức áp dụng; bình chọn mới luôn bắt buộc, không hiện lựa chọn mức áp dụng. Form không còn phần biến thể được chấp nhận. Catalog thật có dữ liệu sẽ hiện thành ô; khi rỗng, vẫn dùng được mẫu nhập nhanh. Không gán đặc trưng hay yêu cầu địa điểm từ tên thành phố.
- Chỉ còn một ghi chú chung ở cuối form. Các lệnh mới không gửi mô tả từng phương án; dữ liệu lịch sử vẫn đọc được.
- Gợi ý màu dùng `POST /dresscode/recommendations` với `schema_version: 2`, chỉ đọc, giữ đúng scope/subset và không tạo receipt hay sửa lịch trình. Backend commit `6e87c73`; 64/64 tests liên quan và contract lint/check đạt.

Mốc trước thay đổi bình chọn bắt buộc đã đạt **278/278 tests trên 52 file** với `--maxWorkers=4`, typecheck, full ESLint, production build và mock build. Riêng Dresscode có 59 tests trên 7 file, bao gồm trực tiếp save→decide không open, giao diện chọn màu/trang phục, ghi chú chung và bảo vệ nguồn POLL. Component/repository tests còn bao phủ API requests, mock transitions, media, ballot/decision, session, notices và lỗi version/idempotency. Lần chạy mặc định 50 workers trước đó gây hai timeout ở Finance/Create Trip; lần chạy giới hạn workers qua toàn bộ suite mà không sửa hai tính năng đó.

Backend ở mốc trước đã đạt **601/601 Vitest tests trên 73 file**, **16/16 migration tests**, service build/typecheck/scoped lint và contract lint/check. Bao phủ domain/resolver, workflow PostgreSQL disposable, DB guards, HTTP Gateway, notifications/synchronization và contract schema. PDF test render bằng PDFKit với font tiếng Việt, trích chữ bằng Poppler và kiểm tra trực quan các trang test.

Lệnh backend cuối:

```text
corepack pnpm exec vitest run apps/trip-workspace-service apps/api-gateway packages/contracts apps/automation-service/src/dresscode-notification scripts/foundation.test.ts --maxWorkers=3
node --test scripts/dresscode-v11-migration.test.mjs scripts/dresscode-v11-replacement-migration.test.mjs
corepack pnpm --filter @wolfari/trip-workspace-service --filter @wolfari/api-gateway build
node scripts/rest-contracts.mjs
node scripts/contracts.mjs lint
node scripts/contracts.mjs check
```

Lệnh frontend cuối:

```text
npm run lint
npm run typecheck
npm run test -- --maxWorkers=4
npm run build
npm run build:mock
node scripts/gen-api.mjs --only=dresscode,plan
```

Ở mốc gợi ý màu, generated Dresscode/Plan dùng backend commit `6e87c730858f668175a9ba584d1944c202161f78` và ghi full SHA trong headers/manifest. Schema hashes được đối chiếu lại sau generate. Backend tests chạy với overlay 32 file local có trước; không gọi working tree backend là sạch hoặc coi overlay đó thuộc commit Dresscode.

## Bổ sung: bình chọn bắt buộc, bỏ nhập biến thể — 09/12/2026

Poll mới chỉ cho chọn màu cụ thể và trang phục `REQUIRED`. Editor và dialog góp phương án của thành viên không còn chọn mức áp dụng; form không nhập/gửi biến thể được chấp nhận. Chuyển từ direct FREE/INHERIT sang poll buộc chọn màu hoặc nhập tên trang phục thật; không biến nhãn “Tự do” thành một kiểu đồ. Luồng trực tiếp vẫn cho chọn mức áp dụng. Ballot lịch sử giữ mode và biến thể đã công bố.

API và mock cùng chặn mode không hợp lệ khi công bố poll/góp phương án; request thiếu `accepted_variants` được chuẩn hóa thành `[]`. Generated Dresscode được cập nhật bằng `node scripts/gen-api.mjs --only=dresscode`, dùng backend commit `ac0e219d2adce06b0bf7af550c4bd253d4ce305e` và SHA-256 schema thực trong manifest. Generated Plan giữ nguyên mốc trước.

Kiểm chứng toàn bộ frontend đạt **295/295 tests trên 52 file** với `--maxWorkers=4`; riêng Dresscode **76/76 tests trên 7 file**. Full ESLint, typecheck, production build và mock build đều đạt. Build vẫn có cảnh báo chunk lớn; JSDOM ghi cảnh báo canvas chưa triển khai trong suite, không có test thất bại. Backend tương ứng đạt **632/632 Vitest tests trên 74 file**, **22/22 migration tests**, build Trip và các gate contract. Migration V014 đã được kiểm trên PostgreSQL disposable; chưa áp dụng vào database người dùng. Browser/API thực xuyên hệ thống vẫn thuộc giới hạn bên dưới.

## Bổ sung: gợi ý theo thao tác và danh sách thống nhất — 09/12/2026

Gợi ý màu/trang phục mặc định đóng, chưa gọi API. Khi nhấn nút tương ứng mới mở và tải; có thể đóng/mở lại. Màu chỉ hiện 3 kết quả hợp lệ, không trùng, theo đúng thứ tự backend; không thay thuật toán xếp hạng hay tự thêm bảng màu mẫu. Không có kết quả hoặc lỗi vẫn cho nhập màu/trang phục thủ công.

Đã bỏ nút, khối kết quả và yêu cầu người dùng **Xem trước quy ước**. **Lưu ngay / Tạo bình chọn** là thao tác trực tiếp; kiểm tra version/nguồn POLL/phạm vi chạy khi gửi. Nội dung đã được nhóm bình chọn tiếp tục bắt buộc theo kết quả được chốt; không mở đường sửa trực tiếp. Form khóa khi đang gửi để tránh lưu lặp.

Dresscode đã lưu trước đây hiện cùng danh sách với nháp/bình chọn/đã chốt và dùng chung bộ lọc trạng thái, phạm vi, ngày, tìm kiếm. Không còn khối riêng **Quy ước đang áp dụng** bọc trang cũ. Chi tiết giữ nguyên tên, nội dung nhiều màu và ảnh riêng tư; bản cũ vẫn chỉ đọc. Không tự chuyển văn bản cũ thành typed rule, không suy diễn nguồn xác nhận. Fallback cũ chỉ dùng khi workflow nâng cấp chưa tải được.

Kiểm chứng cuối: **306/306 tests trên 53 file**, trong đó Dresscode có **87 tests trên 8 file**; full ESLint, typecheck, production build và mock build đều đạt. Bao phủ lazy fetch, top 3 theo ranking, chọn/đóng/mở gợi ý, lưu một thao tác, version/POLL guards, chống gửi lặp và danh sách/bộ lọc/chi tiết legacy. HTTP trang mock cổng 5177 trả 200; đây chưa phải browser QA trực quan hoặc API/backend thật. Không sửa backend, dependency hoặc database trong delta này. Cảnh báo canvas JSDOM và chunk lớn vẫn như mốc trước.

## Đồng bộ phong cách với Lịch trình — 09/12/2026

Nguồn tham chiếu là giao diện hiện có trong `itinerary-page.tsx`, `day-plan.tsx` và `activity-editor.tsx`. Dresscode dùng cùng khung flex có thanh công cụ nền surface/viền dưới; bỏ tiêu đề 32px và khoảng đệm lớn. Nút/bộ lọc/control cao 40px, bo 12px; thẻ bo 20px, viền border và bóng rất nhẹ; dòng nội dung gọn có hover surface-muted. Form, chi tiết bình chọn, gợi ý và upload ảnh dùng cùng nhãn chữ nhỏ, nền surface-muted/60 và trạng thái chọn primary-soft.

Chỉ sửa presentation trong module Dresscode, không đổi stylesheet/global primitives hoặc trang Lịch trình. Giữ nguyên top 3 màu và gợi ý mở bằng nút, bỏ bước xem trước, poll bắt buộc, dữ liệu lịch sử và các guard/version/quyền hiện có.

Kiểm thử hiện có cho Dresscode + Lịch trình đạt **104/104 tests trên 11 file**; full ESLint, typecheck, production build, scoped Prettier và diff check đều đạt. Không thêm test chỉ kiểm class CSS; không chạy lại full suite 306 tests hoặc mock build trong delta chỉ đổi presentation này. Trang mock cổng 5177 trả HTTP 200. Đã thử kiểm tra browser thực bằng computer-use nhưng browser host báo unavailable và không chụp được accessibility state của cửa sổ Chrome; không có screenshot/visual QA PASS cho delta này.

## Bổ sung: thẻ kiểu trang phục và phiếu chung — 09/12/2026

Theo phương án người dùng chốt, màu và kiểu trang phục tiếp tục là hai câu hỏi trong cùng proposal/round, chung điểm đến và phạm vi hiện có; không sinh tổ hợp màu × kiểu dáng hoặc luồng riêng. Giữ cơ chế gợi ý màu/top 3 và các thao tác mở gợi ý theo yêu cầu.

Thẻ kiểu trang phục có tên ở trên, ảnh minh họa ở dưới và dấu chọn ở góc ảnh. Người tạo chọn/bỏ chọn thẻ để đưa phương án vào poll; thành viên chọn/bỏ chọn thẻ trong ballot. Ballot hỗ trợ radio semantics, điều hướng phím mũi tên/Home/End và tab theo lựa chọn. Tên và private image upload thủ công vẫn dùng được. Ảnh được lấy qua repository media có xác thực; ảnh thiếu/ẩn/lỗi dùng placeholder, hủy request cũ và thu hồi Blob URL. Gallery/báo cáo/ẩn ảnh trong ballot nằm ngoài nút chọn và chỉ tải khi mở phần ảnh tham khảo.

`Tự do` luôn có sẵn trong khối chọn trang phục khi mở gợi ý, nhưng chỉ trở thành phương án nếu người tạo chọn. Giá trị là GARMENT `{mode:'FREE'}`, không phải tên trang phục REQUIRED. Backend V015 và mock cùng chấp nhận REQUIRED/FREE cho phương án garment mới; INHERIT/RECOMMENDED không được công bố vào poll mới. FREE thắng vẫn giữ nguồn POLL, dừng kế thừa kiểu trang phục cha và được bảo vệ trước thay đổi trực tiếp. Màu được bình chọn độc lập vẫn áp dụng khi kiểu dáng là FREE.

Nút gửi phiếu chỉ bật khi trả lời đủ các mục trong `round.attributes`. Một lần gửi chứa cả màu và kiểu dáng nếu vòng hỏi cả hai; vòng bổ sung một mục chỉ cần mục đó. Đổi một lựa chọn giữ câu trả lời đã gửi của mục còn lại. Backend/mock kiểm tra đầy đủ trước khi ghi; phiếu từng phần và receipt lịch sử vẫn được giữ, lần gửi mới cần hoàn tất các mục đang hỏi. Kết quả tổng hợp riêng và chốt cùng transaction như luồng hiện có. Nút góp trang phục chỉ xuất hiện khi vòng hiện tại có câu GARMENT hoặc proposal còn là nháp.

Đã bỏ các mẫu gợi ý phong cách phổ thông hardcode. **Mapping điểm đến → kiểu trang phục, catalog thật và bộ ảnh minh họa được chuẩn bị ở lượt tiếp theo**, theo yêu cầu người dùng. Hệ thống hiện chỉ có điểm đến, chưa có hoạt động cụ thể để suy ra bơi/trekking; delta này không thêm quy tắc suy diễn hoặc dữ liệu giả. Khi thư viện rỗng/lỗi, giao diện giữ Tự do và nhập tay/upload. Các thẻ có dữ liệu trong test chỉ là fixtures. Bước nối catalog theo điểm đến chưa được coi là hoàn tất.

Generated Dresscode dùng backend `39f518435bffb0c267407209c54688e558d2e6b8`, với hash schema thực ghi trong `source-manifest.json`. Generated Plan và các module khác giữ nguyên.

Kiểm chứng: full frontend suite **320/320 tests trên 54 file**; sau bổ sung guard góp trang phục cho vòng chỉ hỏi màu và điều hướng thẻ, suite Dresscode cuối đạt **102/102 tests trên 9 file**. Full ESLint và typecheck đạt; thay đổi cuối trong workspace cũng qua scoped ESLint/Prettier và diff check. Production build và mock build đạt. Cảnh báo chunk lớn/canvas JSDOM vẫn như mốc trước. Backend tương ứng đạt **633/633 Vitest tests** và **26/26 migration tests**, Trip build, contract lint/check và REST inventory 190 operations. Browser inventory tiếp tục báo browser host unavailable; không có screenshot hoặc visual QA PASS cho delta này.

```text
npm run test -- --maxWorkers=4
npm run test -- --maxWorkers=3 src/features/dresscode
npm run lint
npm run typecheck
npm run build
npm run build:mock
node scripts/gen-api.mjs --only=dresscode
```

## Giới hạn còn lại

BE-18/FE-10 chưa phải gate phát hành hoàn chỉnh. Browser smoke bị công cụ dừng vì không xác minh được URL cửa sổ Edge; browser host cũng không khả dụng. Chưa có browser/API thực xuyên Gateway–gRPC–Travel–Automation–storage, device push hay kiểm tra mọi breakpoint/dark/light/zoom.

PostgreSQL tests cách ly; storage dùng mock. Không migrate DB thật, deploy, push, merge hoặc sửa dữ liệu người dùng. Rollout vẫn cần staging rehearsal, legacy report và môi trường storage/notification thực.

Outfit library rỗng là fallback hợp lệ theo plan; không tự tạo manifest ảnh thiếu nguồn/quyền sử dụng. Backend nhánh hiện tại chưa có `/plan/conflicts`; chỉ giữ hai component schemas có nguồn lịch sử để không phá client có sẵn, không quảng bá endpoint runtime chưa có.

API generation đọc filesystem backend. `source-manifest.json` ghi SHA-256 thực của từng schema và ref label; label không tự pin Git content. Các module chưa regenerate giữ header cũ. Generator hỗ trợ `--only=dresscode,plan` để giữ nguyên module khác.

## Commits và bảo toàn

- `3aec25b`: snapshot kế hoạch.
- Backend `1a5f7e6`: typed domain/resolver và schema nền.
- Backend `be09999`: workflow, migration V012/V013, media, Plan/PDF, notifications và legacy guards.
- Frontend `ebe5643`: workspace UI nền.
- Các mốc integration/correctness tiếp theo được ghi bằng `git log` trên hai nhánh hiện tại.

32 file backend có trước được kiểm SHA-256; thay đổi Finance/Automation được giữ riêng. `runtime-inventory.json` stage riêng delta Dresscode, không gom thay đổi Finance. Không dùng reset/stash/checkout để làm sạch workspace.
