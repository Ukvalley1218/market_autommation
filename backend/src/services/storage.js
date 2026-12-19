import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { AppError, forbidden } from '../utils/errors.js';

/* Private file storage. Browsers only ever receive short-lived signed links. */
const LINK_SECONDS = 300;
const key = new TextEncoder().encode(env.JWT_SECRET);

const root = resolve(env.STORAGE_DIR);
const sign = (claims) => new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setIssuer('growth-valley-files').setExpirationTime(`${LINK_SECONDS}s`).sign(key);
export async function readFileLink(token, action) {
  try {
    const { payload } = await jwtVerify(token, key, { issuer: 'growth-valley-files', algorithms: ['HS256'] });
    if (payload.action === action) return payload;
  } catch { /* handled below */ }
  throw forbidden('This file link has expired.');
}

const local = {
  uploadUrl: async (file) => `/api/v1/files/upload/${await sign({ action: 'put', key: file.storageKey, size: file.size })}`,
  downloadUrl: async (file, inline) => `/api/v1/files/download/${await sign({ action: 'get', key: file.storageKey, name: file.name, mime: file.mime, inline })}`,
  async save(stream, { key: name, size }) {
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    let received = 0;
    const meter = new Transform({ transform(chunk, _e, done) { received += chunk.length; done(received > size ? new AppError(413, 'TOO_LARGE', 'The file is larger than announced.') : null, chunk); } });
    try { await pipeline(stream, meter, createWriteStream(`${path}.part`)); await rename(`${path}.part`, path); } catch (err) { await rm(`${path}.part`, { force: true }); throw err; }
  },
  read: (name) => createReadStream(join(root, name)),
  size: async (name) => (await stat(join(root, name)).catch(() => null))?.size ?? null,
  async head(name, bytes) {
    const file = await open(join(root, name));
    try { const { buffer, bytesRead } = await file.read(Buffer.alloc(bytes), 0, bytes, 0); return buffer.subarray(0, bytesRead); } finally { await file.close(); }
  },
  remove: (name) => rm(join(root, name), { force: true }),
};

async function connectS3() {
  const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } = await import('@aws-sdk/client-s3');
  const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
  const client = new S3Client({ region: env.S3_REGION, endpoint: env.S3_ENDPOINT, forcePathStyle: Boolean(env.S3_ENDPOINT), credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY } });
  const at = (Key, extra) => ({ Bucket: env.S3_BUCKET, Key, ...extra });
  const link = (command) => getSignedUrl(client, command, { expiresIn: LINK_SECONDS });
  return {
    uploadUrl: (file) => link(new PutObjectCommand(at(file.storageKey, { ContentLength: file.size }))),
    downloadUrl: (file, inline) => link(new GetObjectCommand(at(file.storageKey, { ResponseContentType: file.mime, ResponseContentDisposition: `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}` }))),
    size: async (name) => (await client.send(new HeadObjectCommand(at(name))).catch(() => null))?.ContentLength ?? null,
    head: async (name, bytes) => Buffer.from(await (await client.send(new GetObjectCommand(at(name, { Range: `bytes=0-${bytes - 1}` })))).Body.transformToByteArray()),
    remove: (name) => client.send(new DeleteObjectCommand(at(name))),
  };
}
export const storage = env.STORAGE === 's3' ? await connectS3() : local;
