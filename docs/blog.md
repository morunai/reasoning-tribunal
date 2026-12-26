> **Lưu ý:** bài này viết về phiên bản 0.1. Từ đó đến nay công cụ đã thay đổi khá nhiều: bạn không còn phải tự viết evidence packet, chỉ cần đặt câu hỏi bằng ngôn ngữ tự nhiên qua MCP, và một số lệnh cùng tùy chọn trong bài không còn tồn tại. Muốn dùng bản hiện tại thì xem [README](../README.md) (tiếng Anh).

# Reasoning Tribunal: hỏi ba model, nhận ba đáp án, rồi tự hỏi mình đang tin vào cái gì

Giả sử bạn đang phân vân giữa vài phương án cho một vấn đề nào đó. Không nhất thiết là chuyện gì quá lớn lao, chỉ là đủ phức tạp để bạn không muốn đưa ra quyết định bằng cách tung đồng xu.

So naturally, you ask ChatGPT.

Nó phân tích khá kỹ, đưa ra ưu nhược điểm, đánh giá rủi ro, rồi kết luận rằng phương án A là hợp lý nhất. Sounds reasonable. Nhưng để chắc ăn, bạn đem cùng câu hỏi sang Claude.

Claude chọn B.

Interesting.

Bạn hỏi thêm Gemini, và somehow, C lại là lựa chọn tốt nhất.

Three frontier models. Three different answers. All equally convincing.

Không sao. Có thể mỗi model đang nhìn vấn đề từ một góc khác nhau. Bạn quyết định cross-review: mang câu trả lời của Claude sang ChatGPT, đem phản biện của Gemini sang Claude, rồi nhờ Gemini tổng hợp lại toàn bộ.

ChatGPT bắt đầu nghiêng về B. Claude cho rằng A thực ra cũng có những lợi thế đáng cân nhắc. Gemini đưa ra một kết luận có điều kiện, kèm theo một risk matrix và vài caveat mới.

Great. Absolutely fantastic.

Bạn bắt đầu với một câu hỏi chưa có lời giải. Bây giờ bạn có ba cuộc hội thoại dài, vài chục trang phân tích, một đống kết luận đã tự đảo ngược, và somehow còn confused hơn lúc bắt đầu.

At this point, a normal person would probably pick an option and move on.

Unfortunately, you're a software engineer.

Thay vì chọn, bạn bắt đầu thắc mắc tại sao cùng một vấn đề lại có thể tạo ra nhiều kết luận thuyết phục đến vậy. Có phải các model đang ưu tiên những tiêu chí khác nhau? Có model nào đang âm thầm thêm giả định không? Và nếu hai model đồng ý, liệu chúng có thực sự xác nhận lẫn nhau, hay chỉ đang cùng tin vào một tiền đề mà chưa ai kiểm tra?

Rồi bạn nhận ra một khả năng còn khó chịu hơn: **what if the problem isn't the models, but the input?**

Một câu trả lời có thể rất logic, rất coherent, rất convincing, nhưng toàn bộ lập luận lại dựa trên một con số ước lượng được đối xử như dữ kiện, hoặc một khẳng định chưa kiểm chứng mà chính người hỏi đã cung cấp.

Và model không nhất thiết phải hallucinate để điều đó xảy ra. Nó chỉ cần tin bạn.

**Garbage in, beautifully reasoned garbage out.**

Đến đây, câu hỏi không còn là *which model should I trust?* mà là *what exactly are these models trusting?* Con số này lấy từ đâu? Đây là fact hay assumption? Phép tính có đúng không? Nếu thay một giả định, kết luận có đảo ngược không? Và có cách nào kiểm tra lại toàn bộ quá trình mà không phải tiếp tục hỏi một model khác?

Thế là thay vì mở thêm một tab AI, bạn mở VS Code.

Because apparently, what a difficult decision really needs is another GitHub repository.

And that's how **Reasoning Tribunal** happened.

![Ba robot thẩm phán giơ ba lá bài A, B, C trước một kỹ sư đang gãi đầu](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HJNW09XD3R4F2MBZBWBRH0-content.png)

## Từ một câu hỏi đến một Python package

Reasoning Tribunal là một công cụ Python nhỏ chạy cục bộ, được xây dựng để làm cho quá trình đánh giá của nhiều LLM trở nên inspectable và có thể kiểm tra lại.

