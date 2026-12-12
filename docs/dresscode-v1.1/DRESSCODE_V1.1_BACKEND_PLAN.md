# Wolfari Dresscode V1.1 — Kế hoạch Backend

> Cập nhật 11/12/2026: luồng quản lý Dresscode bắt buộc **Hủy → Đã hủy → Xóa**. API typed schema 2 cho hủy mọi bản chưa hủy, kể cả đã chốt; hủy chuyển sang `CANCELLED` và kết thúc quyết định đang áp dụng trong cùng transaction. DELETE chỉ chấp nhận bản đã hủy, giữ lịch sử và không đổi Dresscode khác. Quyết định này thay thế mô tả ngừng/xóa bản đang áp dụng trong snapshot bên dưới.

> Cập nhật 11/12/2026: [Quy tắc phương án bình chọn](POLL_OPTION_POLICY.md) thay thế các quy định cũ về khóa sau phiếu đầu. Sau khi tạo cuộc bình chọn, phương án đã thêm không được sửa/xóa; vẫn được thêm phương án mới khi đang mở mà giữ nguyên phiếu.

> Snapshot kế hoạch. Tiến độ và bằng chứng triển khai hiện tại: [Implementation status](IMPLEMENTATION_STATUS.md).

**Ngày lập:** 09/12/2026, múi giờ Asia/Saigon.\
**Loại tài liệu:** Kế hoạch triển khai; chưa phải mã nguồn hoặc bằng chứng nghiệm thu.\
**Tên đợt công việc:** V1.1 theo yêu cầu đặt tên tài liệu.\
**Cơ sở nghiệp vụ:** [writing-block.md](../../../writing-block.md) phiên bản **1.3**, nội dung yêu cầu lập kế hoạch và các quyết định bổ sung trong phiên làm việc. Quyết định bổ sung mới hơn được ưu tiên khi khác đặc tả.\
**Tài liệu liên quan:** [Kế hoạch Frontend](DRESSCODE_V1.1_FRONTEND_PLAN.md), [Roadmap phối hợp](DRESSCODE_V1.1_IMPLEMENTATION_ROADMAP.md).

## 1. Trạng thái khảo sát và ranh giới công việc

| Nội dung                         | Trạng thái được dùng làm cơ sở                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Backend                          | `Wolfari-backend`                                                                                                               |
| Nhánh đang checkout              | `feat/dresscode-outfit-suggestions`                                                                                             |
| HEAD                             | `788177c954e08f092ef75313da414e71db17bd5b`                                                                                      |
| Cơ sở nhánh                      | `9e8ba2ea6f6bc684514420ffc18de8eebf0900ab`                                                                                      |
| Working tree Backend             | 30 tệp tracked thay đổi và 2 tệp untracked được giữ nguyên; phần lớn liên quan Finance/Automation và thay đổi có sẵn            |
| Frontend phối hợp                | `Wolfari-web-new`, nhánh `feature/dresscode-v1.1`, HEAD `c5799269e68f53544012d758631872058a923a39`                              |
| Thao tác trong bước lập kế hoạch | Đọc mã nguồn, đối chiếu nghiệp vụ, tạo tài liệu Markdown; không chỉnh sửa ứng dụng, không chạy migration hoặc thay đổi database |
| Commit tài liệu được cho phép    | Sau rà soát, chỉ commit ba bản sao kế hoạch trong `Wolfari-web-new/docs/dresscode-v1.1/`; giữ bản bàn giao ở workspace root     |

Kế hoạch dựa trên mã nguồn thực của nhánh Backend trên, kể cả việc nhận diện các thay đổi local cần bảo toàn. Không lấy tên nhánh làm bằng chứng rằng đã có hệ thống gợi ý outfit: `docs/architecture/dresscode-outfit-suggestions.md` ghi rõ follow-up hiện tại bổ sung option, số cử tri và quản lý scope; chưa thêm model sinh outfit.

Không tạo nhánh Backend mới, không reset/stash/merge/rebase, không commit mã ứng dụng hoặc thay đổi Backend. Người dùng đã cho phép commit tài liệu vào nhánh Frontend sau khi rà soát: commit chỉ gồm ba bản sao kế hoạch trong `docs/dresscode-v1.1/`, không gồm thay đổi ứng dụng hoặc các tệp local khác; chưa có yêu cầu push. Khi triển khai, rà lại HEAD, migration kế tiếp và working tree trước khi sửa từng nhóm tệp; không đưa thay đổi Finance có sẵn vào Dresscode.

## 2. Những quyết định nghiệp vụ đã khóa

1. Có bốn cấp `TRIP`, `DAY`, `SESSION`, `ACTIVITY`; màu và trang phục resolve độc lập theo `ACTIVITY > SESSION > DAY > TRIP`.
2. Màu có `FIXED`, `FREE`, `INHERIT`; `FIXED` chứa đúng **một màu chính**. Trang phục có `REQUIRED`, `RECOMMENDED`, `FREE`, `INHERIT`, có tập biến thể được chấp nhận.
3. Không triển khai ngoại lệ cá nhân, phối nhiều màu, bình chọn tổ hợp màu × trang phục hoặc engine kiểm tra tương thích outfit.
4. Plan Editors quản lý bản nháp dùng chung, mở/hủy cuộc bình chọn và hủy đề xuất chưa chốt. Thành viên đang tham gia được góp phương án trước phiếu đầu tiên. Chỉ chủ chuyến xác nhận mọi quy ước chính thức.
5. Một đề xuất chung có thể hỏi một hoặc hai nội dung độc lập. Nếu hỏi cả màu và trang phục, phải có kết quả hợp lệ cho **cả hai** trước khi áp dụng bất kỳ nội dung nào.
6. Nếu một nội dung có kết quả còn nội dung kia 0 phiếu, giữ kết quả sẵn sàng ở trạng thái chưa áp dụng; mở vòng mới chỉ cho nội dung thiếu. Chốt cuối cùng áp dụng đồng thời các thuộc tính thay đổi của đề xuất.
7. Đề xuất chỉ hỏi một thuộc tính được hoàn tất độc lập; thuộc tính còn lại giữ nguyên cả nội dung và nguồn gốc xác nhận.
8. Cuộc bình chọn chỉ kết thúc khi tới hạn hoặc 100% thành viên đủ điều kiện đã trả lời đủ câu hỏi của vòng đó. Tập cử tri rỗng không thỏa 100%.
9. Đạt 100% trước hạn **không tự đóng** và không tự chốt. Thành viên vẫn được đổi phiếu khi vòng còn mở; hệ thống chỉ bật thao tác đóng/chốt cho chủ chuyến và kiểm tra lại trong transaction.
10. Không có ngưỡng tham gia/đồng thuận. Mỗi câu hỏi chỉ chốt phương án nhiều phiếu nhất; hòa thì chủ chuyến chọn trong nhóm đồng dẫn đầu hoặc mở vòng mới. 0 phiếu không tạo winner.
11. Thành viên mới được vote khi OPEN; phiếu người đã rời bị loại khỏi tally đang mở. Khi đóng, cố định eligible-member snapshot và kết quả; thay đổi membership sau đó không làm đổi kết quả hoặc mở lại vòng.
12. Đóng vì hết hạn có cutoff logic bằng hạn đã công bố; đóng sớm có cutoff bằng thời điểm transaction của server. Lazy materialization sau deadline phải tái dựng dữ liệu tại cutoff.
13. Phiếu đầu tiên ở **bất kỳ câu hỏi nào** khóa **toàn bộ round**, gồm tất cả câu hỏi, phương án, phạm vi, nội dung chữ và attachment ảnh. Ví dụ COLOR nhận phiếu thì GARMENT cũng bị khóa dù còn 0 phiếu. Dấu `first_vote_ever` tồn tại bền vững, không mở khóa khi người đã vote rời nhóm hoặc valid tally trở về 0. Muốn đổi phải tạo phiên bản câu hỏi/vòng mới; không chuyển phiếu cũ.
14. Thuộc tính được chốt trực tiếp có thể được chủ chuyến sửa trực tiếp và thông báo. Thuộc tính đã chốt qua vote phải bình chọn lại; không dùng Lưu ngay, xóa/tạo lại, ngừng áp dụng hoặc ghi đè cấp dưới để đi vòng.
15. Mỗi scope có tối đa **một đề xuất thay thế chung đang xử lý**; bản đang có hiệu lực tiếp tục áp dụng đến khi bản mới được xác nhận.
16. Tập con ở scope DAY/SESSION là giao của danh sách hoạt động đã chọn với ngày/buổi hiện tại. Hoạt động chuyển ngày/buổi rời scope cũ và theo scope đích; Dresscode ACTIVITY đi theo đúng ID lần ghé.
17. Mỗi hoạt động thuộc tối đa một buổi. Hệ thống gợi ý theo giờ bắt đầu; người tổ chức có thể gán thủ công một buổi. Hoạt động chưa có giờ và chưa được gán thì chưa thuộc buổi nào.
18. Ảnh chỉ tham khảo, tối đa **6 ảnh/phương án**, JPEG/PNG, tối đa **2 MiB/ảnh**; tái dùng xử lý ảnh riêng tư hiện có. Thành viên hiện tại được báo cáo ảnh; chỉ OWNER được ẩn ảnh không phù hợp, có audit và placeholder. Uploader chỉ được bỏ upload staging của chính mình khi chưa liên kết. Không có hàng chờ duyệt; ẩn ảnh không sửa chữ, phiếu hoặc evidence đã được bỏ phiếu. Thư viện và catalog có thể rỗng ở lần phát hành đầu.
19. Poll cũ chưa xác nhận được hủy có giữ phiếu/lịch sử và chuẩn bị bản nháp typed để rà soát/mở vòng mới; không chuyển phiếu. Quy ước cũ đã xác nhận được bảo toàn. Dữ liệu mơ hồ chỉ đọc cho đến khi rà soát.
20. Khi màu/trang phục có vẻ không tương thích, cảnh báo và để chủ chuyến rà soát. Hệ thống không tự đổi kết quả hoặc tự ngăn theo một thuật toán tương thích chưa có.

