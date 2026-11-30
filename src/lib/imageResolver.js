// Resolución de imágenes locales sin `sharp`. El módulo C solo necesita saber
// dónde está el archivo de una publicación; la conversión a WebP era del panel
// de productos y no se usa acá.
import { existsSync, mkdirSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const UPLOADS_DIR = process.env.DANIMARVIS_UPLOADS
  ? path.resolve(process.env.DANIMARVIS_UPLOADS)
  : path.join(__dirname, '..', '..', 'uploads');

const SUBFOLDERS = ['import', 'generated', 'copilot'];

export function ensureUploadsDir() {
  mkdirSync(UPLOADS_DIR, { recursive: true });
  return UPLOADS_DIR;
}

/**
 * Dado "/uploads/import/abc.jpg" (o "abc.jpg"), devuelve la ruta absoluta
 * dentro de uploads/. Respeta subcarpetas y evita escape de directorio.
 * Devuelve null si no existe.
 */
export function resolveLocalUpload(relPath) {
  if (!relPath) return null;
  if (/^https?:\/\//i.test(relPath)) return null;
  const clean = String(relPath).replace(/\\/g, '/').replace(/^\/+/, '').replace(/^uploads\//, '');
  if (!clean) return null;

  const full = path.resolve(UPLOADS_DIR, clean);
  if (full.startsWith(UPLOADS_DIR + path.sep) && existsSync(full)) return full;

  const filename = clean.split('/').pop();
  if (!filename) return null;
  for (const sub of ['', ...SUBFOLDERS]) {
    const candidate = path.join(UPLOADS_DIR, sub, filename);
    if (existsSync(candidate)) return candidate;
  }

  console.warn(`[imageResolver] Imagen local no encontrada en uploads/: ${relPath}`);
  return null;
}
