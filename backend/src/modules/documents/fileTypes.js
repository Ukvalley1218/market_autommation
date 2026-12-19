import { fileTypeFromBuffer } from 'file-type';

const basic = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', txt: 'text/plain', csv: 'text/csv', json: 'application/json', md: 'text/markdown',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
};
const office = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', zip: 'application/zip',
};
const TEXT = new Set(['svg', 'txt', 'csv', 'json', 'md']);
const extension = (name) => name.split('.').at(-1).toLowerCase();

/** The type we store and serve, decided by the extension and never by what the browser claims. Null if not allowed. */
export const allowedType = (name, allowOffice) => (name.includes('.') ? { ...basic, ...(allowOffice ? office : {}) }[extension(name)] ?? null : null);
export const isSvg = (name) => extension(name) === 'svg';
/** Types a browser may show in place. SVG is left out because it can carry scripts. */
export const canShowInline = (mime) => /^(image\/(png|jpeg|gif|webp)|video\/|application\/pdf$|text\/(plain|csv|markdown)$)/.test(mime);

/** Compares the first bytes with the extension, so a renamed program is refused. */
export async function contentMatches(name, head) {
  const ext = extension(name);
  const found = await fileTypeFromBuffer(head);
  if (TEXT.has(ext)) return (!found || found.mime.endsWith('xml')) && !head.includes(0) && (ext !== 'svg' || /<svg[\s>]/i.test(head.toString('utf8')));
  if (!found) return false;
  const same = { jpeg: 'jpg', mov: 'mov' };
  return found.ext === (same[ext] ?? ext) || (ext in office && found.ext === 'zip') || (ext === 'mp4' && found.mime.startsWith('video/')) || (ext === 'mov' && found.mime.startsWith('video/'));
}