Toàn bộ mã nguồn, ví dụ hư cấu và bộ test nằm ở [github.com/tuantyler21/reasoning-tribunal](https://github.com/tuantyler21/reasoning-tribunal). Sau khi clone, chỉ cần `uv sync` là chạy được demo offline, không cần API key.

Nó không phải một AI council để bỏ phiếu chọn đáp án. Ba model đồng ý không tự động biến một nhận định thành sự thật, và một model phản biện rất hùng hồn cũng không có nghĩa là nó đúng. Thay vào đó, công cụ cố tách bạch những thứ thường bị trộn lẫn trong câu trả lời của LLM: phát biểu nào có nguồn, điều nào là giả định, con số nào được chương trình tính và phần nào vẫn chỉ là phán đoán của model.

Để minh họa mà không phải biến bài viết này thành một buổi kể chuyện đời tư, tôi dùng một tình huống hoàn toàn fictional: một nhóm SaaS cần quyết định nên giữ hệ thống background job cũ, chuyển sang managed queue hay tự xây lại.

Hệ thống cũ vẫn chạy nhưng tốn công vận hành. Managed queue hứa hẹn giảm công bảo trì, còn tự xây lại cho quyền kiểm soát lớn hơn với chi phí phát triển ban đầu đáng kể. Một model có thể nhanh chóng lập bảng so sánh và khuyến nghị managed queue vì tổng chi phí năm đầu thấp hơn.

Nhưng khoan. Con số 160 giờ migration đến từ đâu? Nếu thực tế cần 184 giờ thì sao? 185 giờ thì sao? Và nếu hai model cùng chọn managed queue vì tin vào 160 giờ ấy, sự đồng thuận đó thực sự bổ sung được bằng chứng gì?

Đó là những câu hỏi mà Reasoning Tribunal được thiết kế để làm rõ. Không phải bằng cách khiến model tự tin hơn, mà bằng cách khiến những gì nó đang dựa vào trở nên dễ kiểm tra hơn.

Toàn bộ công ty, tài liệu, khối lượng công việc và chi phí trong ví dụ đều là dữ liệu hư cấu. Bài viết không có benchmark, và chế độ demo mặc định sử dụng fixture, không gọi model thật.

## Trước khi tranh luận, phải biết mình đang cầm bằng chứng gì

Có một điều khá thú vị khi đọc câu trả lời của LLM: một con số được đo từ hệ thống production và một con số vừa được ai đó ước lượng có thể xuất hiện trong cùng một đoạn văn, với cùng một giọng điệu tự tin.

Chẳng hạn, trong ví dụ SaaS, hệ thống cũ tốn 900 USD hosting mỗi tháng, còn migration sang managed queue dự kiến mất 160 giờ. Hai con số trông chẳng khác nhau là mấy khi nằm trong bảng so sánh. Nhưng chúng không có cùng mức độ đáng tin. Con số đầu tiên được ghi trong một memo của ví dụ; con số thứ hai là một ước lượng, và chưa có ai thực sự đo nó.

Sau vài vòng hỏi đáp, ranh giới này rất dễ biến mất. Model thứ nhất dùng 160 giờ để tính chi phí. Model thứ hai đọc kết quả rồi tiếp tục dùng 160 giờ. Model thứ ba thấy cả hai đều dùng 160 giờ và xây dựng khuyến nghị dựa trên cùng một con số.

Congratulations. Your assumption has been promoted to a fact without ever passing an interview.

![Một tờ giấy nhớ ghi ước lượng được chuyền qua ba robot và cuối cùng được gắn huy chương như một sự thật](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HJHYY1TWRNSBJZVRRKWPPG-content.png)

Vậy nên Reasoning Tribunal không nhận đầu vào là một prompt dài rồi hy vọng model tự phân biệt mọi thứ. Nó yêu cầu một *packet* có cấu trúc, trong đó mỗi phát biểu phải được phân loại rõ ràng.

Một `source_fact` là phát biểu có thể truy ngược đến tài liệu nguồn. Một `supplied_claim` là điều người dùng khẳng định nhưng chưa được xác minh. `assumption` là giả định được đưa vào để phân tích, còn `unknown` là thứ chúng ta thừa nhận chưa biết. `preference` và `constraint` lần lượt thể hiện ưu tiên và ràng buộc của bài toán.

Đặc biệt, `unknown` không được phép mang giá trị số. Nếu chưa biết một thông tin, hệ thống không tự điền đại một con số để bảng tính trông đẹp hơn.

Ví dụ, chi phí hosting được biểu diễn như sau:

```json
{
  "id": "E_legacy_host",
  "kind": "source_fact",
  "statement": "Legacy hosting costs 900 USD per month.",
  "locators": [
    {
      "source_id": "S1",
      "start_line": 4,
      "end_line": 4,
      "excerpt": "Legacy hosting costs 900 USD per month."
    }
  ],
  "value": "900",
  "unit": "USD*month^-1"
}
```

Công cụ kiểm tra rằng file nguồn thực sự tồn tại và trích đoạn nằm đúng dòng được khai báo, rồi lưu snapshot nguyên byte của nguồn kèm SHA-256 để về sau phát hiện mọi thay đổi. Nó cũng chặn các trường hợp như ID trùng, symlink, đường dẫn thoát khỏi thư mục đầu vào hay khóa JSON/YAML bị lặp.

Nhưng có một distinction rất quan trọng: `source_fact` không có nghĩa là *verified truth*. Nó chỉ có nghĩa là tài liệu được dẫn có chứa phát biểu đó.

Nếu memo nói hệ thống tốn 900 USD/tháng, công cụ có thể xác nhận memo thực sự viết như vậy. Nó không thể xác nhận hóa đơn AWS ngoài đời có đúng 900 USD hay không.

Trong ví dụ này, bản thân memo cũng là fictional. So technically, we have successfully verified the provenance of a completely fictional fact.

Which is fine. That's literally the point.

### Khi một con số mượn uy tín của nguồn dẫn

Trong quá trình rà soát, tôi thử một thay đổi khá đơn giản: giữ nguyên câu trích dẫn 900 USD/tháng, nhưng sửa trường `value` thành `9000`.

Không sửa memo, không sửa locator, không thay đổi bất kỳ nguồn nào. Chỉ thêm một số 0.

```diff
- "value": "900"
+ "value": "9000"
```

Ở phiên bản trước khi sửa lỗi, packet vẫn vượt qua validation.

Vì sao? Bởi vì công cụ chỉ kiểm tra trích đoạn có thật sự tồn tại trong tài liệu hay không. Nó chưa kiểm tra giá trị số được đưa vào phép tính có nằm trong trích đoạn ấy hay không.

Kết quả là một con số 9000 USD có thể được đưa vào calculations, trong khi vẫn mang nhãn `source_fact` và trỏ đến một câu chỉ nói 900 USD.

Beautiful. We built an evidence validator that could validate evidence for the wrong number.

Bản sửa yêu cầu giá trị số của `source_fact` phải xuất hiện trong ít nhất một trích đoạn được dẫn. Sau khi sửa, cùng packet đó bị từ chối:

```console
$ tribunal validate mismatch
{"level": "error", "event": "command_failed", "message": "Source-fact value for E_legacy_host not found in its excerpts"}
```

![Terminal: diff 900 thành 9000 rồi tribunal validate mismatch trả lỗi Source-fact value for E_legacy_host not found in its excerpts, exit code 1](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HK3CNVARRAE67ZH8PM389C-content.png)

Kiểm tra này chấp nhận dấu phân cách hàng nghìn, nên `4,000,000` vẫn khớp với `4000000`. Nhưng `90`, `901` hay `9000` không thể mượn một trích đoạn chứa `900`.

Tất nhiên, đây vẫn chỉ là kiểm tra cơ học. Nó chưa hiểu ngữ nghĩa của câu văn, không xác minh đơn vị từ văn bản, và không chứng minh tài liệu gốc là đúng.

Với `assumption`, công cụ cố ý cho phép giá trị khác với con số được nhắc trong tài liệu tham khảo. Bởi vì giả định có thể được thay đổi để chạy sensitivity analysis. Điều quan trọng là nó phải tiếp tục được gọi là giả định.

Và điều này dẫn đến vấn đề tiếp theo: ngay cả khi các con số được phân loại đúng, ai sẽ chịu trách nhiệm tính toán?

## Phép tính thì để code làm

LLM có thể viết code, phân tích kiến trúc và giải thích những vấn đề phức tạp. Nhưng nếu nhiệm vụ là nhân 160 giờ với 75 USD/giờ, tôi không thấy lý do gì phải yêu cầu một mô hình ngôn ngữ tự thực hiện phép nhân rồi tin vào kết quả.

We have computers for that. Quite literally.

Trong Reasoning Tribunal, phép tính được khai báo bằng dữ liệu thay vì để model tự tạo biểu thức:

```json
{
  "id": "K_managed_transition",
  "operation": "multiply",
  "inputs": ["E_managed_migration", "E_rate"],
  "unit": "USD"
}
```

Engine dùng `Decimal` với 28 chữ số có nghĩa, hỗ trợ bốn phép toán cơ bản và theo dõi đơn vị theo lũy thừa. `160 hour` nhân `75 USD*hour^-1` ra `12000 USD`. Cộng `USD` với `hour` sẽ bị từ chối, và công cụ cũng không tự quy đổi tiền tệ.

Để xem kết quả, tôi chạy ví dụ queue migration ở chế độ offline.

| Phương án | Vận hành một năm | Chuyển đổi | Tổng năm đầu |
|---|---:|---:|---:|
| Giữ hệ thống cũ | 27.000 USD | Không tính | 27.000 USD |
| Managed queue | 13.200 USD | 12.000 USD | 25.200 USD |
| Tự xây | 15.000 USD | 45.000 USD | 60.000 USD |

Managed queue thắng về chi phí năm đầu, tiết kiệm được 1.800 USD so với hệ thống cũ.

Great. We have a winner.

Except... not quite.

1.800 USD chia cho 75 USD/giờ chỉ bằng 24 giờ kỹ sư. Nghĩa là nếu migration mất nhiều hơn ước lượng ban đầu đúng 24 giờ, toàn bộ lợi thế chi phí năm đầu sẽ biến mất.

Và nếu chỉ thêm một giờ nữa, managed queue trở thành phương án đắt hơn.

| Migration | Managed queue, năm đầu | Legacy, năm đầu |
|---:|---:|---:|
| 160 giờ | 25.200 USD | 27.000 USD |
| 184 giờ | 27.000 USD | 27.000 USD |
| 185 giờ | 27.075 USD | 27.000 USD |
| 320 giờ | 37.200 USD | 27.000 USD |

![Biểu đồ tổng chi phí năm đầu của managed queue theo số giờ migration so với 27.000 USD của hệ thống cũ, hai đường cắt nhau ở 184 giờ](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HK3GH6MCSCTB3K8S4AET3X-content.png)

Chương trình không biết migration sẽ thực sự mất bao nhiêu giờ. Nó cũng không tự gán xác suất cho từng kịch bản. Nhưng ít nhất nó cho thấy kết luận về chi phí đang phụ thuộc mạnh vào một giả định chưa được đo.

Đây là một khác biệt quan trọng giữa *calculation* và *evidence*. Phép nhân có thể chính xác đến từng chữ số, nhưng đầu vào vẫn có thể chỉ là một educated guess.

Báo cáo thậm chí có thể tính thời gian hòa vốn thành `10.43478260869565217391304348` tháng.

Twenty-eight significant digits. Very impressive.

Unfortunately, we still don't know whether migration actually takes 160 hours.

Vậy nên mỗi kết quả tính toán đều đi kèm phân loại của các đầu vào gốc, để người đọc biết mình đang nhìn một phép tính dựa trên dữ kiện, giả định hay khẳng định chưa được kiểm chứng.

Engine cũng phát hiện được một số lỗi cấu trúc, chẳng hạn cộng một subtotal với chính thành phần đã nằm trong nó, hoặc cộng hai đại lượng không tương thích về đơn vị. Nhưng nếu cùng một khoản chi phí được đổi tên thành ID khác rồi cộng lại, nó không tự nhận ra đó là cùng một khoản.

This is a calculation engine, not an accountant.

Và đến đây, chúng ta mới giải quyết được một nửa vấn đề.

Các con số đã có nguồn gốc. Các phép tính có thể chạy lại. Những giả định có thể được thay đổi để xem kết luận nhạy cảm đến mức nào.

Nhưng còn các model thì sao?

Nếu mục đích ban đầu là có nhiều đánh giá độc lập, làm sao bảo đảm model thứ hai không chỉ đang bị ảnh hưởng bởi câu trả lời của model thứ nhất?

## Ba model, ba góc nhìn, nhưng có thật sự độc lập?

Quay lại vấn đề ban đầu. Nếu hỏi ba model rồi để chúng đọc câu trả lời của nhau ngay từ đầu, chúng ta đang kiểm tra điều gì?

Giả sử ChatGPT chọn A. Claude đọc phân tích của ChatGPT, thấy lập luận khá hợp lý và cũng chọn A. Gemini tiếp tục đọc cả hai rồi kết luận rằng A rõ ràng là phương án được đồng thuận.

Congratulations. Three votes for A.

Chỉ có một vấn đề nhỏ: chúng ta không biết Claude và Gemini sẽ chọn gì nếu chưa từng nhìn thấy câu trả lời của ChatGPT.

Đó không hẳn là ba đánh giá độc lập. Nó có thể chỉ là một ý tưởng ban đầu được diễn giải lại qua ba mô hình khác nhau, với mức độ tự tin tăng dần sau mỗi vòng.

Reasoning Tribunal xử lý chuyện này bằng cách chia quá trình thành các pha một chiều. Mọi assessor nhận cùng một request, chứa cùng packet, cùng nguồn và cùng kết quả tính toán. Không assessor nào được đọc đánh giá của assessor khác trong pha ban đầu. Chỉ sau khi tất cả đánh giá đã được kiểm tra và đóng dấu, reviewer mới được phép đọc chúng để phản biện. Cuối cùng, synthesizer tổng hợp những điểm đồng ý, bất đồng và các điều kiện có thể đảo ngược kết luận.

![Dây chuyền một chiều: hai assessor viết riêng trong buồng kín, phong bì được niêm phong, reviewer soi bằng kính lúp, synthesizer cân với một tấm thẻ trống](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HJJ3ZP029AMRVSG3AQ93GX-content.png)

Điểm thú vị là *cùng một request* không chỉ là một lời hứa trong prompt. Nó có thể kiểm tra bằng byte.

Trong một lượt chạy offline, hai request đánh giá ban đầu có cùng SHA-256:

```console
$ shasum -a 256 assessment-*.request.json review.request.json
8b72920fc6434aa4bf5c4baf4cd129351ab8c87777aa693fb0db71d300e2a226  assessment-control.request.json
8b72920fc6434aa4bf5c4baf4cd129351ab8c87777aa693fb0db71d300e2a226  assessment-cost.request.json
293845a65e807888a562db0982dc0de453f814b743b14a437e206059f2e3a680  review.request.json
```

![Terminal: hai request assessment có cùng SHA-256, request review khác hash, và 11 sự kiện theo đúng thứ tự pha](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HK3KM0MVYB2FVK3RXE0636-content.png)

Hai assessor nhận cùng một nội dung. Request phản biện khác đi vì lúc đó nó mới được bổ sung những đánh giá đã đóng dấu.

Mã cũng ghi lại thứ tự các pha, từ đóng băng đầu vào, bắt đầu và đóng dấu từng assessment, hoàn thành `initial-barrier`, rồi mới chuyển sang `review` và `synthesis`. Adapter HTTP tạo request mới cho mỗi lần gọi, không gửi conversation ID và không cấp cho model công cụ đọc file hay chạy shell.

Sounds pretty independent, right?

Well, not exactly.

Hai model nhận cùng một request không có nghĩa chúng suy nghĩ độc lập. Chúng có thể được huấn luyện trên dữ liệu tương tự, chia sẻ những thiên kiến giống nhau hoặc cùng mắc một lỗi suy luận. Chưa kể ứng dụng không thể quan sát toàn bộ trạng thái phía provider.

Và trong chế độ offline, các assessor thực ra chỉ là fixture được viết sẵn. Một fixture chọn managed queue, fixture còn lại chọn tự xây. Chẳng có hội đồng AI thật nào đang tranh luận ở đây cả.

Công cụ bảo đảm sự cô lập ở cấp request, không chứng minh tính độc lập về nhận thức.

It's request isolation, not a magical independence generator.

## Khi assumption cố đi cửa sau

Bây giờ giả sử các model đã được đánh giá riêng. Vậy làm sao biết chúng đang thực sự sử dụng những bằng chứng mà chúng khai báo?

Mỗi assessor phải trả về một JSON theo schema, gồm phương án được chọn, những bằng chứng hỗ trợ, các giả định được sử dụng, phản biện mạnh nhất, điều kiện có thể đảo ngược kết luận và những con số mà nó dựa vào.

Các con số trong `numeric_claims` phải trỏ tới phép tính đã được xác minh, với giá trị và đơn vị khớp chính xác.

Nghe có vẻ khá chặt.

Cho tới khi tôi phát hiện validator đang kiểm tra sai chiều.

Ở phiên bản trước khi sửa, nếu assessor khai báo một ID trong `assumption_ids`, validator sẽ kiểm tra ID đó có thật sự là giả định hay không. Nhưng nó không kiểm tra rằng mọi giả định được sử dụng đều phải xuất hiện trong danh sách.

Nghĩa là assessor có thể viện dẫn `E_managed_migration`, một ước lượng migration chưa được đo, trong phần bằng chứng hỗ trợ, nhưng lại khai báo:

```json
{
  "assumption_ids": []
}
```

Và validator vẫn cho qua.

Beautiful.

We asked the model to disclose its assumptions, then forgot to check whether it actually disclosed them.

Tệ hơn, `verify` cũng có thể xác nhận hồ sơ ấy hợp lệ, vì nó đang dựng lại cùng một quá trình kiểm tra có lỗ hổng.

Bản sửa yêu cầu mọi giả định mà đánh giá thực sự dựa vào phải được khai báo. Không chỉ những giả định được dẫn trực tiếp, mà cả những giả định nằm sâu trong các phép tính mà model viện dẫn.

Ví dụ, nếu assessor sử dụng tổng chi phí năm đầu 25.200 USD, nó không thể chỉ khai báo một vài giả định thuận tiện rồi bỏ qua những đầu vào còn lại của phép tính.

Để thử điều này qua đường CLI thật, tôi dùng một endpoint giả lập tương thích OpenAI chạy trên localhost. Nó không phải model thật; chỉ là một script trả về những phản hồi được thiết kế để thử validator.

Lần đầu chạy với provider được cấu hình nhưng không có `--online`, công cụ từ chối ngay:

```console
$ tribunal run queue --config providers.json --runs runs-live
{"level": "error", "event": "command_failed", "message": "Live providers require --online; selected evidence will be sent to configured endpoints"}
```

Đây là một safeguard có chủ ý. Chạy với provider bên ngoài có thể gửi bằng chứng trong packet tới endpoint được cấu hình, nên người dùng phải bật chế độ online một cách tường minh.

Sau khi thêm `--online`, endpoint giả lập trả về một assessment sử dụng giả định migration nhưng không khai báo nó.

```console
$ tribunal run queue --config providers.json --runs runs-live --online
{"level": "error", "event": "command_failed", "message": "Assessment relies on undeclared assumptions; failed run: run-7ef07554d0d148cfb94730856a886984"}
```

![Terminal: chạy không có --online bị từ chối, chạy có --online bị chặn vì undeclared assumptions, verify trả failed-run-artifacts-intact, report từ chối hiển thị](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HK3PK5C0PTCP54AQMTW7X5-content.png)

Lần này validator chặn được.

Lượt chạy thất bại được giữ lại để kiểm tra, nhưng không được trình bày như một kết quả hoàn chỉnh. Assessor tiếp theo không được gọi, và không có báo cáo tổng hợp nào được viết ra để giả vờ rằng hội đồng đã hoàn thành công việc.

Có một chi tiết khác cũng khá buồn cười. Nếu model khai báo đầy đủ giả định nhưng làm tròn thời gian hòa vốn từ `10.43478260869565217391304348` xuống `10.43`, validator vẫn từ chối vì `numeric_claims` yêu cầu khớp chính xác.

Về mặt con người, 10.43 tháng là một cách trình bày hoàn toàn hợp lý. Nhưng với validator hiện tại, đó là một numeric claim không khớp.

Một lượt chạy có thể thất bại chỉ vì model làm tròn một con số.

Strict? Yes. Convenient? Absolutely not.

Đây là một đánh đổi chưa được giải quyết. Tôi chọn để sự không khớp lộ ra thay vì âm thầm chấp nhận sai số, nhưng điều đó không có nghĩa cách làm hiện tại là tốt nhất cho mọi trường hợp.

Và còn một giới hạn quan trọng: schema chỉ kiểm tra được những trường có cấu trúc. Nếu model viết một con số sai trong đoạn giải thích bằng văn xuôi, validator chưa chắc phát hiện được.

Structured output helps. It doesn't magically make the entire response trustworthy.

## Reviewer không phải thẩm phán tối cao

Sau khi mọi assessment ban đầu được đóng dấu, reviewer mới bắt đầu công việc.

Nhiệm vụ của nó không phải là tìm cách khiến các model đồng ý với nhau. Ngược lại, nó phải tìm những điểm yếu trong lập luận: tiền đề thiếu nguồn, phương án bị bỏ sót, ưu tiên chủ quan chưa được nói ra, hoặc sự đồng thuận dựa trên cùng một giả định.

Synthesizer sau đó đọc toàn bộ hồ sơ, phân biệt những điểm đồng ý với những điểm còn tranh cãi và đưa ra kết luận nếu có đủ cơ sở.

Và có một kết quả hoàn toàn hợp lệ mà tôi muốn giữ lại: `null`.

Không phải error. Không phải timeout. Không phải model thất bại trong việc chọn A, B hay C.

Chỉ đơn giản là chưa có đủ cơ sở để kết luận.

Trong demo offline, synthesizer fixture trả về `null`. Đây là kết quả được viết sẵn để kiểm tra đường ống xử lý, không phải phán quyết của một hội đồng AI thực sự.

Với bài toán SaaS, ngay cả khi managed queue rẻ hơn 1.800 USD trong năm đầu, bảng chi phí vẫn không trả lời được mọi câu hỏi. Nó không cho biết hệ thống mới có đáp ứng đúng semantics của background job hay không. Nó không chứng minh phương án tự xây có hiệu năng tốt hơn. Và khi chưa có load test, việc thích một kiến trúc nào đó không thể tự biến thành bằng chứng về performance.

Reviewer có thể chỉ ra những khoảng trống này. Nhưng nó vẫn là một language model, không phải nguồn sự thật.

Một reviewer phản biện rất tự tin vẫn có thể bỏ sót vấn đề. Một synthesizer viết ra JSON hoàn toàn hợp lệ vẫn có thể đánh giá quá cao sự đồng thuận hoặc lờ đi phản biện quan trọng nhất.

At some point, a human still has to read the damn thing.

## Thử làm giả hồ sơ

Đến đây, chúng ta đã có một hệ thống lưu nguồn, kiểm tra phép tính, cô lập assessments và phản biện kết luận.

Nhưng còn một câu hỏi nữa: nếu ai đó sửa hồ sơ sau khi chạy thì sao?

Mỗi lượt chạy của Reasoning Tribunal có một thư mục riêng, chứa input gốc, các request, phản hồi thô, assessment đã kiểm tra, chuỗi sự kiện, báo cáo cuối cùng và một manifest ghi hash của các artifact.

Lệnh `tribunal verify` không gọi model. Nó kiểm tra hash, nạp lại input, tính lại các phép tính, dựng lại request, phân tích lại phản hồi thô, kiểm tra thứ tự pha và render lại báo cáo.

Nghe giống một cơ chế chống sửa đổi khá tốt.

So naturally, I tried to break it.

### Attempt 1: sửa thẳng kết luận

Tôi lấy một bản sao của lượt chạy hoàn chỉnh, mở `report.md` rồi đổi kết luận cuối từ `Inconclusive` thành `B`.

```console
$ tribunal verify run-4206c99f928e4613a3716f55b5625315 --runs t1
{"level": "error", "event": "command_failed", "message": "Artifact hash inventory mismatch"}
```

Fair enough. File đã thay đổi, hash không còn khớp.

### Attempt 2: sửa kết quả rồi băm lại

Lần này tôi sửa lựa chọn trong assessment đã đóng dấu, từ `B` thành `A`, rồi tính lại toàn bộ hash và cập nhật manifest.

Nếu chỉ kiểm tra hash, thay đổi này có thể lọt qua.

Nhưng `verify` còn dựng lại assessment từ phản hồi thô ban đầu.

```console
$ tribunal verify run-4206c99f928e4613a3716f55b5625315 --runs t2
{"level": "error", "event": "command_failed", "message": "Sealed assessment does not match raw response"}
```

Still caught.

### Attempt 3: okay, what if I rewrite everything?

Lần thứ ba, tôi không chỉ sửa báo cáo hay assessment.

Tôi sửa phản hồi thô của synthesizer để nó chọn `B`, sửa bản phản hồi đã kiểm tra, sửa `report.json`, render lại `report.md` bằng chính hàm render của công cụ, rồi cập nhật toàn bộ manifest.

Nói cách khác, thay vì sửa một phần hồ sơ, tôi tạo ra một hồ sơ khác nhưng nhất quán từ đầu đến cuối.

Kết quả:

```console
$ tribunal verify run-4206c99f928e4613a3716f55b5625315 --runs t3
{"status": "verified", "logical_replay": true, "same_code": true, "authenticity_proven": false}
```

![Terminal: ba lần tribunal verify trên t1, t2, t3, lần cuối trả verified với authenticity_proven false](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HK3SJWE3R25FWNWXWE21DB-content.png)

**Verified.**

Wait, what?

Tool kiểm tra tính toàn vẹn vừa xác nhận một hồ sơ mà tôi cố tình làm giả.

Và điều thú vị là: đây không phải bug.

`verify` được thiết kế để kiểm tra tính nhất quán nội bộ. Nếu toàn bộ artifact đã được sửa thành một hồ sơ mới hoàn toàn nhất quán, và người sửa có quyền cập nhật cả manifest, công cụ không có một nguồn tin cậy bên ngoài để biết đâu là bản gốc.

Trường `authenticity_proven: false` nói rõ điều đó.

Muốn chứng minh nguồn gốc mạnh hơn, cần lưu hash ở một nơi độc lập hoặc sử dụng chữ ký số mà người sửa hồ sơ không thể tự tạo lại. Phiên bản hiện tại chưa triển khai những cơ chế ấy.

Đây là một distinction rất dễ bị bỏ qua: **integrity is not authenticity**.

![Một bộ hồ sơ có dấu duyệt hoàn hảo, robot giơ ngón cái trong khi kẻ đeo mặt nạ vừa viết lại toàn bộ](https://builder.classmethod.vn/media/author/google-oauth2-112435155340486959531/post/01M7HJW1YJ3ZHY9RPYMKEXS7TN/01M7HJT7VC374TYEKXGD6RHK8D-content.png)

Một bộ hồ sơ có thể nhất quán hoàn toàn mà vẫn không phải bộ hồ sơ ban đầu.

Và một hệ thống kiểm tra có thể hoạt động đúng như thiết kế mà vẫn không bảo đảm điều người dùng tưởng nó bảo đảm.

Which, now that I think about it, sounds suspiciously familiar.

## Khi chính code thay đổi

Có thêm một vấn đề tôi gặp trong quá trình rà soát: `verify` dựng lại request và báo cáo bằng phiên bản mã hiện đang được cài.

Khi prompt hoặc cách render thay đổi, những lượt chạy cũ có thể không còn dựng lại được kết quả giống hệt ban đầu. Chúng thất bại ở bước logical replay dù artifact lưu trữ chưa bị ai cố tình sửa.

Điều này tốt hơn việc âm thầm cho qua một kết quả không khớp. Nhưng nó cũng cho thấy phiên bản hiện tại chưa có cơ chế replay theo phiên bản mã hoặc prompt lịch sử.

Nói cách khác, tôi đã xây một công cụ để kiểm tra xem các kết quả cũ có thể được tái tạo hay không, rồi phát hiện việc cập nhật chính công cụ có thể khiến chúng không còn tái tạo được.

Software engineering. Never a dull moment.

## Máy kiểm tra được gì, người vẫn phải làm gì?

Sau tất cả những lần sửa input, giấu assumption, làm tròn số và thử giả mạo hồ sơ, Reasoning Tribunal cuối cùng kiểm tra được những gì?

Khá nhiều thứ, actually. Nhưng có lẽ ít hơn những gì cái tên *Tribunal* khiến người ta tưởng tượng.

Ở tầng dữ liệu, công cụ kiểm tra rằng tài liệu nguồn không thay đổi so với snapshot, trích đoạn thực sự nằm ở dòng được khai báo và giá trị số của một `source_fact` xuất hiện trong ít nhất một trích đoạn được dẫn. Nó buộc mỗi mục phải mang một nhãn rõ ràng, có nguồn, người dùng tự khẳng định, giả định hay chưa biết, và từ chối một `source_fact` không có locator. Còn việc gắn nhãn đúng hay sai thì vẫn do người viết packet chịu trách nhiệm.

Ở tầng tính toán, engine chạy lại các phép tính bằng `Decimal`, kiểm tra đơn vị, phát hiện một số trường hợp cộng trùng, và chỉ cần sửa một giả định trong packet rồi chạy lại là thấy kết luận nhạy cảm đến đâu. Một phép tính sai có thể bị chặn trước khi nó trở thành một con số rất tự tin trong báo cáo cuối cùng.

Ở tầng đánh giá, các assessor nhận cùng một request trước khi được phép nhìn thấy kết luận của nhau. Những giả định được sử dụng phải được khai báo, những numeric claims phải khớp với kết quả tính toán, và các pha phản biện, tổng hợp chỉ được thực hiện sau khi những đánh giá ban đầu đã được đóng dấu.

Cuối cùng, `verify` có thể dựng lại quá trình xử lý để kiểm tra một bộ artifact có nhất quán với chính nó hay không.

Toàn bộ những điều này có thể được kiểm thử mà không cần gọi model thật. Repository hiện có 84 test, đã chạy qua trên Python 3.12, 3.13 và 3.14. Script `check_demo.py` dựng lại ví dụ trong thư mục tạm và so sánh báo cáo được tạo ra với bản đã commit.

Sounds good.

Nhưng đây là lúc cần nhớ rằng **passing tests is not the same as being right**.

84 test chứng minh rằng những bất biến phần mềm được kiểm thử đang hoạt động trong các trường hợp đã viết test. Chúng không chứng minh các khuyến nghị của LLM có chất lượng tốt, không xác nhận dữ liệu ngoài đời là chính xác và cũng không bảo đảm mọi lỗi đều đã được phát hiện.

Một `source_fact` có thể trích dẫn đúng một tài liệu chứa thông tin sai. Một assumption có thể được khai báo đầy đủ nhưng hoàn toàn phi thực tế. Hai assessor có thể nhận request giống hệt nhau và vẫn mắc cùng một lỗi suy luận. Reviewer có thể bỏ sót phản biện quan trọng nhất, còn synthesizer có thể đưa ra một kết luận nghe rất hợp lý nhưng đánh giá sai những điều người dùng thực sự ưu tiên.

Công cụ cũng không kiểm tra được mọi phát biểu trong văn xuôi. Nó không biết một kết luận có thực sự suy ra từ trích đoạn được dẫn hay không, không thể xác minh tính độc lập trong suy nghĩ của các model và không thể tự đánh giá chất lượng của một phản biện.

Ngay cả phần tích hợp với API thật vẫn còn những giới hạn khá thực tế. Hai adapter HTTP mới được thử bằng transport giả lập và endpoint localhost, chưa có lần gọi API trả phí nào. Một số model tương thích OpenAI không chấp nhận tham số `max_tokens`. Adapter kiểu Anthropic dựa vào prompt để yêu cầu JSON, nên một phản hồi được bọc trong Markdown code fence vẫn có thể làm hỏng lượt chạy.

Kiểm tra ngân sách ngữ cảnh cũng chỉ dựa trên số byte UTF-8, không phải tokenizer thực sự. Và như đã thấy, yêu cầu numeric claims khớp tuyệt đối có thể khiến một lượt chạy thất bại chỉ vì model làm tròn một kết quả hoàn toàn hợp lý với con người.

These are real limitations, not features waiting for better marketing.

Reasoning Tribunal hiện tại là một công cụ nhỏ, đồng bộ, sử dụng Pydantic cho hợp đồng dữ liệu, Typer cho CLI và HTTPX cho provider. Không có agent framework, không có vector database và cũng không có một hệ thống orchestration phức tạp phía sau.

Một phần vì bài toán thử nghiệm chưa cần tới chúng. Một phần vì tôi muốn những ranh giới giữa dữ liệu, tính toán và phán đoán hiện rõ trong code, thay vì bị che sau nhiều lớp abstraction.

Và quan trọng nhất, **nó không phải một hệ thống để outsource trách nhiệm ra quyết định cho AI**.

## So, did we actually solve anything?

Quay lại câu chuyện ban đầu.

Bạn có một vấn đề, hỏi ChatGPT, Claude và Gemini, rồi nhận được những khuyến nghị khác nhau. Mỗi model đều có lập luận riêng, mỗi câu trả lời đều nghe khá thuyết phục, và sau vài vòng cross-review, bạn có thêm nhiều phân tích hơn nhưng chưa chắc đã tiến gần hơn tới một quyết định.

Reasoning Tribunal có thể cho biết model nào đúng không?

**Nope.**

Nó không biết phương án nào sẽ thành công ngoài đời. Nó không thể biến một dự đoán thành dữ kiện, không thể xác minh mọi điều người dùng cung cấp, và càng không thể chứng minh một quyết định là đúng chỉ vì ba model đồng ý.

Nhưng có một thứ nó giúp làm rõ: **chính xác thì chúng ta đang bất đồng về điều gì?**

Trong ví dụ SaaS, managed queue có tổng chi phí năm đầu thấp hơn hệ thống cũ 1.800 USD, với giả định migration mất 160 giờ. Nhưng chỉ cần tăng ước lượng lên 184 giờ, hai phương án đã hòa nhau. Thêm một giờ nữa, thứ tự chi phí đảo ngược.

Đột nhiên, vấn đề không còn đơn giản là model A thích managed queue còn model B thích legacy.

Vấn đề là có một ước lượng migration chưa được đo, và kết luận về chi phí năm đầu đang phụ thuộc đáng kể vào nó.

That's actionable.

Thay vì hỏi model thứ tư để xem nó vote cho ai, có lẽ bước tiếp theo nên là kiểm tra lại ước lượng migration. Làm một proof of concept, xem lại phạm vi công việc, hoặc tìm thêm dữ liệu thực tế trước khi quyết định.

Tất nhiên, ngay cả khi biết chính xác migration mất bao nhiêu giờ, bài toán vẫn chưa chắc có một đáp án duy nhất. Quyền kiểm soát, độ phức tạp vận hành, rủi ro chuyển đổi và những ưu tiên khác vẫn cần được cân nhắc.

Một số bất đồng không xuất phát từ thiếu dữ liệu. Chúng xuất phát từ việc những người đánh giá coi trọng những thứ khác nhau.

Và không có phép tính nào có thể tự quyết định một ưu tiên chủ quan nên quan trọng đến mức nào.

Đó cũng là điều tôi thấy thú vị nhất khi xây công cụ này.

Ban đầu, tôi nghĩ vấn đề là các model đưa ra những câu trả lời khác nhau. Nhưng càng thử nghiệm, tôi càng nhận ra sự bất đồng không nhất thiết là thứ cần loại bỏ. Đôi khi nó là tín hiệu cho thấy một giả định quan trọng chưa được kiểm chứng, một tiêu chí chưa được xác định rõ, hoặc một đánh đổi mà không có đáp án khách quan.

Một báo cáo trả về `null` không nhất thiết là thất bại. Nếu nó chỉ ra được chính xác những điều còn thiếu, nó có thể hữu ích hơn một kết luận A/B/C được trình bày rất tự tin.

Và có lẽ đó là kết quả thực tế nhất mà Reasoning Tribunal có thể mang lại.

Không phải khiến AI luôn đưa ra câu trả lời đúng, mà là khiến những câu trả lời sai, những giả định yếu và những khoảng trống bằng chứng khó bị bỏ qua hơn.

Tôi bắt đầu bằng việc hỏi AI nên chọn phương án nào. Cuối cùng, tôi viết một chương trình để kiểm tra xem AI đang tin vào những gì tôi nói.

**Did it make the decision for me? Nope.**

**Did it help me understand what I was actually deciding on? A little better, hopefully.**

**Did I end up with another Python repository? Unfortunately, yes.** Nó ở đây: [tuantyler21/reasoning-tribunal](https://github.com/tuantyler21/reasoning-tribunal).
