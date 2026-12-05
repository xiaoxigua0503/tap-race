# Hành trình xuyên Việt — Trò Chơi Đua Kẹo Bông Gòn Lễ Hội

Trò chơi đua tốc độ nhiều người chơi theo thời gian thực dành cho sự kiện / lễ hội văn hóa Việt Nam:
- **Màn hình chính (Host / Máy chiếu)**: Tạo phòng, hiển thị mã QR + mã phòng 4 ký tự, điều phối đếm ngược `3–2–1–XUẤT PHÁT`, trình chiếu tối đa 100 kẹo bông gòn chạy đua qua 5 danh thắng Việt Nam (**Hạ Long → Tràng An → Huế → Hội An → Miền Tây**), bảng xếp hạng Top 10 trực tiếp và bục vinh danh Top 3 kèm âm thanh + pháo giấy.
- **Điện thoại người chơi**: Quét mã QR hoặc nhập mã phòng, nhập tên hiển thị, nhận nhân vật kẹo bông gòn ngẫu nhiên không trùng lặp, và chạm nút lớn để tăng tốc theo thời gian thực.

---

## 1. Cài đặt & Chạy trên máy cá nhân (Local)

```bash
# Cài đặt thư viện
npm install

# Tạo file cấu hình môi trường (tùy chọn)
cp .env.example .env

# Chạy chế độ phát triển (Express + Socket.IO + Vite cùng cổng 3000)
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`:
- Chọn **Mở màn hình chính (Chủ phòng)** trên máy tính/máy chiếu.
- Mở tab khác (hoặc điện thoại cùng mạng LAN khi đặt `PUBLIC_URL=http://<IP-LAN>:3000`) và chọn **Tham gia bằng điện thoại**.

### Build & Chạy Production

```bash
npm run build
npm start
```

---

## 2. Biến môi trường (`.env.example`) & Truy cập khách không cần đăng nhập

| Biến | Mặc định | Mô tả |
| :--- | :--- | :--- |
| `PORT` | `3000` | Cổng HTTP & WebSocket của server |
| `PUBLIC_URL` | *(bắt buộc cho mã QR)* | URL công khai dùng để sinh mã QR cho điện thoại theo định dạng `<PUBLIC_URL>/join?room=<MÃ_PHÒNG>` (ví dụ `https://race.lehoi.vn`). Hệ thống tự động chặn không tạo mã QR chứa `localhost`, tên miền nội bộ hay URL xem trước. |

- **Khách tham gia không cần tài khoản Google**: Khi tự triển khai trên máy chủ/VM của bạn, người chơi chỉ cần mở `/join?room=<MÃ_PHÒNG>` (hoặc quét mã QR), nhập tên hiển thị và nhận token khách ngẫu nhiên từ máy chủ để giữ danh tính khi tải lại trang. Không sử dụng Google OAuth, Firebase Auth, Gemini API hay tài nguyên CDN của Google.
- **Lưu ý khi chạy thử trong AI Studio Preview**: Môi trường xem trước `ais-dev-*.run.app` / `ais-pre-*.run.app` có lớp xác thực Google ở cấp hạ tầng của AI Studio trước khi chuyển tiếp vào ứng dụng. Hãy xuất mã nguồn và chạy trên máy/VM riêng (có cấu hình `PUBLIC_URL`) để khách lễ hội quét QR vào thẳng không cần đăng nhập.

---

## 3. Triển khai Linux VM với Caddy & systemd

- **Caddy reverse proxy** (same-origin HTTP + WebSocket `/socket.io/`): xem `deploy/Caddyfile.example`.
- **systemd service**: xem `deploy/hanhtrinhxuyenviet.service` (đã tăng `LimitNOFILE=65535` cho nhiều kết nối đồng thời).

---

## 4. Thay thế tài nguyên hình ảnh & âm thanh (Tùy biến lễ hội)

Ứng dụng đi kèm đồ họa vector Canvas 2D sắc nét và bộ tổng hợp âm thanh Web Audio API hoạt động sẵn không cần tệp ngoài. Nếu ban tổ chức muốn thay bằng họa tiết hoặc nhạc riêng, đặt tệp vào thư mục `public/assets/...` (không cần sửa code):

