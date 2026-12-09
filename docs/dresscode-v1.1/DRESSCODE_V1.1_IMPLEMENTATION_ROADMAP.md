# Wolfari Dresscode V1.1 — Roadmap triển khai BE–FE

> Snapshot kế hoạch. Tiến độ và bằng chứng triển khai hiện tại: [Implementation status](IMPLEMENTATION_STATUS.md).

**Ngày lập:** 09/12/2026, Asia/Saigon.\
**Trạng thái:** Đã khảo sát và lập kế hoạch; các giai đoạn lập trình bên dưới chưa thực hiện.\
**Cơ sở nghiệp vụ:** [writing-block.md](../../../writing-block.md) **v1.3** và các quyết định bổ sung trong phiên làm việc. Giữ tên tài liệu/nhánh V1.1 theo yêu cầu; không quay về các luật cũ của v1.0.\
**Tài liệu chi tiết:** [Backend](DRESSCODE_V1.1_BACKEND_PLAN.md) · [Frontend](DRESSCODE_V1.1_FRONTEND_PLAN.md).

## 1. Phạm vi và kết quả của bước hiện tại

Bước này chuẩn bị kế hoạch có thể giao việc: kiểm tra Git, tạo nhánh frontend, khảo sát source và viết ba tài liệu Markdown. Theo yêu cầu bổ sung, commit chỉ chứa tài liệu trên nhánh frontend. Chưa triển khai ứng dụng, code generation, migration, thay đổi database, push hay phát hành.

Đợt phát triển tiếp theo bổ sung typed Dresscode với một màu chính và trang phục độc lập, bốn cấp phạm vi, nháp chung, bình chọn theo câu hỏi và vòng, xác nhận của chủ chuyến, thay thế có bảo toàn bản cũ, ảnh theo phương án, gợi ý có căn cứ và cách đọc thống nhất trên lịch trình/PDF.

Không đưa vào đợt này: ngoại lệ cá nhân, phối nhiều màu, vote tổ hợp màu × trang phục, engine đánh giá thẩm mỹ/tương thích, AI sinh ảnh, duyệt trước phương án của thành viên, hàng chờ đề xuất cho vòng sau, hệ thống Theme riêng hoặc thiết kế lại website.

## 2. Git và cơ sở khảo sát đã xác minh

| Repository | Nhánh sử dụng | Cơ sở và HEAD | Hành động/trạng thái |
|---|---|---|---|
| `Wolfari-backend` | `feat/dresscode-outfit-suggestions` | Nhánh được tạo tại `9e8ba2ea6f6bc684514420ffc18de8eebf0900ab`; HEAD `788177c954e08f092ef75313da414e71db17bd5b` | Giữ nguyên nhánh; 30 file tracked modified + 2 file untracked được bảo toàn. Không tạo nhánh backend mới. |
| `Wolfari-web-new` | `feature/dresscode-v1.1` | Tạo từ `main` tại `c5799269e68f53544012d758631872058a923a39`; đây là HEAD cơ sở khảo sát, trước commit tài liệu | Đã tạo và checkout thành công. Mã ứng dụng giữ nguyên; sau rà soát chỉ commit ba tài liệu. |

Bằng chứng nhận diện backend gồm branch đang checkout, danh sách refs, log và reflog của chính nhánh: `9e8ba2e branch: Created from HEAD`, sau đó `788177c commit (cherry-pick): feat(dresscode): manage poll colors and enforce unique scopes`. Không suy luận nhánh phù hợp chỉ từ tên hoặc thời gian commit. Nhánh này chưa có upstream; tài liệu không coi trạng thái local là đã được push.

Với frontend, tên đích chưa tồn tại ở lần kiểm tra trước khi tạo; `main`, `origin/main` cùng HEAD cơ sở đã xác minh. Reflog nhánh mới ghi `c579926 branch: Created from HEAD`. Không checkout một nhánh cũ khác hoặc lấy `Wolfari-web` làm chuẩn thiết kế.

Các file local backend chủ yếu thuộc Finance, Automation, shared contracts và integration scripts. Một số điểm Dresscode dự kiến sẽ chạm trong tương lai cũng đang có thay đổi của công việc khác: `apps/trip-workspace-service/src/main.ts`, `docs/api/runtime-inventory.json`, `packages/contracts/**`, `scripts/contracts.mjs`, `scripts/trip-integration.mjs`. Khi lập trình cần review từng hunk trên working tree hiện hành; không ghi đè bằng bản lấy từ HEAD và không gom thay đổi Finance vào phạm vi Dresscode.

Ba tài liệu được đặt ở thư mục chung `D:/Study/HK7/pbl6/`, ngoài hai repository. Vì vậy Git status sạch của frontend không có nghĩa tài liệu chưa được tạo.

Để lưu phiên bản bằng Git theo yêu cầu bổ sung, ba tài liệu được đồng bộ vào `Wolfari-web-new/docs/dresscode-v1.1/` và commit trên nhánh frontend mới. Bản trong repository dùng liên kết tương đối theo vị trí đó. Các file ở thư mục chung vẫn là đầu ra theo đường dẫn yêu cầu; commit không chứa các thay đổi local của backend.

### 2.1. Dấu kiểm chứng đầu vào

| Tệp nguồn trong workspace | SHA-256 tại lần khảo sát |
|---|---|
| `writing-block.md` | `0167275dd5ec625a2700eaa4450b50df84b09c241d42c8ba7be0e6b750b62f51` |
| `Wolfari-backend/docs/api/dresscode.openapi.json` | `d28fb80f78ec07157d494da80a8abfc0830945d0cb318bd1f5a4444c59e69275` |
| `Wolfari-backend/docs/api/plan.openapi.json` | `473061402775ea814e25c4c36d51c3dda66bc1fe207f53610b7f379bf3e365d8` |
| `Wolfari-backend/docs/api/plan-items.openapi.json` | `20f74028147d064cce0917df79fd308bb1a5f09fbe70a7b5240b41ec125164fa` |
| `Wolfari-backend/docs/api/recommendations.openapi.json` | `78cbd4c3622b8edb613849202a61b2c5c75907bf13c13d16a7323da29a46f242` |

Manifest toàn bộ đầu vào OpenAPI frontend nằm trong kế hoạch FE. `scripts/gen-api.mjs` đọc schema từ **filesystem backend**, còn `WOLFARI_BACKEND_REF` chỉ gắn nhãn trong output; truyền ref không tự pin nội dung schema. Khi generate sau này phải lưu actual hashes và trạng thái dirty, review diff generated thay vì tin riêng header commit.

## 3. Sổ quyết định dùng chung

Các hàng “đã chốt” dưới đây không còn là câu hỏi mở trong đợt triển khai.

