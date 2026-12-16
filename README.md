# Kingfall

*Ngai vàng không chứa kẻ run tay.*

Cờ vua 2 người online, tự cầm quân bằng ba ngón tay. Quân được giữ bằng ma sát, đổ là phải đặt lại.
Đi xong phải bấm đồng hồ thì mới hết lượt; chưa bấm thì giờ của mình vẫn chạy, hết giờ là thua.

```bash
npm install
npm start    # http://localhost:25301, đổi cổng bằng biến PORT
npm test     # kiểm tra máy chủ, rồi bot tự gắp quân đi một đoạn ván
```

Chơi qua Internet: mở đường hầm tới cổng trên, ví dụ `cloudflared tunnel --config /dev/null --url http://localhost:25301`,
vào link nó đưa rồi mới tạo phòng. Cần `--config /dev/null` nếu máy đã có sẵn cấu hình cloudflared khác,
không thì lệnh dùng nhầm cấu hình đó và trả về 404.

Đưa lên mạng: `render.yaml` là cấu hình sẵn cho [Render](https://render.com) (New > Blueprint). Các ván nằm trong RAM của một tiến trình
duy nhất, nên máy chủ khởi động lại là mất ván đang chơi, và không chia ra nhiều máy được.

Nhắn tin bằng phím T, bật mic bằng phím V hoặc nút trên màn hình. Trình duyệt chỉ cho dùng mic trên `https` hoặc `localhost`,
nên máy vào bằng địa chỉ `http://192.168…` thì nghe và nhắn được nhưng không nói được; mở qua link cloudflared là nói được.

Điện thoại dùng nút cảm ứng riêng (`src/touch.js`), đấu được với người chơi trên máy tính.

| File | Việc |
|---|---|
| `server/rooms.js` | Phòng, lượt đi, luật, giữ đồng hồ, nối lại khi rớt mạng. Ván cờ chỉ nằm trong RAM |
| `server/index.js`, `server/pack.js` | Phục vụ trang web và WebSocket `/ws`; nén sẵn file lúc build |
| `src/clock.js` | Đồng hồ cờ và các mức thời gian, dùng chung cho máy chủ và chế độ tập |
| `src/game.js` | Thế cờ (chess.js) và quân gỗ nào đang ở ô nào |
| `src/sim.js`, `src/hand.js` | Vật lý quân cờ, bàn tay và nút đồng hồ, chạy được trong Node |
| `src/people.js` | Hai nhân vật: thân, tay, ngón, mắt, nét mặt cử động theo bàn tay vật lý |
| `src/paint.js`, `src/post.js` | Chất tranh: tô mảng kiểu cọ, rồi lọc cả khung hình thành sơn dầu có viền mực |
| `src/room.js`, `src/fx.js` | Căn phòng và đồng hồ; hiệu ứng vẽ tay 12 hình mỗi giây |
| `src/view.js` | Máy quay, quân cờ, ánh sáng, tự giảm độ nét khi máy yếu |
| `src/main.js`, `src/net.js`, `src/sound.js` | Điều khiển, kết nối, âm thanh tổng hợp bằng WebAudio |
| `src/voice.js`, `public/mic.js` | Nói chuyện: gói tiếng 40 ms đi qua WebSocket của ván, máy chủ chỉ chuyển tiếp chứ không lưu |
| `src/config.js` | Độ khó: `tremor` (tay run), `squeeze` (lực kẹp), `open` (độ mở ngón) |

Máy của người tới lượt chạy vật lý rồi gửi vị trí sang máy kia. Máy chủ chỉ nhận nước đi đúng luật và tự tính giờ.

Nhân vật trong `public/people` ghép từ tài nguyên CC0 của [MakeHuman](http://www.makehumancommunity.org) bằng `tools/people.mjs`;
muốn đổi mặt, tóc, quần áo thì sửa file đó rồi chạy lại.