Các mục trên là yêu cầu của đợt triển khai, không phải danh sách câu hỏi để hỏi lại.

## 3. Đối chiếu hiện trạng với mã nguồn

Mọi đường dẫn ở mục này tính từ `Wolfari-backend/`.

| Module             | Hiện trạng và bằng chứng                                                                                                                           | Vấn đề so với đợt nâng cấp                                                                   | Hướng xử lý                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Domain             | `src/dresscode/domain.ts` trong Trip: `Scope`, `ProposalOption`, `colors()`, `scope()`, `tallyVotes()`; option có `colors[]` và `instruction`      | Bắt 1–8 màu; chưa có FREE/INHERIT có kiểu; chưa có garment mode/biến thể                     | BE-01/02: typed attributes và validation, giữ legacy payload riêng                |
| REST/BFF           | `apps/api-gateway/src/dresscode-proxy.ts`: `fields`, `dresscodeRoute()`, `DresscodeProxy.handle()`                                                 | Whitelist và route đang theo một option chung; chưa có nhiều vòng/câu hỏi                    | Mở rộng có version, whitelist cả Gateway lẫn Trip; giữ session/CSRF/idempotency   |
| Workflow           | `apps/trip-workspace-service/src/dresscode/dresscode.service.ts`: `execute()`, `saveProposal()`, `openPoll()`, `vote()`, `closePoll()`, `decide()` | Một poll/proposal, một phiếu/member; DECIDE dùng quyền Plan Editor và không bắt winner       | BE-06…11                                                                          |
| Scope và chiếm chỗ | `dresscode/scope-occupancy.ts`: `assertDresscodeScopeAvailable()`                                                                                  | DRAFT/VOTING/CLOSED và bản confirmed active đều chiếm scope; phải xóa trước khi tạo thay thế | Giữ một bản active và cho một đề xuất pending cùng scope; chuyển hiệu lực atomic  |
| Hiệu lực           | `DresscodeService.list()`, đoạn `effective_by_activity`: chọn một decision theo scope rồi lấy nguyên option                                        | Không merge từng thuộc tính, không trả nguồn riêng                                           | Một canonical resolver dùng chung, BE-04                                          |
| Buổi               | `domain.ts/sessionForHour()`, `effectiveScopeKeys()`; `activities()` lấy giờ bắt đầu theo timezone Trip                                            | Buổi chỉ suy giờ; chưa lưu lựa chọn thủ công và tập con                                      | BE-03; không tạo một hệ thống Activity riêng                                      |
| Quyền              | `planning/plan.service.ts/isPlanEditor()`, `planning/plan.projection.ts/ACCESS_SQL`; `EDITOR_ACTIONS`                                              | `ALL_MEMBERS`/selected editor hiện được DECIDE; không đồng nghĩa chủ chuyến                  | Tách owner-confirm khỏi quyền chuẩn bị; recheck trong service                     |
| Membership         | `openPoll()` chụp `dresscode_poll_electorate`; `vote()` yêu cầu có trong electorate; `pollTally()` loại member đã rời                              | Người mới không vote được; lazy close tính theo membership lúc đọc                           | BE-09: OPEN current membership, CLOSED as-of cutoff                               |
| Lock và receipt    | `execute()/access()` khóa operation và Trip, kiểm tra quyền/receipt, tăng revision, audit/outbox trong transaction                                 | Có thể tái dùng; cần thêm kiểm tra per-question và snapshot                                  | Giữ cơ chế nền; không tăng Plan version cho mỗi lần vote                          |
| Membership writer  | `membership/membership.repository.ts/lockTrip()`; `trip-invitations.service.ts/lock()`                                                             | Đã khóa Trip trước membership; thuận lợi để chống join/leave race                            | Dùng cùng lock order; không thêm distributed lock                                 |
| Option sau mở poll | `migrations/V010.sql`, `addOption()`                                                                                                               | V010 cho append suốt thời gian OPEN; chưa khóa sau phiếu đầu                                 | BE-08: cập nhật trigger và service, kiểm thử race                                 |
| Provenance         | Proposal có `source=MANUAL                                                                                                                         | DSS`; decision không tách DIRECT/POLL theo thuộc tính                                        | Nguồn gợi ý không phải nguồn xác nhận; mất khả năng bảo vệ mixed-origin           | BE-05: lưu origin và evidence riêng từng thuộc tính |
| API thủ công cũ    | `planning/dress-code.service.ts`; `planning/plan-items.service.ts`; `synchronization.ts/assertLegacyDresscodeMutable()`                            | Chỉ bảo vệ mirror active; generic writer cũng có thể thay Dresscode                          | Dùng shared guard cho mọi writer; giữ đọc legacy                                  |
| DSS Apply cũ       | `planning/recommendation.service.ts`, nhánh ghi `DRESS_CODE` trong `apply()`                                                                       | Có thể tạo quy ước ACTIVITY qua đường khác                                                   | Chuyển thành nháp khi chưa owner-confirm, không bypass nguồn POLL                 |
| Ảnh                | `planning/dress-code-image.service.ts/DressCodeImageService`, `apps/api-gateway/src/dress-code-image-http.ts`                                      | Một ảnh/proposal; uploader phải Plan Editor; chưa có quan hệ nhiều ảnh/option                | BE-12/13: media asset + attachment theo option, current-member contribution       |
| Gợi ý màu          | Travel `src/dresscode/dresscode-ranking.service.ts`, `ranking.ts`, `palette.ts`; Trip `recommend()`                                                | Đã có ranking màu/provenance; không phải model gợi ý kiểu đồ                                 | Tái dùng nguyên tắc nguồn/thiếu dữ liệu, không làm lại scoring màu                |
| Lưu ý trang phục   | Travel `src/clothing-notices/`; Trip `previewClothingNotices()`                                                                                    | Đã có preview theo hoạt động, không lưu quyết định                                           | Giữ độc lập gợi ý/lưu ý/quy ước; BE-14 bổ sung catalog curated                    |
| Đồng bộ lịch       | `dresscode/synchronization.ts`: `syncDresscodeActivity()`, `syncUpdatedDresscodeActivities()`, `syncDresscodeTripContext()`                        | Có invalidation/audit/hủy khi xóa activity; cần scope subset và per-attribute impact         | BE-03/04/16/17                                                                    |
| Plan               | `planning/plan.projection.ts/readPlanLists()`, `plan.grpc.ts`; `trip.proto/PlanDressCode`                                                          | Mirror TRIP/DAY/ACTIVITY; SESSION không được biểu diễn đầy đủ                                | Canonical effective view cho các consumer, BE-16                                  |
| PDF                | `apps/trip-workspace-service/src/plan-pdf.service.ts/PlanPdfService`, `renderPlanPdf()`                                                            | PDF thật ở Trip, đọc `plan.dress_codes`; chưa có typed effective view                        | Cập nhật renderer/snapshot trong Trip; không chuyển PDF sang export-worker        |
| Export Worker      | `apps/export-worker/src/app.module.ts` chỉ đăng ký infrastructure                                                                                  | Không phải pipeline PDF nghiệp vụ hiện tại                                                   | Không thêm một worker xuất kế hoạch mới trong đợt này                             |
| Thông báo          | Trip `dresscode-notification-context.ts`; Automation `src/dresscode-notification/`                                                                 | Có inbox/dedupe/recheck; poll recipients đang dựa electorate cũ                              | BE-17 mở rộng theo round/current membership, không gửi “đã chốt” cho ready result |
| Database           | Trip `migrations/V009.sql`, `V010.sql`; `scripts/migrations.mjs`                                                                                   | Unique một poll/proposal và option màu bắt buộc cản mô hình mới                              | Forward migration từ V011; không sửa migration đã công bố                         |

## 4. Kiến trúc mục tiêu và mô hình dữ liệu

### 4.1. Giữ ranh giới service hiện tại

- **Trip:** quy ước, phạm vi, nháp, câu hỏi, vòng bình chọn, phiếu, member eligibility, quyết định, origin, version, audit, outbox và Plan/PDF.
- **Travel:** dữ liệu POI/provider, ranking màu, lưu ý, catalog gợi ý trang phục và provenance curated. Không đưa quyền quyết định nhóm sang Travel.
- **Gateway:** REST/BFF, session/CSRF, body whitelist, mapping lỗi/RPC; không sở hữu database nghiệp vụ.
- **Automation:** context notifications/inbox/delivery. Không quyết định Dresscode hoặc winner.
- **Media:** dùng lại private MinIO và xử lý ảnh hiện có. Không tạo ảnh bằng AI, không cam kết nhận biết mọi mã HEX.

