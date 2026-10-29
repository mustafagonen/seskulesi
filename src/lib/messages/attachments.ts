import type { MessageAttachment, MessageAttachmentKind } from '@/types';

export const MAX_ATTACHMENT_BYTES = 30 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;

const ALLOWED: Record<string, MessageAttachmentKind> = {
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/png': 'image',
  'image/gif': 'image',
  'image/webp': 'image',
  'image/avif': 'image',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/quicktime': 'video',
  'audio/mpeg': 'audio',
  'audio/mp3': 'audio',
  'audio/wav': 'audio',
  'audio/ogg': 'audio',
  'audio/webm': 'audio',
  'audio/mp4': 'audio',
  'application/pdf': 'pdf',
  'application/zip': 'file',
  'application/x-zip-compressed': 'file',
  'text/plain': 'file',
};

export function kindFromMime(mime: string, name = ''): MessageAttachmentKind | null {
  const type = (mime || '').toLowerCase().split(';')[0].trim();
  if (ALLOWED[type]) return ALLOWED[type];
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (name.toLowerCase().endsWith('.pdf')) return 'pdf';
  return null;
}

export function isAllowedAttachment(file: { type: string; name: string; size: number }): string | null {
  if (file.size <= 0) return 'Dosya boş.';
  if (file.size > MAX_ATTACHMENT_BYTES) return 'Dosya 30 MB sınırını aşıyor.';
  if (!kindFromMime(file.type, file.name)) return 'Bu dosya türü desteklenmiyor.';
  return null;
}

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function sanitizeFileName(name: string): string {
  const base = name.replace(/[/\\?%*:|"<>]/g, '_').replace(/\s+/g, ' ').trim();
  return (base || 'dosya').slice(0, 160);
}

export function attachmentKindLabel(kind: MessageAttachmentKind | null | undefined): string {
  if (kind === 'image') return 'Fotoğraf';
  if (kind === 'video') return 'Video';
  if (kind === 'audio') return 'Ses kaydı';
  if (kind === 'pdf') return 'PDF';
  if (kind === 'file') return 'Dosya';
  return 'Ek';
}

export function lastMessagePreview(content: string, attachments?: MessageAttachment[]): string {
  const text = content.trim();
  if (!attachments?.length) return text;
  const first = attachments[0];
  const label =
    first.kind === 'image' ? 'Fotoğraf' :
    first.kind === 'video' ? 'Video' :
    first.kind === 'audio' ? 'Ses' :
    first.kind === 'pdf' ? 'PDF' :
    first.name;
  const extra = attachments.length > 1 ? ` +${attachments.length - 1}` : '';
  return text ? `${text}` : `${label}${extra}`;
}

export function publicStorageUrl(bucket: string, path: string, token: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}
