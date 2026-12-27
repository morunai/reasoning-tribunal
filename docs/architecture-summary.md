# Tóm tắt kiến trúc 0.2

Bản tóm tắt một trang về kiến trúc sau đợt refactor từ 0.1 lên 0.2. Chi tiết nằm ở [architecture.md](architecture.md), [protocol.md](protocol.md), [mcp.md](mcp.md), [providers.md](providers.md) và [limitations.md](limitations.md). Khi tài liệu và code lệch nhau thì code đúng.

## Thay đổi so với 0.1

| | 0.1 | 0.2 |
|---|---|---|
| Đầu vào | Packet viết tay: claim, phương án, phép tính | Câu hỏi và văn bản thô; packet vẫn chạy được như một định dạng đầu vào |
| Giao diện | Chỉ có dòng lệnh | MCP server 5 tool và dòng lệnh, chung một engine |
| Model | API OpenAI/Anthropic, mock | Thêm CLI Claude Code, Codex, Gemini dùng đăng nhập sẵn có trên máy |
| Phạm vi | So sánh phương án có tính toán | Mọi lập luận bằng văn xuôi; phép tính là tuỳ chọn |
| Phản biện | Một lượt review | Mọi participant review lẫn nhau, rồi bảo vệ, sửa hoặc rút |
| Kiểm chứng | Kiểm hash | Chạy lại toàn bộ giao thức từ các câu trả lời đã lưu, so từng byte |

Engine 0.1 (`engine.py`) đã bị xoá, không còn lớp tương thích.

## Các tầng

```mermaid
flowchart TB
    H[Host agent] -->|MCP qua stdio| M[mcp_server]
    U[Người dùng] --> C[cli]
    M --> J[jobs: chạy nền, huỷ, dọn dẹp]
    C --> J
    J --> P[protocol: các giai đoạn]
    P --> V[prompts + validation + quoting]
    P --> R[registry]
    R --> A[cli_providers: claude, codex, gemini]
    R --> B[providers: HTTP API]
    R --> K[mock]
    P --> F[(thư mục lượt chạy)]
    F --> X[result + report]
```

| Tầng | Module | Việc |
|---|---|---|
| Giao diện | `mcp_server.py`, `cli.py` | Nhận câu hỏi, trả báo cáo; quyết định văn bản được gửi tới provider nào |
| Điều phối | `jobs.py` | Chạy nền, tối đa hai lượt cùng lúc, huỷ, dọn tiến trình con khi thoát |
| Giao thức | `protocol.py` | Các giai đoạn, dùng chung cho chạy thật và chạy lại |
| Luật | `contracts.py`, `validation.py`, `quoting.py`, `prompts.py` | Hình dạng dữ liệu, luật kiểm tra, tìm trích dẫn và số trong input, dựng request |
| Provider | `registry.py`, `cli_providers.py`, `providers.py`, `mock.py` | Biến tên như `codex` thành participant; gọi model |
| Lưu trữ | `artifacts.py`, `status.py` | Ghi và băm thư mục lượt chạy; đọc tiến độ |
| Kết quả | `result.py`, `report.py` | Kết quả có cấu trúc và bản Markdown |
| Packet | `packet.py`, `evidence.py`, `models.py`, `calculations.py` | Đọc packet 0.1, tính toán thập phân có đơn vị |

## Luồng một lượt chạy

1. **Đóng băng**: lưu nguyên văn câu hỏi, ngữ cảnh và tài liệu; chạy phép tính nếu có.
2. **Ledger**: một model làm clerk liệt kê những gì input chứa, phân loại từng mục là sự kiện được kể, niềm tin, giả định ngầm, giá trị, ràng buộc, câu hỏi mở hay nội dung tài liệu.
3. **Đánh giá mù**: mọi participant nhận cùng một request, giống nhau từng byte, và trả lời song song mà không thấy nhau.
4. **Niêm phong**: các bản đánh giá được lưu và băm. Cần ít nhất hai bản.
5. **Review**: mỗi participant phản biện mọi thứ trên hồ sơ.
6. **Phản hồi**: participant bị phản biện phải bảo vệ, giới hạn lại, sửa hoặc rút.
7. **Tổng hợp**: một model gom hồ sơ thành các kết luận, bất đồng, câu hỏi mở và bước tiếp theo.
8. **Đóng**: chương trình tính trace, kết quả, báo cáo và manifest.