| Mã | Quyết định | Hệ quả kỹ thuật/nghiệm thu |
|---|---|---|
| D-01 | Bốn cấp; ưu tiên ACTIVITY → SESSION → DAY → TRIP riêng từng thuộc tính | Một canonical resolver; không chọn nguyên một option ở cấp gần nhất. |
| D-02 | FIXED chỉ một màu chính; FREE và INHERIT khác nhau | Không truyền `colors[]` nhiều màu cho dữ liệu typed mới. Không có quy ước cha thì trả chưa có quy ước, không giả thành FREE. |
| D-03 | Trang phục REQUIRED/RECOMMENDED/FREE/INHERIT, biến thể chung | Không suy giới tính/kiểu đồ từ ảnh, không có ngoại lệ cá nhân. |
| D-04 | Màu và trang phục bỏ phiếu độc lập | Một câu hỏi/thuộc tính; không sinh các tổ hợp outfit để vote. |
| D-05 | Đề xuất đổi cả hai phải chờ **cả hai có kết quả** | Proposal giữ `required_attributes`; round có tập câu hỏi riêng; final confirm áp dụng toàn bộ trong một transaction. |
| D-06 | Một kết quả có, phần kia 0 phiếu thì giữ phần có ở trạng thái chưa áp dụng | Vòng bổ sung chỉ hỏi phần thiếu; không chuyển phiếu, không xác nhận riêng phần sẵn sàng, không dùng DIRECT để điền phần thiếu của đề xuất chung. |
| D-07 | Đề xuất chỉ một thuộc tính vẫn chốt độc lập | Giữ nguyên giá trị, mode, provenance và hiệu lực của thuộc tính còn lại. |
| D-08 | Chủ chuyến duy nhất xác nhận mọi quy ước | Tách `can_confirm` khỏi `can_edit_plan`; áp dụng cả chốt trực tiếp, kết quả, ngừng áp dụng và ghi đè. |
| D-09 | Tới hạn HOẶC 100% người đủ điều kiện hoàn tất mọi câu hỏi của round | Không quorum/đồng thuận tối thiểu. Tập rỗng không đủ điều kiện 100%. |
| D-10 | Đủ 100% trước hạn không tự đóng | Vẫn đổi phiếu được khi OPEN; owner action recheck dưới lock. Người mới vào trước action có thể làm mất điều kiện chốt sớm. |
| D-11 | Chỉ chọn phương án nhiều phiếu nhất | Hòa có phiếu: chọn trong tập đồng dẫn đầu hoặc reround. 0 phiếu: không winner. Một phiếu hợp lệ khi hết hạn vẫn đủ tạo kết quả. |
| D-12 | OPEN dùng thành viên hiện tại; CLOSED cố định | Người mới được vote, người rời bị loại khi OPEN; snapshot đóng không bị membership sau đó sửa lại. |
| D-13 | Hết hạn dùng deadline công bố làm cutoff; sớm dùng instant transaction | Lazy close không dùng giờ đọc. Vote ghi theo DB clock, không dùng thời điểm precheck ở client/app làm thẩm quyền. |
| D-14 | Phiếu đầu tiên ở bất kỳ câu hỏi nào khóa nội dung toàn round | Không thêm/xóa/sửa option, ảnh, biến thể, mức bắt buộc hoặc phạm vi, kể cả câu hỏi chưa có phiếu; không rút hạn để lách. Marker first-vote-ever không mất khi voter rời/tally về 0. Phiếu vẫn đổi được trước cutoff khi OPEN. |
| D-15 | Nguồn xác nhận riêng từng thuộc tính | DIRECT có thể sửa bởi owner và thông báo; POLL phải lấy phiếu lại. Guard chặn cả legacy CRUD, generic PlanItems, DSS Apply, xóa/tạo lại và ghi đè cấp dưới. |
| D-16 | Một pending replacement chung/scope | Official cũ tiếp tục hiệu lực; hủy draft/round/proposal không xóa official. Hủy giữ lịch sử và không tự áp dụng ready result. |
| D-17 | Mỗi activity tối đa một buổi | Gợi ý theo giờ bắt đầu, có lựa chọn thủ công; không giờ/chưa gán thì không có SESSION. Gắn theo ID lần ghé, không theo tên địa điểm. |
| D-18 | DAY/SESSION subset = selected IDs ∩ membership hiện tại của scope | Chuyển activity ra khỏi scope thì hết quy tắc cũ; theo scope đích. ACTIVITY rule theo occurrence ID. Đổi danh sách đã vote chủ động phải revote. |
| D-19 | Chủ chuyến rà soát sự phù hợp của hai kết quả | Chỉ grounded warnings; không tự đổi winner hoặc thêm engine chặn thẩm mỹ. |
| D-20 | Ảnh chỉ tham khảo, member góp trực tiếp trước first vote | Không approval queue. Owner được ẩn ảnh không phù hợp với audit/placeholder; không đổi text hoặc phiếu. |
| D-21 | Thư viện được rỗng lúc đầu | Nhập tay, tải ảnh và góp phương án vẫn đầy đủ; không coi bộ ảnh có license là đầu vào đã sẵn có. |
| D-22 | Bảo toàn dữ liệu cũ đã xác nhận | Màu/text mơ hồ giữ nguyên, read-only chờ review; không lấy màu đầu tiên hoặc biến mô tả thành REQUIRED. |
| D-23 | Poll legacy chưa xác nhận được hủy khi chuyển đổi | Giữ votes/history, chuẩn bị typed draft để rà soát rồi mở vòng mới. Không mang phiếu sang. |
| E-01 | Mặc định kỹ thuật: 6 ảnh/option, JPEG/PNG ≤2 MiB/ảnh | Tái dùng kiểm tra/chuẩn hóa ảnh hiện có. Sáu ảnh không có nghĩa sáu phương án. |
| E-02 | Tái dùng giới hạn hiện có, tối đa 10 option/question cho bản đầu | Không thêm quota nghiệp vụ riêng cho từng member hoặc logic tự gộp/trùng phương án. Tinh chỉnh rate limit sau bằng đo lường. |
| E-03 | Không nhận nội dung sau lock vào một inbox “vòng sau” | UI yêu cầu mở vòng mới; staged upload không được lén attach sau phiếu đầu. |

`E-*` là cách triển khai kỹ thuật được nêu minh bạch, không gán thành một quyết định nghiệp vụ mới của người dùng. Nếu thay đổi chúng sau này cần đồng bộ contract, validation, UI và test.

### 3.1. Ví dụ xuyên suốt để giao việc

Official hiện tại: tím + áo nhóm. Một proposal thay cả hai: vàng + áo dài. Round 1 hết hạn, màu có winner nhưng trang phục không có phiếu:

