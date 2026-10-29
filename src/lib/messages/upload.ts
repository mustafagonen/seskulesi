import type { MessageAttachment } from '@/types';

export type AttachmentDest = { conversationId: string } | { roomId: string };

export async function uploadDirectAttachment(
  dest: AttachmentDest,
  file: File,
  onProgress?: (pct: number) => void,
): Promise<MessageAttachment> {
  const form = new FormData();
  if ('roomId' in dest) form.set('roomId', dest.roomId);
  else form.set('conversationId', dest.conversationId);
  form.set('file', file);

  const body = await new Promise<Record<string, unknown>>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/messages/ingest');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      onProgress?.(Math.max(1, Math.min(99, Math.round((event.loaded / event.total) * 100))));
    };
    xhr.onload = () => {
      const payload = (xhr.response || {}) as Record<string, unknown>;
      if (xhr.status >= 200 && xhr.status < 300) resolve(payload);
      else reject(new Error(String(payload.error || 'Dosya yazılamadı.')));
    };
    xhr.onerror = () => reject(new Error('Dosya yazılamadı.'));
    xhr.send(form);
  });

  onProgress?.(100);
  return body.attachment as MessageAttachment;
}

export async function purgeAttachments(
  dest: AttachmentDest,
  attachments: MessageAttachment[],
) {
  if (!attachments.length) return;
  await fetch('/api/messages/purge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...dest, attachments }),
  }).catch(() => {});
}
