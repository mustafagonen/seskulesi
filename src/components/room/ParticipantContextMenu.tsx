'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Volume2, VolumeX, LogOut, MicOff, Ban, CheckCircle, UserX,
  Gamepad2, ExternalLink,
} from 'lucide-react';
import type { TowerMember, TowerRole, SteamGamePresence } from '@/types';
import { isSuper, hasPermission, canManage, getRoleLabel, getRoleColor } from '@/lib/roles';
import { getInitials } from '@/lib/utils';

export interface ParticipantContextMenuProps {
  menuRef?: React.RefObject<HTMLDivElement | null>;
  x: number;
  y: number;
  participant: {
    identity: string;
    name?: string;
    isSpeaking?: boolean;
    isMuted?: boolean;
    isLocal?: boolean;
  };
  targetMember: TowerMember | null;
  currentUserMember: any;
  currentUserEmail?: string | null;
  currentVolume: number;
  steamPresence?: SteamGamePresence | null;
  onVolumeChange: (vol: number) => void;
  onKick?: () => void;
  onPunish?: (role: TowerRole, durationHours: number | null) => void;
  onRemoveFromTower?: () => void;
  onClose: () => void;
}

export function ParticipantContextMenu({
  menuRef,
  x,
  y,
  participant,
  targetMember,
  currentUserMember,
  currentUserEmail,
  currentVolume,
  steamPresence,
  onVolumeChange,
  onKick,
  onPunish,
  onRemoveFromTower,
  onClose,
}: ParticipantContextMenuProps) {
  const isLocal = participant.isLocal;

  // Yetki kontrolleri
  const callerRole = (currentUserMember?.role || 'cadet') as TowerRole;
  const targetRole = (targetMember?.role || 'cadet') as TowerRole;
  const userIsSuper = isSuper(currentUserEmail);

  const canKickUser = !isLocal && onKick && (userIsSuper || (currentUserMember && hasPermission(callerRole, 'kick', currentUserEmail)));
  const canPunishUser = !isLocal && onPunish && (userIsSuper || (currentUserMember && hasPermission(callerRole, 'punish', currentUserEmail) && canManage(callerRole, targetRole, currentUserEmail)));

  const isPunished = targetMember?.role === 'sefil' || targetMember?.role === 'harbis';

  // Menü ekran dışına taşmasın
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const width = 280;
    const height = 440;
    const newLeft = x + width > window.innerWidth ? Math.max(10, x - width) : x;
    const newTop = y + height > window.innerHeight ? Math.max(10, y - height) : y;
    setPos({ left: newLeft, top: newTop });
  }, [x, y]);

  const volumePresets = [0, 25, 50, 75, 100];

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmText: string;
    buttonColor: string;
    buttonTextColor?: string;
    icon: any;
    onConfirm: () => void;
  } | null>(null);

  return (
    <motion.div
      ref={menuRef}
      initial={{ opacity: 0, scale: 0.94, y: -6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, y: -6 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        zIndex: 99999,
        width: 290,
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-default)',
        borderRadius: 18,
        padding: '10px 0',
        boxShadow: '0 24px 48px rgba(0,0,0,0.7)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        willChange: 'transform, opacity',
        transform: 'translateZ(0)',
      }}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
    >
      {confirmAction ? (
        /* Doğrulama / Onay Ekranı */
        <div style={{ padding: '8px 16px 6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10,
              background: `${confirmAction.buttonColor}1a`,
              border: `1px solid ${confirmAction.buttonColor}33`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: confirmAction.buttonColor, flexShrink: 0
            }}>
              <confirmAction.icon size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {confirmAction.title}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {participant.name || participant.identity}
              </div>
            </div>
          </div>

          <div style={{
            fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5,
            marginBottom: 14, background: 'var(--bg-elevated)', padding: '10px 12px',
            borderRadius: 10, border: '1px solid var(--border-subtle)'
          }}>
            {confirmAction.description}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setConfirmAction(null)}
              className="btn btn-ghost"
              style={{ flex: 1, height: 36, fontSize: 12, fontWeight: 700, borderRadius: 10 }}
            >
              Vazgeç
            </button>
            <button
              onClick={() => {
                confirmAction.onConfirm();
                onClose();
              }}
              style={{
                flex: 1.3, height: 36, fontSize: 12, fontWeight: 800, borderRadius: 10,
                background: confirmAction.buttonColor,
                color: confirmAction.buttonTextColor || '#000',
                border: 'none', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                transition: 'opacity 0.15s',
              }}
            >
              {confirmAction.confirmText}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Kullanıcı Başlık Bilgisi */}
          <div style={{ padding: '8px 16px 12px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 34, height: 34, borderRadius: '50%',
                background: isLocal ? 'var(--accent-warm)' : 'var(--accent-primary)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.9rem', fontWeight: 800, color: '#0c0a09', flexShrink: 0
              }}>
                {getInitials(participant.name || participant.identity || '?')}
              </div>
              <div style={{ overflow: 'hidden', flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {participant.name || participant.identity}
                  </span>
                  {isLocal && (
                    <span style={{ fontSize: 10, fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: 'var(--accent-primary-muted)', color: 'var(--accent-primary)' }}>
                      Sen
                    </span>
                  )}
                </div>
                {targetMember && (
                  <div style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 2,
                    fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 6,
                    background: `${getRoleColor(targetMember.role)}18`, color: getRoleColor(targetMember.role)
                  }}>
                    {getRoleLabel(targetMember.role)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Steam Rich Presence Kartı (Varsa) */}
          {steamPresence && (steamPresence.isPlaying || steamPresence.profileUrl) && (
            <div style={{
              margin: '8px 12px',
              borderRadius: 12,
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              overflow: 'hidden',
              position: 'relative'
            }}>
              {steamPresence.isPlaying && steamPresence.gameHeaderUrl && (
                <div style={{ width: '100%', height: 75, position: 'relative', overflow: 'hidden' }}>
                  <img
                    src={steamPresence.gameHeaderUrl}
                    alt={steamPresence.gameName || 'Steam'}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div style={{
                    position: 'absolute',
                    top: 6, left: 6,
                    padding: '2px 6px',
                    borderRadius: 4,
                    background: 'rgba(0,0,0,0.75)',
                    backdropFilter: 'blur(4px)',
                    color: '#10B981',
                    fontSize: 10,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4
                  }}>
                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#10B981' }} />
                    OYUNDA
                  </div>
                </div>
              )}

              <div style={{ padding: '8px 10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
                    <Gamepad2 size={13} color="var(--accent-primary)" style={{ flexShrink: 0 }} />
                    <span style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: steamPresence.isPlaying ? '#10B981' : 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}>
                      {steamPresence.gameName || (steamPresence.isPlaying ? 'Oyunda' : 'Steam Bağlı')}
                    </span>
                  </div>

                  {steamPresence.profileUrl && (
                    <a
                      href={steamPresence.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        fontSize: 10,
                        color: 'var(--accent-primary)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                        textDecoration: 'none',
                        fontWeight: 700,
                        flexShrink: 0
                      }}
                    >
                      Steam <ExternalLink size={10} />
                    </a>
                  )}
                </div>

                {steamPresence.stateMessage && (
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {steamPresence.stateMessage}
                  </div>
                )}
                {steamPresence.serverIp && (
                  <div style={{ fontSize: 9, color: 'var(--text-muted)', marginTop: 1, fontFamily: 'monospace' }}>
                    Sunucu: {steamPresence.serverIp}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bireysel Ses Seviyesi Ayarı */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              {currentVolume === 0 ? <VolumeX size={14} color="var(--color-danger)" /> : <Volume2 size={14} color="var(--accent-primary)" />}
              <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-secondary)', flex: 1, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {isLocal ? 'Kendi Sesin' : 'Bireysel Ses'}
              </span>
              <span style={{ fontSize: 12, fontWeight: 800, color: currentVolume === 0 ? 'var(--color-danger)' : 'var(--accent-primary)', minWidth: 38, textAlign: 'right' }}>
                {currentVolume}%
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={currentVolume}
              onChange={e => onVolumeChange(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--accent-primary)', cursor: 'pointer', marginBottom: 10, outline: 'none' }}
            />

            {/* Hızlı Yüzde Butonları */}
            <div style={{ display: 'flex', gap: 4, justifyContent: 'space-between' }}>
              {volumePresets.map(preset => (
                <button
                  key={preset}
                  onClick={() => onVolumeChange(preset)}
                  style={{
                    padding: '4px 6px',
                    borderRadius: 6,
                    border: currentVolume === preset ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                    background: currentVolume === preset ? 'var(--accent-primary-muted)' : 'var(--bg-elevated)',
                    color: currentVolume === preset ? 'var(--accent-primary)' : 'var(--text-muted)',
                    fontSize: 10,
                    fontWeight: 700,
                    cursor: 'pointer',
                    flex: 1,
                    textAlign: 'center',
                    transition: 'all 0.15s',
                  }}
                >
                  {preset === 0 ? 'Sessiz' : `${preset}%`}
                </button>
              ))}
            </div>
          </div>

          {/* Hızlı Sessize Al / Aç */}
          <div style={{ padding: '4px 0', borderBottom: (canKickUser || canPunishUser) ? '1px solid var(--border-subtle)' : 'none' }}>
            <button
              onClick={() => onVolumeChange(currentVolume === 0 ? 100 : 0)}
              style={{
                width: '100%', padding: '9px 16px', background: 'none', border: 'none',
                display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                color: currentVolume === 0 ? 'var(--color-success)' : 'var(--text-secondary)',
                fontSize: 13, fontWeight: 500, textAlign: 'left',
                transition: 'background 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'none')}
            >
              {currentVolume === 0 ? <Volume2 size={15} color="var(--color-success)" /> : <VolumeX size={15} />}
              {currentVolume === 0 ? 'Sesini Aç (100%)' : (isLocal ? 'Sessize Al' : 'Sadece Bende Sustur')}
            </button>
          </div>

          {/* Moderasyon & Ban İşlemleri */}
          {(canKickUser || canPunishUser) && (
            <div style={{ padding: '4px 0' }}>
              <div style={{ padding: '6px 16px 4px', fontSize: 10, fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                Yönetim & Yasaklar
              </div>

              {/* Odadan At (Kick) */}
              {canKickUser && onKick && (
                <button
                  onClick={() => {
                    setConfirmAction({
                      title: 'Odadan Atılsın mı?',
                      description: `"${participant.name || 'Kullanıcı'}" mevcut sesli odadan atılacak.`,
                      confirmText: 'Odadan At',
                      buttonColor: 'var(--color-warning)',
                      buttonTextColor: '#000',
                      icon: LogOut,
                      onConfirm: onKick,
                    });
                  }}
                  style={{
                    width: '100%', padding: '9px 16px', background: 'none', border: 'none',
                    display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                    color: 'var(--color-warning)',
                    fontSize: 13, fontWeight: 600, textAlign: 'left',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(234,179,8,0.1)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                >
                  <LogOut size={15} />
                  Odadan At (Kick)
                </button>
              )}

              {/* Sefil Rolü Ver (Susturma Banı) */}
              {canPunishUser && onPunish && targetMember?.role !== 'sefil' && (
                <button
                  onClick={() => {
                    setConfirmAction({
                      title: 'Sefil Yapılsın mı?',
                      description: `"${participant.name || 'Kullanıcı'}" sefil rolüne düşürülecek ve mikrofonu susturulacak.`,
                      confirmText: 'Sefil Yap',
                      buttonColor: '#f87171',
                      buttonTextColor: '#000',
                      icon: MicOff,
                      onConfirm: () => onPunish('sefil', 24),
                    });
                  }}
                  style={{
                    width: '100%', padding: '9px 16px', background: 'none', border: 'none',
                    display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                    color: '#f87171',
                    fontSize: 13, fontWeight: 600, textAlign: 'left',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(248,113,113,0.1)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                >
                  <MicOff size={15} />
                  Sefil Yap (Sustur)
                </button>
              )}

              {/* Harbiş Rolü Ver (Oda Yasağı / Ban) */}
              {canPunishUser && onPunish && targetMember?.role !== 'harbis' && (
                <button
                  onClick={() => {
                    setConfirmAction({
                      title: 'Harbiş Yapılsın mı?',
                      description: `"${participant.name || 'Kullanıcı'}" harbiş rolüne düşürülecek ve ses odalarına erişimi yasaklanacak.`,
                      confirmText: 'Harbiş Yap',
                      buttonColor: 'var(--color-danger)',
                      buttonTextColor: '#fff',
                      icon: Ban,
                      onConfirm: () => onPunish('harbis', null),
                    });
                  }}
                  style={{
                    width: '100%', padding: '9px 16px', background: 'none', border: 'none',
                    display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                    color: 'var(--color-danger)',
                    fontSize: 13, fontWeight: 600, textAlign: 'left',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.1)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                >
                  <Ban size={15} />
                  Harbiş Yap (Oda Yasağı)
                </button>
              )}

              {/* Cezayı Kaldır */}
              {canPunishUser && onPunish && isPunished && (
                <button
                  onClick={() => {
                    setConfirmAction({
                      title: 'Ceza Kaldırılsın mı?',
                      description: `"${participant.name || 'Kullanıcı'}" kullanıcısının cezası kaldırılacak ve eski rütbesine (${getRoleLabel((targetMember?.originalRole || 'cadet') as TowerRole)}) geri dönecek.`,
                      confirmText: 'Cezayı Kaldır',
                      buttonColor: 'var(--color-success)',
                      buttonTextColor: '#000',
                      icon: CheckCircle,
                      onConfirm: () => onPunish((targetMember?.originalRole || 'cadet') as TowerRole, null),
                    });
                  }}
                  style={{
                    width: '100%', padding: '9px 16px', background: 'none', border: 'none',
                    display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                    color: 'var(--color-success)',
                    fontSize: 13, fontWeight: 600, textAlign: 'left',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(34,197,94,0.1)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                >
                  <CheckCircle size={15} />
                  Cezayı Kaldır
                </button>
              )}

              {/* Kuleden At (Kule Banı) */}
              {canKickUser && onRemoveFromTower && targetMember && (
                <button
                  onClick={() => {
                    setConfirmAction({
                      title: 'Kuleden Atılsın mı?',
                      description: `"${participant.name || 'Kullanıcı'}" kule üyeliğinden kalıcı olarak silinecek.`,
                      confirmText: 'Kuleden At',
                      buttonColor: 'var(--color-danger)',
                      buttonTextColor: '#fff',
                      icon: UserX,
                      onConfirm: onRemoveFromTower,
                    });
                  }}
                  style={{
                    width: '100%', padding: '9px 16px', background: 'none', border: 'none',
                    display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer',
                    color: 'var(--color-danger)',
                    fontSize: 13, fontWeight: 600, textAlign: 'left',
                    transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(239,68,68,0.15)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'none')}
                >
                  <UserX size={15} />
                  Kuleden At (Ban)
                </button>
              )}
            </div>
          )}
        </>
      )}
    </motion.div>
  );
}