- **Cảnh nền Việt Nam (`public/assets/backgrounds/`)**:
  - `halong.jpg`, `trangan.jpg`, `hue.jpg`, `hoian.jpg`, `mientay.jpg`
- **Âm thanh (`public/assets/audio/`)**:
  - `lobby.mp3` (nhạc chờ sảnh)
  - `race.mp3` (nhạc nền lúc đua)
  - `countdown.mp3` (tiếng đếm ngược 3-2-1)
  - `go.mp3` (hiệu lệnh xuất phát)
  - `finish.mp3` (hiệu ứng khi có người về đích)
  - `podium.mp3` (nhạc chúc mừng Top 3)

*(Lưu ý: Trên điện thoại người chơi luôn tắt âm mặc định để tránh chồng âm trong hội trường.)*

---

## 5. Luật đua, chống gian lận & Lưu trữ

- **Quy tắc về đích đồng thời trong cùng gói chạm (`batch`)**: Khi nhiều người chơi cùng vượt mốc `targetTaps` trong một gói hoặc một nhịp xử lý trên máy chủ, thứ tự về đích được phân định tất định theo:
  1. Tỷ lệ bước còn thiếu `neededFraction = (targetTaps - prevTaps) / acceptedDelta` nhỏ hơn (tức đã chạm vạch sớm hơn trong cửa sổ batch 40ms).
  2. Thời điểm máy chủ nhận gói tin (`receivedAtMs`) sớm hơn.
  3. Thứ tự vào phòng (`joinOrder`) nhỏ hơn.
- **Giới hạn tốc độ chạm & chống lặp**: Mỗi gói `player:tapBatch` mang `roundId` và `seq` tăng dần. Máy chủ loại bỏ gói trùng lặp, loại bỏ gói từ lượt đua cũ, bỏ qua chạm trước khi `XUẤT PHÁT` hoặc sau khi đã về đích, và giới hạn nhịp tối đa (`maxTapsPerSecond = 16`, `maxBurstTaps = 6`).
- **Lưu trữ bộ nhớ (In-Memory)**: Các phòng đua và danh sách người chơi hiện lưu trong RAM của tiến trình Node.js để đạt độ trễ tối thiểu. Nếu khởi động lại tiến trình server (`systemd restart`), các phòng đang mở trong bộ nhớ sẽ mất và người chơi cần vào phòng mới (không lưu lịch sử sang cơ sở dữ liệu).

---

## 6. Kiểm thử (Unit Test & Load Test 100 Client)

```bash
# Chạy unit test cho logic luật đua, chống lặp seq, rate limit, reconnect, phân quyền host, về đích
npm test

# Chạy kiểm thử tải giả lập 100 client Socket.IO đồng thời
npm run loadtest
```

**Lưu ý quan trọng về kiểm thử tải**: Lệnh `npm run loadtest` thực hiện kiểm thử giả lập (synthetic load test) bằng 100 kết nối Socket.IO đồng thời trên máy chủ để xác minh giới hạn 100 người chơi, từ chối người thứ 101, tốc độ xử lý gói chạm và cập nhật trạng thái. Kiểm thử giả lập trên localhost **không thay thế** việc kiểm thử thực tế với 100 điện thoại vật lý qua Wi-Fi/4G tại hội trường (nơi cần kiểm tra băng thông bộ phát Wi-Fi và độ ổn định sóng).

## Player candy styling

After joining with a nickname, phones open **Tạo kẹo của bạn / Style your candy**.
A bare cream cloud is a valid default: press **Sẵn sàng / Ready** immediately, or
choose a body, color, and accessories first. Reopen the editor from the lobby.
Countdown closes the editor and the server rejects further styling changes.
Unsaved preview choices are discarded when countdown starts. Styling does not
control host start, taps, scoring, rank, or race speed.

- **Modular inventory:** 6 bare bodies, 6 body colors, and 8 fitted accessories.
  Hats and scarves use illustrated Canvas back/front layers; lotus, fan, rice,
  and bronze badge retain their raster detail assets. Select one head item,
  one neck item, and one hand **or** chest item; every slot supports None.
- **Complete skins:** the original 12 baked sprites remain a separate category.
  Their legacy 108 combo keys do not represent 108 different visuals. Palette,
  expression, and accessory metadata never recolors or modifies these presets.
  Expressions remain baked into artwork; there is no expression selector.
