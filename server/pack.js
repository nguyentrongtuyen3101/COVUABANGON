// Nén sẵn file trang web lúc build, để lúc chạy máy chủ không tốn CPU. Bản nén đặt cạnh file gốc, đuôi .br.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync } from 'node:zlib';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
for (const f of await readdir(DIST, { recursive: true, withFileTypes: true })) {
  if (!f.isFile() || !/\.(html|js|css|json|bin)$/.test(f.name)) continue;
  const path = join(f.parentPath, f.name);
  await writeFile(`${path}.br`, brotliCompressSync(await readFile(path)));
}
