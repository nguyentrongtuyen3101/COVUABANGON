import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRooms } from './rooms.js';

const PORT = Number(process.env.PORT ?? 25301);
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.json': 'application/json',
};

// Địa chỉ trong mạng nội bộ để gửi cho bạn chơi, bỏ qua các card mạng ảo của Docker. Trên Render thì không cần.
const lan = process.env.RENDER ? [] : Object.entries(networkInterfaces())
  .filter(([name]) => !/^(docker|br-|veth|virbr|lo)/.test(name))
  .flatMap(([, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal))
  .map((a) => `http://${a.address}:${PORT}`);

// Nạp sẵn cả trang vào bộ nhớ, kèm bản nén nếu có (npm run build tạo ra).
const files = new Map();
for (const f of await readdir(DIST, { recursive: true, withFileTypes: true })) {
  const full = join(f.parentPath, f.name);
  if (!f.isFile() || full.endsWith('.br')) continue;
  const raw = await readFile(full);
  files.set(`/${relative(DIST, full).split(sep).join('/')}`, {
    raw,
    br: await readFile(`${full}.br`).catch(() => null),
    etag: `"${createHash('sha1').update(raw).digest('base64url')}"`,
    type: TYPES[extname(full)] ?? 'application/octet-stream',
  });
}

const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/healthz') return res.end('ok');
  const f = files.get(path === '/' ? '/index.html' : path);
  if (!f) return res.writeHead(404).end('Không tìm thấy');
  const head = {
    'content-type': f.type, etag: f.etag, vary: 'accept-encoding',
    // File trong assets có mã băm trong tên nên nhớ mãi được; file khác thì hỏi lại xem có đổi không.
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (req.headers['if-none-match']?.includes(f.etag.slice(1, -1))) return res.writeHead(304, head).end();
  const small = f.br && /\bbr\b/.test(req.headers['accept-encoding'] ?? '');
  if (small) head['content-encoding'] = 'br';
  const body = small ? f.br : f.raw;
  head['content-length'] = body.length;
  res.writeHead(200, head).end(req.method === 'HEAD' ? undefined : body);
});
attachRooms(server, lan);
server.listen(PORT, () => {
  console.log(`\n  Cờ vua ba ngón\n  Máy này:   http://localhost:${PORT}`);
  lan.forEach((u) => console.log(`  Cùng mạng: ${u}`));
});
