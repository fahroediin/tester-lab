import fs from 'fs';
import path from 'path';

/**
 * Resolve a static HTML entry file from `public/` (dev / VM) or fall back to
 * `dist/public/` (Docker runtime image where only `dist/` is copied).
 */
export function resolvePublicFile(filename: string, baseDir: string = process.cwd()): string {
  const safeName = path.basename(filename);
  const devPath = path.join(baseDir, 'public', safeName);
  if (fs.existsSync(devPath)) return devPath;

  const distPath = path.join(baseDir, 'dist', 'public', safeName);
  if (fs.existsSync(distPath)) return distPath;

  return devPath;
}