Bước 5 và 6 lặp 0 đến 3 vòng, mặc định 1. Hai participant với một vòng là 8 lượt gọi model.

## Các quyết định thiết kế chính

**Giao diện dễ, bên trong chặt.** Host chỉ cần đưa câu hỏi và văn bản thô. Mọi câu trả lời của model phải là JSON đúng schema; sai luật thì bị từ chối và hỏi lại, tối đa hai lần.

**Một driver cho cả chạy và kiểm chứng.** `protocol.py` chạy các giai đoạn trên một cổng. Cổng thật gọi provider và ghi file. Cổng chạy lại trả về câu trả lời đã lưu và so từng file với đĩa. Không có bản mô tả giao thức thứ hai để lệch.

**Hồ sơ bất biến.** Request chỉ được dựng từ hồ sơ, nên cùng các câu trả lời đã lưu luôn cho cùng request.

**Nhãn của model và mức nền của máy đứng cạnh nhau.** Model gán nhãn cho mỗi phát biểu: `documented`, `user_reported`, `inference`, `speculation`, `value_judgment`, `unresolved`. Chương trình tự lần ngược mọi thứ bên dưới và in "mức nền", tức thứ yếu nhất mà phát biểu dựa vào. Chương trình không tự hạ nhãn.

**Trích dẫn in theo lời nguồn.** Trích dẫn phải có trong input. Báo cáo in câu gốc, và đánh dấu khi model cắt bớt hoặc sửa chữ.

**Không biểu quyết.** Phản biện nghiêm trọng chỉ được coi là giải quyết khi mục tiêu bị rút hoặc bị hạ từ khẳng định xuống dè dặt. Phản biện còn đứng được liệt kê dưới câu trả lời, kể cả khi model tổng hợp không nhắc tới.

**Số không có trong input được liệt kê, không bị từ chối.** Luật từ chối trước đó vừa để lọt số bịa vừa chặn văn xuôi bình thường.

**Model CLI chạy cô lập.** Mỗi lượt gọi là một tiến trình con trong thư mục tạm rỗng, biến môi trường theo danh sách cho phép, không kèm lịch sử hội thoại, có biến chặn gọi đệ quy. Câu trả lời của các participant cùng giai đoạn không nằm trên đĩa cho tới khi giai đoạn xong.

**Không thay model âm thầm.** Model báo về khác model yêu cầu thì được ghi ở đầu báo cáo. Provider hỏng thì không có provider khác thế chỗ; lượt chạy bị đánh dấu `degraded` hoặc thất bại.

**Đồng ý gửi dữ liệu nằm ở rìa.** `--providers` của MCP server và `--allow-remote` của dòng lệnh quyết định văn bản được gửi đi đâu. Người gọi tool không nới được.

## MCP

| Tool | Việc |
|---|---|
| `tribunal_run` | Bắt đầu một lượt, trả `run_id` ngay |
| `tribunal_status` | Tiến độ, có thể chờ tới 50 giây |
| `tribunal_result` | Báo cáo và kết quả có cấu trúc |
| `tribunal_verify` | Chạy lại để kiểm chứng, không gọi model |
| `tribunal_cancel` | Huỷ một lượt đang chạy |

## Thư mục lượt chạy

Mỗi lượt là một thư mục `run-<id>` trong `~/.reasoning-tribunal/runs`: input nguyên văn, ledger, từng request và câu trả lời thô (kể cả bản bị từ chối), các bản niêm phong, từng vòng review, bản tổng hợp, trace, kết quả, báo cáo và `manifest.json` chứa SHA-256 của mọi file. File được ghi một lần rồi chuyển sang chỉ đọc. Lượt chạy không được tiếp tục dở dang.

## Kiến trúc này không làm được gì

- Không kiểm được một phát biểu có suy ra từ trích dẫn hay có đúng không. Người đọc phải tự so với câu nguồn được in kèm.
- Không nhận ra câu bị phản biện khi nó quay lại dưới dạng diễn đạt khác.
- Không chứng minh được model nào đã viết câu trả lời; `verify` luôn báo `authenticity_proven: false`.
- Không sandbox file: model CLI chạy với quyền của bạn.
- Provider phớt lờ deadline bị bỏ qua nhưng tiến trình của nó có thể vẫn chạy.
- Các model không độc lập về thống kê; cô lập chỉ ở mức request.

Danh sách đầy đủ ở [limitations.md](limitations.md) và [release-review.md](release-review.md).