1. Round 1 đóng theo deadline, snapshot màu sẵn sàng và trang phục `NO_VOTES`; official vẫn tím + áo nhóm.
2. Giữ kết quả màu trong proposal. Round 2 chỉ hỏi trang phục, không đưa phiếu màu cũ vào round mới.
3. Khi trang phục có winner hợp lệ, chủ chuyến chọn đúng winner/tied winner của từng nội dung và xác nhận một lần.
4. Transaction kiểm tra quyền, tất cả ready results, base/effective revisions và scope, rồi áp dụng vàng + áo dài cùng lúc; một lần tăng revision, audit/outbox/receipt.
5. Nếu trang phục tiếp tục 0 phiếu hoặc proposal bị hủy, không áp dụng màu riêng. Không tách proposal mới để vòng qua giới hạn pending.

## 4. Kết quả khảo sát và cách tái sử dụng

| Hạng mục | Đã có trong source | Cần sửa/bổ sung |
|---|---|---|
| Workflow BE | Proposal/option/poll/vote/decision; REST proxy và RPC; lock, version, receipt, audit/outbox | Typed attributes, nhiều round/question, frozen results, winner/owner/time guards. |
| Scope | TRIP/DAY/SESSION/ACTIVITY trong workflow; session suy giờ | Manual session, subset, inheritance từng thuộc tính; official + pending cùng scope. |
| Vote | Tally và electorate snapshot lúc mở | OPEN current membership, cutoff đúng deadline, first-vote immutable, chốt atomic. |
| FE | Route Dresscode, Shirt workspace tab, photo cards/dialog, Plan repository/query | Board trạng thái, editor typed, ballots, decision panel, source-aware replacement và effective chip. |
| Design system | Token light/dark, Be Vietnam Pro/Fraunces, Radix dialog, Tailwind, Lucide | Tái dùng; desktop panel/mobile sheet, nhãn ngắn và swatch, không redesign shell/card lịch trình. |
| Ảnh | Private JPEG/PNG upload, normalize, stream và cleanup | Member upload, asset registry, nhiều ảnh/option, attach lock, sửa cleanup để không xóa nhầm ảnh đã liên kết. |
| Gợi ý | Color ranking và clothing notices | Catalog outfit có version, context hoạt động thực, manual/empty fallback. Notice không trở thành quy ước nhóm. |
| Plan/PDF | Legacy dress_codes projection; PDF renderer ở Trip | Cùng resolver với workflow; SESSION/subset và nguồn theo thuộc tính. PDF snapshot chỉ đọc. |
| Thông báo | Automation durable consumer, inbox/dedupe/source recheck | Source theo từng thuộc tính/round, meaningful effective diff; không thông báo ready result như đã chốt. |
| Legacy | CRUD Plan và workflow màu/instruction cũ | Adapter/read-only cho dữ liệu chưa rõ; kiểm soát mọi writer; rehearsal migration bảo toàn lịch sử. |

Các nguồn chính: backend `apps/trip-workspace-service/src/dresscode/`, `src/planning/`, `src/plan-pdf.service.ts`; Gateway `src/dresscode-proxy.ts`, `src/dress-code-image-http.ts`; Travel `src/dresscode/`, `src/clothing-notices/`; frontend `src/features/plan/`, `src/app/repositories.tsx`, `src/app/router.tsx`. Đối chiếu từng hàm/file và các wireframe nằm ở hai kế hoạch chi tiết.

## 5. Quy ước giao việc

P0: bảo toàn dữ liệu, quyền, tính đúng của quy ước và luồng cốt lõi. P1: phần mở rộng ảnh/gợi ý/tích hợp cần hoàn thiện cho phạm vi đầy đủ. P2: việc sau đợt này; không dùng để lén đưa tính năng ngoài phạm vi vào phát hành.

Độ phức tạp tương đối: S = cục bộ, M = một module có tích hợp, L = nhiều module, XL = nhiều invariant/schema/race cần chia subtasks. Đây không phải số ngày cam kết.

Trong bảng dưới, đường dẫn BE tính từ `Wolfari-backend/`, FE từ `Wolfari-web-new/`. Các tiền tố viết tắt được mở rộng như sau:

| Tiền tố | Đường dẫn |
|---|---|
| `Trip/` | `apps/trip-workspace-service/src/` |
| `Gateway/` | `apps/api-gateway/src/` |
| `Travel/` | `apps/travel-intelligence-service/src/` |
| `Automation/` | `apps/automation-service/src/` |
| `DC/` | FE dự kiến `src/features/dresscode/` |
| `Plan/` | FE hiện có `src/features/plan/` |

“Hoàn thành” trong bảng là tiêu chí cho lập trình sau này, không khẳng định task đã làm. API/field mới ở kế hoạch là thiết kế dự kiến; BE-01 phải chốt schema trước khi FE tạo generated client.

## 6. Backlog Backend