Không transaction hoặc JOIN xuyên database. Lấy snapshot trong transaction ngắn, gọi Travel/provider sau khi đóng transaction, recheck quyền/version trước khi dùng kết quả ghi.

### 4.2. Typed attributes và ý nghĩa giữ nguyên

```ts
type Attribute = 'COLOR' | 'GARMENT';
type ColorRule =
  { mode: 'FIXED'; primary_color: { name_vi: string; hex: string } } | { mode: 'FREE' | 'INHERIT' };
type GarmentRule =
  | {
      mode: 'REQUIRED' | 'RECOMMENDED';
      name: string;
      accepted_variants: string[];
    }
  | { mode: 'FREE' | 'INHERIT' };
type ConfirmationOrigin = 'DIRECT' | 'POLL' | 'LEGACY_UNKNOWN';
```

`KEEP`/“Giữ nguyên” là ý định của lệnh sửa, không phải mode của quy ước. Backend copy thuộc tính không đổi cùng origin/evidence; không biến nó thành INHERIT hoặc FIXED. Không dùng chuỗi instruction để suy mode. Khi không có nguồn cấp trên, resolver trả `UNSET` ở kết quả tính toán, không tự ghi FREE vào dữ liệu.

Mỗi thuộc tính đã xác nhận lưu: typed value, origin, người/thời điểm xác nhận, source decision, source poll/question/option nếu có. `source=MANUAL|DSS` tiếp tục diễn tả nguồn đề xuất, độc lập với origin xác nhận.

### 4.3. Proposal, question, round và kết quả sẵn sàng

**Proposal** là một đề xuất thay đổi chung tại một canonical scope. Nó giữ `required_attributes`, base decision/version, phạm vi đã trình bày và nội dung thay đổi. `required_attributes` không được tự rút bớt trong khi chờ để chốt một nửa.

**Question** thuộc COLOR hoặc GARMENT, có version và các option có kiểu tương ứng. Mỗi option gắn một câu hỏi; không có option chứa cả màu và kiểu đồ. Có thể chuẩn bị câu hỏi trong bản nháp trước khi mở round.

**Round** là một lần mở bình chọn có deadline, gồm một hoặc hai question độc lập. Một proposal có nhiều round. Vòng mới chỉ hỏi phần chưa có kết quả hoặc phần được chủ động đưa ra vote lại, không copy phiếu từ round cũ.

**Question result** được cố định khi round đóng: cutoff, danh sách cử tri, phiếu hợp lệ, counts, winner IDs và trạng thái `READY` hoặc `NO_VOTES`. READY chưa phải hiệu lực. Winner hòa có ít nhất một phiếu vẫn là kết quả hợp lệ; chủ chuyến chọn trong tập đồng dẫn đầu khi chốt.

Với proposal hai thuộc tính, có màu READY và trang phục NO_VOTES: proposal chờ, bản chính thức giữ nguyên; round mới chỉ hỏi GARMENT. Khi cả hai READY, áp dụng cả hai trong một transaction. Kết quả hai câu hỏi có thể từ hai round và hai snapshot cử tri khác nhau; provenance phải thể hiện điều đó.

Với proposal một thuộc tính kết thúc 0 phiếu, không có kết quả để chốt. Chủ chuyến có thể mở vòng mới; nếu không thay đổi nội dung nguồn POLL đang được bảo vệ, có thể hủy đề xuất rồi dùng luồng DIRECT riêng, ghi đúng nguồn quyết định. Không gán nhãn “kết quả bình chọn” cho quyết định này. Quyền đó không cho phép Lưu ngay phần thiếu của một proposal chung đang chờ hoặc ghi đè official POLL cũ.

### 4.4. Dữ liệu và forward migration dự kiến

Tên chi tiết cột/index được chuẩn hóa khi viết migration, nhưng cấu trúc và invariant dưới đây là phạm vi triển khai đã xác định:

| Đối tượng                           | Thay đổi dự kiến                                                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dresscode_proposals`               | Thêm schema version, `required_attributes`, base decision/version, replacement relation, scope selection mode; một pending proposal chung/canonical scope                                              |
| `dresscode_scope_activities` mới    | ID các hoạt động được chọn trong phạm vi; không dùng POI ID; hoạt động bị xóa vẫn giữ reference lịch sử                                                                                                |
| `dresscode_questions` mới           | Proposal, loại thuộc tính, version câu hỏi, typed draft value và trạng thái khóa                                                                                                                       |
| `dresscode_options`                 | Thêm question reference/typed payload; giữ legacy `colors/instruction`; CHECK theo schema version, không phá dữ liệu 2–8 màu cũ                                                                        |
| `dresscode_polls`                   | Bỏ unique chỉ theo proposal; thêm round number, close reason, logical cutoff, membership revision và dấu bền vững `first_vote_ever`; unique `(proposal_id, round_number)`                              |
| `dresscode_poll_questions` mới      | Liên kết round với phiên bản câu hỏi được hỏi; composite FK chống đưa option sai câu hỏi vào phiếu                                                                                                     |
| `dresscode_votes`                   | Key theo round + question + membership ID, giữ lựa chọn cuối khi OPEN và `updated_at`; thêm composite FK phù hợp                                                                                       |
| `dresscode_question_results` mới    | Frozen tally, eligible-member snapshot, winner IDs, cutoff; mỗi question result bất biến sau đóng                                                                                                      |
| `dresscode_decisions`               | Giữ quyết định aggregate/version scope, bổ sung typed schema; option đơn cũ giữ cho lịch sử, không ép quyết định hai câu hỏi về một option                                                             |
| `dresscode_decision_attributes` mới | Typed snapshot và origin/evidence của từng thuộc tính; tham chiếu source result; phần giữ nguyên bảo toàn nguồn xác nhận cũ                                                                            |
| Activity/session assignment         | Lưu tối đa một buổi thủ công/activity; có origin AUTO/MANUAL, ngày theo lịch thực; chưa có giờ/chưa gán thì không thuộc buổi                                                                           |
| Media                               | Asset riêng tư và quan hệ ordered attachments theo option/garment variant; trạng thái available/hidden, audit OWNER ẩn ảnh và placeholder; giữ liên kết/evidence gốc, không đưa object key ra response |
| Legacy review                       | Marker schema/review status, mapping legacy ID sang typed record khi rõ nghĩa; nội dung chưa rõ giữ nguyên/read-only                                                                                   |

Giữ một bản chính thức aggregate cho canonical scope, cho một đề xuất mới cùng tồn tại. Unique active decision theo scope và version hiện có tiếp tục bảo vệ đầu chính thức; constraint pending riêng không được coi CONFIRMED là pending. Dữ liệu trùng scope cũ không tự chọn một bản thắng: giữ lịch sử và yêu cầu rà soát trước khi chuyển scope đó sang chỉnh sửa typed.

Trip hiện tới V010; migration mới bắt đầu **V011 nếu vẫn còn trống tại lúc triển khai**. Mỗi migration kế tiếp nối số liên tục, đăng ký `docs/database/SHA256SUMS.forward.txt`, readiness trong `packages/database/src/index.ts`, cùng inventories/test tại `scripts/foundation.test.ts` và `scripts/database-integration.mjs`. Không sửa V009/V010, checksum baseline hoặc migration DSS đã công bố.

### 4.5. Scope, resolve và guard

`ALL` dùng toàn bộ hoạt động hiện thuộc scope. `SELECTED` dùng giao của ID đã chọn và hoạt động hiện thuộc scope. DAY/SESSION không đi theo hoạt động sang ngày/buổi khác; ACTIVITY đi theo ID lần ghé. UI nhận danh sách bao gồm/không còn thuộc scope và lý do thay đổi.

AUTO session gợi ý theo giờ bắt đầu local; MANUAL cho phép một lựa chọn khác. Không cho một activity thuộc hai buổi. Không suy buổi cho activity thiếu giờ và chưa được gán. Ngày vẫn lấy từ lịch trình, không dùng assignment để giữ activity ở ngày cũ.

Resolver xét từng thuộc tính, bỏ qua nháp/phiếu/kết quả READY chưa xác nhận; gặp INHERIT thì tiếp tục lên trên, gặp FREE thì dừng với tự do. Trả typed value, source scope, source decision và origin. Mọi nơi đọc Plan/Dresscode/PDF dùng cùng resolver.

Shared change guard tính trước/sau, phát hiện phần có origin POLL sẽ bị thay đổi. Guard chạy cả khi direct update, ngừng/xóa, tạo quy ước cấp dưới, generic Plan DRESS_CODE và DSS Apply; chủ chuyến cũng không được bypass. Dịch chuyển lịch trình xử lý theo quy tắc phạm vi đã khóa và có impact notice, không tự biến thành lệnh sửa trực tiếp nội dung quy ước.

### 4.6. Membership, thời gian và transaction

Lock order dùng lại operation → Trip → membership/poll → question/options/decision. Không thay order riêng ở Dresscode khiến deadlock với invitation/member writer. `access()` hiện khóa Trip; `MembershipRepository.lockTrip()` và invitation `lock()` cũng khóa Trip trước.

OPEN dùng current membership; người mới được vote. Electorate cũ không còn là gate bất biến. Có thể bổ sung membership vào electorate khi vote để giữ FK, nhưng snapshot đóng phải bao gồm cả người không vote.

Khi owner đóng/chốt sớm, transaction dùng DB clock, đọc lại current members và phiếu; chỉ cho đóng nếu tập không rỗng và mọi người đã trả lời đủ câu hỏi của round. 100% ở response trước đó chỉ giúp UI bật nút, không phải quyền chốt được bảo lưu.

Khi hết hạn, cutoff bằng `closes_at`, dù materialize sau đó. Eligibility as-of:

```sql
joined_at <= cutoff
AND (left_at IS NULL OR left_at > cutoff)
```

Chỉ dùng phiếu `updated_at <= cutoff`. Dữ liệu membership theo ID và timestamp hiện có đủ dựng snapshot khi deadline bất biến và DB ngăn mọi vote write sau cutoff. Kiểm tra DB clock ngay trong lệnh ghi, không dựa riêng `Date.now()` kiểm tra trước một thao tác có thể ghi sau hạn. Không cần thêm scheduler hoặc ledger phiếu chỉ để sửa lazy close.

CLOSED giữ snapshot/winners bất biến; thành viên vào/rời sau cutoff không đổi kết quả. Chủ chuyến hiện tại phải còn quyền lúc xác nhận. Nếu chưa đóng và owner yêu cầu finalize tại 100%, close + freeze + kiểm tra winner + áp dụng diễn ra cùng transaction. Nếu đã đóng vì deadline, finalize dùng frozen result.

Giữ receipt/idempotency: replay cùng key/body trả outcome cũ sau khi kiểm tra quyền hiện tại; payload khác trả conflict. Finalize đổi hai thuộc tính vẫn chỉ tăng Plan/export revision một lần; vote không tăng Plan version. Các lệnh sửa draft có thể dùng expected plan/proposal version theo nền hiện hữu.

## 5. API và hợp đồng phối hợp Frontend

Giữ root `/api/v1/trips/{tripId}/dresscode`. Thêm schema version typed trong OpenAPI và các capabilities; không âm thầm đổi payload cũ thành nghĩa mới. Client mới phải đọc permission riêng, không lấy `can_edit` làm `can_confirm`.

| API/lệnh                                                                     | Payload hoặc projection mới                                                                                  | Quyền và nguyên tắc                                                                   |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `GET /dresscode`                                                             | Proposals, round/questions/results, pending replacement, typed effective per activity, legacy review markers | Member đọc; không công bố READY như chính thức                                        |
| `POST /dresscode/proposals`                                                  | Scope, ALL/SELECTED, activity IDs, required attributes, typed question/options, base decision version        | Plan Editor tạo nháp chung                                                            |
| `PATCH /dresscode/proposals/{id}`                                            | Expected proposal/plan version, chỉ phần nháp được sửa                                                       | Plan Editor; nội dung đã vote không bị sửa tại chỗ                                    |
| `POST /dresscode/proposals/{id}/options`                                     | Question ID, typed option, tối đa 6 attachment IDs                                                           | Active member góp trước phiếu đầu; service và DB kiểm tra lại                         |
| `POST /dresscode/polls`                                                      | Proposal ID, question-version IDs, deadline bất biến, expected version                                       | Plan Editor mở round đầu hoặc round bổ sung                                           |
| `PUT /dresscode/polls/{id}/vote`                                             | Question ID + option ID; có thể gửi nhiều answer độc lập trong một lệnh được validate atomic                 | Active member; một lựa chọn/question; chỉ OPEN/trước deadline                         |
| `POST /dresscode/polls/{id}/close`                                           | Expected round/proposal version                                                                              | Đóng sớm chỉ owner khi 100%; hết hạn theo cutoff; không finalize tự động              |
| `POST /dresscode/decisions`                                                  | Proposal ID, lựa chọn winner cho toàn bộ required attributes, expected plan/scope/base version               | Chỉ owner; chờ đủ kết quả, finalize atomic                                            |
| `POST /dresscode/proposals/{id}/cancel`, `POST /dresscode/polls/{id}/cancel` | Lệnh cancel rõ nghĩa; giữ lịch sử và official cũ                                                             | Plan Editor; không dùng DELETE để ngừng official POLL                                 |
| Discontinue proposal                                                         | Typed đề xuất ngừng thuộc tính/scope, impact preview                                                         | Owner; origin POLL phải qua vote; có thể dùng INHERIT trong round lấy ý kiến thay đổi |
| Media upload/read/report                                                     | Asset ID/metadata, option attachments, private authenticated read                                            | Contribution theo membership; không trả bucket/object key                             |
| Outfit suggestions/catalog                                                   | Activity context, curated suggestions, variants/assets, provenance/empty result                              | Member đọc; không ghi Plan hoặc tự tạo REQUIRED                                       |
| `clothing-notices/preview`                                                   | Giữ preview hiện có; cùng scope IDs                                                                          | Lưu ý độc lập, không đổi decision hoặc vòng bình chọn                                 |

Projection tối thiểu cho mỗi câu hỏi: `attribute_type`, `round_id`, `status`, `counts`, `total_valid_votes`, `winning_option_ids`, `my_option_id`, `result_ready`, `source_result_id`. Projection proposal thêm `required_attributes`, `ready_attributes`, `missing_result_attributes`, `can_confirm`, `cannot_confirm_reason`, `base_decision_version`.

Projection round thêm eligible/completed counts, deadline, logical cutoff khi đóng, close reason và `can_close_early`. Không coi người chỉ trả lời màu là đã hoàn tất round hỏi hai nội dung. Không cộng phiếu của COLOR sang GARMENT.

Lỗi cần chuẩn hóa thành reason ở envelope hiện có: `OWNER_REQUIRED`, `POLL_NOT_FINISHABLE`, `QUESTION_LOCKED`, `NO_VALID_VOTES`, `OPTION_NOT_TOP_RANKED`, `MISSING_QUESTION_RESULT`, `REPLACEMENT_PENDING`, `BASE_DECISION_CHANGED`, `LEGACY_REVIEW_REQUIRED`, `SCOPE_CONFLICT`. Mapping tiếp tục dùng 400/403/404/409 theo nền; không phát sinh status tùy ý cho mỗi trường hợp.

Quyền media cụ thể: active member được report; chỉ OWNER được hide ảnh không phù hợp. Hide tạo audit và placeholder, giữ attachment identity, nội dung chữ, votes và evidence lịch sử; không thay ảnh bằng ảnh khác hoặc sửa phương án sau khóa. Uploader có thể discard upload staging của chính mình khi chưa gắn vào phương án; quyền đó không áp dụng cho attachment đã liên kết. Không có approval queue trước khi thành viên góp phương án.

`ExecuteDresscode` hiện dùng JSON envelope; giữ RPC transport nhưng typed DTO/validation phải thống nhất ở Trip, Gateway và OpenAPI. Khi thêm field canonical effective vào Plan protobuf, cập nhật schema, mã sinh bằng generator, contract catalog/inventory và FE generated client; không sửa mã sinh bằng tay.

## 6. Danh mục công việc Backend

Các đường dẫn dưới đây tính từ `Wolfari-backend/`. Tệp mới là dự kiến, không phải tuyên bố đã có mã.

### BE-01 — Domain và contracts độc lập theo thuộc tính

- **Ưu tiên / độ phức tạp:** P0 / L. **Phụ thuộc:** không.
- **Mục tiêu:** khóa DTO typed và vocabulary dùng chung BE–FE theo mục 2/4/5.
- **Hiện tại → mong muốn:** option màu + instruction chung → ColorRule/GarmentRule, question types, proposal required attributes, origin, readiness và quyền owner.
- **Tệp:** `apps/trip-workspace-service/src/dresscode/domain.ts`, `apps/api-gateway/src/dresscode-proxy.ts`, `docs/api/dresscode.openapi.json`, `packages/contracts/proto/wolfari/trip/v1/trip.proto`, catalog/schema client liên quan.
- **Dữ liệu/API:** schema version; một HEX cho FIXED; typed garment/variants; question/result projections; reason codes; no partial finalize của proposal hai thuộc tính.
- **Rủi ro:** payload cũ bị diễn giải sai, FE coi READY là confirmed. Giữ adapter legacy và enum trạng thái rõ.
- **Test:** FREE/INHERIT/UNSET khác nhau; garment-only không cần màu; FIXED 0/2 màu bị từ chối; wrong-question option; unknown fields; schema hợp lệ cho shared wait.
- **Nghiệm thu:** OpenAPI và validator mô tả đúng tất cả quyết định khóa; FE có thể triển khai mock theo contract mà không tự suy quyền/nghiệp vụ.

### BE-02 — Forward schema và ràng buộc dữ liệu

- **Ưu tiên / độ phức tạp:** P0 / XL. **Phụ thuộc:** BE-01.
- **Mục tiêu:** lưu được typed questions, nhiều round, frozen result và mixed-origin mà không phá lịch sử.
- **Hiện tại → mong muốn:** V009/V010 một poll/proposal, colors bắt buộc, một option/decision → mô hình mục 4.4.
- **Tệp:** migration Trip mới từ `apps/trip-workspace-service/migrations/V011.sql`, `docs/database/SHA256SUMS.forward.txt`, `packages/database/src/index.ts`, `scripts/foundation.test.ts`, `scripts/database-integration.mjs`.
- **Dữ liệu/API:** additive tables/cột/FK/check; unique round number; unique một pending/scope; giữ active decision unique; validation typed tách legacy.
- **Rủi ro:** sửa published migration, thiếu composite FK, duplicate legacy ngăn migration. Không xóa/ép dữ liệu mơ hồ cho qua constraint.
- **Test:** fresh install, upgrade/replay, invalid typed DB write, vote sai question/round, duplicate pending, migration rollback transaction lỗi trong DB cô lập.
- **Nghiệm thu:** migration/inventory/checksum khớp; legacy tồn tại đầy đủ; DB bảo vệ invariant chứ không chỉ dựa giao diện.

### BE-03 — Scope, tập con và một buổi/activity

- **Ưu tiên / độ phức tạp:** P0 / L. **Phụ thuộc:** BE-01/02.
- **Mục tiêu:** scope thực phản ánh occurrence và lịch hiện tại.
- **Hiện tại → mong muốn:** scope theo type/date/start hour → ALL/SELECTED intersection, manual one session, untimed unassigned.
- **Tệp:** `dresscode/domain.ts`, `dresscode.service.ts/activities()/activityInsideScope()/assertScope()`, `planning/plan.service.ts`, `dresscode/synchronization.ts`; module scope resolver mới nếu cần tách.
- **Dữ liệu/API:** selected activity IDs; assignment AUTO/MANUAL; preview covered/uncovered activities, timezone local.
- **Rủi ro:** dùng POI thay activity ID, day scope đi theo activity sang ngày khác, gán hai buổi. Kiểm tra scope membership mỗi lần đọc/confirm và khi lịch đổi.
- **Test:** cùng POI ghé hai lần; 11:00–13:30; manual session khác start; thiếu giờ; move day/session; overnight theo ngày lịch thực; xóa activity giữ lịch sử.
- **Nghiệm thu:** DAY/SESSION chỉ áp vào giao tập hiện tại; ACTIVITY đi theo ID; tối đa một buổi; không tự gán buổi cho thiếu dữ liệu.

### BE-04 — Canonical resolver màu và trang phục

- **Ưu tiên / độ phức tạp:** P0 / L. **Phụ thuộc:** BE-02/03.
- **Mục tiêu:** một kết quả hiệu lực dùng được cho mọi consumer.
- **Hiện tại → mong muốn:** `list()` lấy nguyên option cụ thể nhất → resolve riêng từng thuộc tính và source.
- **Tệp:** `dresscode.service.ts/list()`, `dresscode/domain.ts/effectiveScopeKeys()`, resolver mới trong `src/dresscode/`, `planning/plan.projection.ts`.
- **Dữ liệu/API:** typed effective color/garment, source scope/decision, confirmation origin, UNSET, impact diff.
- **Rủi ro:** thiếu riêng một thuộc tính làm mất thuộc tính kia, nhầm FREE là thiếu dữ liệu, tính draft/READY vào official.
- **Test:** áo dài REQUIRED + FREE màu khi chuyến tím; color-only child giữ garment cha; nhiều lớp INHERIT; không có cha; confirmed dynamic inheritance; ready result không đổi effective.
- **Nghiệm thu:** mọi tổ hợp resolve riêng đúng thứ tự; kết quả có nguồn kiểm tra được; không parse instruction thành luật.

### BE-05 — Provenance và shared guard chống sửa đi vòng

- **Ưu tiên / độ phức tạp:** P0 / XL. **Phụ thuộc:** BE-04.
- **Mục tiêu:** bảo vệ phần đã được nhóm vote mà vẫn cho sửa phần DIRECT.
- **Hiện tại → mong muốn:** `MANUAL|DSS`, guard mirror active → origin từng thuộc tính và kiểm tra impact trước/sau mọi đường ghi.
- **Tệp:** `dresscode.service.ts/decide()/deleteProposal()`, `dresscode/synchronization.ts`, `planning/dress-code.service.ts`, `planning/plan-items.service.ts`, `planning/recommendation.service.ts`.
- **Dữ liệu/API:** attribute confirmation snapshot + source poll/result; `requires_revote` theo phần thay đổi; legacy review marker.
- **Rủi ro:** đổi scope/INHERIT/FREE/delete để vượt vote, source MANUAL bị coi DIRECT, sửa garment làm mất color evidence.
- **Test:** color POLL + garment DIRECT; direct child override; delete/fallback; generic writer; DSS Apply; owner cũng bị chặn bypass; sửa chữ/ảnh sau khóa bị từ chối dù khai là presentation; OWNER hide ảnh vi phạm chỉ thay trạng thái hiển thị và giữ origin/evidence.
- **Nghiệm thu:** không có writer được sửa nội dung POLL trực tiếp; mọi thay đổi cần vote được nhận diện trước khi commit.

### BE-06 — Nháp chung và chốt trực tiếp của chủ chuyến

- **Ưu tiên / độ phức tạp:** P0 / M. **Phụ thuộc:** BE-01…05.
- **Mục tiêu:** lưu nháp dùng chung và Lưu ngay có quyền rõ.
- **Hiện tại → mong muốn:** editor tạo draft/DECIDE chung → Plan Editor quản lý draft; chỉ owner direct-confirm, có guard origin.
- **Tệp:** `dresscode.service.ts/execute()/saveProposal()/decide()`, Gateway proxy, permission projection và audit helpers.
- **Dữ liệu/API:** `can_prepare`, `can_manage_poll`, `can_confirm`; expected versions; DIRECT attribute origins.
- **Rủi ro:** member ALL_MEMBERS bị nhận nhầm quyền chốt; direct-save hủy poll đang mở để chốt trước hạn.
- **Test:** OWNER_ONLY/ALL_MEMBERS/SELECTED_MEMBERS; editor sửa nháp chung; member tạo nháp trái quyền bị từ chối; owner direct edit có notice; receipt replay; archive.
- **Nghiệm thu:** chỉ owner xác nhận chính thức; nháp không đổi hiệu lực; DIRECT không ghi đè POLL hoặc cuộc đang mở để né điều kiện.

### BE-07 — Round, câu hỏi độc lập và phiếu

- **Ưu tiên / độ phức tạp:** P0 / XL. **Phụ thuộc:** BE-01/02. Core round có thể phát triển và kiểm thử bằng typed draft fixtures song song với BE-06; tích hợp quyền chuẩn bị/direct trong BE-10.
- **Mục tiêu:** hỗ trợ một hoặc hai câu hỏi, nhiều vòng bổ sung mà không có option tổ hợp.
- **Hiện tại → mong muốn:** một poll/proposal và một option/member → round/question version, một vote/member/question.
- **Tệp:** `dresscode.service.ts/openPoll()/vote()/options()`, domain helpers mới, Gateway/OpenAPI, repository SQL tách theo round nếu cần.
- **Dữ liệu/API:** proposal `required_attributes`; round question IDs; vote question+option; result theo question; không chuyển phiếu vòng cũ.
- **Rủi ro:** hai câu hỏi bị ghép score, option từ round cũ được vote ở round mới, mất lịch sử khi tạo lại question.
- **Test:** color-only; garment-only; hai câu hỏi và một người trả lời thiếu; đổi phiếu; batch answer atomic; wrong question/round; retry idempotent; vòng mới chỉ hỏi phần thiếu.
- **Nghiệm thu:** số phiếu/winner độc lập, câu hỏi giữ version, lịch sử và required attributes của proposal không bị mất.

### BE-08 — Khóa sau phiếu đầu và deadline bất biến

- **Ưu tiên / độ phức tạp:** P0 / L. **Phụ thuộc:** BE-02/07.
- **Mục tiêu:** mọi người vote trên tập phương án ổn định, khóa chung cả round từ phiếu đầu ở bất kỳ câu hỏi nào.
- **Hiện tại → mong muốn:** V010 append trong OPEN → cho góp trước phiếu đầu, khóa toàn bộ câu hỏi/options/scope/chữ/ảnh của round sau phiếu đầu cả service và DB.
- **Tệp:** forward migration trigger kế tiếp, `dresscode.service.ts/addOption()/saveProposal()/vote()`, question/media attachment guards.
- **Dữ liệu/API:** dấu bền vững `first_vote_ever`/thời điểm trên round, được đặt atomic khi nhận phiếu đầu; không derive khóa từ valid tally. Option/content/scope/version/attachment immutable khi khóa; deadline không rút ngắn để chốt.
- **Rủi ro:** add vs vote race; chỉ khóa câu đã có phiếu; leaver làm tally 0 rồi mở khóa; sửa ảnh thành một yêu cầu khác; sửa deadline thành hiện tại. Dùng cùng Trip/poll/question lock và DB invariant.
- **Test:** add trước phiếu đầu; COLOR nhận phiếu thì sửa/thêm GARMENT dù 0 phiếu vẫn bị chặn; voter rời nhóm/tally 0 vẫn khóa; add/edit/delete chữ/ảnh/scope sau khóa; concurrent add/vote; rút ngắn hạn; OWNER hide ảnh vi phạm giữ placeholder, nội dung và evidence.
- **Nghiệm thu:** phiếu đầu ở một câu khóa toàn round và khóa không tự mất; không sửa lỗi chữ hoặc thay ảnh tại chỗ sau khóa; bản mới không mang phiếu cũ. Chỉ ngoại lệ hiển thị OWNER hide ảnh vi phạm theo BE-13, không đổi phương án.

### BE-09 — Membership hiện tại và frozen cutoff

- **Ưu tiên / độ phức tạp:** P0 / XL. **Phụ thuộc:** BE-07. Membership/cutoff có thể kiểm thử độc lập bằng round fixtures trong lúc BE-08 phát triển; BE-10 tích hợp cả hai invariant.
- **Mục tiêu:** current membership khi OPEN, lịch sử đóng ổn định và không race.
- **Hiện tại → mong muốn:** electorate snapshot tại open, lazy tally current → current eligibility + snapshot as-of close.
- **Tệp:** `dresscode.service.ts/pollTally()/finishPoll()/closeExpired()/vote()/access()`, `membership/membership.repository.ts`, `trip-invitations.service.ts`; sửa shared lock helper khi cần nhưng không đổi nghiệp vụ membership.
- **Dữ liệu/API:** frozen member IDs, counts, logical cutoff, close reason/membership revision; `completed_member_count` trả đủ câu hỏi.
- **Rủi ro:** join sau deadline trước LIST làm đổi winner; phiếu người rời vẫn tính OPEN; check trước hạn/ghi sau hạn; lock order khác membership.
- **Test:** join trong OPEN; leaver đã vote; join khiến 100% mất; leave khiến tỷ lệ đủ nhưng không auto close; expired rồi join/leave trước materialize; CLOSED rồi membership đổi; tập rỗng; race last vote/join/owner confirm.
- **Nghiệm thu:** snapshot đúng cutoff và bất biến; không scheduler mới bắt buộc; SQL/DB clock enforce deadline ngay khi ghi.

### BE-10 — Kết thúc và xác nhận đúng winner

- **Ưu tiên / độ phức tạp:** P0 / L. **Phụ thuộc:** BE-05/06/08/09; BE-07 là phụ thuộc bắc cầu.
- **Mục tiêu:** chỉ owner chốt sau điều kiện thời gian/đủ người, không quorum.
- **Hiện tại → mong muốn:** editor đóng sớm tùy ý, DECIDE chỉ cần tổng phiếu >0 → close gate, max/tie/zero từng câu hỏi, owner-only.
- **Tệp:** `dresscode.service.ts/closePoll()/finishPoll()/decide()`, `domain.ts/tallyVotes()`, permission/status projections.
- **Dữ liệu/API:** selections trỏ source result; cannot-confirm reason; frozen winners; zero không coi mọi option là tied winner.
- **Rủi ro:** client gửi winner giả, owner chọn ít phiếu, cached 100% cũ, auto close last vote, quorum bị đưa lại.
- **Test:** hết hạn một phiếu/0 phiếu; trước hạn chưa đủ; 100% nhưng còn OPEN và đổi phiếu; nonowner; tie; lower-vote; stale result/version; không rút hạn để vượt gate.
- **Nghiệm thu:** server quyết định quyền/điều kiện/winner; không auto xác nhận; deadline hoặc 100% là điều kiện kết thúc duy nhất.

### BE-11 — Đề xuất thay thế chung, chờ đủ và áp dụng atomic

- **Ưu tiên / độ phức tạp:** P0 / XL. **Phụ thuộc:** BE-04/05/07/09/10.
- **Mục tiêu:** giữ bản cũ và không áp dụng nửa đề xuất chung.
- **Hiện tại → mong muốn:** phải delete trước; một decision/option → active + một pending/scope, ready result qua nhiều round, final apply tất cả required attributes.
- **Tệp:** `dresscode/scope-occupancy.ts`, `dresscode.service.ts/saveProposal()/deleteProposal()/decide()`, proposal/result repository, audit/outbox helpers.
- **Dữ liệu/API:** base decision/version, required/ready/missing attributes, source result per attr, pending unique, aggregate decision và attribute evidence.
- **Rủi ro:** màu được apply khi garment 0 phiếu; tạo proposal đơn để bypass common pending; stale base; hai finalizers; mất origin phần giữ nguyên.
- **Test:** màu READY + garment 0; vòng chỉ garment; tiếp tục 0; tie READY; cancel pending; một proposal đơn; giữ garment DIRECT khi revote color; concurrent finalize; rollback sau ghi một thuộc tính; no direct fallback cho phần thiếu của common proposal.
- **Nghiệm thu:** proposal chung chỉ chuyển toàn bộ required attributes trong một transaction; giữ bản cũ đến cuối; một revision/audit group/outbox/receipt hợp lệ; phiếu/evidence lịch sử đầy đủ.

### BE-12 — Nhiều ảnh riêng tư theo phương án

- **Ưu tiên / độ phức tạp:** P1 / L. **Phụ thuộc:** BE-01/02.
- **Mục tiêu:** attachment tái sử dụng theo option, không một ảnh chung cho cả proposal.
- **Hiện tại → mong muốn:** một private `reference_image_key`, editor upload → media asset + ordered attachments, 6 ảnh/option, member contribution.
- **Tệp:** `planning/dress-code-image.service.ts`, `apps/api-gateway/src/dress-code-image-http.ts`, Trip image RPC/proto, attachment repository và migration additive.
- **Dữ liệu/API:** asset ID, creator/trip, MIME/size, usage metadata/caption, status; authenticated read; không lộ storage key.
- **Rủi ro:** member gắn ảnh của trip khác, orphan cleanup xóa ảnh lịch sử, MIME giả, ảnh chứa metadata cá nhân.
- **Test:** JPEG/PNG 2 MiB, pixel/frame guard hiện có; 7 ảnh reject; unauthorized cross-trip; EXIF stripping; archived member read; attachment lịch sử không bị cleanup; ảnh khác màu vẫn labeled reference.
- **Nghiệm thu:** 0–6 ảnh/option, upload/read đúng quyền, nhiều ảnh không thành nhiều phương án tự động; không AI/recolor/image-color validation.

### BE-13 — Thành viên đề xuất và xử lý nội dung ảnh

- **Ưu tiên / độ phức tạp:** P1 / M. **Phụ thuộc:** BE-06/08/12.
- **Mục tiêu:** thành viên đang tham gia góp phương án trực tiếp trước khóa; active member report, chỉ OWNER hide ảnh không phù hợp.
- **Hiện tại → mong muốn:** member add color trong OPEN theo electorate cũ → member đề xuất typed garment + ảnh, không có bước duyệt trước.
- **Tệp:** `dresscode.service.ts/addOption()`, media authorization/report handlers, Gateway/OpenAPI, audit helpers.
- **Dữ liệu/API:** tên/mô tả/variants/attachment IDs, report và hidden media kèm audit/placeholder; dùng limit option hiện có 10/question ở bản đầu, không tự tạo auto-grouping ảnh.
- **Rủi ro:** hide ảnh vi phạm bị hiểu là quyền sửa kết quả vote, uploader xóa attachment đã vote, spam/duplicate, ảnh gửi sau khóa được thêm vào cuộc hiện hành.
- **Test:** active member không phải editor góp/report; outsider/left member reject; MEMBER/Plan Editor không phải OWNER thử hide bị từ chối; OWNER hide có audit/placeholder, không đổi text/votes/evidence; uploader discard staging của chính mình được, discard attachment đã liên kết bị từ chối; ba ảnh một option; sau khóa không thêm/sửa ảnh.
- **Nghiệm thu:** không approval queue trước đăng; chỉ OWNER hide ảnh vi phạm; uploader chỉ discard staging chưa liên kết; hide không xóa attachment/evidence và không tạo quyền sửa quy ước; sau khóa cần vòng mới, không tạo inbox đề xuất vòng sau riêng.

### BE-14 — Catalog gợi ý trang phục theo hoạt động

- **Ưu tiên / độ phức tạp:** P1 / L. **Phụ thuộc:** BE-01/03/12; có thể làm song song poll core.
- **Mục tiêu:** gợi ý có căn cứ, nhập tay luôn hoạt động.
- **Hiện tại → mong muốn:** ranking màu và clothing notices đã có; chưa có outfit model → curated catalog names/variants/reference assets/context tags.
- **Tệp:** Travel `src/dresscode/`, `src/clothing-notices/` giữ nguyên trách nhiệm; module outfit catalog mới; `dresscode.grpc.ts`, `planning/travel.client.ts`, Gateway route/OpenAPI; migration Travel tiếp theo nếu lưu catalog DB.
- **Dữ liệu/API:** suggestion ID/version, activity context, name/variants/images, source/curation; empty result hợp lệ; manual option không bắt buộc catalog ID.
- **Rủi ro:** áo dài suy từ tên Huế, biển suy ai cũng bơi, catalog trống thành lỗi, suggestions tự tạo REQUIRED.
- **Test:** dữ liệu thiếu/trống; category/context phù hợp; culturally specific có provenance; ảnh rỗng; manual garment; notices không bị nối thành instruction chính thức.
- **Nghiệm thu:** ba luồng color suggestion/garment suggestion/clothing notice phân biệt; first release có thể catalog/thư viện rỗng; không thêm model generative hoặc thu thập ảnh tự động.

### BE-15 — Chuyển tiếp legacy có bảo toàn

- **Ưu tiên / độ phức tạp:** P0 / L. **Phụ thuộc:** BE-02/05/07/11.
- **Mục tiêu:** không mất official, không tự tách phiếu cũ thành hai câu hỏi.
- **Hiện tại → mong muốn:** `dress_codes` và workflow V009/V010 chung màu+instruction → adapter legacy + typed reviewed draft.
- **Tệp:** migration/upgrade job rõ phạm vi, `dresscode.service.ts/list()`, legacy read/write adapters, `planning/dress-code.service.ts`, `planning/plan-items.service.ts`, `scripts/dresscode-workflow-integration.mjs`.
- **Dữ liệu/API:** legacy IDs, review status, cancel reason migration, mapping rõ nghĩa, origin UNKNOWN khi không chứng minh được.
- **Rủi ro:** auto chọn màu đầu của palette nhiều màu, instruction “nên mặc” thành REQUIRED, hủy nhầm official hoặc chuyển phiếu.
- **Test:** DRAFT/VOTING/CLOSED chưa xác nhận được cancel giữ dữ liệu và typed draft để review; confirmed không đổi; text mơ hồ read-only; dữ liệu 2–8 màu; duplicate scope; retry upgrade idempotent.
- **Nghiệm thu:** original official/history/votes không mất; typed draft không tự công bố; không vote transfer; chỉ dữ liệu rõ nghĩa được tự map, phần mơ hồ owner rà soát trước sửa.

### BE-16 — Plan, lịch trình và PDF nhất quán

- **Ưu tiên / độ phức tạp:** P1 / L. **Phụ thuộc:** BE-03/04/05/11/15.
- **Mục tiêu:** mọi consumer đọc cùng final effective values.
- **Hiện tại → mong muốn:** Plan mirror 3 scope và PDF lấy `dress_codes` → canonical effective view đầy đủ 4 scope và source từng attr.
- **Tệp:** `planning/plan.projection.ts`, `planning/plan.grpc.ts`, `plan-pdf.service.ts/renderPlanPdf()/PlanPdfService`, `packages/contracts/proto/wolfari/trip/v1/trip.proto` với messages `Plan`/`GetPlanResponse`, API Plan schema; `dresscode/synchronization.ts`.
- **Dữ liệu/API:** effective dresscode theo activity trong snapshot/Plan; backward-compatible summary cho client cũ; unknown legacy nguyên văn, không giả typed.
- **Rủi ro:** SESSION biến mất trong PDF, màu ở list khác itinerary, READY xuất thành official, double-list mirror và typed, stale export revision.
- **Test:** cả bốn scope; moved activity/destination; same POI hai lần; màu FREE; mixed-source; common proposal chờ garment; legacy; render PDF chữ Việt và nguồn đọc hợp lệ.
- **Nghiệm thu:** cùng activity cùng revision trả cùng quy ước; PDF lấy snapshot nhất quán; không chuyển renderer sang export-worker scaffold; ảnh có thể chỉ dẫn tham khảo nếu export hiện tại không nhúng ảnh.

### BE-17 — Audit, thông báo và tác động thay đổi

- **Ưu tiên / độ phức tạp:** P1 / L. **Phụ thuộc:** BE-11/16; BE-09/10 là phụ thuộc bắc cầu. Moderation chỉ cần tích hợp audit, không chặn phát triển notifications.
- **Mục tiêu:** thông báo đúng vòng/phiên bản và trạng thái chính thức.
- **Hiện tại → mong muốn:** có PlanUpdated + dedicated consumer/inbox/dedupe; context poll dùng electorate ban đầu → current eligibility và result/finalization semantics mới.
- **Tệp:** `dresscode-notification-context.ts`, `dresscode/synchronization.ts`, Automation `src/dresscode-notification/`, event/RPC catalog nếu thêm trường context.
- **Dữ liệu/API:** round/question IDs, reason, source decision/result, impacted activities; ready result khác confirmed decision; cancelled legacy source không tiếp tục push như poll mở.
- **Rủi ro:** báo màu “đã chốt” khi còn chờ garment; delayed notice bản cũ; new member không nhận poll; một finalize hai attrs gửi hai thông báo gây hiểu nhầm.
- **Test:** ready-only không confirmed notice; final atomic một nguồn quyết định; current-member recheck; cancelled round; duplicate/out-of-order/retry; context changes inheritance/schedule.
- **Nghiệm thu:** audit/outbox/receipt cùng transaction; Automation không tự quyết định; inbox evidence tách khỏi push thiết bị thật; không hứa email hoặc native push đã nghiệm thu.

### BE-18 — Nghiệm thu tích hợp và hợp đồng phát hành

- **Ưu tiên / độ phức tạp:** P0 / L. **Phụ thuộc:** BE-01…17 theo phạm vi phát hành.
- **Mục tiêu:** chứng minh nghiệp vụ qua Gateway–Trip–DB–Travel–Automation và consumer Plan/PDF.
- **Hiện tại → mong muốn:** harness/test workflow cũ có nền → bộ case mới đầy đủ và giữ regression unrelated.
- **Tệp:** `scripts/dresscode-workflow-integration.mjs`, `scripts/trip-integration.mjs`, domain/service/proxy/image/notification tests, `packages/contracts/src/demo1-openapi.test.ts`, database/foundation tests, evidence docs riêng khi thực thi.
- **Dữ liệu/API:** fixtures riêng; explicit capability/schema compatibility; generated client đồng bộ FE.
- **Rủi ro:** chạy trên DB người dùng, coi mock/provider/local là production PASS, full workspace dirty che baseline failure.
- **Test:** ma trận mục 8; transaction rollback/race/idempotency; fresh/upgrade; old API/DSS; PDF; FE HTTP integration theo roadmap.
- **Nghiệm thu:** gate có log và phạm vi rõ; fail/baseline/NOT_RUN phân biệt; không migration DB thật hoặc release chỉ vì kế hoạch đã hoàn tất.

## 7. Sáu sơ đồ nghiệp vụ

### 7.1. Lưu trực tiếp

```mermaid
flowchart LR
  A["Plan Editor chuẩn bị nháp"] --> B["Chủ chuyến chọn Lưu ngay"]
  B --> C["Khóa Trip và kiểm tra version, quyền, impact"]
  C --> D{"Có thay đổi thuộc tính nguồn POLL?"}
  D -->|"Có"| E["Yêu cầu bình chọn lại phần thay đổi"]
  D -->|"Không"| F["Ghi decision DIRECT và bảo toàn phần giữ nguyên"]
  F --> G["Cập nhật Plan, audit, outbox, receipt trong transaction"]
  G --> H["Quy ước mới có hiệu lực và thông báo"]
