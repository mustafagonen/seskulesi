'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ShieldCheck, Radio, Users, Mail, KeyRound, ScrollText, Database, Server,
  Save, Loader2, Eye, EyeOff, Plus, X, Lock, CheckCircle2, AlertTriangle,
  Activity, RefreshCw, Trash2, Info, Crown,
} from 'lucide-react';
// Tip importu: sunucu modülünü istemci paketine dahil etmez (yalnızca tipler).
import type { SettingsOverview, SectionKey, SettingsSource, AuditEntry } from '@/lib/system-settings';
import { ConfirmLeaveModal } from '@/components/room/ConfirmLeaveModal';

type PanelKey = SectionKey | 'core' | 'audit';

interface Props {
  initialOverview: SettingsOverview;
  currentUserEmail: string;
}

interface LiveKitDraft { url: string; apiKey: string; apiSecret: string }
interface AccessDraft { emails: string[]; input: string }
interface MailDraft { fromName: string; fromAddress: string; resendApiKey: string; clearKey: boolean }

interface TestResult { ok: boolean; latencyMs: number; roomCount?: number; activeParticipants?: number; error?: string }

const PANELS: { key: PanelKey; label: string; desc: string; icon: React.ReactNode }[] = [
  { key: 'livekit', label: 'LiveKit', desc: 'Sesli sunucu bağlantısı', icon: <Radio size={16} /> },
  { key: 'access', label: 'Yetkili Erişim', desc: 'Süper komutan hesapları', icon: <Users size={16} /> },
  { key: 'mail', label: 'E-posta (OTP)', desc: 'Giriş kodu gönderimi', icon: <Mail size={16} /> },
  { key: 'core', label: 'Çekirdek', desc: 'Ortam değişkenleri', icon: <Server size={16} /> },
  { key: 'audit', label: 'Değişiklik Günlüğü', desc: 'Kim, ne zaman, neyi', icon: <ScrollText size={16} /> },
];