| Mã | Công việc, repository/module dự kiến sửa | Ưu tiên / cỡ | Phụ thuộc | Tiêu chí hoàn thành | Test bắt buộc |
|---|---|---|---|---|---|
| BE-01 | BE: domain/DTO/REST/RPC typed; `Trip/dresscode/domain.ts`, `Gateway/dresscode-proxy.ts`, `docs/api/dresscode.openapi.json`, `packages/contracts/**` | P0 / L | Không | Một màu, garment modes/variants, questions/rounds, required/ready/missing attributes, source/permissions/effective DTO rõ ràng; schema/version tương thích đọc legacy. | Reject multi-color/invalid mode/HEX; omitted khác FREE/INHERIT; gateway whitelist và contract parity. |
| BE-02 | BE: forward schema; `apps/trip-workspace-service/migrations/`, `packages/database/src/index.ts`, checksum/integration inventory | P0 / XL | BE-01 | Nhiều rounds/proposal; unique theo round, votes theo question, frozen results và decisions từng thuộc tính; một pending/scope, atomic change set. Migration kế tiếp hiện là V011, phải recheck; không sửa V009/V010. | Fresh DB + upgrade fixtures, constraints, backfill idempotency/report unmapped, rollback transaction khi lỗi. |
| BE-03 | BE: scope/subset/manual session; `Trip/dresscode/domain.ts`, `synchronization.ts`, Plan item writers | P0 / L | BE-01, BE-02 | Tối đa một session/activity; hour suggestion/manual override/no-time; subset giao scope hiện tại, ID occurrence ổn định. | Move day/session, activity qua nhiều buổi, chưa giờ, hai lần ghé cùng POI, thêm/xóa activity, scope selection sai Trip. |
| BE-04 | BE: resolver chuẩn; `Trip/dresscode/dresscode.service.ts`, file dự kiến `effective-dresscode.ts`, projection | P0 / L | BE-02, BE-03 | Resolve riêng màu/đồ, FREE dừng tìm, INHERIT đi lên, no-source là chưa có; trả source/revision/activity impact dùng chung. | Ma trận 4 cấp × modes, subset, màu/đồ từ hai nguồn, pending không có hiệu lực. |
| BE-05 | BE: provenance/shared guards; `Trip/dresscode/`, `planning/dress-code.service.ts`, `plan-items.service.ts`, `recommendation.service.ts` | P0 / XL | BE-04 | DIRECT/POLL theo thuộc tính; owner-only official; chặn direct/delete/recreate/child override/stop bypass; source suggestion khác source confirmation. | Mixed direct màu + voted đồ, mọi write entry point, lower scope, concurrent base change, non-owner. |
| BE-06 | BE: shared drafts/direct confirm; `Trip/dresscode/dresscode.service.ts`, permissions/preview | P0 / M | BE-01…BE-05 | Editors soạn draft dùng chung; members đọc; owner preview/confirm hợp lệ, thông báo thay đổi; chưa confirm không có hiệu lực. | Draft save/retry/403/version conflict, direct đổi một phần, draft hủy, owner đổi sau khi form mở. |
| BE-07 | BE: rounds/questions/votes; `Trip/dresscode/dresscode.service.ts`, domain/repository, contract | P0 / XL | BE-01, BE-02 | Vote một lựa chọn/question; round chỉ hỏi subset required; lịch sử không chuyển phiếu; giữ ready result của question khác. | COLOR-only/GARMENT-only/both, change vote, reround missing-only, duplicate/retry, tally độc lập. |
| BE-08 | BE: first-vote và deadline lock; service + forward DB triggers | P0 / L | BE-02, BE-07 | Sau phiếu đầu không đổi option/text/ảnh/variants/scope, không rút deadline; khóa vẫn giữ dù voter rời nhóm. | Vote đua add/edit/attach; DB bypass; xóa phiếu/leave không mở khóa; sửa deadline bị từ chối. |
| BE-09 | BE: electorate/cutoff; `Trip/dresscode/`, membership/invitation lock integration | P0 / XL | BE-07 | OPEN dùng current membership; snapshot as-of cutoff; server DB clock; join/leave/vote/close cùng lock order; zero-electorate không đủ 100%. | Join/leave trước và sau deadline, late lazy read, last vote đua join, leave/rejoin, vote chờ lock qua deadline. |
| BE-10 | BE: owner finish/winner; `Trip/dresscode/dresscode.service.ts`, receipt/audit/outbox | P0 / L | BE-05, BE-06, BE-08, BE-09 | Hết hạn hoặc all-complete; chỉ max/tied max có phiếu; 100% không tự đóng; đóng sớm và confirm hợp lệ trong transaction. | Một phiếu khi hết hạn, 0 phiếu, hòa, lower-ranked, editor/non-owner, mất 100% trước click, retry unknown outcome. |
| BE-11 | BE: replacement + chờ đủ kết quả; occupancy/proposals/decisions | P0 / XL | BE-04, BE-05, BE-07, BE-09, BE-10 | Một pending/scope; official còn hiệu lực; đủ tất cả required mới apply atomic; kết quả có thể đến từ rounds khác nhau. | Winner+zero, reround thiếu, zero lặp lại, cancel có ready result, stale base, double-confirm, không partial visibility. |
| BE-12 | BE: assets/gallery; `Trip/planning/dress-code-image.service.ts`, Gateway image HTTP, schema asset/option-photo | P1 / L | BE-01, BE-02 | Private trip-owned assets, staged ownership, 6 ảnh/option, metadata/nguồn, cleanup giữ linked images; không lộ storage keys. | JPEG/PNG/size/count, cross-trip, staged privacy, removed image, TTL/cleanup, upload/attach retry. |
| BE-13 | BE: member option/moderation; option command + asset permissions/audit | P1 / M | BE-06, BE-08, BE-12 | Thành viên góp trực tiếp trước first vote; OWNER ẩn ảnh không phù hợp, giữ text/votes; không approval queue hoặc after-lock inbox. | Member không là editor, member rời trước attach, attach đua first vote, hide sau vote/chốt, max options, report không sửa nội dung. |
| BE-14 | BE: outfit catalog/suggestions; `Travel/dresscode/`, `clothing-notices/`, Trip recommend | P1 / L | BE-01, BE-03, BE-12 | Catalog versioned có provenance/context; tách color/outfit/notice; thiếu dữ liệu trả empty/manual; chọn gợi ý chỉ tạo draft snapshot. | City name không suy bắt buộc, catalog rỗng/retired, verified venue advisory, ảnh khác màu, không tự confirm. |
| BE-15 | BE: legacy transition; legacy services, mapping/backfill/adapter/report | P0 / L | BE-02, BE-05, BE-07, BE-11 | Confirmed giữ nguyên; ambiguous read-only; old unconfirmed polls cancel/history + reviewed typed draft; không chuyển votes, không bypass. | Single/multi-color/text mơ hồ, confirmed POLL provenance, old OPEN/CLOSED-unconfirmed, rerun mapping, row-count/integrity reconciliation. |
| BE-16 | BE: Plan/PDF read integration; `Trip/planning/plan.projection.ts`, `plan-pdf.service.ts`, effective resolver/contracts | P1 / L | BE-03, BE-04, BE-05, BE-11, BE-15 | Workflow/Plan/overview/PDF cùng effective result/revision; PDF snapshot read-only, đủ SESSION/subset; text/swatch trước. | Cùng activity cùng revision trên mọi surface, long Vietnamese text/pagebreak, missing image, no lazy mutation trong export. |
| BE-17 | BE: effective diff/notifications; `Trip/dresscode-notification-context.ts`, `Automation/dresscode-notification/` | P1 / L | BE-11, BE-16 | Dùng durable pipeline sẵn có; source per-attribute/round, dedupe/recheck; cancel draft ≠ cancel official, ready ≠ confirmed. | Replay/dedupe, superseded source, joined/left recipient, đổi màu giữ notice đồ, inherited diff, không spam mỗi ảnh. |
| BE-18 | BE phối hợp FE: integration/regression/release evidence; existing tests và `scripts/trip-integration.mjs`, contract/database harness | P0 / L | BE-01…BE-17, FE-01…FE-10 | Qua các gate mục 10 với evidence thực; local Finance/Automation không bị ghi đè; legacy/new có đường đọc/ghi thống nhất. | Toàn bộ ma trận mục 9; concurrency DB thật, actual API, storage, PDF và notification; không thay live checks bằng mock. |

Thiết kế chi tiết, API/data/rủi ro theo từng task và sáu sơ đồ direct/poll/early-100%/revote/inheritance/cancel replacement nằm trong [kế hoạch BE](DRESSCODE_V1.1_BACKEND_PLAN.md).

## 7. Backlog Frontend

FE-01 bao gồm nền repository API/mock, shared mock stores, TanStack query keys, command IDs/outcome reconciliation và locale. Components có thể làm trước với typed mock sau BE-01; nghiệm thu task trên API thật còn phụ thuộc backend tương ứng.

