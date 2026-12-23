'use client';

import { useState, useEffect } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { RankBadge } from '@/components/ui/RankBadge';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { 
  User, Headphones, Monitor, Save, ShieldCheck, 
  LogOut, Hash, Mail, Loader2,
  CheckCircle2, AlertCircle, Terminal,
  Copy, Check, Gamepad2, ExternalLink, RefreshCw, Radio
} from 'lucide-react';
import { isNicknameUnique, updateUserNickname, updateUserSettings, updateUserStatus, validateNickname } from '@/lib/user';
import { isPremiumUser } from '@/lib/roles';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldAlert, Sparkles, Mic, Volume2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { getSteamPresence } from '@/lib/steam';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { SteamGamePresence, UserSettings, UserStatus } from '@/types';
import type { ReactNode, MouseEvent } from 'react';

type Tab = 'hesap' | 'ses' | 'gorunum' | 'steam';

export default function ProfilePage() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { audioInputs, audioOutputs, refreshDevices } = useVoiceGlobal();
  const [activeTab, setActiveTab] = useState<Tab>('hesap');
  const [loading, setLoading] = useState(false);
  const isPremium = isPremiumUser(session?.user?.email, session?.user?.isPremium);

  // Form States
  const [nickname, setNickname] = useState('');
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [settings, setSettings] = useState<UserSettings>(session?.user?.settings || {
    noiseSuppression: true,
    inputVolume: 100,
    outputVolume: 100,
    pushToTalk: false,
    theme: 'dark',
    steamId: '',
    showSteamPresence: true,
  });
  const [userStatus, setUserStatus] = useState<string>(
    session?.user && 'status' in session.user && typeof session.user.status === 'string'
      ? session.user.status
      : 'online'
  );

  // Steam form states
  const [steamInput, setSteamInput] = useState('');
  const [showSteamPresence, setShowSteamPresence] = useState(true);
  const [steamPreview, setSteamPreview] = useState<SteamGamePresence | null>(null);
  const [testingSteam, setTestingSteam] = useState(false);

  useEffect(() => {
    if (session?.user?.nickname) {
      setNickname(session.user.nickname);
    }
    if (session?.user?.settings) {
      setSettings(session.user.settings);
      setSteamInput(session.user.settings.steamId || '');
      setShowSteamPresence(session.user.settings.showSteamPresence !== false);
    }
    if (session?.user && 'status' in session.user && typeof session.user.status === 'string') {
      setUserStatus(session.user.status);
    }

    const userId = session?.user?.id || session?.user?.email;
    if (!userId || userId.startsWith('guest_')) return;
    if (!db) return;

    const userRef = doc(db, 'users', userId);
    const unsub = onSnapshot(userRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.status) {
          setUserStatus(data.status);
        }
        if (data.settings) {
          setSettings(data.settings);
        }
      }
    });

    return () => unsub();
  }, [session]);

  // Nickname Uniqueness Check
  useEffect(() => {
    const nick = nickname.trim();
    if (!nick || nick === session?.user?.nickname) {
      setAvailability('idle');
      return;
    }

    const validation = validateNickname(nick);
    if (!validation.isValid) {
      setAvailability('idle');
      return;
    }

    setAvailability('checking');
    const timer = setTimeout(async () => {
      const isUnique = await isNicknameUnique(nick, session?.user?.id);
      setAvailability(isUnique ? 'available' : 'taken');
    }, 500);

    return () => clearTimeout(timer);
  }, [nickname, session]);

  const handleSaveNickname = async () => {
    if (!isPremium) {
      toast.error('Takma ad değişikliği Premium bir özelliktir.');
      return;
    }
    const validation = validateNickname(nickname);
    if (!validation.isValid) {
      toast.error(validation.error || 'Lütfen geçerli ve kullanılmayan bir takma ad seçin.');
      return;
    }

    if (availability !== 'available' && nickname !== session?.user?.nickname) {
      toast.error('Bu takma ad müsait değil.');
      return;
    }

    setLoading(true);
    try {
      await updateUserNickname(session!.user.id, nickname);
      await update({ nickname });
      toast.success('Takma adınız başarıyla güncellendi.');
      setAvailability('idle');
    } catch (err) {
      toast.error('Güncelleme sırasında bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const handleTestSteam = async () => {
    if (!steamInput.trim()) {
      toast.error('Lütfen bir Steam ID veya profil linki girin.');
      return;
    }
    setTestingSteam(true);
    try {
      const res = await getSteamPresence(steamInput.trim());
      setSteamPreview(res);
      if (res?.personaName) {
        toast.success(`Steam profili doğrulandı: ${res.personaName}`);
      } else {
        toast.info('Steam profili sorgulandı. Profilinizin herkese açık olduğundan emin olun.');
      }
    } catch {
      toast.error('Steam profili sorgulanamadı.');
    } finally {
      setTestingSteam(false);
    }
  };

  const handleSaveSteam = async () => {
    if (!session?.user?.id) return;
    const newSettings = {
      ...settings,
      steamId: steamInput.trim(),
      showSteamPresence: showSteamPresence,
    };
    setSettings(newSettings);
    await handleSaveSettings(newSettings);
  };

  const handleSaveSettings = async (newSettings: Partial<UserSettings>) => {
    if (!session?.user?.id) return;
    setLoading(true);
    try {
      await updateUserSettings(session.user.id, newSettings);
      await update({ settings: newSettings });
      toast.success('Ayarlar kaydedildi.');
    } catch (err) {
      toast.error('Ayarlar kaydedilemedi.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (status: string) => {
    if (!session?.user?.id) return;
    if (!db) {
      toast.error('Firebase bağlantısı kullanılamıyor.');
      return;
    }
    setLoading(true);
    try {
      const { doc, updateDoc } = await import('firebase/firestore');
      await updateDoc(doc(db, 'users', session.user.id), { status });
      await update({ status });
      setUserStatus(status);
      toast.success(`Durumunuz '${status.toUpperCase()}' olarak güncellendi.`);
    } catch (err) {
      toast.error('Durum güncellenemedi.');
    } finally {
      setLoading(false);
    }
  };

  if (!session) return null;

  return (
    <div style={{ padding: '40px 24px', maxWidth: 1000, margin: '0 auto', minHeight: '100%' }}>
      <div style={{ marginBottom: 40, display: 'flex', alignItems: 'center', gap: 24 }}>
        <div style={{ 
          width: 100, height: 100, borderRadius: 24, overflow: 'hidden',
          border: '3px solid var(--accent-primary)',
          boxShadow: '0 20px 40px rgba(249,21,21,0.15)'
        }}>
          <UserAvatar seed={session.user.id || session.user.email || session.user.name || '?'} email={session.user.email} size={100} />
        </div>
        <div>
          <h1 style={{ fontSize: 32, fontWeight: 900, marginBottom: 4 }}>Profil Ayarları</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 16 }}>Hesabını ve tercihlerini buradan yönetebilirsin.</p>
        </div>
      </div>

      <div className="profile-layout">
        {/* Navigation Sidebar */}
        <div style={{ width: '100%', maxWidth: 280, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <TabButton 
            active={activeTab === 'hesap'} 
            onClick={() => setActiveTab('hesap')} 
            icon={<User size={18} />} 
            label="Hesap Bilgileri" 
          />
          <TabButton 
            active={activeTab === 'ses'} 
            onClick={() => setActiveTab('ses')} 
            icon={<Headphones size={18} />} 
            label="Ses & Görüntü" 
          />
          <TabButton 
            active={activeTab === 'gorunum'} 
            onClick={() => setActiveTab('gorunum')} 
            icon={<Monitor size={18} />} 
            label="Görünüm" 
          />
          <TabButton 
            active={activeTab === 'steam'} 
            onClick={() => {
              setActiveTab('steam');
              if (steamInput.trim() && !steamPreview) {
                getSteamPresence(steamInput.trim()).then(setSteamPreview);
              }
            }} 
            icon={<Gamepad2 size={18} />} 
            label="Steam & Oyunlar" 
          />
          
          <div style={{ marginTop: 24, padding: '0 12px' }}>
            <button 
              onClick={() => signOut({ callbackUrl: '/' })}
              style={{ 
                width: '100%', padding: '12px', borderRadius: 12, 
                display: 'flex', alignItems: 'center', gap: 12,
                color: '#EF4444', fontWeight: 600, background: 'rgba(239, 68, 68, 0.05)',
                border: '1px solid rgba(239, 68, 68, 0.1)', cursor: 'pointer'
              }}
            >
              <LogOut size={18} /> Çıkış Yap
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div style={{ flex: 1 }}>
          <div className="glass" style={{ padding: 40, borderRadius: 24, border: '1px solid var(--border-subtle)', background: 'var(--bg-surface)' }}>
            <AnimatePresence mode="wait">
              {activeTab === 'hesap' && (
                <motion.div 
                  key="account"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                >
                  <SectionTitle icon={<ShieldCheck size={20} />} title="Hesap Bilgileri" />
                  
                  <div style={{ display: 'grid', gap: 24 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 24 }}>
                      <InfoCard icon={<Mail size={16} />} label="E-posta" value={session.user.email || 'N/A'} />
                      <InfoCard icon={<Hash size={16} />} label="Benzersiz ID" value={session.user.uniqueId || 'N/A'} isCopyable />
                    </div>

                    <RankBadge userId={session.user.id || session.user.email} email={session.user.email} variant="card" />

                    <div style={{ height: 1, background: 'var(--border-subtle)', margin: '12px 0' }} />

                    <div>
                      <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 16, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        Durum Tercihi
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                        {[
                          { id: 'online', label: 'Çevrimiçi', color: '#10B981', icon: '🟢' },
                          { id: 'away', label: 'Uzakta', color: '#F59E0B', icon: '🟡' },
                          { id: 'spy', label: 'Casus', color: '#8B5CF6', icon: '🟣' },
                        ].map((s) => (
                          <button
                            key={s.id}
                            onClick={() => handleUpdateStatus(s.id)}
                            disabled={loading}
                            style={{
                              padding: '16px',
                              borderRadius: '16px',
                              background: userStatus === s.id ? 'var(--bg-active)' : 'var(--bg-elevated)',
                              border: `2px solid ${userStatus === s.id ? s.color : 'transparent'}`,
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: 8,
                              transition: 'all 0.2s ease',
                              opacity: loading ? 0.6 : 1
                            }}
                          >
                            <span style={{ fontSize: 20 }}>{s.icon}</span>
                            <span style={{ fontSize: 13, fontWeight: 800, color: userStatus === s.id ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{s.label}</span>
                          </button>
                        ))}
                      </div>
                      <p style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 16, lineHeight: 1.5 }}>
                        * <strong>Casus</strong> modu topluluk içinde sizi özel bir renkle gösterir. <strong>Uzakta</strong> modu ise otomatik olarak devreye girebilir.
                      </p>
                    </div>

                    <div style={{ height: 1, background: 'var(--border-subtle)', margin: '12px 0' }} />

                    <div>
                      <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        Takma Ad (Nickname)
                      </label>
                      <div style={{ display: 'flex', gap: 12 }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                          <div style={{ position: 'absolute', left: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
                             <Terminal size={18} color="var(--text-muted)" />
                          </div>
                          <input 
                            type="text"
                            value={nickname}
                            onChange={(e) => setNickname(e.target.value)}
                            disabled={!isPremium}
                            className="input"
                            style={{ 
                              paddingLeft: 48, 
                              height: 52, 
                              borderRadius: 14, 
                              fontSize: 16, 
                              border: availability === 'taken' ? '1px solid #EF4444' : (availability === 'available' ? '1px solid #10B981' : undefined),
                              backgroundColor: isPremium ? 'var(--bg-elevated)' : 'rgba(255,255,255,0.02)',
                              color: isPremium ? 'var(--text-primary)' : 'var(--text-muted)',
                              cursor: isPremium ? 'text' : 'not-allowed'
                            }}
                          />
                          <div style={{ position: 'absolute', right: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center' }}>
                            {availability === 'checking' && <Loader2 className="spin" size={16} color="var(--accent-primary)" />}
                            {availability === 'available' && <CheckCircle2 size={18} color="#10B981" />}
                            {availability === 'taken' && <AlertCircle size={18} color="#EF4444" />}
                          </div>
                        </div>
                        <button 
                          onClick={handleSaveNickname}
                          disabled={loading || !isPremium || (availability !== 'available' && nickname !== session.user.nickname)}
                          className="btn btn-primary"
                          style={{ 
                            minWidth: 120, 
                            height: 52, 
                            borderRadius: 14, 
                            fontWeight: 800,
                            background: isPremium ? 'var(--accent-primary)' : 'var(--bg-elevated)',
                            color: isPremium ? '#fff' : 'var(--text-muted)',
                            cursor: isPremium ? 'pointer' : 'not-allowed',
                            opacity: (!isPremium || loading) ? 0.5 : 1
                          }}
                        >
                          {loading ? <Loader2 className="spin" size={20} /> : 'Güncelle'}
                        </button>
                      </div>
                      
                      {!isPremium && (
                        <div style={{
                          margin: '8px 0 16px',
                          padding: '12px 16px',
                          background: 'rgba(245,158,11,0.05)',
                          border: '1px solid rgba(245,158,11,0.2)',
                          borderRadius: 12,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          color: 'var(--accent-primary)'
                        }}>
                          <Sparkles size={16} />
                          <span style={{ fontSize: 13, fontWeight: 700 }}>Takma ad değişikliği Premium bir özelliktir. 💎</span>
                        </div>
                      )}
                      {availability === 'taken' && <p style={{ color: '#EF4444', fontSize: 12, marginTop: 8, fontWeight: 500 }}>Bu takma ad maalesef kullanımda.</p>}
                      
                      <div style={{ 
                        marginTop: 16, 
                        padding: '12px 16px', 
                        background: 'rgba(245,158,11,0.05)', 
                        border: '1px solid rgba(245,158,11,0.1)', 
                        borderRadius: 12 
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, color: 'var(--accent-primary)' }}>
                          <ShieldAlert size={14} />
                          <span style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase' }}>Takma Ad Kuralları</span>
                        </div>
                        <ul style={{ padding: 0, margin: 0, listStyle: 'none', fontSize: 12, color: 'var(--text-muted)', display: 'grid', gap: 4 }}>
                          <li>• 2-32 karakter arası uzunluk</li>
                          <li>• Küfür ve taklit (admin/staff) yasaktır</li>
                          <li>• Unicode serbest (Uyarı: Bazı sistemlerde sorun çıkabilir)</li>
                        </ul>
                      </div>
                      
                      <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: 12 }}>Takma adınız Ses Kulesi topluluğu içerisinde görünen isminizdir.</p>
                    </div>

                    {/* Çevrimiçi Durum Seçimi */}
                    <div style={{ marginTop: 24, padding: '24px', background: 'rgba(255,255,255,0.02)', borderRadius: 20, border: '1px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                        <div style={{
                          width: 10, height: 10, borderRadius: '50%',
                          background: userStatus === 'spy' || userStatus === 'invisible' ? '#A855F7' :
                                      userStatus === 'dnd' ? '#EF4444' :
                                      userStatus === 'away' ? '#F59E0B' : '#10B981',
                          boxShadow: `0 0 10px ${
                            userStatus === 'spy' || userStatus === 'invisible' ? '#A855F7AA' :
                            userStatus === 'dnd' ? '#EF4444AA' :
                            userStatus === 'away' ? '#F59E0BAA' : '#10B981AA'
                          }`,
                        }} />
                        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                          Çevrimiçi Durum Tercihi
                        </span>
                      </div>
                      <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '0 0 16px 0' }}>
                        Kulenin ve arkadaşlarınızın sizi hangi durumda göreceğini belirleyin.
                      </p>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                        {[
                          { id: 'online', label: 'Çevrimiçi', desc: 'Aktif ve odalara katılabilir', color: '#10B981' },
                          { id: 'away', label: 'Uzakta', desc: 'Boşta veya meşgul görünür', color: '#F59E0B' },
                          { id: 'dnd', label: 'Rahatsız Etmeyin', desc: 'Meşgul, bildirimler sessizde', color: '#EF4444' },
                          { id: 'spy', label: 'Görünmez (Casus)', desc: 'Çevrimdışı görünür, odalara girebilir', color: '#A855F7' },
                        ].map((st) => {
                          const isSelected = userStatus === st.id || (st.id === 'spy' && userStatus === 'invisible');
                          return (
                            <div
                              key={st.id}
                              onClick={async () => {
                                setUserStatus(st.id);
                                const uid = session?.user?.id || session?.user?.email;
                                if (uid && !uid.startsWith('guest_')) {
                                  await updateUserStatus(uid, st.id as UserStatus);
                                  toast.success(`Durumunuz "${st.label}" olarak güncellendi.`);
                                }
                              }}
                              style={{
                                padding: '16px',
                                borderRadius: 16,
                                background: isSelected ? 'rgba(255,255,255,0.06)' : 'var(--bg-elevated)',
                                border: isSelected ? `2px solid ${st.color}` : '1px solid var(--border-subtle)',
                                cursor: 'pointer',
                                transition: 'all 0.18s ease',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <div style={{ width: 8, height: 8, borderRadius: '50%', background: st.color }} />
                                <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>{st.label}</span>
                              </div>
                              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{st.desc}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 'ses' && (
                <motion.div 
                  key="audio"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                >
                  <SectionTitle icon={<Headphones size={20} />} title="Ses & Görüntü Ayarları" />
                  
                  <div style={{ display: 'grid', gap: 32 }}>
                    {/* Noise Suppression */}
                    <ToggleCard 
                      label="Gürültü Engelleme" 
                      description="Arka plan gürültülerini yapay zeka ile otomatik olarak temizler."
                      checked={settings.noiseSuppression}
                      onChange={(val) => {
                        const newS = { ...settings, noiseSuppression: val };
                        setSettings(newS);
                        handleSaveSettings(newS);
                      }}
                    />

                    {/* Push to Talk */}
                    <ToggleCard 
                      label="Bas Konuş (Push to Talk)" 
                      description="Sadece bir tuşa bastığınızda sesiniz iletilir."
                      checked={settings.pushToTalk}
                      onChange={(val) => {
                        const newS = { ...settings, pushToTalk: val };
                        setSettings(newS);
                        handleSaveSettings(newS);
                      }}
                    />

                    {/* Device Selection */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24, padding: '24px', background: 'rgba(255,255,255,0.02)', borderRadius: 20, border: '1px solid var(--border-subtle)' }}>
                      <CustomSelect 
                        label="Giriş Cihazı (Mikrofon)"
                        icon={<Mic size={14} />}
                        value={settings.preferredInputId || ''}
                        onChange={(val: string) => {
                            const newS = { ...settings, preferredInputId: val };
                            setSettings(newS);
                            handleSaveSettings(newS);
                        }}
                        options={[
                            { value: '', label: 'Varsayılan', icon: <Mic size={14} /> },
                            ...audioInputs.map(d => ({
                                value: d.deviceId,
                                label: d.label || `Mikrofon (${d.deviceId.slice(0, 5)})`,
                                icon: <Mic size={14} />
                            }))
                        ]}
                      />
                      
                      <CustomSelect 
                        label="Çıkış Cihazı (Hoparlör)"
                        icon={<Volume2 size={14} />}
                        value={settings.preferredOutputId || ''}
                        onChange={(val: string) => {
                            const newS = { ...settings, preferredOutputId: val };
                            setSettings(newS);
                            handleSaveSettings(newS);
                        }}
                        options={[
                            { value: '', label: 'Varsayılan', icon: <Volume2 size={14} /> },
                            ...audioOutputs.map(d => ({
                                value: d.deviceId,
                                label: d.label || `Hoparlör (${d.deviceId.slice(0, 5)})`,
                                icon: <Volume2 size={14} />
                            }))
                        ]}
                      />

                      {audioInputs.length > 0 && !audioInputs[0].label && (
                        <div style={{ gridColumn: '1 / -1' }}>
                          <button 
                            onClick={async () => {
                              try {
                                await navigator.mediaDevices.getUserMedia({ audio: true });
                                refreshDevices();
                              } catch (err) {
                                toast.error('Mikrofon izni verilmedi.');
                              }
                            }}
                            className="btn btn-ghost"
                            style={{ 
                                fontSize: 13, 
                                color: 'var(--accent-primary)', 
                                padding: '10px 16px',
                                background: 'rgba(245,158,11,0.05)',
                                borderRadius: 12,
                                fontWeight: 700 
                            }}
                          >
                            <Mic size={14} /> Cihaz isimlerini görmek için mikrofon izni verin
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Volume Sliders */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
                      <VolumeControl 
                        label="Giriş Ses Seviyesi (Mikrofon)"
                        value={settings.inputVolume}
                        onChange={(v) => setSettings({ ...settings, inputVolume: v })}
                        onCommit={(v) => handleSaveSettings({ ...settings, inputVolume: v })}
                      />
                      <VolumeControl 
                        label="Çıkış Ses Seviyesi (Hoparlör)"
                        value={settings.outputVolume}
                        onChange={(v) => setSettings({ ...settings, outputVolume: v })}
                        onCommit={(v) => handleSaveSettings({ ...settings, outputVolume: v })}
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {activeTab === 'gorunum' && (
                <motion.div 
                  key="appearance"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                >
                  <SectionTitle icon={<Monitor size={20} />} title="Görünüm Ayarları" />
                  <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>Ses Kulesi arayüzünü kişiselleştir.</p>
                  
                  <div style={{ display: 'flex', gap: 16 }}>
                    <ThemeCard active={settings.theme === 'dark'} label="Koyu Tema" onClick={() => {
                        const newS = { ...settings, theme: 'dark' as const };
                        setSettings(newS);
                        setTheme('dark');
                        handleSaveSettings(newS);
                    }} />
                    <ThemeCard active={settings.theme === 'light'} label="Aydınlık Tema" onClick={() => {
                        const newS = { ...settings, theme: 'light' as const };
                        setSettings(newS);
                        setTheme('light');
                        handleSaveSettings(newS);
                    }} />
                  </div>
                </motion.div>
              )}

              {activeTab === 'steam' && (
                <motion.div 
                  key="steam"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                >
                  <SectionTitle icon={<Gamepad2 size={20} />} title="Steam & Oyun Durumu (İsteğe Bağlı)" />
                  <p style={{ color: 'var(--text-muted)', marginBottom: 24 }}>
                    Steam hesabınızı bağlayarak oynadığınız oyunu ve maç detaylarını ses odalarında isminizin yanında parantez içinde gösterin.
                  </p>

                  <div style={{ 
                    padding: 16, 
                    borderRadius: 16, 
                    background: 'rgba(59, 130, 246, 0.08)', 
                    border: '1px solid rgba(59, 130, 246, 0.2)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12,
                    marginBottom: 24
                  }}>
                    <Sparkles size={18} color="#60A5FA" style={{ flexShrink: 0, marginTop: 2 }} />
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      <strong style={{ color: 'var(--text-primary)' }}>Tamamen İsteğe Bağlı:</strong> Bu alan zorunlu değildir. Steam profilinizin &quot;Herkese Açık&quot; (Public) olması durumunda oynadığınız oyun, sunucu ve skor gibi detaylar odadaki arkadaşlarınızla anlık paylaşılır.
                    </div>
                  </div>

                  <div style={{ display: 'grid', gap: 24 }}>
                    {/* Steam ID Input */}
                    <div>
                      <label style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        Steam ID64, Özel URL veya Profil Bağlantısı
                      </label>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <input
                          type="text"
                          placeholder="Örn: 76561198012345678 veya https://steamcommunity.com/id/kullaniciadi"
                          value={steamInput}
                          onChange={(e) => setSteamInput(e.target.value)}
                          style={{
                            flex: 1,
                            padding: '12px 16px',
                            borderRadius: 12,
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                            fontSize: 14,
                            outline: 'none',
                          }}
                        />
                        <button
                          type="button"
                          onClick={handleTestSteam}
                          disabled={testingSteam || !steamInput.trim()}
                          className="btn btn-ghost"
                          style={{
                            padding: '12px 20px',
                            borderRadius: 12,
                            fontWeight: 700,
                            fontSize: 13,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            background: 'var(--bg-elevated)',
                            border: '1px solid var(--border-subtle)',
                            cursor: 'pointer',
                          }}
                        >
                          {testingSteam ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                          Test Et
                        </button>
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, display: 'block' }}>
                        Steam profil sayfanızın linkini yapıştırabilirsiniz.
                      </span>
                    </div>

                    {/* Toggle Show Presence */}
                    <ToggleCard
                      label="Oyun Durumumu Ses Odalarında Göster"
                      description="Aktif olduğunuzda odadaki kullanıcılar isminizin yanında oynadığınız oyunu görebilir."
                      checked={showSteamPresence}
                      onChange={(v) => setShowSteamPresence(v)}
                    />

                    {/* Live Preview Card */}
                    {steamPreview && (
                      <div style={{
                        padding: 20,
                        borderRadius: 16,
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-default)',
                        position: 'relative',
                        overflow: 'hidden',
                      }}>
                        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 }}>
                          Canlı Önizleme
                        </div>

                        {steamPreview.isPlaying && steamPreview.gameHeaderUrl && (
                          <div style={{
                            width: '100%',
                            height: 110,
                            borderRadius: 12,
                            overflow: 'hidden',
                            marginBottom: 14,
                            position: 'relative',
                          }}>
                            <img
                              src={steamPreview.gameHeaderUrl}
                              alt={steamPreview.gameName || 'Steam Oyunu'}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                            <div style={{
                              position: 'absolute',
                              bottom: 8,
                              left: 8,
                              padding: '3px 8px',
                              borderRadius: 6,
                              background: 'rgba(0,0,0,0.75)',

                              color: '#10B981',
                              fontSize: 11,
                              fontWeight: 800,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981' }} />
                              OYUNDA
                            </div>
                          </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{
                            width: 44,
                            height: 44,
                            borderRadius: '50%',
                            background: 'var(--accent-primary-muted)',
                            border: '2px solid var(--accent-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 16,
                            fontWeight: 800,
                            color: 'var(--accent-primary)',
                            flexShrink: 0,
                          }}>
                            {steamPreview.personaName ? steamPreview.personaName[0]?.toUpperCase() : '🎮'}
                          </div>

                          <div style={{ flex: 1, overflow: 'hidden' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                                {session.user?.name || 'Kullanıcı'}
                              </span>
                              {steamPreview.isPlaying && steamPreview.gameName && (
                                <span style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: '#10B981',
                                  padding: '2px 8px',
                                  borderRadius: 6,
                                  background: 'rgba(16,185,129,0.1)',
                                }}>
                                  (🎮 {steamPreview.gameName})
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                              Steam: {steamPreview.personaName || 'Bağlı'} {steamPreview.stateMessage ? `• ${steamPreview.stateMessage}` : ''}
                            </div>
                          </div>

                          {steamPreview.profileUrl && (
                            <a
                              href={steamPreview.profileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-ghost btn-sm"
                              style={{ gap: 6, fontSize: 12 }}
                            >
                              Profil <ExternalLink size={13} />
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Save Button */}
                    <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={handleSaveSteam}
                        disabled={loading}
                        className="btn btn-primary"
                        style={{
                          padding: '12px 28px',
                          borderRadius: 12,
                          fontWeight: 700,
                          fontSize: 14,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        {loading ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        Steam Ayarlarını Kaydet
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}

// Helper Components
function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button 
      onClick={onClick}
      style={{ 
        display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px',
        borderRadius: 12, border: 'none', cursor: 'pointer',
        background: active ? 'var(--accent-primary-muted)' : 'transparent',
        color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
        fontWeight: 700, fontSize: 14, transition: 'all 0.2s ease',
        textAlign: 'left'
      }}
    >
      {icon} {label}
    </button>
  );
}

function SectionTitle({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 32 }}>
      <div style={{ color: 'var(--accent-primary)' }}>{icon}</div>
      <h2 style={{ fontSize: 20, fontWeight: 800 }}>{title}</h2>
    </div>
  );
}

function InfoCard({ icon, label, value, isCopyable }: { icon: ReactNode; label: string; value: string; isCopyable?: boolean }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(value);
    setCopied(true);
    toast.success(`${label} kopyalandı!`);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div style={{ padding: 20, background: 'var(--bg-secondary)', borderRadius: 16, border: '1px solid var(--border-subtle)', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', marginBottom: 8 }}>
        {icon} <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>{label}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ 
          fontWeight: 600, 
          fontSize: 15, 
          color: 'var(--text-primary)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap'
        }} title={value}>
          {value}
        </span>
        {isCopyable && (
          <button 
            onClick={handleCopy}
            className={`btn btn-icon ${copied ? 'btn-success' : 'btn-ghost'}`}
            style={{ 
              width: 32, 
              height: 32, 
              minWidth: 32,
              borderRadius: 10,
              background: copied ? 'rgba(16, 185, 129, 0.1)' : 'var(--bg-elevated)',
              border: `1px solid ${copied ? 'rgba(16, 185, 129, 0.2)' : 'var(--border-subtle)'}`
            }}
            title="Kopyala"
          >
            {copied ? <Check size={14} color="#10B981" /> : <Copy size={14} color="var(--text-muted)" />}
          </button>
        )}
      </div>
    </div>
  );
}

function ToggleCard({ label, description, checked, onChange }: { label: string, description: string, checked: boolean, onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24 }}>
      <div style={{ flex: 1 }}>
        <h4 style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>{label}</h4>
        <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{description}</p>
      </div>
      <div 
        onClick={() => onChange(!checked)}
        style={{ 
          width: 52, height: 28, borderRadius: 20, background: checked ? 'var(--accent-primary)' : 'var(--bg-elevated)',
          position: 'relative', cursor: 'pointer', transition: 'all 0.3s ease',
          border: '1px solid var(--border-subtle)'
        }}
      >
        <div style={{ 
          position: 'absolute', top: 3, left: checked ? 27 : 3, width: 20, height: 20, 
          borderRadius: '50%', background: 'white', transition: 'all 0.3s cubic-bezier(0.68, -0.55, 0.265, 1.55)',
          boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
        }} />
      </div>
    </div>
  );
}

function VolumeControl({ label, value, onChange, onCommit }: { label: string, value: number, onChange: (v: number) => void, onCommit: (v: number) => void }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{label}</label>
        <span style={{ fontSize: 13, fontWeight: 900, color: 'var(--accent-primary)' }}>%{value}</span>
      </div>
      <input 
        type="range" min="0" max="100" step="5"
        value={value} 
        onChange={(e) => onChange(parseInt(e.target.value))}
        onMouseUp={(e: MouseEvent<HTMLInputElement>) => onCommit(parseInt(e.currentTarget.value))}
        style={{ width: '100%', accentColor: 'var(--accent-primary)', cursor: 'pointer', outline: 'none' }}
      />
    </div>
  );
}

function ThemeCard({ active, label, onClick }: { active: boolean, label: string, onClick: () => void }) {
  return (
    <div 
      onClick={onClick}
      style={{ 
        flex: 1, padding: 24, borderRadius: 20, border: active ? '2px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
        background: active ? 'var(--accent-primary-muted)' : 'var(--bg-secondary)',
        cursor: 'pointer', textAlign: 'center', transition: 'all 0.2s ease'
      }}
    >
      <div style={{ width: '100%', height: 60, borderRadius: 12, background: label.includes('Koyu') ? '#0a0a0a' : '#f0f0f0', marginBottom: 12, border: '1px solid rgba(0,0,0,0.1)' }} />
      <span style={{ fontWeight: 700, fontSize: 14, color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}>{label}</span>
    </div>
  );
}
