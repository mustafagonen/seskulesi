import admin from 'firebase-admin';
import type { MessageAttachment } from '@/types';
import { adminDb, getExistingAdminBucket } from '@/lib/firebase-admin';

const CHUNK_BYTES = 700 * 1024;
const BATCH_CHUNKS = 8;

function pad(index: number) {
  return String(index).padStart(4, '0');
}

function toBuffer(data: unknown): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof Uint8Array) return Buffer.from(data);
  if (data && typeof data === 'object' && 'toBuffer' in data && typeof (data as { toBuffer: () => Buffer }).toBuffer === 'function') {
    return (data as { toBuffer: () => Buffer }).toBuffer();
  }
  throw new Error('Dosya parçası okunamadı.');
}

export async function saveAttachmentBlob(input: {
  buffer: Buffer;
  name: string;
  mime: string;
  kind: string;
  createdBy: string;
  roomId?: string;
  conversationId?: string;
}): Promise<{ id: string; url: string }> {
  if (!adminDb) throw new Error('Depolama şu an kullanılamıyor.');

  const id = crypto.randomUUID();
  const token = crypto.randomUUID();
  const chunkCount = Math.max(1, Math.ceil(input.buffer.length / CHUNK_BYTES));
  const ref = adminDb.collection('attachmentFiles').doc(id);

  await ref.set({
    name: input.name,
    mime: input.mime,
    kind: input.kind,
    size: input.buffer.length,
    token,
    createdBy: input.createdBy,
    roomId: input.roomId || null,
    conversationId: input.conversationId || null,
    chunkCount,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  let batch = adminDb.batch();
  let ops = 0;
  for (let i = 0; i < chunkCount; i++) {
    const start = i * CHUNK_BYTES;
    const slice = input.buffer.subarray(start, start + CHUNK_BYTES);
    batch.set(ref.collection('chunks').doc(pad(i)), { data: slice });
    ops += 1;
    if (ops >= BATCH_CHUNKS) {
      await batch.commit();
      batch = adminDb.batch();
      ops = 0;
    }
  }
  if (ops > 0) await batch.commit();

  return { id, url: `/api/messages/file/${id}?t=${token}` };
}

export async function readAttachmentBlob(id: string) {
  if (!adminDb) return null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;

  const ref = adminDb.collection('attachmentFiles').doc(id);
  const meta = await ref.get();
  if (!meta.exists) return null;

  const chunks = await ref.collection('chunks').get();
  if (chunks.empty) return null;

  const ordered = [...chunks.docs].sort((a, b) => a.id.localeCompare(b.id));
  const buffer = Buffer.concat(ordered.map((doc) => toBuffer(doc.data().data)));
  const data = meta.data() || {};
  return {
    buffer,
    name: String(data.name || 'dosya'),
    mime: String(data.mime || 'application/octet-stream'),
    size: Number(data.size) || buffer.length,
    token: String(data.token || ''),
  };
}

export function attachmentBlobId(file: Pick<MessageAttachment, 'path' | 'url'>): string | null {
  if (file.path?.startsWith('blob/')) return file.path.slice(5);
  const match = file.url?.match(/\/api\/messages\/file\/([0-9a-f-]{36})/i);
  return match?.[1] || null;
}

export async function deleteAttachmentBlobs(files: MessageAttachment[]) {
  if (!files.length) return;

  for (const file of files) {
    const id = attachmentBlobId(file);
    if (id) {
      await deleteBlob(id);
      continue;
    }
    if (file.path && !file.path.startsWith('blob/')) {
      const bucket = await getExistingAdminBucket();
      if (bucket) {
        try { await bucket.file(file.path).delete({ ignoreNotFound: true }); } catch { /* yoksa geç */ }
      }
    }
  }
}

async function deleteBlob(id: string) {
  if (!adminDb || !/^[0-9a-f-]{36}$/i.test(id)) return;
  const ref = adminDb.collection('attachmentFiles').doc(id);
  const chunks = await ref.collection('chunks').get();
  let batch = adminDb.batch();
  let ops = 0;
  for (const doc of chunks.docs) {
    batch.delete(doc.ref);
    ops += 1;
    if (ops >= 400) {
      await batch.commit();
      batch = adminDb.batch();
      ops = 0;
    }
  }
  batch.delete(ref);
  await batch.commit();
}