- Bodies, tint masks, and accessories live in
  [public/assets/customization](./public/assets/customization). The extraction tool
  [scripts/extractCandyAssets.py](./scripts/extractCandyAssets.py) accepts the bare
  body sheet and accessory sheet as arguments and requires Pillow. The third
  attached sheet was used for bodies; the first was used for accessories.
  It removes disconnected sheet noise, normalizes feet to `(128, 240)`, and
  protects eye highlights, mouth, eyebrows and the gold stick when tinting.
  Tinted bodies are generated once as static assets; accessories keep source colors.
- [src/shared/appearance.ts](./src/shared/appearance.ts) defines the allowlist,
  canonical appearance keys. [src/game/appearanceRig.ts](./src/game/appearanceRig.ts)
  defines per-body fits, angles, grip poses, and cotton occlusion regions.
  The server stores only validated IDs. Reconnects and new rounds retain the
  saved appearance; multiple players can share a style.
- [src/game/appearanceSprites.ts](./src/game/appearanceSprites.ts) caches up to
  192 composed configurations. Phone previews, host portraits, leaderboard,
  podium, and the shared race Canvas use the same composition. Accessories are
  baked into a cached sprite before animation, so they share its foot pivot and
  never require accessory compositing in the race frame loop.

`npm test` covers allowlists, assets, slot conflicts, credentials, countdown locks,
stale rounds, duplicate styles, reconnect, and podium preservation.
`npm run loadtest` additionally saves 100 styles over Socket.IO, checks their
projector snapshots and reconnects, verifies countdown locking, and runs the race
through podium. Neither test requires Python; extraction is only needed when
regenerating artwork.


### Fitted accessories and visual review

The renderer now assembles rear headwear/cloth, body, local contact shading,
front headwear/cloth, held pieces, and sampled cotton hands/occlusion details.
All layers are flattened into one cached sprite before idle or race animation.
Fitting is authored for every body; raster details keep their aspect ratios.
Old standalone hat/scarf stickers are removed from the modular asset inventory.

See [the illustrated fitting report](./docs/CANDY_FITTING.md) for replacements,
limitations, screenshots, and verification. In development, open
`/scripts/visual-review.html` to inspect all 72 cases, or append `?single=1`
to compare the initial cloud outfit standing, jumping, and running.

With `npm run dev` running, use `npm run test:visual` to launch an isolated
headless Chrome, capture the review sheets, and check visible options, face
occlusion, sprite bounds, and cache reuse. Chrome must be installed; set
`CHROME_BIN` if its executable is not `google-chrome`. `VISUAL_TEST_URL` can
point to another development server. Chrome and its temporary profile are
cleaned up even when an assertion fails. This review harness is not a player
screen and is not included in the production build.

## 7. Chẩn đoán độ trễ multiplayer

Bàn MC có mục **Chẩn đoán kết nối**, không xuất hiện trên projector hoặc điện thoại production. Dev phone bật bằng `?netDebug=1`. RTT dùng application ping/ack trên cùng đồng hồ client; timestamp server và sequence dùng nhận diện trạng thái, không đo one-way bằng hai đồng hồ.

Đọc [báo cáo đo và giới hạn](docs/MULTIPLAYER_LATENCY.md). Lệnh tái lập:

```bash
npm run latency:lab
npm run build
npm run latency:browser
npm run net:probe -- https://taprace.34.143.202.145.sslip.io
```

Browser test cần Google Chrome (`google-chrome`) và chạy hai trang Chrome qua proxy WebSocket cục bộ có RTT/jitter; không giả định CDP HTTP throttling có tác dụng với WebSocket. Lab JSON đo cùng một đồng hồ tiến trình, tính tổng payload JSON được các client nhận, chưa tính TLS/framing/compression.

Khi cập nhật VM, phát hành đồng thời client và server protocol v2 rồi tải lại các trang. Client cũ thiếu connection epoch sẽ không gửi tap hợp lệ tới server mới. Server dùng RAM nên restart sẽ xóa phòng đang mở; cập nhật giữa các lượt chơi. Ví dụ Caddy hiện có hỗ trợ WebSocket upgrade; không cần ép websocket-only. Kiểm tra cấu hình thực tế bằng `caddy validate --config /etc/caddy/Caddyfile` trước khi reload nếu chỉnh proxy.
