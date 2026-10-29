'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Download, FileText, Film, ImageIcon, Music2, X } from 'lucide-react';
import type { MessageAttachment } from '@/types';
import { attachmentKindLabel, formatBytes, kindFromMime } from '@/lib/messages/attachments';

export function AttachmentCard({
  file,
  own,
}: {
  file: MessageAttachment;
  own?: boolean;
  detailed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const src = useMediaSrc(file.url);
  const kind = file.kind || kindFromMime(file.mime, file.name) || 'file';

  if (kind === 'image') {
    return (
      <div className="dm-attach">
        <button type="button" className="dm-media" onClick={() => src && setOpen(true)}>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={file.name} />
          ) : (
            <span className="dm-media-ph">Fotoğraf yükleniyor…</span>
          )}
        </button>
        <FileMeta file={file} own={own} icon={<ImageIcon size={13} />} />
        {open && src && (
          <div className="dm-lightbox" onClick={() => setOpen(false)} role="presentation">
            <button type="button" className="dm-lightbox-close" onClick={() => setOpen(false)} aria-label="Kapat">
              <X size={18} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={file.name} onClick={(e) => e.stopPropagation()} />
          </div>
        )}
      </div>
    );
  }

  if (kind === 'video') {
    return (
      <div className="dm-player">
        {src ? <video src={src} controls playsInline preload="metadata" /> : <span className="dm-media-ph">Video yükleniyor…</span>}
        <FileMeta file={file} own={own} />
      </div>
    );
  }

  if (kind === 'audio') {
    return (
      <div className={`dm-audio ${own ? 'own' : ''}`}>
        <span className="dm-audio-icon"><Music2 size={16} /></span>
        <div className="dm-audio-body">
          <b>{file.name}</b>
          {src ? <audio src={src} controls preload="metadata" /> : <span>Ses yükleniyor…</span>}
        </div>
      </div>
    );
  }

  if (kind === 'pdf') {
    return (
      <div className="dm-pdf">
        {src ? <iframe title={file.name} src={src} /> : null}
        <FileMeta file={file} own={own} icon={<FileText size={14} />} />
      </div>
    );
  }

  return (
    <a className={`dm-file ${own ? 'own' : ''}`} href={file.url} target="_blank" rel="noreferrer">
      <span className="dm-file-icon"><Film size={16} /></span>
      <span className="dm-file-text">
        <b>{file.name}</b>
        <i>{formatBytes(file.size)}</i>
      </span>
      <Download size={14} />
    </a>
  );
}

function FileMeta({
  file, own, icon,
}: {
  file: MessageAttachment;
  own?: boolean;
  icon?: ReactNode;
}) {
  return (
    <a className={`dm-file-meta ${own ? 'own' : ''}`} href={file.url} target="_blank" rel="noreferrer">
      {icon || <ImageIcon size={13} />}
      <span>
        <b>{file.name}</b>
        <i>{attachmentKindLabel(file.kind || kindFromMime(file.mime, file.name))} · {formatBytes(file.size)}</i>
      </span>
      <Download size={12} />
    </a>
  );
}

function useMediaSrc(url: string) {
  const [src, setSrc] = useState(url || '');

  useEffect(() => {
    if (!url) return;
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      setSrc(url);
      return;
    }

    let objectUrl = '';
    let cancelled = false;
    fetch(url, { credentials: 'same-origin' })
      .then((res) => {
        if (!res.ok) throw new Error('Dosya açılamadı');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setSrc(url);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  return src;
}
