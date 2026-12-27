'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { gatherHistory, durationLabel } from '@/lib/history/gather';
import { HISTORY_START, historyEdge, loadHistory, type HistoryPart } from '@/lib/history/load';
import type { Gathering } from '@/lib/history/types';

export function RoomHistory({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const [data, setData] = useState<HistoryPart | null>(null);
  const [steps, setSteps] = useState(1);
  const [failed, setFailed] = useState(false);
  const from = historyEdge(steps);

  useEffect(() => {
    let stop = false;
    loadHistory(roomId, historyEdge(steps), historyEdge(steps - 1))
      .then((part) => {
        if (stop) return;
        setData((prev) => (prev && steps > 1
          ? { visits: [...prev.visits, ...part.visits], plays: [...prev.plays, ...part.plays] }
          : part));
      })
      .catch((err) => { console.warn('Oda geçmişi okunamadı:', err); if (!stop) setFailed(true); });
    return () => { stop = true; };
  }, [roomId, steps]);

  const cards = useMemo(() => (data ? gatherHistory(data.visits, data.plays) : null), [data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const dialog = (
    <motion.div
      className="hist-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Oda geçmişi"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
    >
      <motion.section
        className="hist-sheet"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="hist-head">
          <div>
            <p>Oda geçmişi</p>
            <h2>Kimler toplanmış</h2>
          </div>
          <button type="button" className="hist-x" onClick={onClose} aria-label="Kapat">
            <X size={16} />
          </button>
        </header>
        <div className="hist-scroll">
          {cards === null && <p className="hist-empty">{failed ? 'Geçmiş şu an okunamadı, birazdan tekrar dene.' : 'Bakılıyor…'}</p>}
          {cards?.length === 0 && (
            <div className="hist-empty">
              <b>Henüz bir ekip kartı yok.</b>
              <span>Bundan sonraki toplanışlar burada, o günün özeti olarak duracak.</span>
            </div>
          )}
          {cards?.map((card) => <GatheringCard key={card.id} card={card} />)}
          {cards && from > HISTORY_START && (
            <button type="button" className="btn btn-ghost" onClick={() => setSteps((n) => n + 1)}>
              Daha eski günleri göster
            </button>
          )}
        </div>
      </motion.section>
    </motion.div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(dialog, document.body);
}

function GatheringCard({ card }: { card: Gathering }) {
  const from = clock(card.start);
  const to = clock(card.end);
  const longest = Math.max(...card.people.map((p) => p.minutes), 1);
  const lead = card.lines[0];
  const rest = card.lines.slice(1);
  return (
    <article className={`hist-card ${card.ongoing ? 'live' : ''} ${card.crew ? 'crew' : ''}`}>
      <div className="hist-card-top">
        <div className="hist-faces" aria-hidden>
          {card.people.slice(0, 5).map((person) => (
            <Face key={person.userId} name={person.name} photoURL={person.photoURL} />
          ))}
          {card.people.length > 5 && <span className="hist-more">+{card.people.length - 5}</span>}
        </div>
        <div className="hist-when">
          <b>{card.dayLabel}</b>
          <span>{card.ongoing ? `${from}’ten beri` : `${from} – ${to}`}</span>
          {card.ongoing && <i>Açık</i>}
        </div>
      </div>
      <p className="hist-lead">{lead}</p>
      {rest.length > 0 && (
        <div className="hist-rest">
          {rest.map((line) => <p key={line}>{line}</p>)}
        </div>
      )}
      {card.games.length > 0 && (
        <div className="hist-games">
          {[...new Set(card.games.map((g) => g.name))].map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
      )}
      <ul className="hist-people">
        {card.people.map((person) => (
          <li key={person.userId}>
            <div className="hist-person">
              <b>{person.name}</b>
              <em>
                {durationLabel(person.minutes)}
                {person.stillHere ? ' · burada' : ''}
                {person.late ? ' · sonradan' : ''}
                {person.early ? ' · erkenden' : ''}
              </em>
            </div>
            <span className="hist-bar" aria-hidden>
              <i style={{ width: `${Math.max(8, (person.minutes / longest) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function Face({ name, photoURL }: { name: string; photoURL: string }) {
  const [broken, setBroken] = useState(false);
  const letter = (name || '?').slice(0, 1);
  const src = /^https?:\/\//i.test(photoURL) ? photoURL : '';
  return (
    <span className="hist-ava" title={name}>
      {src && !broken
        ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
        : letter}
    </span>
  );
}

function clock(ms: number) {
  return new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul',
  }).format(ms);
}