```

### 7.2. Bình chọn độc lập và chờ đủ kết quả

```mermaid
flowchart LR
  A["Nháp chung xác định required attributes"] --> B["Mở round với một hoặc hai câu hỏi độc lập"]
  B --> C["Thành viên hiện tại bỏ phiếu từng câu hỏi"]
  C --> D["Round đóng hợp lệ và cố định snapshot"]
  D --> E{"Mọi required attribute có winner?"}
  E -->|"Chưa"| F["Giữ kết quả READY chưa áp dụng"]
  F --> G["Vòng mới chỉ hỏi nội dung thiếu"]
  G --> C
  E -->|"Đủ"| H["Chủ chuyến chọn winner hoặc đồng dẫn đầu từng câu"]
  H --> I["Áp dụng toàn bộ phần thay đổi atomic"]
```

### 7.3. Chốt sớm khi 100% đã vote

```mermaid
flowchart LR
  A["UI thấy 100% đã trả lời đủ câu hỏi"] --> B["Round vẫn OPEN và còn đổi phiếu"]
  B --> C["Chủ chuyến yêu cầu đóng và xác nhận"]
  C --> D["Khóa Trip và round, đọc lại membership và votes"]
  D --> E{"Hết hạn hoặc cử tri không rỗng và hoàn tất 100%?"}
  E -->|"Không"| F["Từ chối đóng sớm và trả tiến độ mới"]
  E -->|"Có"| G["Chụp cutoff và frozen results"]
  G --> H{"Proposal đủ mọi kết quả?"}
  H -->|"Chưa"| I["Chờ phần thiếu, giữ official cũ"]
  H -->|"Đủ"| J["Kiểm tra winner và owner rồi finalize atomic"]