| Mã | Công việc, repository/module dự kiến sửa | Ưu tiên / cỡ | Phụ thuộc để nghiệm thu | Tiêu chí hoàn thành | Test bắt buộc |
|---|---|---|---|---|---|
| FE-01 | FE: board + foundation; `Plan/pages/dress-code-page.tsx`, `src/app/repositories.tsx`, `DC/` model/repository/query/board/row | P0 / M | BE-01, BE-02, BE-04; mapping BE-15 trước cutover | Giữ route/tab/DS, danh sách phẳng official/poll/draft/pending; API/mock share member/Plan state; source schema manifest rõ. | Loading/empty/error/permission/legacy, một pending/scope, không hiển thị ready như official, API/mock parity. |
| FE-02 | FE: editor/preview; `Plan/components/dress-code-dialog.tsx`, `DC/dresscode-editor.tsx`, scope/color/outfit fields | P0 / L | FE-01; BE-03, BE-04, BE-05, BE-06 | Scope → màu → đồ → ảnh → preview; giữ nguyên khác INHERIT/FREE; Lưu nháp/Lưu ngay/Mở vote theo quyền. | Bốn scope/subset/session, HEX/modes/variants, color-only/garment-only, owner guard/source guard/version conflict. |
| FE-03 | FE: scoped suggestions; `DC/outfit-suggestions.tsx`, `Plan/components/suggestions-dialog.tsx`, `dress-ideas*` | P1 / M | FE-02; BE-12, BE-14 | Gợi ý riêng màu/kiểu/lưu ý; chọn chỉ prefill draft, không Apply trực tiếp thành official; không đổi Packing. | Library empty, manual upload, thiếu context, ảnh reference, snapshot catalog, Packing regression. |
| FE-04 | FE: member photo proposal/gallery; `DC/photo-proposal-dialog.tsx`, `reference-gallery.tsx`, image adapter | P1 / M | FE-02; BE-08, BE-12, BE-13 | Một option nhiều ảnh, preview tên/mô tả, direct contribution; 6 ảnh/2 MiB, không after-lock attach. | Type/size/count, upload fail/retry, revoked membership, first-vote race, accessibility và cleanup Blob URL. |
| FE-05 | FE: color ballot; `DC/color-ballot.tsx`, query/model/locale | P0 / M | FE-01; BE-07, BE-08, BE-09 | Radio swatch/tên/HEX, FREE/INHERIT; hiển thị phiếu/của tôi, đổi phiếu khi OPEN trước cutoff; độc lập đồ. | Một màu/option, change vote, stale tally, join/leave, deadline, không tự chốt khi 100%. |
| FE-06 | FE: garment ballot; `DC/outfit-ballot.tsx`, gallery/locale | P0 / M | FE-01; BE-07, BE-08, BE-09; ảnh đầy đủ khi BE-12/FE-04 xong | Nhãn kiểu/mức bắt buộc/variants, ảnh chỉ reference; không cross-product. Core text có thể xây song song gallery. | REQUIRED/FREE/INHERIT, nhiều ảnh một option, không suy variant/màu từ ảnh, ballot độc lập, locked contribution. |
| FE-07 | FE: owner decision panel; `DC/decision-panel.tsx`, query/error/locale | P0 / L | FE-05, FE-06; BE-10, BE-11 | Deadline/complete/winners/tie/zero rõ; chỉ owner; common proposal chờ all-ready, reround chỉ missing và confirm atomic. | 100% chưa hạn vẫn OPEN, mất điều kiện 100% race, lower-ranked, winner+zero, multi-round, retry unknown không double apply. |
| FE-08 | FE: detail/history; `DC/dresscode-detail.tsx`, gallery/formatter | P0 / M | FE-01; BE-04, BE-05; media BE-12 để hoàn thiện gallery | Trả lời mặc gì/màu gì/khi nào; source riêng từng thuộc tính, legacy raw/history, ảnh private mở khi cần. | Source chính xác, no-source ≠ FREE, legacy multicolor đọc nguyên bản, keyboard/focus, long text. |
| FE-09 | FE: direct edit/revote/replacement; `DC/replacement-preview.tsx`, editor/detail/board và legacy mutation adapters | P0 / L | FE-02, FE-07, FE-08; BE-11, BE-15 | Direct/POLL guard theo field; bản cũ + pending rõ; cancel giữ official, thiếu một result không áp dụng lẻ; old CRUD/apply không bypass. | Mixed origin, stop/inherit, child override, one-pending conflict, ready+zero, cancel, parent change trong vote. |
| FE-10 | FE: itinerary effective chip; `Plan/components/day-plan.tsx`, `Plan/pages/itinerary-page.tsx`, `DC/effective-dresscode-chip.tsx`, overview nếu đọc | P0 / M | FE-08; BE-16 | Batch effective map từ Plan, chip mở detail, giữ card/DnD; không gọi N request/row hoặc tự parse text thành rule. | Move day/session/subset, same-place occurrences, cache revision, PDF parity, DnD/complete/edit regression, mobile/a11y. |

FE-05/06 không phụ thuộc FE-07; FE-04 không phụ thuộc FE-06; FE-08 không phụ thuộc FE-10. Gallery có thể bổ sung dần theo contract, tránh vòng phụ thuộc giữa màn xem và màn thao tác. `BE-18` là gate tích hợp cuối, không phải prerequisite của những task FE trên.

Wireframes, user flows, semantic Lucide icons, component tái dùng/mới, responsive, accessibility và API mapping nằm trong [kế hoạch FE](DRESSCODE_V1.1_FRONTEND_PLAN.md).

## 8. Giai đoạn, thứ tự và công việc song song

| Giai đoạn | Backend | Frontend | Điều kiện chuyển giai đoạn |
|---|---|---|---|
| G0 — Chuẩn bị | Xác minh nhánh/dirty state, đọc source, lập kế hoạch | Tạo nhánh FE, khảo sát route/DS/API | **Đã thực hiện trong bước này**; không đồng nghĩa tính năng mới đã có. |
| G1 — Contracts | BE-01; thống nhất state/command/error/effective/media schemas | Chốt interface repository/mock và form/ballot theo DTO; chuẩn bị FE-01 | Required/ready/missing, scope, source, cutoff và command receipts có schema/example được review. |
| G2 — Model và nền | BE-02 → BE-03/04 → BE-05/06; BE-07 chạy song song sau BE-02 | FE-01/02/08 presentation và mock theo contract | Forward schema, canonical resolver và shared guard qua kiểm thử; mock không được coi là backend nghiệm thu. |
| G3 — Workflow | BE-08 và BE-09 song song trên BE-07 → BE-10 → BE-11 | FE-05/06 → FE-07/09; kết nối actual API | Atomic both-results, owner/winner/cutoff/current-member/race đúng; không bật writer mới khi guard chưa hoàn tất. |
| G4 — Media và catalog | BE-12 song song G2/G3 sau schema; BE-13 và BE-14 theo dependencies | FE-04/gallery và FE-03 sau editor/contract | Member upload/contribution/cleanup/private read đúng; catalog rỗng là trạng thái hợp lệ. |
| G5 — Legacy và mọi nơi đọc | BE-15 → BE-16 → BE-17; rehearsal trong DB cách ly | FE-09 bridge/cutover, FE-10 effective, locale/error states | Không bypass legacy; SESSION/subset đúng trong Plan/PDF; notification nguồn đúng. |
| G6 — Nghiệm thu | BE-18, contracts/database/storage/PDF/notification regression | Actual API + mock tests, build, browser/responsive/a11y | Qua gate mục 10, lưu evidence, thống kê legacy mapping; chuẩn bị thay đổi để review trước phát hành. |

