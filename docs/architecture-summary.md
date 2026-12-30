# Tóm tắt kiến trúc 0.2

Bản tóm tắt một trang về kiến trúc hiện tại. Bản đầy đủ bằng tiếng Anh là [architecture-full.md](architecture-full.md); từng phần có ở [protocol.md](protocol.md), [mcp.md](mcp.md), [providers.md](providers.md), [benchmark.md](benchmark.md) và [limitations.md](limitations.md). Khi tài liệu và code lệch nhau thì code đúng.

## Công cụ này làm gì

Bạn đưa câu hỏi và văn bản thô. Hai model trở lên đọc riêng, phản biện tiền đề của bạn và bài đọc của nhau, rồi trả lời các phản biện đó. Một model tổng hợp, một model khác đối chiếu bản tổng hợp với hồ sơ. Chương trình kiểm luật, tính xem mỗi kết luận dựa vào đâu, và lưu lại toàn bộ để chạy lại được.

## Ba thay đổi trong đợt gần nhất

| | Trước | Bây giờ |
|---|---|---|
| Đọc input | Một model (clerk) đọc trước và viết ledger chung cho mọi người | Không còn clerk. Mỗi participant tự đọc bản gốc và tự liệt kê tiền đề; chương trình chỉ xếp chúng cạnh nhau sau khi niêm phong |
| Tổng hợp | Model tổng hợp tự viết ai bất đồng với ai | Chương trình lấy lập trường, đồng ý và bất đồng từ hồ sơ; một model khác (auditor) kiểm bản tổng hợp |
| So sánh | Chưa có | `tribunal benchmark` so tribunal với cách hỏi một model |

## Các tầng

```mermaid
flowchart TB
    H[Host agent] -->|MCP qua stdio| M[mcp_server]
    U[Người dùng] --> C[cli]
    C --> BM[benchmark]
    BM -->|nhánh tribunal, qua MCP| M
    BM -->|nhánh một model| R
    M --> J[jobs: chạy nền, huỷ, dọn dẹp]
    C --> J
    J --> P[protocol: các giai đoạn]
    P --> V[prompts + validation + quoting]
    P --> R[registry]
    R --> A[cli_providers: claude, codex, gemini]
    R --> B[providers: HTTP API]
    R --> K[mock]
    P --> F[(thư mục lượt chạy)]
    P --> X[result + report]
```

## Luồng một lượt chạy

1. **Đóng băng**: lưu nguyên văn câu hỏi, ngữ cảnh và tài liệu; chạy phép tính nếu có.
2. **Đọc mù**: mọi participant nhận cùng một request, giống nhau từng byte, không kèm diễn giải của model nào. Mỗi bên liệt kê tiền đề (sự kiện được kể, niềm tin, giả định ngầm, giá trị, ràng buộc, câu hỏi mở, nội dung tài liệu), rồi đưa ra phát biểu, phản biện và câu trả lời.
3. **Niêm phong**: các bản đọc được lưu và băm. Cần ít nhất hai bản.
4. **Ledger**: chương trình gộp mọi tiền đề dưới tên riêng như `claude.C1`, không sửa chữ nào. Đoạn được các bên trích chung mà xếp loại khác nhau thì được ghi là xung đột, và **cách đọc yếu hơn được tính**.
5. **Review**: mỗi participant phản biện mọi thứ trên hồ sơ, và nói thẳng nếu đồng ý với một phát biểu của bên khác.
6. **Phản hồi**: bên bị phản biện phải bảo vệ, giới hạn lại, sửa hoặc rút.
7. **Tổng hợp**: một model viết kết luận, câu trả lời hoặc lý do không trả lời được, câu hỏi mở và bước tiếp theo.
8. **Kiểm bản tổng hợp**: auditor nêu những chỗ bản tổng hợp không trung thực với hồ sơ. Nếu có lỗi nghiêm trọng thì sửa đúng một lần và kiểm lại đúng một lần.
9. **Đóng**: chương trình tính digest, trace, kết quả, báo cáo và manifest.

Bước 5 và 6 lặp 0 đến 3 vòng, mặc định 1. Với hai participant và một vòng: 8 lượt gọi model, tối đa 10 nếu phải sửa bản tổng hợp, chưa tính các lần hỏi lại.

Mặc định, model của participant thứ nhất viết bản tổng hợp và model của participant thứ hai làm auditor. Với `claude,codex` thì Claude tổng hợp, Codex kiểm.

## Báo cáo

**Mở đầu là phần chương trình lấy từ hồ sơ**, bằng lời của các participant: lập trường cuối, những gì đã rút hoặc đổi, đồng ý nói thẳng, bất đồng còn mở, điểm đã nhận và viết lại nhưng chưa ai xem lại, phản biện nằm trong bản bị từ chối mà không được nhắc lại, và các đoạn được đọc khác nhau. Giống câu chữ hay im lặng không được tính là đồng ý.