```

### 7.4. Bình chọn lại quy ước đã chốt

```mermaid
flowchart LR
  A["Muốn đổi màu hoặc trang phục đã chốt"] --> B["Đọc origin từng thuộc tính"]
  B --> C{"Phần muốn đổi có origin POLL?"}
  C -->|"Không"| D["Chủ chuyến có thể sửa DIRECT và thông báo"]
  C -->|"Có"| E["Tạo pending proposal chung và lưu base version"]
  E --> F["Mở round mới cho phần đổi, không chuyển phiếu"]
  F --> G["Official cũ tiếp tục có hiệu lực"]
  G --> H["Đóng hợp lệ, chờ đủ kết quả và chủ chuyến chốt"]
  H --> I["Đổi official atomic, giữ lịch sử và origin phần không đổi"]
```

### 7.5. Kế thừa và ghi đè

```mermaid
flowchart LR
  A["Hoạt động và lịch hiện tại"] --> B["Xác định ACTIVITY, SESSION, DAY, TRIP liên quan"]
  B --> C["Resolve màu và trang phục riêng"]
  C --> D{"Mode ở cấp đang xét?"}
  D -->|"INHERIT hoặc chưa có bản chính thức"| E{"Còn cấp trên?"}
  E -->|"Có"| J["Xét cấp trên tiếp theo"]
  J --> D
  D -->|"FREE"| F["Tự do thuộc tính, dừng kế thừa"]
  D -->|"FIXED hoặc REQUIRED hoặc RECOMMENDED"| G["Dùng giá trị và nguồn đã xác nhận"]
  E -->|"Không"| H["Không có nguồn ở mọi cấp: UNSET"]
  F --> I["Trả final effective view"]
  G --> I
  H --> I