G4 có thể bắt đầu sớm, không chờ hoàn tất G3. Catalog/gợi ý và thư viện ảnh là hai việc khác nhau: có thể triển khai contract/empty state trước khi có bộ ảnh được cấp quyền sử dụng. BE-14 không chặn core text/color workflow, nhưng nghiệm thu đầy đủ phải có manual fallback và nguồn gợi ý trung thực.

Critical path của luồng chính là BE-01 → BE-02 → resolver/guard và poll core → BE-10 → BE-11 → BE-15 → BE-16 → BE-17/BE-18. FE có thể phát triển presentation với mock trong thời gian BE làm transactions, nhưng đóng task chốt/thay thế phải có bằng chứng API thật.

Các nhóm được phân công nên có ownership riêng: core schema/resolver; poll/membership; media/catalog; frontend/data/UI; integration/legacy/export/notifications. Khi cùng chạm `dresscode.service.ts`, contracts hoặc shared scripts cần thống nhất interface trước và tích hợp tuần tự từng phần; không copy đè toàn file.

## 9. Ma trận nghiệm thu xuyên hệ thống

Mỗi case cần evidence ở đúng lớp. DB race phải thử với transaction/lock thật; component test chỉ kiểm tra affordance; browser mock không chứng minh delivery, storage hay PDF của backend.

| Mã | Tình huống | Kết quả bắt buộc | Task chính |
|---|---|---|---|
| T-01 | Hết hạn, nhóm 12 chỉ 1 người vote | Có winner hợp lệ để owner chốt, không chặn vì tỷ lệ thấp | BE-09/10, FE-07 |
| T-02 | Hết hạn 0 phiếu | Không winner/không chốt; poll mới hoặc standalone direct hợp lệ, không ghi đè POLL cũ | BE-10/11, FE-07/09 |
| T-03 | 100% hoàn tất trước hạn | Vẫn OPEN/đổi phiếu được; owner action mới kiểm tra/đóng/chốt | BE-09/10, FE-05/06/07 |
| T-04 | Chưa hạn/chưa đủ 100%; electorate rỗng | Owner cũng không đóng sớm/rút hạn để chốt | BE-08/09/10, FE-07 |
| T-05 | Hòa có phiếu; chọn phương án ít phiếu hơn | Chỉ tied leaders được chọn; lower-ranked bị chặn phía server | BE-10, FE-07 |
| T-06 | Editor/member gọi API xác nhận |403 dù UI đã ẩn nút; owner được recheck tại transaction | BE-05/10, FE-07/09 |
| T-07 | New join trước owner action; voted member leave | Eligibility/tally hiện tại đổi; có thể mất 100%; leave không mở khóa nội dung | BE-08/09, FE-05/06/07 |
| T-08 | Hết hạn nhưng chưa có read, rồi join/leave | Snapshot tại deadline, không phải membership lúc lazy read | BE-09/10 |
| T-09 | Đã CLOSED rồi membership đổi | Ready/winner/eligible snapshot giữ nguyên; không mở lại tự động | BE-09/11, FE-07 |
| T-10 | Add/edit/attach race với phiếu đầu ở bất kỳ question | Một thứ tự transaction hợp lệ; COLOR có phiếu thì GARMENT cũng khóa, kể cả GARMENT 0 phiếu; first-vote-ever không reset khi voter rời/tally 0; trigger bảo vệ cả SQL writer | BE-08/13, FE-04 |
| T-11 | Đổi phiếu trước/sau deadline, request chờ lock | Dùng DB clock tại ghi, đúng cutoff; không backdate theo client | BE-09, FE-05/06 |
| T-12 | Chỉ trả lời màu trong round hỏi cả hai | Chưa tính complete; không đủ 100% để đóng sớm | BE-07/09, FE-07 |
| T-13 | Round chung màu có winner/đồ 0 | Màu ready chưa apply, official giữ nguyên; reround chỉ đồ; không DIRECT fallback phần thiếu | BE-11, FE-07/09 |
| T-14 | Ready results từ hai rounds, hoặc0 phiếu lặp lại | Đủ cả hai mới apply một revision; tiếp tục0 thì chờ/hủy, không partial apply | BE-11, FE-07/09 |
| T-15 | Base/source/coverage thay đổi lúc chờ | Conflict/impact review; không ghép âm thầm ready result với nền khác; nội dung thực sự đã vote đổi phải lấy phiếu lại | BE-03/05/11, FE-09 |
| T-16 | Áo dài REQUIRED, màu FREE | Màu không bị ảnh tím ràng buộc; biến thể được ghi rõ cho cả nhóm | BE-01/04, FE-02/06/08 |
| T-17 | Chỉ sửa màu hoặc chỉ sửa đồ | Thuộc tính kia giữ nguyên cả mode và provenance; không bị reset sang inherit/free | BE-05/06/11, FE-02/09 |
| T-18 | 4 cấp và INHERIT/FREE/no ancestor | Resolve riêng từng thuộc tính; FREE override, INHERIT tìm cha, thiếu source ≠ FREE | BE-04/16, FE-08/10 |
| T-19 | Parent đổi khi child đang vote | Chỉ invalidate nội dung được bỏ phiếu thực sự đổi; tham chiếu khác cập nhật preview/thông báo, không hủy phiếu độc lập | BE-04/05/11/17, FE-09 |
| T-20 | DIRECT edit; POLL edit/delete/recreate/child override/stop | DIRECT owner được đổi/thông báo; mọi đường vượt POLL bị chặn; stop hợp lệ quay về kế thừa | BE-05/15/17, FE-09 |
| T-21 | Replacement OPEN/cancel, proposal thứ hai cùng scope | Official vẫn áp dụng; cancel giữ old/history; conflict hướng về pending chung | BE-11, FE-01/09 |
| T-22 | Member ảnh trước first vote, nhiều ảnh/option, ảnh sau lock | Direct contribution đúng quyền; 6 ảnh max; ảnh khác màu chỉ reference; sau lock không attach | BE-12/13, FE-04/06 |
| T-23 | Cross-trip/nonmember/staged asset/cleanup/hide | Không lộ private asset, không xóa linked ảnh; OWNER hide không đổi option text/tally/history | BE-12/13, FE-04/08 |
| T-24 | Không catalog/gợi ý hoặc chỉ có tên thành phố | Empty/manual hoạt động; không tự gợi áo dài bắt buộc chỉ vì Huế, không coi notice là official | BE-14, FE-03 |
| T-25 | Move day/session/subset, chưa giờ, cùng địa điểm hai lần | Rule scope cũ mất khi rời, rule đích tính lại, ACTIVITY theo occurrence; tối đa 1 session | BE-03/04/16, FE-10 |
| T-26 | Legacy confirmed, multicolor/text; old poll chưa confirm | Confirmed/raw giữ nguyên; ambiguous read-only; pending cancel/history/typed draft; không chuyển votes | BE-15, FE-01/08/09 |
| T-27 | Board/detail/itinerary/overview/PDF cùng activity/revision | Cùng official effective; không lẫn pending; PDF read-only không đóng poll qua LIST | BE-16, FE-08/10 |
| T-28 | Notification replay/source superseded/cancel draft | Dedupe, current eligibility/source recheck; cancel draft không gửi official-canceled; ready không gửi confirmed | BE-17 |
| T-29 | Timeout/unknown outcome/double click/409/owner transfer | Reconcile và reuse idempotency key đúng command; không apply hai lần, giữ form và refetch quyền | BE-06/10/11, FE-01/07/09 |
| T-30 | Mobile 360/390, tablet 768, desktop 1440, zoom 200%, keyboard/light/dark | Dialog/sheet đúng DS, focus/labels/contrast đúng, không dựa riêng màu/icon, không phá DnD/card | FE-01…FE-10 |
| T-31 | PDF text tiếng Việt dài/missing image và shared export | Ngắt trang đọc được; ảnh thiếu không fail; không lộ object keys/private URL; SESSION/subset không mất | BE-16 |
| T-32 | Migration fresh/upgrade/retry và regression công việc khác | Counts/history/FK/checksums đúng; không mất Finance local; không sửa published migrations | BE-02/15/18 |

