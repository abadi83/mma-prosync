import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

function encryptionKey() {
  const key = process.env.FINKAMI_ENCRYPTION_KEY;
  if (!key || !/^[a-f0-9]{64}$/i.test(key)) throw new Error('FinKami encryption not configured');
  return Buffer.from(key, 'hex');
}
const directory = () => join(homedir(), '.mma-prosync-secrets');
const filename = () => join(directory(), 'finkami.enc');

export async function getFinKamiKey() {
  let stored: Buffer;
  try { stored = await readFile(filename()); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return process.env.FINKAMI_API_KEY?.trim();
  }
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), stored.subarray(0, 12));
  decipher.setAuthTag(stored.subarray(12, 28));
  return Buffer.concat([decipher.update(stored.subarray(28)), decipher.final()]).toString('utf8');
}

export async function saveFinKamiKey(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const temp = `${filename()}.${randomBytes(12).toString('hex')}`;
  try {
    await writeFile(temp, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { flag: 'wx', mode: 0o600 });
    await rename(temp, filename());
  } finally { await unlink(temp).catch(() => {}); }
}
