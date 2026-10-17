'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Save, ShieldCheck } from 'lucide-react';

interface SettingsDraft {
  url: string;
  apiKey: string;
  hasApiSecret: boolean;
  isSavedInDatabase: boolean;
}

export default function LiveKitSettingsForm() {
  const [draft, setDraft] = useState<SettingsDraft>({
    url: '',
    apiKey: '',
    hasApiSecret: false,
    isSavedInDatabase: false,
  });
  const [apiSecret, setApiSecret] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/settings/livekit')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'LiveKit ayarları alınamadı.');
        setDraft(result);
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'LiveKit ayarları alınamadı.');
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');

    try {
      const response = await fetch('/api/settings/livekit', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, apiSecret }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'LiveKit ayarları kaydedilemedi.');

      setDraft((current) => ({ ...current, hasApiSecret: true, isSavedInDatabase: true }));
      setApiSecret('');
      setMessage('LiveKit ayarları veritabanına kaydedildi.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'LiveKit ayarları kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    width: '100%',
    padding: '12px 14px',
    borderRadius: 10,
    border: '1px solid var(--border-default)',
    background: 'var(--bg-secondary)',
    color: 'var(--text-primary)',
    fontSize: 14,
  };

  if (loading) {
    return (
      <main style={{ padding: 32, color: 'var(--text-secondary)' }}>
        <Loader2 size={20} className="animate-spin" /> Ayarlar yükleniyor...
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 680, margin: '0 auto', padding: '40px 24px' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <ShieldCheck size={26} color="var(--accent-primary)" />
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>LiveKit bağlantı ayarları</h1>
          <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)' }}>
            Bu sayfa yalnızca Süper Komutan hesabına açıktır.
          </p>
        </div>
      </header>

      <form
        onSubmit={handleSubmit}
        style={{
          display: 'grid',
          gap: 18,
          padding: 24,
          borderRadius: 16,
          border: '1px solid var(--border-default)',
          background: 'var(--bg-surface)',
        }}
      >
        <label style={{ display: 'grid', gap: 8, color: 'var(--text-secondary)', fontSize: 13 }}>
          LiveKit URL
          <input
            required
            type="url"
            autoComplete="url"
            placeholder="wss://proje.livekit.cloud"
            value={draft.url}
            onChange={(event) => setDraft({ ...draft, url: event.target.value })}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'grid', gap: 8, color: 'var(--text-secondary)', fontSize: 13 }}>
          API Key
          <input
            required
            autoComplete="off"
            value={draft.apiKey}
            onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
            style={inputStyle}
          />
        </label>

        <label style={{ display: 'grid', gap: 8, color: 'var(--text-secondary)', fontSize: 13 }}>
          API Secret {draft.hasApiSecret && '(değiştirmeyeceksen boş bırak)'}
          <input
            required={!draft.hasApiSecret}
            type="password"
            autoComplete="new-password"
            value={apiSecret}
            onChange={(event) => setApiSecret(event.target.value)}
            style={inputStyle}
          />
        </label>

        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 12 }}>
          {draft.isSavedInDatabase
            ? 'Ayarlar Firestore’da kayıtlı.'
            : 'Henüz Firestore kaydı yok. Kaydedince uygulama bu ayarları kullanır.'}
          {' '}API Secret güvenlik için form dışında gösterilmez.
        </p>

        {error && <p role="alert" style={{ margin: 0, color: 'var(--color-danger)' }}>{error}</p>}
        {message && <p role="status" style={{ margin: 0, color: 'var(--color-success)' }}>{message}</p>}

        <button
          type="submit"
          disabled={saving}
          className="btn btn-primary"
          style={{ justifySelf: 'start', display: 'inline-flex', alignItems: 'center', gap: 8 }}
        >
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          Ayarları Kaydet
        </button>
      </form>
    </main>
  );
}