## 10. Gate và cách xác minh sau khi lập trình

| Gate | Kiểm tra dự kiến | Điều kiện đạt |
|---|---|---|
| Contract | BE scripts `contracts:lint`, `contracts:check`, `contracts:test`, `contracts:breaking`; kiểm tra REST schema/runtime parity; FE `gen:api` từ manifest đã review | DTO/fields/errors/types đồng bộ; generated diff có nguồn thực, không chỉ ref label; breaking compatibility được xử lý có version. |
| Core | Vitest domain/service/resolver/ranking regressions, modes, provenance, rounds/results/winners; kiểm thử CLI riêng qua `scripts/dresscode-model.test.ts` nếu chạm tooling | Không tổ hợp màu/đồ, không partial apply common proposal, mọi invariant có test hành vi. `dresscode:model` là CLI quản lý review/approval có ghi dữ liệu, không phải test gate. |
| Database/workflow | Harness DB cách ly: migrations, constraints/triggers, locks và scripts `dresscode:test`/`trip:test` theo phạm vi | Upgrade/fresh/rehearsal đúng, join/leave/vote/confirm races qua; không dùng DB/Plan của người dùng để nghiệm thu. |
| Media | Storage cách ly, member/cross-trip rights, normalization, staged/linked cleanup, lock races | Upload/manual khi empty library hoạt động, private read đúng, không mất linked assets hoặc history. |
| Plan/export/notification | So cùng revision trên actual API/PDF; Automation replay/delivery evidence | Effective parity, read-only snapshot; inbox/delivery/push được ghi riêng, không coi có inbox là thiết bị đã nhận push. |
| FE static/component | Scripts hiện có `format:check`, `lint`, `typecheck`, `test`, `build`, `build:mock` | API/mock compile, component/repository cases đúng; không để legacy form vượt policy. |
| Browser | Môi trường thật ở breakpoints mục 9, keyboard/focus/dark/light/zoom và API errors/races | Có ảnh/kết quả kiểm tra thực, browser mock và browser actual API ghi tách biệt. Không claim có E2E harness nếu chưa bổ sung. |
| Release review | Diff/file ownership, compatibility, legacy report, feature cutover và rollback plan | Không có hai nguồn official cạnh tranh; mọi P0 và integration phạm vi phát hành hoàn tất, manual/empty fallback được kiểm chứng. |

Tên scripts lấy từ `package.json` hiện tại; khi bắt đầu lập trình cần kiểm tra lại script/harness và môi trường mà chúng tác động. `dresscode:test`, `db:test`, `trip:test` có thể build và ghi dữ liệu qua harness; chúng **chưa được chạy trong bước lập kế hoạch**. Không chạy `db:migrate`, seed/reset hoặc hạ tầng thật chỉ để kiểm tra tài liệu.

Rollback triển khai ưu tiên tắt writer/UI mới và giữ schema/history đã ghi, không xóa bảng/phiếu để quay lại. Chỉ rollback sau khi kiểm tra legacy readers không làm mất nghĩa typed data; nếu không có reader tương thích thì giữ read-only thay vì bật lại writer cũ. Chuẩn bị rehearsal và feature flag/cutover trước phát hành, không mặc định repository đã có flag này.

## 11. Rủi ro và cách xử lý

| Rủi ro | Mức | Biện pháp cụ thể / task chịu trách nhiệm |
|---|---|---|
| Cùng proposal áp dụng một phần | P0 | Required set bất biến, ready result chưa hiệu lực, một command final apply; BE-11/T-13/14. |
| Deadline lazy-close làm đổi electorate | P0 | DB timestamps và membership as-of cutoff, chặn vote sau deadline tại ghi; BE-09/T-08/11. |
| Đọc sai membership intervals khi leave/rejoin | P0 | Source hiện giữ joined_at/left_at theo từng row, rejoin INSERT row mới và unique chỉ active. Kiểm chứng fixtures as-of, giữ các interval này trong migration; không chỉ đọc roster hiện tại; BE-02/09. |
| API legacy/DSS bỏ qua POLL/OWNER | P0 | Shared guard và writer inventory, additive reader/cutover, không dựa UI hide; BE-05/15/T-20. |
| Delete-first/unique scope làm mất official | P0 | Active và pending tách, max one pending, transactional activation; BE-02/11. |
| Ảnh bị cleanup nhầm hoặc lộ qua cross-trip | P0 | Asset registry/link ownership, update cleanup reference set, private read/no-store; BE-12/13. |
| Option bị sửa sau vote bằng append/attach path | P0 | Service và DB trigger cùng first-vote lock, lock order thống nhất; BE-08/13. |
| Schema mới tự ép legacy nhiều màu/text | P0 | Read-only raw + reviewed mapping/report, confirmed preservation, không heuristic convert; BE-15. |
| FE generated có nhãn commit nhưng đọc dirty schema | P0 | SHA manifest thực + generated diff + API parity; BE-01/FE-01. |
| Rule itinerary khác PDF/overview | P0 | Một resolver/read model, snapshot revision, không dùng LIST có lazy effects trong export; BE-04/16. |
| Scope rộng/lịch thay đổi gây tác động bất ngờ | P0 | Preview activity diff; subset giao membership, occurrence IDs và notification chỉ tác động thực; BE-03/17. |
| Shared local Finance/Automation bị ghi đè | P0 | Lưu baseline/status/hashes, review từng hunk và phối hợp ownership khi lập trình; BE-18. |
| Gợi ý thiếu căn cứ/thư viện chưa có license | P1 | Catalog version/provenance, empty/manual hợp lệ; không seed ảnh giả định hoặc city-keyword mandate; BE-14/FE-03. |
| Mock tạo cảm giác workflow đã an toàn | P0 | Tách mock/component/browser/DB evidence; transactions, membership và delivery phải có môi trường thực; BE-18. |
| Thông báo spam hoặc nói draft canceled là official canceled | P1 | Meaningful effective diff/source per-attribute, không push mỗi ảnh; BE-17. |
| Mở rộng Dresscode thành redesign website | P1 | Giữ route, shell, tokens, components và card lịch trình; FE-01/10 regression. |

