# Phụ kiện ôm nhân vật — Hành trình xuyên Việt

Bộ ghép đã được sửa cho cả sáu dáng, giữ sáu màu thân và đủ tám phụ kiện Việt Nam.
Mỗi nhóm đầu, khăn, đồ cầm/ngực vẫn có **Không**. Các mẫu hoàn chỉnh cũ vẫn nằm
ở danh mục riêng; không ghép phụ kiện mới lên các mẫu này.

## Asset và cách ghép đã thay

| Món | Thay đổi thực tế |
| --- | --- |
| Nón lá | Bỏ sticker cũ. Vẽ nón có mặt trong phía sau, dây sau thân, mặt nón đan tre, vành trước và bóng tiếp xúc nhẹ trên bông. |
| Khăn đóng | Bỏ sticker cũ. Vẽ vòng sau bị đầu che và dải vải trước có các lớp cuốn, nếp gấp, sáng tối. Phần bông giữa vòng vẫn nhìn thấy. |
| Khăn rằn | Bỏ sticker cũ. Vẽ vòng sau, dải trước ôm theo thân, họa tiết dệt, nút và hai đuôi; đầu khăn được bông che, tay nằm trước vải. |
| Khăn đỏ | Bỏ sticker cũ. Dùng cấu trúc vải trước/sau tương tự, với nếp buộc và màu đỏ riêng. |
| Quạt sen | Giữ chi tiết raster gốc, đổi điểm xoay sang chỗ cầm, thêm cán tre và phủ bàn tay bông lên trước cán. |
| Bó lúa | Giữ raster gốc; dựng từ cùng điểm cầm, có góc riêng cho từng dáng để bó lúa hướng lên, bàn tay che gốc bó. |
| Hoa sen cài | Giữ raster gốc, thu nhỏ và nghiêng theo thái dương; phần chân được bông che nhẹ. |
| Trống đồng/huy hiệu | Giữ raster gốc, gắn theo mặt ngực có bóng tiếp xúc cục bộ và mép dưới chìm nhẹ trong bông. |
| Màu thân | Chỉnh lại mask quanh mắt/miệng để giảm vùng bông kem không được đổi màu; vẫn bảo vệ chi tiết mặt, đốm sáng trong mắt và que kẹo. |

Bốn ảnh sticker nón/khăn cũ đã bỏ khỏi thư mục asset và công cụ extraction không
sinh lại chúng. Vật liệu mới được vẽ cục bộ bằng Canvas khi ghép, không gọi AI,
API hay dịch vụ ngoài trong quá trình người chơi chọn đồ.

## Cấu trúc

- [appearanceRig.ts](../src/game/appearanceRig.ts): cấu hình riêng đầu, cổ, ngực,
  gốc tay, điểm cầm, góc quạt/lúa, kích thước và vùng che bông cho cả sáu dáng.
- [fittedAccessories.ts](../src/game/fittedAccessories.ts): vật liệu nón/vải,
  lớp sau/trước, bóng tiếp xúc được mask theo alpha thân, tay từ texture thân.
- [appearanceSprites.ts](../src/game/appearanceSprites.ts): ghép theo thứ tự
  **phụ kiện sau → thân → bóng tiếp xúc → phụ kiện trước → đồ cầm → bàn tay/bông che**.
  Sprite cuối có cùng điểm chân, được thu đồng đều để chừa chỗ cho đồ cầm.
  Không bóp méo raster. Cache LRU tối đa 192 cấu hình; cấu hình đang được vẽ
  được đánh dấu dùng gần đây. Lỗi tải asset có khoảng chờ thử lại 5 giây.

Điện thoại, sảnh, đường đua, Top 10 và bục vinh danh vẫn dùng cùng một kết quả ghép.
Ghép không chạy trong vòng lặp từng frame. Toàn bộ hình đã ghép cùng nhảy/nghiêng;
phụ kiện không có transform độc lập gây trượt.

Không thay đổi cơ chế tap, tốc độ, xếp hạng, xác thực MC hay kết quả từ server.
Allowlist ID, token người chơi, khóa countdown, chống gói cũ và lưu khi reconnect
được giữ nguyên. Nhiều người có thể dùng cùng một bộ đồ.

## Ảnh kiểm tra

### Sáu dáng với tổ hợp nhiều món

![Sáu dáng và phụ kiện đã ghép](./previews/six-bodies-fitted.png)

### Dáng Mây: đứng, nhảy, chạy

![Nón lá, khăn rằn và quạt ở ba tư thế](./previews/cloud-standing-jumping-running.png)

- [Toàn bộ 72 trường hợp](./previews/all-accessories-72-combinations.png)
- [Giao diện điện thoại 390×844](./previews/phone-customizer.png)
- [Sảnh 100 nhân vật](./previews/lobby-100-fitted.png)

## Xác minh và giới hạn

- TypeScript, 18 unit test và production build: đạt.
- Kiểm tra browser 72 trường hợp: cả 66 trường hợp có phụ kiện đều thay đổi hình,
  không chạm biên sprite và không che vùng mắt/miệng đã chọn. So sánh pixel có
  dung sai 4/255 để bỏ qua sai số alpha của asset nguồn.
- Kiểm tra thật trên điện thoại giả lập 390×844: chọn, lưu bằng pointer, tải lại,
  mở lại đúng lựa chọn và đóng/khóa khi countdown: đạt.
- Load test 100 client: join, cập nhật đồ, projector snapshot, reconnect,
  khóa countdown, chạm và podium: đạt.
- Render 100 nhân vật: một Canvas hiển thị chung, tất cả tiếp tục chuyển động;
  số thao tác ghép không tăng trong khoảng theo dõi sau khi cache sẵn sàng.
- Reduced motion giữ nhân vật đứng yên; lựa chọn ngoại hình vẫn hiển thị.

Đây vẫn là bộ minh họa sprite 2D ở góc ba phần tư cố định. Không có xoay đầu tự do,
đổi biểu cảm hoặc mô phỏng vải/tay độc lập. Các nếp vải và vật liệu nón là minh họa
Canvas, còn sợi bông và bốn món chi tiết dùng raster; độ chi tiết nhỏ sẽ giảm khi
thu xuống kích thước sảnh 100 người.