**Sau đó là câu trả lời**, kèm trạng thái kiểm và những phản đối còn đứng:

| `synthesis_status` | Nghĩa |
|---|---|
| `audited` | Không còn phản đối nghiêm trọng nào của auditor |
| `contested` | Còn ít nhất một phản đối nghiêm trọng |
| `unaudited` | Không có lượt kiểm dùng được cho bản cuối |

Nếu còn phản đối mức `critical` nhắm vào câu trả lời, vào kết luận mà nó dựa vào hoặc vào cả bản tổng hợp, tiêu đề đổi thành "Contested answer". **Auditor cũng là một model có thể sai**; `audited` không phải là bằng chứng.

Cạnh nhãn do model gán, báo cáo in "mức nền" do chương trình tính, tức thứ yếu nhất mà kết luận dựa vào. Trích dẫn được in theo lời nguồn, có cả câu gốc khi model cắt bớt.

## Khi có trục trặc

- Trả lời sai luật bị từ chối và hỏi lại, tối đa hai lần.
- Provider hỏng thì không có provider khác thế chỗ; lượt chạy bị đánh dấu `degraded` hoặc thất bại.
- Hết giờ, quá cỡ hoặc lỗi trong lúc kiểm bản tổng hợp chỉ làm mất phần kiểm, không làm hỏng cả lượt chạy.
- Lượt chạy không được tiếp tục dở dang.

## Văn bản của bạn đi đâu

- **Tới mọi provider tham gia, ở mỗi lượt gọi, nguyên văn.** Từ bước review, mỗi provider còn nhận cả những gì model của bên khác viết về văn bản đó.
- Claude Code và Codex chạy trên máy bạn nhưng gửi văn bản tới máy chủ của hãng.
- `--providers` của MCP server và `--allow-remote` của dòng lệnh quyết định được gửi cho ai. Người gọi tool không nới được.
- Mỗi lượt nằm trong `~/.reasoning-tribunal/runs`, chỉ tài khoản của bạn đọc được, không mã hoá. `tribunal verify` chạy lại toàn bộ từ các câu trả lời đã lưu và so từng byte.

## Benchmark

`tribunal benchmark run` đưa một vụ đã đóng băng cho: từng model hỏi một lần (A, B), từng model tự phê bình ba lần (E), tribunal không review (C) và tribunal đầy đủ (D). Chương trình đo thời gian, token, chi phí và chuẩn bị các bản mang tên trung tính để bạn chấm theo thang điểm cố định. **Nó không bao giờ tuyên bố bên nào thắng.** Với model thật, không có gì được gửi nếu bạn chưa duyệt đúng kế hoạch vừa in ra.

## Hiện trạng

- Test tự động trên code hiện tại: 1096 qua, 2 bỏ qua (cần tài khoản thật).
- Một lượt chạy thật với giao thức mới, trên tình huống bịa, đã hoàn tất, nhưng trước đợt sửa lỗi cuối.
- Trước đợt này Codex đã ba lần từ chối nghiệm thu. Ở đợt này Codex kết luận raw-first đạt, tổng hợp có ràng buộc và benchmark harness đạt một phần, và chưa chấp nhận; các lỗi mức cao nó tìm ra đã được sửa sau đó nhưng chưa được Codex kiểm lại. Diễn tập đủ sáu nhánh benchmark với Claude và Codex thật trên ví dụ tổng hợp chạy xong không có lượt gọi nào bị từ chối hay hỏng; số liệu ở [validation.md](validation.md).
- **Chưa có gì cho thấy tribunal lập luận tốt hơn hỏi một model.** Lần so sánh duy nhất tới giờ (một vụ, mỗi cách một lượt, AI chấm và không che tên) [không chứng minh được là có](../README.md#did-it-actually-work).

## Kiến trúc này không làm được gì

- Không kiểm được một phát biểu có suy ra từ trích dẫn hay có đúng không.
- Không nhận ra điều đã rút khi nó quay lại bằng lời khác. Chỉ trùng nguyên văn cả câu mới bị phát hiện; phần còn lại trông vào auditor.
- Không biết một niềm tin bị xếp nhầm thành sự kiện, trừ khi có bên khác trích cùng đoạn đó và xếp khác.
- Một tiền đề trích quá rộng có thể kéo mức nền của nhiều kết luận xuống.
- Chỉ đổi nhãn sang dè dặt mà giữ nguyên câu chữ vẫn được coi là đã giải quyết phản biện.
- Mức độ nghiêm trọng do bên phản biện hoặc auditor tự chọn.
- Không sandbox: model CLI chạy với quyền của bạn. Provider phớt lờ deadline có thể vẫn chạy tiếp.
- Các model không độc lập về thống kê; cô lập chỉ ở mức request.
- Không chứng minh được model nào đã viết câu trả lời.

Danh sách đầy đủ ở [limitations.md](limitations.md) và [release-review.md](release-review.md).
