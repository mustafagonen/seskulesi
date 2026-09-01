'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTracks, useLocalParticipant, VideoTrack } from '@livekit/components-react';
import { Track } from 'livekit-client';
import type { TrackReference } from '@livekit/components-core';
import { Monitor, X, Minimize2, Maximize2, Expand, Shrink, Users } from 'lucide-react';

interface ScreenShareViewerProps {
  onStopSharing?: () => void;
  isLocalSharing?: boolean;
}

/**
 * LiveKitRoom context içinde render edilmeli.
 * createPortal ile body'e mount eder — VoiceSync içinden çağrılır.
 */
export function ScreenShareViewer({ onStopSharing, isLocalSharing }: ScreenShareViewerProps) {
  const screenTracks = useTracks([Track.Source.ScreenShare], { onlySubscribed: false });
  const { localParticipant } = useLocalParticipant();

  const [activeIndex, setActiveIndex] = useState(0);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (activeIndex >= screenTracks.length && screenTracks.length > 0) {
      setActiveIndex(screenTracks.length - 1);
    }
  }, [screenTracks.length, activeIndex]);

  useEffect(() => {
    const handler = () => {
      if (!document.fullscreenElement) setIsFullscreen(false);
    };
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  if (!mounted || screenTracks.length === 0) return null;

  const activeTrackRef = screenTracks[Math.min(activeIndex, screenTracks.length - 1)];

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await containerRef.current?.requestFullscreen();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const content = (
    <>
      {isMinimized ? (
        <div
          onClick={() => setIsMinimized(false)}
          style={{
            position: 'fixed', bottom: 90, right: 24,
            background: 'rgba(245,158,11,0.95)', borderRadius: 28,
            padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 8,
            cursor: 'pointer', boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
            zIndex: 9000, fontSize: 13, fontWeight: 700, color: '#0c0a09',
            transition: 'transform 0.15s ease',
          }}
          className="hover:scale-105"
        >
          <Monitor size={14} />
          {screenTracks.length} Ekran Paylaşımı
          <Maximize2 size={12} />
        </div>
      ) : (
        <div
          ref={containerRef}
          style={{
            position: 'fixed', inset: 0, zIndex: 8000,
            display: 'flex', flexDirection: 'column',
            background: 'rgba(0,0,0,0.94)', backdropFilter: 'blur(10px)',
          }}
        >
          {/* Üst bar */}
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10,
            padding: '14px 18px',
            background: 'linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, transparent 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e', boxShadow: '0 0 8px rgba(34,197,94,0.9)' }} />
              <div style={{
                background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 24, padding: '5px 14px',
                display: 'flex', alignItems: 'center', gap: 8,
                fontSize: 13, color: '#fff', fontWeight: 600, backdropFilter: 'blur(6px)',
              }}>
                <Monitor size={13} color="#f59e0b" />
                <ParticipantLabel trackRef={activeTrackRef} localParticipant={localParticipant} />
                <span style={{ color: 'rgba(255,255,255,0.45)', fontWeight: 400 }}>ekranını paylaşıyor</span>
              </div>
              {screenTracks.length > 1 && (
                <div style={{
                  background: 'rgba(245,158,11,0.18)', border: '1px solid rgba(245,158,11,0.3)',
                  borderRadius: 24, padding: '4px 12px',
                  fontSize: 11, color: '#f59e0b', fontWeight: 700,
                  display: 'flex', alignItems: 'center', gap: 4,
                }}>
                  <Users size={10} />
                  {screenTracks.length} aktif paylaşım
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {isLocalSharing && (
                <button onClick={onStopSharing} style={{
                  background: 'rgba(239,68,68,0.85)', border: '1px solid rgba(239,68,68,0.5)',
                  borderRadius: 10, padding: '6px 16px', color: '#fff',
                  fontSize: 12, fontWeight: 700, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  <Monitor size={12} /> Paylaşımı Durdur
                </button>
              )}
              <CtrlBtn icon={<Minimize2 size={14} />} onClick={() => setIsMinimized(true)} title="Küçült" />
              <CtrlBtn
                icon={isFullscreen ? <Shrink size={14} /> : <Expand size={14} />}
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
              />
              <CtrlBtn
                icon={<X size={14} />}
                onClick={() => {
                  if (document.fullscreenElement) document.exitFullscreen();
                  if (isLocalSharing) onStopSharing?.();
                  else setIsMinimized(true);
                }}
                title="Kapat"
                danger
              />
            </div>
          </div>

          {/* Ana video */}
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            overflow: 'hidden',
            padding: screenTracks.length > 1 ? '64px 20px 110px' : '64px 20px 20px',
            position: 'relative',
          }}>
            {activeTrackRef && (
              <VideoTrack
                trackRef={activeTrackRef}
                manageSubscription={true}
                style={{
                  maxWidth: '100%', maxHeight: '100%',
                  width: 'auto', height: 'auto',
                  objectFit: 'contain', borderRadius: 8,
                  boxShadow: '0 12px 80px rgba(0,0,0,0.9)',
                }}
              />
            )}
          </div>

          {/* Thumbnail şeridi */}
          {screenTracks.length > 1 && (
            <div style={{
              position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)',
              display: 'flex', gap: 8, padding: '10px 14px',
              background: 'rgba(10,8,7,0.85)', borderRadius: 16,
              border: '1px solid rgba(255,255,255,0.1)', backdropFilter: 'blur(12px)',
              zIndex: 10, maxWidth: '80vw', overflowX: 'auto',
            }}>
              {screenTracks.map((ref, i) => (
                <Thumbnail
                  key={ref.publication?.trackSid ?? i}
                  trackRef={ref}
                  isActive={i === activeIndex}
                  onClick={() => setActiveIndex(i)}
                  localParticipant={localParticipant}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  return createPortal(content, document.body);
}

function Thumbnail({ trackRef, isActive, onClick, localParticipant }: {
  trackRef: TrackReference; isActive: boolean; onClick: () => void; localParticipant: any;
}) {
  const isLocal = trackRef.participant?.identity === localParticipant?.identity;
  const name = trackRef.participant?.name || trackRef.participant?.identity || '?';

  return (
    <div onClick={onClick} style={{
      width: 128, height: 72, borderRadius: 10, overflow: 'hidden', cursor: 'pointer',
      border: `2px solid ${isActive ? '#f59e0b' : 'rgba(255,255,255,0.15)'}`,
      position: 'relative', flexShrink: 0,
      transition: 'border-color 0.2s, transform 0.15s',
      transform: isActive ? 'scale(1.05)' : 'scale(1)',
      background: '#000',
    }}>
      <VideoTrack
        trackRef={trackRef}
        manageSubscription={true}
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        background: 'linear-gradient(transparent, rgba(0,0,0,0.8))',
        padding: '10px 6px 4px', fontSize: 9, color: '#fff', fontWeight: 700,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {isLocal ? '📺 Sen' : `👤 ${name}`}
      </div>
      {isActive && (
        <div style={{
          position: 'absolute', top: 4, right: 4,
          width: 6, height: 6, borderRadius: '50%',
          background: '#f59e0b', boxShadow: '0 0 6px rgba(245,158,11,0.8)',
        }} />
      )}
    </div>
  );
}

function ParticipantLabel({ trackRef, localParticipant }: { trackRef: TrackReference; localParticipant: any }) {
  const isLocal = trackRef.participant?.identity === localParticipant?.identity;
  if (isLocal) return <span style={{ color: '#f59e0b', fontWeight: 800 }}>Sen</span>;
  return <span style={{ color: '#fff' }}>{trackRef.participant?.name || trackRef.participant?.identity || '?'}</span>;
}

function CtrlBtn({ icon, onClick, title, danger }: {
  icon: React.ReactNode; onClick: () => void; title: string; danger?: boolean;
}) {
  return (
    <button onClick={onClick} title={title} style={{
      width: 34, height: 34, borderRadius: 9,
      border: danger ? '1px solid rgba(239,68,68,0.4)' : '1px solid rgba(255,255,255,0.15)',
      background: danger ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.1)',
      color: danger ? '#ef4444' : '#fff',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      cursor: 'pointer', backdropFilter: 'blur(4px)',
    }}>
      {icon}
    </button>
  );
}