```

### 7.6. Hủy đề xuất thay thế

```mermaid
flowchart LR
  A["Có official và pending proposal cùng scope"] --> B["Plan Editor yêu cầu hủy pending"]
  B --> C["Khóa Trip, kiểm tra quyền và version"]
  C --> D["Cancel round đang mở và đề xuất"]
  D --> E["Giữ phiếu, READY results và audit làm lịch sử"]
  E --> F["Giải phóng pending slot"]
  F --> G["Official cũ và hiệu lực kế thừa không đổi"]
```

## 8. Ma trận nghiệm thu bắt buộc

| Nhóm        | Trường hợp tối thiểu                                        | Kết quả bắt buộc                                                                                                                                   |
| ----------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deadline    | Hết hạn một người vote                                      | Có winner thì owner được chốt, không quorum                                                                                                        |
| Zero        | Hết hạn không ai vote                                       | Không winner; proposal chung không áp dụng nửa; official POLL cũ không bị DIRECT ghi đè                                                            |
| 100%        | Đủ trước hạn                                                | Không auto close; đổi phiếu được; owner thao tác thì recheck trong transaction                                                                     |
| Thiếu người | Chưa hạn/chưa đủ                                            | Kể cả owner không được đóng/chốt sớm hoặc rút hạn                                                                                                  |
| Winner      | Chọn ít phiếu hơn                                           | Server từ chối                                                                                                                                     |
| Tie         | Nhiều winner có phiếu                                       | Owner chọn trong tập dẫn đầu hoặc mở vòng mới                                                                                                      |
| Owner       | Member/editor cố chốt                                       | Bị từ chối ở service, không chỉ ẩn nút                                                                                                             |
| Membership  | Join/leave trước đóng                                       | Current eligibility và tally đúng; join có thể làm mất 100%                                                                                        |
| Cutoff      | Join/leave sau deadline trước lazy close                    | Dựng snapshot as-of deadline, không theo thời điểm đọc                                                                                             |
| Frozen      | Membership đổi sau CLOSED                                   | Không đổi kết quả và không reopen                                                                                                                  |
| Round       | Shared có màu READY, garment 0                              | Không áp dụng màu; vòng mới chỉ hỏi garment                                                                                                        |
| Atomic      | Vòng bổ sung có kết quả                                     | Áp dụng cả màu/garment đã thay đổi trong một transaction                                                                                           |
| Independent | Đề xuất chỉ màu                                             | Chốt màu độc lập, giữ garment value/origin                                                                                                         |
| Lock        | Bất kỳ câu hỏi nào nhận phiếu đầu; voter sau đó rời/tally 0 | Toàn round khóa câu hỏi/options/scope/chữ/ảnh; `first_vote_ever` không reset; race add/vote có ordering hợp lệ                                     |
| Inheritance | REQUIRED garment + FREE color                               | Không bị màu cha ràng buộc                                                                                                                         |
| Origin      | Color POLL, garment DIRECT                                  | Chỉ garment cho direct edit; đổi color phải revote                                                                                                 |
| Bypass      | DELETE, child override, generic API, DSS Apply              | Không đi vòng bảo vệ nội dung POLL                                                                                                                 |
| Replacement | Hủy/chưa chốt bản thay thế                                  | Official cũ giữ nguyên                                                                                                                             |
| Scope       | Move activity day/session                                   | Theo giao tập hiện tại và scope đích; ACTIVITY theo ID                                                                                             |
| Session     | Thiếu giờ/gán tay/qua trưa                                  | Tối đa một buổi; không tự gán khi thiếu dữ liệu                                                                                                    |
| Media       | Nhiều ảnh/khác màu/7 ảnh/cross-trip/report/hide/discard     | Tối đa 6 ảnh; active member report, chỉ OWNER hide có audit/placeholder; uploader chỉ discard staging chưa liên kết; không đổi text/votes/evidence |
| Legacy      | Poll chưa chốt/confirmed/mơ hồ                              | Cancel giữ history; confirmed không đổi; mơ hồ read-only cho tới review                                                                            |
| Read        | List/detail/Plan/PDF cùng revision                          | Cùng effective values, READY không lọt vào official                                                                                                |
| Reliability | Replay/version/race/rollback/archive                        | Không double apply; không partial decision; lỗi có reason rõ                                                                                       |

## 9. Thứ tự triển khai, kiểm chứng và bàn giao

1. **Khóa contract:** BE-01, sau đó BE-02; FE có thể xây component/state trên contract mock được ghi rõ.
2. **Nền quy ước:** BE-03/04/05; BE-06 cho nháp/direct. Media BE-12 và catalog BE-14 có thể làm song song sau schema/DTO cần thiết.
3. **Bình chọn:** BE-07/08/09, sau đó BE-10; BE-11 tích hợp replacement và shared wait. Không bật runtime viết typed poll khi guard/provenance chưa xong.
4. **Bảo toàn và consumer:** BE-15/16/17; BE-13 hoàn thiện contribution media. Transition legacy phải sẵn sàng trước bật client mới.
5. **Gate tổng hợp:** BE-18, FE live local integration, migration rehearsal và review tài liệu phát hành.

Lệnh kiểm chứng dự kiến trong giai đoạn triển khai, không phải kết quả đã chạy:

```text
corepack pnpm build
corepack pnpm lint
corepack pnpm exec vitest run --maxWorkers=4
corepack pnpm contracts:lint
corepack pnpm contracts:check
corepack pnpm contracts:rest
node scripts/database-integration.mjs
node scripts/trip-integration.mjs --dresscode
```

Chạy test tập trung theo task trước, rồi gate cần thiết cho toàn thay đổi. Harness database/integration phải tự tạo môi trường cô lập; không dùng Plan/database thật của người dùng để nghiệm thu. Kiểm thử provider/weather thật, thiết bị push, CI sạch và production rollout là các gate riêng; mock/inbox/local PASS không chứng minh những gate đó.

Rollout mục tiêu: deploy schema additive và service đọc tương thích, chuyển tiếp legacy theo BE-15, triển khai Gateway/Trip/Travel/Automation đồng bộ contract, rồi bật FE typed capabilities. Rollback ứng dụng không xóa lịch sử typed; chuẩn bị reader tương thích và dừng ghi mới bằng capability. Không đổi dataset/model Travel DSS, không triển khai auto outfit generation.

## 10. Phạm vi còn lại và tiêu chí kế hoạch hoàn tất

Các chính sách trọng tâm đã được khóa trong mục 2; không còn yêu cầu tìm ngưỡng, quyền chốt khác winner hay cơ chế partial confirmation. Giới hạn kỹ thuật ban đầu dùng lại tối đa 10 option/question, thêm tối đa 6 ảnh/option và kiểm tra ảnh hiện có; tên hiển thị/copy lỗi chi tiết chốt cùng FE theo contract.

Catalog/thư viện rỗng là trạng thái hợp lệ có empty state và nhập tay/upload; không phải lý do giả dữ liệu hoặc hứa có nội dung curated. Cần bố trí người chịu trách nhiệm cung cấp nội dung có quyền sử dụng nếu muốn thư viện có ảnh khi phát hành.

Trong phiên bản này, sau phiếu đầu không sửa tại chỗ tên, lỗi chữ, mô tả, nội dung phương án, scope, ảnh hoặc thứ tự attachment, kể cả khi khai rằng ý nghĩa không đổi; muốn sửa phải tạo phiên bản mới. Dấu `first_vote_ever` không reset khi người bỏ phiếu rời nhóm hoặc valid tally về 0. Ngoại lệ hiển thị duy nhất là OWNER hide ảnh không phù hợp: ghi audit, hiện placeholder, giữ attachment identity, text, votes và evidence lịch sử. Active member chỉ report; uploader chỉ discard staging chưa liên kết của chính mình. Không có approval queue và không dùng moderation để sửa kết quả nhóm.

**Kế hoạch này hoàn tất khi:** BE-01…18 có owner triển khai theo roadmap, contract/phase dependencies được thống nhất, các quyết định mới nhất được dùng nhất quán trong FE và Backend, và bước lập kế hoạch không gây thay đổi ứng dụng/database hoặc mất working tree. **Triển khai chỉ được coi hoàn tất sau khi các tiêu chí task và ma trận nghiệm thu được thực thi có bằng chứng.**
