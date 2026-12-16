import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRooms } from './rooms.js';

const PORT = Number(process.env.PORT ?? 25301);
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.json': 'application/json',
};

// Địa chỉ trong mạng nội bộ để gửi cho bạn chơi, bỏ qua các card mạng ảo của Docker.
const lan = Object.entries(networkInterfaces())
  .filter(([name]) => !/^(docker|br-|veth|virbr|lo)/.test(name))
  .flatMap(([, list]) => list.filter((a) => a.family === 'IPv4' && !a.internal))
  .map((a) => `http://${a.address}:${PORT}`);

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
    if (!file.startsWith(DIST + sep)) throw new Error('ngoài thư mục');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Không tìm thấy');
  }
});
attachRooms(server, lan);
server.listen(PORT, () => {
  console.log(`\n  Cờ vua ba ngón\n  Máy này:   http://localhost:${PORT}`);
  lan.forEach((u) => console.log(`  Cùng mạng: ${u}`));
});