const SOURCE_LABEL: Record<SettingsSource, { text: string; tone: 'ok' | 'warn' | 'muted' }> = {
  database: { text: 'Veritabanı', tone: 'ok' },
  mirror: { text: 'Yedek depo', tone: 'ok' },
  environment: { text: 'Env yedeği', tone: 'warn' },
  empty: { text: 'Tanımsız', tone: 'muted' },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function readJson(res: Response) {
  const text = await res.text();
  try { return text ? JSON.parse(text) : {}; } catch { return { error: text || 'Sunucudan geçersiz yanıt alındı.' }; }
}

export function SystemSettingsConsole({ initialOverview, currentUserEmail }: Props) {
  const { update: refreshSession } = useSession();
  const [overview, setOverview] = useState<SettingsOverview>(initialOverview);
  const [panel, setPanel] = useState<PanelKey>('livekit');
  const [saving, setSaving] = useState<SectionKey | null>(null);
  const [reloading, setReloading] = useState(false);
  const [fieldError, setFieldError] = useState<{ section: SectionKey; field?: string; message: string } | null>(null);

  // ── Taslaklar ────────────────────────────────────────────────────────────
  const [lk, setLk] = useState<LiveKitDraft>({ url: initialOverview.livekit.url, apiKey: initialOverview.livekit.apiKey, apiSecret: '' });
  const [showSecret, setShowSecret] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const [testing, setTesting] = useState(false);

  const [ac, setAc] = useState<AccessDraft>({ emails: initialOverview.access.superCommanderEmails, input: '' });
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);

  const [ml, setMl] = useState<MailDraft>({ fromName: initialOverview.mail.fromName, fromAddress: initialOverview.mail.fromAddress, resendApiKey: '', clearKey: false });
  const [showMailKey, setShowMailKey] = useState(false);

  const syncDraftsFrom = useCallback((o: SettingsOverview) => {
    setLk({ url: o.livekit.url, apiKey: o.livekit.apiKey, apiSecret: '' });
    setAc(prev => ({ emails: o.access.superCommanderEmails, input: prev.input }));
    setMl({ fromName: o.mail.fromName, fromAddress: o.mail.fromAddress, resendApiKey: '', clearKey: false });
  }, []);

  // ── Kirli (kaydedilmemiş) durum ─────────────────────────────────────────
  const lkDirty = lk.url !== overview.livekit.url || lk.apiKey !== overview.livekit.apiKey || lk.apiSecret.trim() !== '';
  const acDirty = ac.emails.join('|') !== overview.access.superCommanderEmails.join('|');
  const mlDirty = ml.fromName !== overview.mail.fromName || ml.fromAddress !== overview.mail.fromAddress || ml.resendApiKey.trim() !== '' || ml.clearKey;
  const dirtyMap: Record<SectionKey, boolean> = { livekit: lkDirty, access: acDirty, mail: mlDirty };
  const anyDirty = lkDirty || acDirty || mlDirty;

  useEffect(() => {
    if (!anyDirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [anyDirty]);

  // ── Sunucu çağrıları ─────────────────────────────────────────────────────
  const reload = useCallback(async () => {
    setReloading(true);
    try {
      const res = await fetch('/api/settings/system', { cache: 'no-store' });
      const json = await readJson(res);
      if (!res.ok) throw new Error(json.error || 'Ayarlar yenilenemedi.');
      setOverview(json);
      syncDraftsFrom(json);
      setFieldError(null);
      toast.success('Ayarlar yenilendi');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ayarlar yenilenemedi.');
    } finally {
      setReloading(false);
    }
  }, [syncDraftsFrom]);

  const saveSection = useCallback(async (section: SectionKey) => {
    let data: Record<string, unknown>;
    let clearSecrets: string[] = [];
    if (section === 'livekit') {
      data = { url: lk.url.trim(), apiKey: lk.apiKey.trim(), apiSecret: lk.apiSecret.trim() };
    } else if (section === 'access') {
      data = { superCommanderEmails: ac.emails };
    } else {
      data = { fromName: ml.fromName.trim(), fromAddress: ml.fromAddress.trim(), resendApiKey: ml.resendApiKey.trim() };
      if (ml.clearKey) clearSecrets = ['resendApiKey'];
    }

    setSaving(section);
    setFieldError(null);
    try {
      const res = await fetch('/api/settings/system', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section, data, clearSecrets }),
      });
      const json = await readJson(res);
      if (!res.ok) {
        setFieldError({ section, field: json.field, message: json.error || 'Kaydedilemedi.' });
        toast.error(json.error || 'Kaydedilemedi.');
        return;
      }
      setOverview(json.overview);
      syncDraftsFrom(json.overview);
      if (section === 'livekit') setTest(null);
      if (section === 'access') {
        // Oturumdaki süper komutan listesini anında tazele (istemci isSuper kayıt defteri)
        refreshSession().catch(() => {});
      }
      toast.success(`${PANELS.find(p => p.key === section)?.label} ayarları kaydedildi`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Kaydedilemedi.');
    } finally {
      setSaving(null);
    }
  }, [lk, ac, ml, syncDraftsFrom, refreshSession]);

  const runTest = useCallback(async () => {
    setTesting(true);
    setTest(null);
    try {
      const res = await fetch('/api/settings/system/test-livekit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: lk.url.trim(), apiKey: lk.apiKey.trim(), apiSecret: lk.apiSecret.trim() }),
      });
      const json = await readJson(res);
      setTest(json);
      if (json.field) setFieldError({ section: 'livekit', field: json.field, message: json.error });
    } catch (err) {
      setTest({ ok: false, latencyMs: 0, error: err instanceof Error ? err.message : 'Test başarısız.' });
    } finally {
      setTesting(false);
    }
  }, [lk]);

  // Ctrl/Cmd+S → aktif bölümü kaydet
  const activeDirty = panel === 'livekit' || panel === 'access' || panel === 'mail' ? dirtyMap[panel] : false;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return;
      if (panel !== 'livekit' && panel !== 'access' && panel !== 'mail') return;
      e.preventDefault();
      if (activeDirty && !saving) saveSection(panel);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, activeDirty, saving, saveSection]);

  // ── Yetkili erişim yardımcıları ──────────────────────────────────────────
  const addEmail = () => {
    const e = ac.input.trim().toLowerCase();
    if (!e) return;
    if (!EMAIL_RE.test(e)) { setFieldError({ section: 'access', field: 'input', message: 'Geçerli bir e-posta adresi girin.' }); return; }
    if (e === overview.rootCommanderEmail) { setFieldError({ section: 'access', field: 'input', message: 'Site sahibi zaten her zaman yetkilidir.' }); return; }
    if (ac.emails.includes(e)) { setFieldError({ section: 'access', field: 'input', message: 'Bu adres zaten listede.' }); return; }
    setFieldError(null);
    setAc({ emails: [...ac.emails, e], input: '' });
  };

  const removeEmail = (e: string) => {
    if (e === currentUserEmail) { setPendingRemove(e); return; }
    setAc(prev => ({ ...prev, emails: prev.emails.filter(x => x !== e) }));
  };

  const errFor = (section: SectionKey, field: string) =>
    fieldError && fieldError.section === section && fieldError.field === field ? fieldError.message : null;

  const dbOk = overview.adminDbConnected;
  const quotaFull = /RESOURCE_EXHAUSTED|kota/i.test(overview.adminDbError || '');
  const isRoot = currentUserEmail === overview.rootCommanderEmail;

  return (
    <div className="sys-page">
      <div className="sys-inner">
        {/* Başlık */}
        <header className="sys-head">
          <div className="sys-head-icon"><ShieldCheck size={24} /></div>
          <div className="sys-head-text">
            <h1>Sistem Ayarları</h1>
            <p>Projenin çalışma zamanı yapılandırması veritabanından yönetilir. Değişiklikler anında sunucuya, en geç 30 sn içinde tüm örneklere yansır.</p>
          </div>
          <div className="sys-head-actions">
            <span className={`sys-pill ${dbOk ? 'ok' : 'danger'}`}>
              <Database size={12} /> {dbOk ? 'Firestore bağlı' : 'Firestore bağlantı hatası'}
            </span>
            <button type="button" className="sys-icon-btn" onClick={reload} disabled={reloading} aria-label="Ayarları yenile" title="Ayarları yenile">
              {reloading ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
            </button>
          </div>
        </header>

        {!dbOk && (
          <div className="sys-alert danger">
            <AlertTriangle size={16} />
            <div>
              <strong>Firestore&apos;a ulaşılamıyor.</strong>{' '}
              {overview.mirrorAvailable
                ? 'LiveKit bilgilerini yine de değiştirebilirsin: kayıt yedek depoya yazılır, hemen geçerli olur ve Firestore düzelince oraya da işlenir.'
                : 'Yedek depo da bu ortamda yok (yalnızca Netlify üzerinde çalışır); kayıt denenir ama başarısız olabilir.'}
              {overview.adminDbError && <><br /><span style={{ opacity: 0.9 }}>Neden: {overview.adminDbError}</span></>}
              {!quotaFull && <><br />Kontrol: Netlify → Environment variables → <code>FIREBASE_CLIENT_EMAIL</code> ve <code>FIREBASE_PRIVATE_KEY</code> (tırnaksız, <code>-----BEGIN PRIVATE KEY-----</code> ile başlamalı). Değiştirdikten sonra yeniden deploy gerekir.</>}
            </div>
          </div>
        )}

        <div className="sys-layout">
          {/* Sol gezinme */}
          <nav className="sys-nav" aria-label="Ayar bölümleri">
            {PANELS.map(p => {
              const dirty = (p.key === 'livekit' || p.key === 'access' || p.key === 'mail') && dirtyMap[p.key];
              return (
                <button
                  key={p.key}
                  type="button"
                  className={`sys-nav-item ${panel === p.key ? 'active' : ''}`}
                  onClick={() => setPanel(p.key)}
                  aria-current={panel === p.key ? 'page' : undefined}
                >
                  <span className="sys-nav-icon">{p.icon}</span>
                  <span className="sys-nav-text">
                    <span className="sys-nav-label">{p.label}{dirty && <i className="sys-dirty-dot" title="Kaydedilmemiş değişiklik" />}</span>
                    <span className="sys-nav-desc">{p.desc}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* İçerik */}
          <div className="sys-content">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={panel}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {panel === 'livekit' && (
                  <SectionCard
                    title="LiveKit Bağlantısı"
                    desc="Sesli odaların bağlandığı sunucu. URL istemciye gönderilir; API Key ve Secret yalnızca sunucuda token üretmek ve katılımcı yönetmek için kullanılır."
                    icon={<Radio size={18} />}
                    meta={overview.livekit}
                    footer={
                      <>
                        <button type="button" className="btn btn-ghost" onClick={runTest} disabled={testing}>
                          {testing ? <Loader2 size={15} className="spin" /> : <Activity size={15} />}
                          Bağlantıyı Test Et
                        </button>
                        <SaveButton dirty={lkDirty} saving={saving === 'livekit'} onClick={() => saveSection('livekit')} />
                      </>
                    }
                  >
                    <Field label="Sunucu URL" hint="wss:// ile başlayan LiveKit Cloud veya kendi sunucunuzun adresi." error={errFor('livekit', 'url')}>
                      <input
                        className="input sys-input mono"
                        type="url"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="wss://proje-xxxx.livekit.cloud"
                        value={lk.url}
                        onChange={e => { setLk({ ...lk, url: e.target.value }); setTest(null); }}
                      />
                    </Field>
                    <div className="sys-grid-2">
                      <Field label="API Key" error={errFor('livekit', 'apiKey')}>
                        <input
                          className="input sys-input mono"
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="APIxxxxxxxxxxxx"
                          value={lk.apiKey}
                          onChange={e => { setLk({ ...lk, apiKey: e.target.value }); setTest(null); }}
                        />
                      </Field>
                      <Field
                        label="API Secret"
                        hint={!overview.livekit.known ? 'Kayıtlı secret şu an okunamıyor; yeni hesabın secret değerini girin.' : overview.livekit.hasApiSecret ? `Kayıtlı: ${overview.livekit.apiSecretMasked} · değiştirmeyeceksen boş bırak` : 'Henüz kayıtlı secret yok.'}
                        error={errFor('livekit', 'apiSecret')}
                      >
                        <div className="sys-secret">
                          <input
                            className="input sys-input mono"
                            type={showSecret ? 'text' : 'password'}
                            autoComplete="new-password"
                            spellCheck={false}
                            placeholder={overview.livekit.known && overview.livekit.hasApiSecret ? '•••••••••••• (değişmeyecek)' : 'Secret girin'}
                            value={lk.apiSecret}
                            onChange={e => { setLk({ ...lk, apiSecret: e.target.value }); setTest(null); }}
                          />
                          <button type="button" className="sys-secret-toggle" onClick={() => setShowSecret(s => !s)} aria-label={showSecret ? 'Gizle' : 'Göster'}>
                            {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </Field>
                    </div>

                    <AnimatePresence>
                      {test && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className={`sys-test ${test.ok ? 'ok' : 'fail'}`}
                          role="status"
                        >
                          {test.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                          <div>
                            {test.ok ? (
                              <>
                                <strong>Bağlantı başarılı</strong> · {test.latencyMs} ms · {test.roomCount ?? 0} aktif oda · {test.activeParticipants ?? 0} katılımcı
                                {lkDirty && <span className="sys-test-note">Bu değerler henüz kaydedilmedi.</span>}
                              </>
                            ) : (
                              <><strong>Bağlantı başarısız</strong> · {test.error}</>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </SectionCard>
                )}

                {panel === 'access' && (
                  <SectionCard
                    title="Süper Komutanlar"
                    desc="Bu hesaplar tüm kulelerde GENERAL yetkisine ve bu sistem konsoluna erişime sahiptir. Site sahibi kaldırılamaz."
                    icon={<Users size={18} />}
                    meta={overview.access}
                    footer={<SaveButton dirty={acDirty} saving={saving === 'access'} disabled={!overview.access.known} onClick={() => saveSection('access')} />}
                  >
                    <ul className="sys-list">
                      <li className="sys-list-item root">
                        <span className="sys-avatar root"><Crown size={14} /></span>
                        <span className="sys-list-text">
                          <span className="sys-list-main mono">{overview.rootCommanderEmail}</span>
                          <span className="sys-list-sub">Site sahibi · ortam değişkeninden (bootstrap) · kaldırılamaz</span>
                        </span>
                        <span className="sys-pill muted"><Lock size={11} /> Kilitli</span>
                      </li>
                      {ac.emails.map(e => (
                        <li key={e} className="sys-list-item">
                          <span className="sys-avatar">{e.slice(0, 2).toUpperCase()}</span>
                          <span className="sys-list-text">
                            <span className="sys-list-main mono">{e}{e === currentUserEmail && <em> (sen)</em>}</span>
                            <span className="sys-list-sub">
                              {overview.access.superCommanderEmails.includes(e) ? 'Süper komutan' : 'Eklenecek — kaydedilmedi'}
                            </span>
                          </span>
                          <button type="button" className="sys-icon-btn danger" onClick={() => removeEmail(e)} aria-label={`${e} adresini kaldır`} title="Kaldır">
                            <Trash2 size={14} />
                          </button>
                        </li>
                      ))}
                      {ac.emails.length === 0 && (
                        <li className="sys-list-empty">Henüz ek süper komutan yok. Aşağıdan bir e-posta ekleyin.</li>
                      )}
                    </ul>

                    <Field label="Yeni süper komutan" error={errFor('access', 'input') || errFor('access', 'superCommanderEmails')}>
                      <div className="sys-inline">
                        <input
                          className="input sys-input"
                          type="email"
                          autoComplete="off"
                          placeholder="ornek@eposta.com"
                          value={ac.input}
                          onChange={e => { setAc({ ...ac, input: e.target.value }); if (fieldError?.section === 'access') setFieldError(null); }}
                          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addEmail(); } }}
                        />
                        <button type="button" className="btn btn-ghost" onClick={addEmail} disabled={!ac.input.trim()}>
                          <Plus size={15} /> Ekle
                        </button>
                      </div>
                    </Field>

                    <div className="sys-note">
                      <Info size={14} />
                      <span>
                        Eklenen hesaplar sunucuda hemen, tarayıcılarda ise oturum yenilendiğinde (en geç birkaç dakika) yetkili görünür.
                        {!isRoot && ' Kendi yetkinizi yalnızca site sahibi kaldırabilir.'}
                      </span>
                    </div>
                  </SectionCard>
                )}

                {panel === 'mail' && (
                  <SectionCard
                    title="E-posta ile Giriş (OTP)"
                    desc="Giriş kodları Resend üzerinden gönderilir. Anahtar tanımlı değilse kod yalnızca sunucu günlüğüne yazılır (geliştirme modu)."
                    icon={<Mail size={18} />}
                    meta={overview.mail}
                    footer={<SaveButton dirty={mlDirty} saving={saving === 'mail'} disabled={!overview.mail.known} onClick={() => saveSection('mail')} />}
                  >
                    <div className="sys-grid-2">
                      <Field label="Gönderen adı" error={errFor('mail', 'fromName')}>
                        <input className="input sys-input" value={ml.fromName} maxLength={60} onChange={e => setMl({ ...ml, fromName: e.target.value })} placeholder="Ses Kulesi" />
                      </Field>
                      <Field label="Gönderen e-posta" hint="Resend'de doğrulanmış bir alan adına ait olmalı." error={errFor('mail', 'fromAddress')}>
                        <input className="input sys-input mono" type="email" value={ml.fromAddress} onChange={e => setMl({ ...ml, fromAddress: e.target.value })} placeholder="noreply@seskulesi.com" />
                      </Field>
                    </div>
                    <Field
                      label="Resend API anahtarı"
                      hint={overview.mail.hasResendApiKey ? `Kayıtlı: ${overview.mail.resendApiKeyMasked} · değiştirmeyeceksen boş bırak` : 'Tanımsız — OTP e-postaları gönderilmiyor.'}
                      error={errFor('mail', 'resendApiKey')}
                    >
                      <div className="sys-inline">
                        <div className="sys-secret" style={{ flex: 1 }}>
                          <input
                            className="input sys-input mono"
                            type={showMailKey ? 'text' : 'password'}
                            autoComplete="new-password"
                            spellCheck={false}
                            placeholder={ml.clearKey ? 'Kaydedince kaldırılacak' : 're_xxxxxxxxxxxxxxxx'}
                            value={ml.resendApiKey}
                            disabled={ml.clearKey}
                            onChange={e => setMl({ ...ml, resendApiKey: e.target.value })}
                          />
                          <button type="button" className="sys-secret-toggle" onClick={() => setShowMailKey(s => !s)} aria-label={showMailKey ? 'Gizle' : 'Göster'}>
                            {showMailKey ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        {overview.mail.hasResendApiKey && (
                          <button
                            type="button"
                            className={`btn ${ml.clearKey ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => setMl({ ...ml, clearKey: !ml.clearKey, resendApiKey: '' })}
                            title={ml.clearKey ? 'Kaldırmaktan vazgeç' : 'Anahtarı kaldır (geliştirme moduna dön)'}
                          >
                            {ml.clearKey ? <><X size={15} /> Vazgeç</> : <><Trash2 size={15} /> Kaldır</>}
                          </button>
                        )}
                      </div>
                    </Field>
                    <div className="sys-status-row">
                      <span className={`sys-pill ${overview.mail.hasResendApiKey ? 'ok' : 'warn'}`}>
                        {overview.mail.hasResendApiKey ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                        {overview.mail.hasResendApiKey ? 'Gönderim etkin' : 'Geliştirme modu (günlüğe yazılır)'}
                      </span>
                    </div>
                  </SectionCard>
                )}

                {panel === 'core' && (
                  <SectionCard
                    title="Çekirdek Yapılandırma"
                    desc="Veritabanına ulaşmak ve oturum açmak için gereken değerler. Bunlar tanım gereği veritabanında tutulamaz; barındırma ortamında (Netlify) env olarak kalır. Burada yalnızca tanımlı olup olmadıkları görünür."
                    icon={<Server size={18} />}
                  >
                    <ul className="sys-list">
                      {overview.core.map(c => (
                        <li key={c.key} className="sys-list-item">
                          <span className={`sys-avatar ${c.present ? 'ok' : 'danger'}`}>
                            {c.present ? <CheckCircle2 size={14} /> : <X size={14} />}
                          </span>
                          <span className="sys-list-text">
                            <span className="sys-list-main">{c.label}</span>
                            <span className="sys-list-sub mono">{c.key}{c.publicValue ? ` · ${c.publicValue}` : ''}</span>
                          </span>
                          <span className={`sys-pill ${c.present ? 'ok' : 'danger'}`}>{c.present ? 'Tanımlı' : 'Eksik'}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="sys-note">
                      <KeyRound size={14} />
                      <span>Site sahibinin e-postası isteğe bağlı olarak <code>NEXT_PUBLIC_ROOT_COMMANDER_EMAIL</code> ile değiştirilebilir; şu an: <code>{overview.rootCommanderEmail}</code>.</span>
                    </div>
                  </SectionCard>
                )}

                {panel === 'audit' && (
                  <SectionCard
                    title="Değişiklik Günlüğü"
                    desc="Bu konsoldan yapılan her kayıt burada izlenir. Gizli değerler günlüğe yazılmaz; yalnızca hangi alanların değiştiği tutulur."
                    icon={<ScrollText size={18} />}
                  >
                    <AuditList entries={overview.audit} />
                  </SectionCard>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {pendingRemove && (
          <ConfirmLeaveModal
            title="Kendi Yetkini Kaldırıyorsun"
            description="Bu hesabı listeden çıkarırsan kaydettikten sonra bu sayfaya erişimin kalkar. Devam etmek istediğine emin misin?"
            onCancel={() => setPendingRemove(null)}
            onConfirm={() => {
              const e = pendingRemove;
              setPendingRemove(null);
              setAc(prev => ({ ...prev, emails: prev.emails.filter(x => x !== e) }));
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Alt bileşenler ─────────────────────────────────────────────────────────

function SectionCard({
  title, desc, icon, meta, footer, children,
}: {
  title: string;
  desc: string;
  icon: React.ReactNode;
  meta?: { source: SettingsSource; updatedAt: string | null; updatedBy: string | null };
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const src = meta ? SOURCE_LABEL[meta.source] : null;
  return (
    <section className="sys-card">
      <header className="sys-card-head">
        <div className="sys-card-icon">{icon}</div>
        <div className="sys-card-text">
          <h2>{title}</h2>
          <p>{desc}</p>
        </div>
        {meta && src && (
          <div className="sys-card-meta">
            <span className={`sys-pill ${src.tone}`}>
              {meta.source === 'database' ? <Database size={11} /> : <Server size={11} />} {src.text}
            </span>
            {meta.updatedAt && (
              <span className="sys-card-stamp" title={meta.updatedBy || undefined}>
                {formatDate(meta.updatedAt)}{meta.updatedBy ? ` · ${meta.updatedBy}` : ''}
              </span>
            )}
          </div>
        )}
      </header>
      <div className="sys-card-body">{children}</div>
      {footer && <footer className="sys-card-foot">{footer}</footer>}
    </section>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: React.ReactNode }) {
  return (
    <label className={`sys-field ${error ? 'has-error' : ''}`}>
      <span className="sys-field-label">{label}</span>
      {children}
      {error ? <span className="sys-field-error" role="alert"><AlertTriangle size={12} /> {error}</span>
        : hint ? <span className="sys-field-hint">{hint}</span> : null}
    </label>
  );
}

function SaveButton({ dirty, saving, disabled, onClick }: { dirty: boolean; saving: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`btn sys-save ${dirty ? 'btn-primary' : 'sys-save-idle'}`} onClick={onClick} disabled={disabled || saving || !dirty} title="Ctrl/⌘ + S">
      {saving ? <Loader2 size={15} className="spin" /> : dirty ? <Save size={15} /> : <CheckCircle2 size={15} />}
      {dirty ? 'Kaydet' : 'Kaydedildi'}
    </button>
  );
}

function AuditList({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) {
    return <p className="sys-list-empty">Henüz kayıt yok. İlk kaydınızla birlikte günlük oluşmaya başlar.</p>;
  }
  return (
    <ol className="sys-audit">
      {entries.map(a => {
        const p = PANELS.find(x => x.key === a.section);
        return (
          <li key={a.id} className="sys-audit-item">
            <span className="sys-audit-icon">{p?.icon}</span>
            <div className="sys-audit-text">
              <div className="sys-audit-line">
                <strong>{p?.label || a.section}</strong>
                <span className="sys-audit-summary">{a.summary}</span>
              </div>
              <div className="sys-audit-sub">
                <span className="mono">{a.actorEmail}</span> · {formatDate(a.at)}
                {a.changedFields.length > 0 && <> · <span className="mono">{a.changedFields.join(', ')}</span></>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