## 12. Những việc còn phải hoàn thiện

Không còn thiếu quyết định trọng tâm về ai chốt, điều kiện chốt, winner, membership/cutoff, replacement, một buổi hay atomic cả hai thuộc tính. Các đoạn “cần chốt” tương ứng trong `writing-block.md` được bổ sung bằng sổ quyết định ở mục 3; tài liệu gốc được giữ nguyên trong bước này.

Các đầu việc kỹ thuật cần hoàn thiện trước task phụ thuộc:

- BE-01 chốt field/route/version/error cụ thể của questions, frozen results, reround thiếu và atomic final confirm. Những tên DTO dự kiến không phải API đã tồn tại.
- BE-02/09 kiểm chứng membership intervals/phiếu tại deadline bằng fixtures leave/rejoin và bảo đảm migration không làm mất `joined_at`/`left_at` của các lần tham gia. Không đổi luật cutoff để né kiểm thử.
- BE-02 kiểm tra migration số kế tiếp khi bắt đầu viết; V011 chỉ là vị trí trống quan sát hiện tại.
- BE-14 có thể giao contract/catalog rỗng ngay. Nếu muốn có ảnh thư viện thực trong bản đầu, nhóm sản phẩm cần cung cấp/chọn manifest ảnh có quyền sử dụng và nguồn; việc này không chặn upload/manual hay core workflow.
- Chọn bộ curated outfit/context có căn cứ và wording warning, không xây compatibility engine. Các rule factual/venue advice phải có nguồn riêng với license ảnh.
- Thiết kế trình bày legacy read-only và copy lỗi vi/en được hoàn thiện cùng FE; không thay nghĩa dữ liệu cũ để hợp UI.
- Tinh chỉnh rate limit, quota vận hành và dedup suggestion sau đo lường. Không thêm quota member/approval queue vào nghiệp vụ ở bản đầu.

## 13. Kiểm chứng thực tế của bước lập kế hoạch

| Hoạt động | Kết quả tại bước này |
|---|---|
| Đọc attachment, business v1.3 và các quyết định bổ sung | Đã thực hiện; không chỉnh `writing-block.md`. |
| Khảo sát source BE/FE và contract/DS thực | Đã thực hiện; đối chiếu file/hàm trong kế hoạch chi tiết. |
| Xác minh backend branch/base/HEAD/reflog/working tree | Đã thực hiện; giữ đúng nhánh và 32 file local đã ghi nhận. |
| Tạo/checkout frontend branch | Đã thực hiện, `feature/dresscode-v1.1`, không đổi HEAD cơ sở. |
| Tạo ba tài liệu Markdown | Đã thực hiện trong thư mục chung; các task lập trình vẫn là kế hoạch. |
| Soát links, mã task, phụ thuộc, invariants giữa ba tài liệu | Được kiểm tra trước bàn giao; không dùng kết quả này thay cho test ứng dụng. |
| Kiểm chứng source/working tree không bị thay đổi | Đối chiếu branch/HEAD/status và SHA-256 nội dung local trong lần kiểm tra cuối; kết quả bàn giao ghi trong mục 13.1. |
| Application tests/build/code generation/browser QA | **NOT_RUN** — không thực hiện lập trình trong bước này. |
| Migration/database/storage/delivery/PDF integration | **NOT_RUN** — không đổi database/hạ tầng hoặc dữ liệu người dùng. |
| Commit | Chỉ lưu ba tài liệu trong frontend theo yêu cầu bổ sung; hash được báo riêng sau commit. Backend không commit. |
| Push/merge/rebase/reset/stash | Không thực hiện. |

### 13.1. Biên bản đối chiếu cuối

| Kiểm chứng | Kết quả |
|---|---|
| Danh mục công việc | Đủ 18 BE + 10 FE; 28 mã trong roadmap, không mã phụ thuộc không tồn tại, không vòng phụ thuộc. |
| Cấu trúc Markdown | Ba tài liệu UTF-8, code fences cân bằng; liên kết Markdown nội bộ trỏ tới file tồn tại. Bản lưu trong repository được đổi liên kết theo thư mục mới và kiểm tra riêng. |
| Sơ đồ | Đủ sáu luồng Mermaid trong kế hoạch BE, đã rà soát nội dung và cấu trúc văn bản. Chưa render bằng Mermaid engine; không coi rà soát văn bản là bằng chứng render. |
| Backend | Branch/HEAD/status giữ nguyên; SHA-256 của cả 32 file modified/untracked khớp dấu kiểm chứng trước khi hoàn tất tài liệu; staged diff không đổi. |
| Backend unstaged diff | SHA-256 `c928646408e8a0a23dc215a7109d89c148e58d8ab56159013d9290cac1d22c38`, giữ nguyên trong lần đối chiếu. |
| Đầu vào nghiệp vụ/API | Cả năm hash ở mục2.1 khớp; `writing-block.md` và các OpenAPI được đối chiếu không đổi. |
| Frontend | Mã ứng dụng tại HEAD cơ sở không đổi. Commit tài liệu chỉ gồm ba file `docs/dresscode-v1.1/DRESSCODE_V1.1_*.md`; commit hash được báo ở bàn giao và tra bằng `git log -1`. |
| Phạm vi chưa chạy | Application tests/build/generated code, migration/database, browser, delivery/storage/PDF integration đều **NOT_RUN**. |

Commit tài liệu chỉ lưu kết quả lập kế hoạch. Các tiêu chí lập trình, kiểm thử và phát hành ở những mục trước vẫn là công việc tiếp theo.
