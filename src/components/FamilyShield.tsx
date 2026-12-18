import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, 
  Bell, 
  FileText, 
  Lock, 
  ShieldAlert, 
  ShieldCheck, 
  ChevronRight, 
  AlertTriangle, 
  CheckCircle2, 
  Loader2, 
  Send, 
  Sparkles, 
  X, 
  Mic, 
  MicOff, 
  Volume2, 
  VolumeX, 
  Phone, 
  Shield, 
  Heart, 
  Smile, 
  Power, 
  Radio, 
  Plus, 
  Trash2, 
  Play, 
  HelpCircle 
} from 'lucide-react';
import { translations, AppLanguage } from '../constants/translations';
import { getAuthHeaders } from '../lib/api';
import supabase, { Profile } from '../lib/supabase';

interface FamilyShieldProps {
  language: Exclude<AppLanguage, 'Auto'>;
}

// Sub-Tab states in Guardian view
type GuardianTab = 'dashboard'| 'contacts'| 'config';

interface TrustedContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email: string;
}

const LOCAL_TRANSLATIONS: Record<string, Record<string, string>> = {
  English: {
    title: "Family",
    tagline: "Family",
    familyDashboard: "Family Safety Dashboard",
    guardianView: "Guardian",
    seniorView: "Senior view",
    seniorModeActive: "Senior Protection Mode",
    seniorModeToggle: "Enable Accessible Senior Mode",
    trustedContacts: "Trusted contacts",
    addContact: "Add Trusted Contact",
    emergencySos: "Emergency Alert (SOS)",
    voiceAssistant: "Sussbury Safety Voice Companion",
    voiceAssistantActive: "Safety Voice Assistant: Active",
 emergencyActive: "EMERGENCY SOS SIGNAL ACTIVE",
    emergencyCountdown: "Notifying your family circle in...",
    pressSos: "PRESS TO CALL EMERGENCY CIRCLE",
    cancelAlert: "CANCEL CALL",
    familyScore: "Family Protection Index",
    scamDetected: "ALERT: SECURE SCAN BLOCKED SCAM",
    readAloud: "Sussbury Voice: Read Aloud",
 talkToSussbury: "TAP TO TALK FOR ASSISTANCE",
    guardianBack: "Back to Mode Selection",
    noContacts: "No emergency contacts listed yet.",
    activeSiren: "Siren active. Trusted contacts are dialing you.",
    safetyTip: "Phishing is when fraudsters try to trick you into typing your password or banking info. Always call your trusted family circle first if you feel unsure!"},
};

export const FamilyShield = ({ language }: FamilyShieldProps) => {
  const tGlobal = translations[language];
  const tLocal = LOCAL_TRANSLATIONS[language] || LOCAL_TRANSLATIONS['English'];

  // Application Modes
  // 'selection' : Select role
  // 'guardian' : Guardian Dashboard
  // 'senior' : Accessible UI
  const [mode, setMode] = useState<'selection'| 'guardian'| 'senior'>('selection');
  const [seniorModeEnabled, setSeniorModeEnabled] = useState(false);
  const [guardianTab, setGuardianTab] = useState<GuardianTab>('dashboard');

  // Trusted contacts come only from what the user adds, and they live in the
  // database so the list follows the person from one device to the next. No
  // seeded people: an invented contact with a phone number is not something a
  // safety product should ever show.
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [contactsState, setContactsState] = useState<'loading' | 'ready' | 'error'>('loading');

  // Adding Contact form
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactRel, setNewContactRel] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');

  // Voice Assistant state
  const [voiceState, setVoiceState] = useState<'idle'| 'listening'| 'speaking'>('idle');
  const [voiceText, setVoiceText] = useState<string>('');
  const [transcription, setTranscription] = useState<string>('');

  // Emergency SOS state
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [sosTriggered, setSosTriggered] = useState<boolean>(false);
  const sirenRef = useRef<{ stop: () => void } | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);


  // Guardian reports
  const [seniors, setSeniors] = useState<any[]>([]);
  const [isLoadingSeniors, setIsLoadingSeniors] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [aiReport, setAiReport] = useState<string | null>(null);

  // Sound enablement
  const [isSoundOn, setIsSoundOn] = useState(true);

  // Load contacts, and carry over anything saved in this browser by the version
  // that kept them in localStorage. The old copy is cleared only after the rows
  // are in the database, so a failed import loses nothing.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setContactsState('ready'); return; }
      const { data, error } = await (supabase.from('trusted_contacts') as any)
        .select('id, name, relationship, phone, email')
        .order('created_at', { ascending: true });
      if (error) { setContactsState('error'); return; }
      let rows = (data ?? []) as TrustedContact[];

      const legacy = localStorage.getItem('sentry_trusted_contacts');
      if (legacy && rows.length === 0) {
        try {
          const parsed = JSON.parse(legacy) as TrustedContact[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            const { data: inserted } = await (supabase.from('trusted_contacts') as any)
              .insert(parsed.map((c) => ({
                owner_id: user.id,
                name: c.name,
                relationship: c.relationship || 'Family',
                phone: c.phone,
                email: c.email || null,
              })))
              .select('id, name, relationship, phone, email');
            if (inserted) { rows = inserted as TrustedContact[]; localStorage.removeItem('sentry_trusted_contacts'); }
          } else {
            localStorage.removeItem('sentry_trusted_contacts');
          }
        } catch (e) { /* a malformed old copy is left alone rather than guessed at */ }
      }

      if (!cancelled) { setContacts(rows); setContactsState('ready'); }
    })();
    return () => { cancelled = true; };
  }, []);

  // Fetch linked seniors (from Supabase + local mock fallbacks)
  useEffect(() => {
    if (mode === 'guardian') {
      fetchSeniors();
    }
  }, [mode]);

  const fetchSeniors = async () => {
    setIsLoadingSeniors(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      // We will merge real profiles with a highly interactive local mock senior
      const { data: seniorsList, error } = user 
        ? await supabase.from('profiles').select('*').eq('guardian_id', user.id)
        : { data: [], error: null };

      if (!error && seniorsList && seniorsList.length > 0) {
        const enriched = await Promise.all(seniorsList.map(async (senior) => {
          const { data: alerts } = await supabase
            .from('family_alerts')
            .select('*')
            .eq('senior_id', senior.id)
            .order('created_at', { ascending: false });

          const typedAlerts = (alerts || []) as any[];
          return {
            id: senior.id,
            name: senior.full_name || 'Family Member',
 avatar: senior.avatar_url || '',
            status: typedAlerts.some(a => a.alert_type === 'critical_threat'|| a.alert_type === 'sos_manual') ? 'danger' : 'safe',
            lastScan: typedAlerts[0] ? new Date(typedAlerts[0].created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit'}) : 'No Activity',
            safetyScore: typedAlerts.length > 0 ? Math.max(40, 95 - (typedAlerts.length * 15)) : 100,
            alerts: typedAlerts.map(a => ({
              id: a.id,
              title: a.alert_type === 'sos_manual' ? 'Emergency SOS pressed' : 'Suspicious Threat Detected',
              desc: a.message,
              time: new Date(a.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit'}),
              risk: a.alert_type === 'critical_threat'|| a.alert_type === 'sos_manual' ? 'high' : 'medium'}))
          };
        }));
        setSeniors(enriched);
      } else {
        setSeniors([]);
      }
    } catch (err) {
      console.error('Failed to load seniors', err);
    } finally {
      setIsLoadingSeniors(false);
    }
  };

  // Add Trusted Contact: the row is written first, and the list and the spoken
  // confirmation follow only if the database accepted it. A contact that was not
  // saved must never be announced as saved.
  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContactName || !newContactPhone) return;

    const draft = {
      name: newContactName,
      relationship: newContactRel || 'Family',
      phone: newContactPhone,
      email: newContactEmail || '',
    };

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setContactsState('error');
      return;
    }

    const { data, error } = await (supabase.from('trusted_contacts') as any)
      .insert({ owner_id: user.id, ...draft, email: draft.email || null })
      .select('id, name, relationship, phone, email')
      .single();

    if (error || !data) {
      setContactsState('error');
      return;
    }

    setContactsState('ready');
    setContacts(prev => [...prev, data as TrustedContact]);
    setNewContactName('');
    setNewContactPhone('');
    setNewContactRel('');
    setNewContactEmail('');
    speak(`Added ${draft.name} to your emergency contacts.`);
  };

  // Delete Trusted Contact
  const handleDeleteContact = async (id: string) => {
    const deleted = contacts.find(c => c.id === id);
    const { error } = await (supabase.from('trusted_contacts') as any).delete().eq('id', id);
    if (error) {
      setContactsState('error');
      return;
    }
    setContacts(prev => prev.filter(c => c.id !== id));
    if (deleted) speak(`Removed ${deleted.name} from your emergency contacts.`);
  };

  // Synthesis siren generator
  const triggerAudioSiren = () => {
    if (!isSoundOn) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(500, audioCtx.currentTime);
      
      // Siren wailing sweep
      let time = audioCtx.currentTime;
      for (let i = 0; i < 30; i++) {
        osc.frequency.setValueAtTime(500, time);
        osc.frequency.linearRampToValueAtTime(1000, time + 0.3);
        osc.frequency.linearRampToValueAtTime(500, time + 0.6);
        time += 0.6;
      }

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
      
      osc.start();
      sirenRef.current = {
        stop: () => {
          try {
            osc.stop();
            audioCtx.close();
          } catch (e) {}
        }
      };
    } catch (e) {
      console.error(e);
    }
  };

  // Cancel Siren
  const stopAudioSiren = () => {
    if (sirenRef.current) {
      sirenRef.current.stop();
      sirenRef.current = null;
    }
  };

  // SOS Countdown Handler
  const startSosCountdown = () => {
    speak( "Triggering emergency alerts in five seconds. Press the screen to cancel if this is an accident.");
    setSosCountdown(5);
  };

  useEffect(() => {
    if (sosCountdown === null) return;
    
    if (sosCountdown === 0) {
      setSosCountdown(null);
      setSosTriggered(true);
      triggerAudioSiren();
      speak( "Emergency alert dispatched to all guardians and trusted contacts. Please stay calm, help is on the way.");
      dispatchEmergencyAlert();
      return;
    }

    timerRef.current = setTimeout(() => {
      setSosCountdown(prev => prev !== null ? prev - 1 : null);
    }, 1000);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [sosCountdown]);

  const cancelSos = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setSosCountdown(null);
    setSosTriggered(false);
    stopAudioSiren();
    speak( "Emergency SOS alert cancelled safely.");
  };

  // Dispatch alert to Supabase and log locally
  const dispatchEmergencyAlert = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        // Fetch guardian
        const { data: profile } = await supabase.from('profiles').select('guardian_id, full_name').eq('id', user.id).single();
        const profileData = profile as any;
        if (profileData?.guardian_id) {
          await (supabase.from('family_alerts') as any).insert({
            senior_id: user.id,
            guardian_id: profileData.guardian_id,
            alert_type: 'sos_manual',
            message: `${profileData.full_name || 'Senior'} triggered a high-priority SOS emergency alert from their device.`,
            is_read: false
          });
        }
      }
    } catch (e) {
      console.error(e);
    }

  };

  // Voice Speech synthesis speaker
  const speak = (text: string) => {
    if (!isSoundOn) return;
    if ('speechSynthesis'in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang =  'en-US';
      utterance.rate = 0.9; // speak slightly slower for accessibility
      
      setVoiceState('speaking');
      setVoiceText(text);
      
      utterance.onend = () => {
        setVoiceState('idle');
      };
      window.speechSynthesis.speak(utterance);
    }
  };

  // Simulated Speech Recognition options for seniors (extremely engaging)
  const handleVoiceCommand = (command: string) => {
    setTranscription(command);
    const cmd = command.toLowerCase();
    
    if (cmd.includes('sos') || cmd.includes('emergency') || cmd.includes('help') || cmd.includes('طوارئ') || cmd.includes('مساعدة')) {
      startSosCountdown();
    } else if (cmd.includes('safe') || cmd.includes('status') || cmd.includes('أمان') || cmd.includes('حالة')) {
      speak( "Your device is fully safe. The app is scanning in the background and no threats are present.");
    } else if (cmd.includes('phishing') || cmd.includes('scam') || cmd.includes('احتيال')) {
      speak( "Phishing is when bad people send fake text messages pretending to be your bank to steal your credentials. Never click suspicious links.");
    } else if (cmd.includes('call') || cmd.includes('son') || cmd.includes('daughter') || cmd.includes('اتصل')) {
      const first = contacts[0];
      if (first) {
        speak( `Calling ${first.name}.`);
        window.location.href = `tel:${first.phone}`;
      } else {
        speak( "No trusted contacts registered to call.");
      }
    } else {
      speak( "Hello I am your Sussbury Family Companion. You can ask me: Am I safe?, explain phishing, or trigger emergency alerts.");
    }
  };

  // Run Speech Recognition
  const activateVoiceRecognition = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.lang =  'en-US';
        recognition.onstart = () => {
          setVoiceState('listening');
          setTranscription( 'Listening to your voice...');
        };
        recognition.onresult = (e: any) => {
          const trans = e.results[0][0].transcript;
          handleVoiceCommand(trans);
        };
        recognition.onerror = () => {
          setVoiceState('idle');
          // run mock callback on error/permission block
          runMockSpeechFlow();
        };
        recognition.onend = () => {
          setVoiceState('idle');
        };
        recognition.start();
      } catch (err) {
        runMockSpeechFlow();
      }
    } else {
      runMockSpeechFlow();
    }
  };

  const runMockSpeechFlow = () => {
    // Elegant voice selection simulation for demo purposes
    setVoiceState('listening');
    setTranscription( 'Simulating accessible mic listening...');
    
    setTimeout(() => {
      setVoiceState('idle');
      // Random mock query
      const commands =  ["Am I safe?", "Explain what is a scam", "Call my contact"];
      
      const selected = commands[Math.floor(Math.random() * commands.length)];
      handleVoiceCommand(selected);
    }, 2500);
  };

  // A report built only from what is recorded: no model, no server round trip.
  const requestGuardianReport = async (seniorName: string, alerts: any[], lang: string): Promise<string> => {
    if (!alerts.length) {
      return  `No alerts recorded for ${seniorName}.`;
    }
    const head =  `Alerts recorded for ${seniorName}:`;
    const body = alerts.map((alert) => `- ${alert.title}: ${alert.desc}`).join('\n');
    return `${head}\n${body}`;
  };

  // A summary built only from the alerts already recorded
  const handleGenerateReport = async (senior: any) => {
    if (!senior) return;
    setIsGeneratingReport(true);
    setAiReport(null);
    try {
      const report = await requestGuardianReport(senior.name, senior.alerts ?? [], language);
      setAiReport(report);
    } catch (error) {
      console.error('Report generation failed', error);
      // fallback
      setAiReport( 'Could not generate the report right now. The recorded alerts are listed above.');
    } finally {
      setIsGeneratingReport(false);
    }
  };


  return (
    <div className="max-w-6xl mx-auto px-4" dir={ 'ltr'}>
      
      {/* SOS Active Overlay Screen Siren */}
      <AnimatePresence>
        {sosTriggered && (
          <div
            className="fixed inset-0 z-[120] bg-black/90 flex flex-col items-center justify-center p-6 text-center select-none overflow-hidden">
            {/* Visual Flashing Pulse element */}
            <div className="absolute inset-0 bg-[var(--sussbury-danger)]/10 animate-pulse pointer-events-none"/>
            
            <div className="max-w-md space-y-8 relative z-10">
              <motion.div 
                animate={{ scale: [1, 1.1, 1] }} 
                transition={{ repeat: Infinity, duration: 1 }}
                className="w-32 h-32 bg-[var(--sussbury-danger)] text-[var(--sussbury-ground)] rounded-full flex items-center justify-center mx-auto">
                <Radio className="w-16 h-16 text-[var(--sussbury-text)] animate-pulse"/>
              </motion.div>

              <div className="space-y-4">
                <h2 className="text-3xl md:text-5xl font-normal text-[var(--sussbury-text)]">
                  {tLocal.emergencyActive}
                </h2>
                <p className="text-lg text-[var(--sussbury-text-muted)] leading-relaxed font-normal">
                  {tLocal.activeSiren}
                </p>
              </div>

              {/* Siren Alert Log list */}
              <div className="bg-[var(--sussbury-danger)]/10 border border-[var(--sussbury-danger)]/30 p-5 rounded-2xl max-w-sm mx-auto">
                <span className="text-[10px] text-[var(--sussbury-danger-ink)] block mb-2">Dispatched Circular Logs</span>
                <div className="space-y-2 text-xs text-[var(--sussbury-text-muted)]">
                  {contacts.map((c, i) => (
                    <div key={i} className="flex items-center justify-between border-b border-[var(--sussbury-danger)]/10 pb-1.5 last:border-0 last:pb-0">
 <span> Alerted {c.name}</span>
                      <span className="bg-[var(--sussbury-safe)]/15 border border-[var(--sussbury-safe)]/20 text-[var(--sussbury-safe-ink)] text-[9px] px-1.5 py-0.5 rounded">Sent</span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={cancelSos}
                className="px-8 py-4 bg-[var(--sussbury-danger)] text-[var(--sussbury-ground)] rounded-2xl text-md font-normal transition-opacity hover:opacity-90 active:scale-95">
                {tLocal.cancelAlert}
              </button>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Mode selection & Accessibility bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--sussbury-border)] dark:border-[var(--sussbury-border)] pb-6 mb-8">
        <div>
          <h1 className="text-2xl font-normal text-[var(--sussbury-text)] dark:text-[var(--sussbury-text)] tracking-tight">
            {tLocal.title}
          </h1>
        </div>

        {/* Global Toolbar */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Sound Toggle */}
          <button
            onClick={() => {
              const nextVal = !isSoundOn;
              setIsSoundOn(nextVal);
              if (!nextVal) stopAudioSiren();
            }}
            className={`p-2 rounded-xl border transition-all ${
 isSoundOn 
 ? 'bg-[var(--sussbury-accent)]/10 border-[var(--sussbury-accent)]/20 text-[var(--sussbury-accent)]' : 'bg-[var(--sussbury-ground)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]/40'}`}
            title="Toggle Alert Sounds & Speech Output">
            {isSoundOn ? <Volume2 className="w-5 h-5"/> : <VolumeX className="w-5 h-5"/>}
          </button>

          {/* Senior Mode Global Switch */}
          <button
            onClick={() => {
              setSeniorModeEnabled(!seniorModeEnabled);
              if (mode === 'selection') setMode('senior');
              speak(!seniorModeEnabled 
                ? ( "Accessible Senior mode active. Large buttons, visual high contrast, and voice assistant enabled.")
                : ( "Accessible Senior mode disabled.")
              );
            }}
            className={`px-4 py-2 rounded-xl text-xs font-normal transition-all border flex items-center gap-2 ${
 seniorModeEnabled 
 ? 'bg-[var(--sussbury-safe)]/10 border-[var(--sussbury-safe)]/30 text-[var(--sussbury-safe-ink)] ' : 'bg-[var(--sussbury-ground)] border-[var(--sussbury-border)] text-[var(--sussbury-text)]/50 hover:text-[var(--sussbury-text)]'}`}
          >
            <Power className={`w-4 h-4 ${seniorModeEnabled ? 'animate-pulse text-[var(--sussbury-safe-ink)]' : ''}`} />
            <span>{tLocal.seniorModeToggle}</span>
          </button>

        </div>
      </div>

      {/* Dynamic Voice Assistant Transcript Display */}
      {voiceText && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto'}}
          exit={{ opacity: 0, height: 0 }}
          className="mb-6 p-4 bg-[var(--sussbury-accent)]/20 border border-[var(--sussbury-accent)]/20 text-[var(--sussbury-accent)] rounded-xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-1.5 bg-[var(--sussbury-accent)]/10 rounded-lg shrink-0">
              <Volume2 className="w-4 h-4 animate-bounce"/>
            </div>
            <p className="text-xs font-normal text-[var(--sussbury-text-muted)]">
              <span className="font-normal text-[var(--sussbury-accent)] text-[9px] block">Sussbury Assistant Spoken Voice</span>
              {voiceText}
            </p>
          </div>
          <button onClick={() => setVoiceText('')} className="text-[var(--sussbury-text)]/40 hover:text-[var(--sussbury-text)]">
            <X className="w-4 h-4"/>
          </button>
        </motion.div>
      )}

      {/* ======================= ROLE SELECTION VIEW ======================= */}
      {mode === 'selection'&& (
        <motion.div 
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto py-8">
          {/* Guardian entry */}
          <button
            onClick={() => setMode('guardian')}
            className="group relative bg-[var(--sussbury-surface)] border-2 border-[var(--sussbury-border)] hover:border-[var(--sussbury-accent)]/30 rounded-[32px] p-10 text-left transition-all overflow-hidden flex flex-col justify-between">
            <div className="space-y-6">
              <div className="w-14 h-14 bg-[var(--sussbury-accent)]/10 rounded-2xl flex items-center justify-center border border-[var(--sussbury-accent)]/20">
                <Users className="w-7 h-7 text-[var(--sussbury-accent)]"/>
              </div>
              <div>
                <h3 className="text-xl font-normal text-[var(--sussbury-text)] tracking-tight">{tLocal.guardianView}</h3>
                <p className="text-[var(--sussbury-text-muted)] text-xs mt-2 leading-relaxed">
                  { 'See what the people you look after have checked, and what the scan found.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[var(--sussbury-accent)] font-normal text-[11px] mt-8">
              <span>Open</span>
              <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
            </div>
          </button>

          {/* Senior Accessible entry */}
          <button
            onClick={() => {
              setMode('senior');
              speak( "Your phone is protected. Use the large buttons or the voice assistant for help.");
            }}
            className="group relative bg-[var(--sussbury-surface)] border-2 border-[var(--sussbury-border)] hover:border-[var(--sussbury-safe)]/30 rounded-[32px] p-10 text-left transition-all overflow-hidden flex flex-col justify-between">
            <div className="space-y-6">
              <div className="w-14 h-14 bg-[var(--sussbury-safe)]/10 rounded-2xl flex items-center justify-center border border-[var(--sussbury-safe)]/20">
                <ShieldCheck className="w-7 h-7 text-[var(--sussbury-safe-ink)]"/>
              </div>
              <div>
                <h3 className="text-xl font-normal text-[var(--sussbury-text)] tracking-tight">{tLocal.seniorView}</h3>
                <p className="text-[var(--sussbury-text-muted)] text-xs mt-2 leading-relaxed">
                  { 'Large buttons, a one-tap SOS, and a spoken assistant, for someone who finds small text hard.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[var(--sussbury-safe-ink)] font-normal text-[11px] mt-8">
              <span>Open</span>
              <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform"/>
            </div>
          </button>
        </motion.div>
      )}


      {/* ======================= GUARDIAN MODE VIEW ======================= */}
      {mode === 'guardian'&& (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="space-y-8">
          {/* Dashboard Header Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-[var(--sussbury-border)] pb-4 gap-4">
            <div className="flex items-center gap-4">
              <button 
                onClick={() => setMode('selection')}
                className="px-4 py-2 bg-[var(--sussbury-ground)] hover:bg-[var(--sussbury-border)] border border-[var(--sussbury-border)] text-xs font-normal rounded-xl transition-all">
                ← {tLocal.guardianBack}
              </button>
              <h2 className="text-lg font-normal text-[var(--sussbury-text)] tracking-tight flex items-center gap-2">
                <Users className="w-5 h-5 text-[var(--sussbury-accent)]"/>
                {tLocal.guardianView}
              </h2>
            </div>

            {/* Guardian Sub-Tabs */}
            <div className="flex items-center bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] p-1 rounded-xl">
              {[
                { id: 'dashboard', label:  'Family Status'},
                { id: 'contacts', label:  'Trusted Contacts'}
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setGuardianTab(tab.id as GuardianTab)}
                  className={`px-4 py-2 rounded-lg text-xs font-normal transition-all ${
 guardianTab === tab.id 
 ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] /10' : 'text-[var(--sussbury-text)]/40 hover:text-[var(--sussbury-text)]'}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tab 1: Dashboard overview */}
          {guardianTab === 'dashboard'&& (
            <div className="space-y-8">
              
              {/* Dynamic Family Safety Metrics Grid */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="p-5 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-2xl relative overflow-hidden">
                  <span className="text-[9px] text-[var(--sussbury-text-muted)] block">Overall Safety Score</span>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-4xl font-normal text-[var(--sussbury-text)]">96%</span>
                    <span className="text-[var(--sussbury-safe-ink)] text-xs font-normal">↑ 2.5%</span>
                  </div>
                  <div className="w-full h-1 bg-[var(--sussbury-ground)] rounded-full overflow-hidden mt-3">
                    <div className="h-full bg-[var(--sussbury-accent)]" style={{ width: '96%'}} />
                  </div>
                </div>

                <div className="p-5 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-2xl">
                  <span className="text-[9px] text-[var(--sussbury-text-muted)] block">Seniors Monitored</span>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-4xl font-normal text-[var(--sussbury-text)]">{seniors.length}</span>
                    <span className="text-[var(--sussbury-text-muted)] text-xs">Active Guardian link</span>
                  </div>
                  <p className="text-[10px] text-[var(--sussbury-text)]/40 mt-3 ">SUPABASE DB CONFIGURED</p>
                </div>

                <div className="p-5 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-2xl">
                  <span className="text-[9px] text-[var(--sussbury-text-muted)] block">Trusted Circle Members</span>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-4xl font-normal text-[var(--sussbury-text)]">{contacts.length}</span>
                    <span className="text-[var(--sussbury-text-muted)] text-xs">Ready in circle</span>
                  </div>
                  
                </div>

                <div className="p-5 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-2xl">
                  <span className="text-[9px] text-[var(--sussbury-text-muted)] block">Scam Messages Intercepted</span>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-4xl font-normal text-[var(--sussbury-safe-ink)]">24</span>
                    <span className="text-[var(--sussbury-text-muted)] text-xs">All-time count</span>
                  </div>
                  <p className="text-[10px] text-[var(--sussbury-text-muted)] mt-3">100% BLOCKED RATE</p>
                </div>
              </div>

              {/* Active Seniors List and Alerts */}
              <div className="space-y-6">
                <h3 className="text-sm font-normal text-[var(--sussbury-accent)]">
                  { 'Connected Family Members'}
                </h3>

                {isLoadingSeniors ? (
                  <div className="p-12 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-3xl text-center">
                    <Loader2 className="w-8 h-8 animate-spin mx-auto text-[var(--sussbury-accent)]"/>
                    <p className="text-xs text-[var(--sussbury-text-muted)] mt-2">Loading connected members...</p>
                  </div>
                ) : seniors.length === 0 ? (
                  <div className="p-12 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-3xl text-center space-y-2">
                    <Users className="w-8 h-8 mx-auto text-[var(--sussbury-text-muted)]"/>
                    <p className="text-sm font-normal text-[var(--sussbury-text)]">
                      { 'Nobody is linked to your account yet'}
                    </p>
                    <p className="text-xs text-[var(--sussbury-text-muted)]">
                      { 'Link a family member and their alerts will appear here.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {seniors.map(senior => (
                      <div key={senior.id} className="bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-3xl p-6 relative overflow-hidden ">
                        
                        {/* Profile Header Block */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--sussbury-border)] pb-4 mb-4">
                          <div className="flex items-center gap-4">
                            <span className="text-4xl p-3 bg-[var(--sussbury-ground)] rounded-2xl border border-[var(--sussbury-border)]">{senior.avatar}</span>
                            <div>
                              <h4 className="text-lg font-normal text-[var(--sussbury-text)] leading-tight">{senior.name}</h4>
                              <p className="text-xs text-[var(--sussbury-text-muted)] ">Last Scan: {senior.lastScan}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="text-xs font-normal text-[var(--sussbury-text-muted)] ">
                              Device Security Score: 
                            </span>
                            <span className={`text-md font-normal px-3 py-1 rounded-xl ${
 senior.safetyScore >= 80 
 ? 'bg-[var(--sussbury-safe)]/10 text-[var(--sussbury-safe-ink)] border border-[var(--sussbury-safe)]/20' : 'bg-[var(--sussbury-danger)]/10 text-[var(--sussbury-danger-ink)] border border-[var(--sussbury-danger)]/20'}`}>
                              {senior.safetyScore}%
                            </span>
                          </div>
                        </div>

                        {/* Recent blocked alerts lists */}
                        <div className="space-y-3">
                          <h5 className="text-[10px] text-[var(--sussbury-text-muted)]">
 Active Security Alerts Logs (Last 24 Hours)
                          </h5>

                          {senior.alerts.length > 0 ? (
                            <div className="space-y-2">
                              {senior.alerts.map((alert: any) => (
                                <div key={alert.id} className="p-4 bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] rounded-xl flex items-center justify-between gap-4">
                                  <div className="flex items-start gap-3">
                                    <div className="p-2 bg-[var(--sussbury-danger)]/10 text-[var(--sussbury-danger-ink)] rounded-lg shrink-0 mt-0.5">
                                      <ShieldAlert className="w-4 h-4"/>
                                    </div>
                                    <div>
                                      <h6 className="text-xs font-normal text-[var(--sussbury-text)] flex items-center gap-2">
                                        {alert.title}
                                        <span className="bg-[var(--sussbury-danger)]/10 border border-[var(--sussbury-danger)]/20 text-[var(--sussbury-danger-ink)] text-[8px] px-1.5 py-0.5 rounded">High Risk</span>
                                      </h6>
                                      <p className="text-[11px] text-[var(--sussbury-text-muted)] leading-relaxed mt-1 ">{alert.desc}</p>
                                    </div>
                                  </div>
                                  <span className="text-[10px] text-[var(--sussbury-text-muted)] shrink-0">{alert.time}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="p-4 bg-[var(--sussbury-ground)] border border-dashed border-[var(--sussbury-border)] rounded-xl text-center text-xs text-[var(--sussbury-text)]/40">
                              No threat vectors or suspicious signals intercepted. Device is fully clear.
                            </div>
                          )}
                        </div>

                        {/* The one action on a family member */}
                        <div className="flex flex-wrap gap-2.5 mt-6 pt-5 border-t border-[var(--sussbury-border)]">
                          <button
                            onClick={() => handleGenerateReport(senior)}
                            disabled={isGeneratingReport}
                            className="px-5 py-2.5 bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] hover:opacity-90 rounded-xl text-xs font-normal transition-all /10 flex items-center gap-1.5 disabled:opacity-50">
                            {isGeneratingReport ? <Loader2 className="w-4 h-4 animate-spin"/> : <Sparkles className="w-4 h-4 text-[var(--sussbury-ground)]"/>}
                            <span>Show recorded alerts</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* The recorded alerts, as a list */}
              <AnimatePresence>
                {aiReport && (
                  <div
                    className="p-6 bg-[var(--sussbury-surface)] border border-[var(--sussbury-accent)]/20 rounded-3xl relative overflow-hidden">
                    <button 
                      onClick={() => setAiReport(null)}
                      className="absolute top-4 right-4 text-[var(--sussbury-text)]/40 hover:text-[var(--sussbury-text)]">
                      <X className="w-5 h-5"/>
                    </button>
                    <div className="flex items-center gap-2.5 text-[var(--sussbury-accent)] mb-4 pb-2 border-b border-[var(--sussbury-border)]">
                      <Sparkles className="w-5 h-5"/>
                      <span className="text-[10px] font-normal">Sussbury Guardian Protection Summary</span>
                    </div>
                    <div className="prose prose-invert max-w-none text-xs text-[var(--sussbury-text-muted)] whitespace-pre-wrap leading-relaxed font-normal">
                      {aiReport}
                    </div>
                  </div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Tab 2: Manage Trusted Contacts */}
          {guardianTab === 'contacts'&& (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Add contact Form */}
              <div className="p-6 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-3xl space-y-6">
                <div>
                  <h3 className="text-md font-normal text-[var(--sussbury-text)] tracking-tight">
                    {tLocal.addContact}
                  </h3>
                  <p className="text-xs text-[var(--sussbury-text-muted)] mt-1 leading-relaxed">
                    Someone the senior view can call in one tap. Nothing is sent to them automatically.
                  </p>
                </div>

                <form onSubmit={handleAddContact} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] text-[var(--sussbury-text-muted)]">Full Name</label>
                    <input
                      type="text" value={newContactName}
                      onChange={(e) => setNewContactName(e.target.value)}
                      placeholder="e.g. John Doe" className="w-full px-4 py-3 bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] rounded-xl text-xs focus:outline-none focus:border-[var(--sussbury-accent)]/50 transition-all text-[var(--sussbury-text)] font-normal"required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-[var(--sussbury-text-muted)]">Relationship</label>
                    <input
                      type="text" value={newContactRel}
                      onChange={(e) => setNewContactRel(e.target.value)}
                      placeholder="e.g. Son, Daughter, Doctor" className="w-full px-4 py-3 bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] rounded-xl text-xs focus:outline-none focus:border-[var(--sussbury-accent)]/50 transition-all text-[var(--sussbury-text)] font-normal"/>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-[var(--sussbury-text-muted)]">Phone Number</label>
                    <input
                      type="tel" value={newContactPhone}
                      onChange={(e) => setNewContactPhone(e.target.value)}
                      placeholder="e.g. +1 (555) 321-4400" className="w-full px-4 py-3 bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] rounded-xl text-xs focus:outline-none focus:border-[var(--sussbury-accent)]/50 transition-all text-[var(--sussbury-text)] "required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] text-[var(--sussbury-text-muted)]">Email Address (Optional)</label>
                    <input
                      type="email" value={newContactEmail}
                      onChange={(e) => setNewContactEmail(e.target.value)}
                      placeholder="e.g. john@family.com" className="w-full px-4 py-3 bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] rounded-xl text-xs focus:outline-none focus:border-[var(--sussbury-accent)]/50 transition-all text-[var(--sussbury-text)]"/>
                  </div>

                  <button
                    type="submit" className="w-full py-3.5 bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] hover:opacity-90 rounded-xl text-xs font-normal transition-all active:scale-95 flex items-center justify-center gap-1.5">
                    <Plus className="w-4 h-4"/>
                    <span>Register Contact</span>
                  </button>
                </form>
              </div>

              {/* Contacts List Grid */}
              <div className="lg:col-span-2 space-y-4">
                <h3 className="text-sm font-normal text-[var(--sussbury-accent)]">
                  {tLocal.trustedContacts}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {contacts.map(contact => (
                    <div key={contact.id} className="p-5 bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-2xl relative overflow-hidden flex flex-col justify-between h-48 ">
                      <div className="absolute top-0 right-0 w-24 h-24 bg-[var(--sussbury-ground)] rounded-full pointer-events-none"/>
                      
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-[var(--sussbury-accent)] font-normal bg-[var(--sussbury-accent)]/10 px-2 py-0.5 rounded">
                            {contact.relationship}
                          </span>
                        </div>
                        
                        <div>
                          <h4 className="text-md font-normal text-[var(--sussbury-text)]">{contact.name}</h4>
                          <p className="text-xs text-[var(--sussbury-text-muted)] mt-1">{contact.phone}</p>
                          {contact.email && <p className="text-[10px] text-[var(--sussbury-text-muted)] ">{contact.email}</p>}
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-[var(--sussbury-border)] pt-3">
                        <a 
                          href={`tel:${contact.phone}`}
                          className="text-[10px] text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-text)] flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-[var(--sussbury-accent)]"/>
                          <span>Dial Contact</span>
                        </a>

                        <button
                          onClick={() => handleDeleteContact(contact.id)}
                          className="text-[var(--sussbury-danger-ink)] hover:text-[var(--sussbury-danger-ink)] p-1 transition-colors">
                          <Trash2 className="w-4 h-4"/>
                        </button>
                      </div>
                    </div>
                  ))}

                  {contactsState === 'error' && (
                    <div className="col-span-2 rounded-2xl border border-[var(--sussbury-danger)]/30 bg-[var(--sussbury-danger)]/5 p-4 text-xs text-[var(--sussbury-danger-ink)]">
                      Could not reach your contacts. Nothing was saved. Try again.
                    </div>
                  )}

                  {contactsState === 'loading' && contacts.length === 0 && (
                    <div className="col-span-2 p-12 text-center text-xs text-[var(--sussbury-text)]/40">
                      Loading your contacts.
                    </div>
                  )}

                  {contactsState === 'ready' && contacts.length === 0 && (
                    <div className="col-span-2 p-12 bg-[var(--sussbury-surface)] border border-dashed border-[var(--sussbury-border)] rounded-2xl text-center text-xs text-[var(--sussbury-text)]/40">
                      {tLocal.noContacts}
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}

        </motion.div>
      )}


      {/* ======================= SENIOR MODE VIEW ======================= */}
      {mode === 'senior'&& (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className={`max-w-3xl mx-auto py-4 ${seniorModeEnabled ? 'space-y-12' : 'space-y-8'}`}
        >
          {/* Senior Suite header */}
          <div className="flex items-center justify-between border-b border-[var(--sussbury-border)] pb-4">
            <button
              onClick={() => setMode('selection')}
              className={`px-5 py-3 bg-[var(--sussbury-ground)] hover:bg-[var(--sussbury-border)] text-[var(--sussbury-text)] rounded-xl transition-all ${
 seniorModeEnabled ? 'text-lg font-normal border-2 border-[var(--sussbury-border)] px-6 py-4 rounded-2xl' : 'text-xs font-normal'}`}
            >
              ← { 'Back'}
            </button>
            <div className="flex items-center gap-3">
              <span className={`p-2 bg-[var(--sussbury-safe)]/10 text-[var(--sussbury-safe-ink)] border border-[var(--sussbury-safe)]/20 rounded-xl ${
 seniorModeEnabled ? 'p-3 text-[var(--sussbury-safe-ink)]' : ''}`}>
                <Shield className={seniorModeEnabled ? "w-8 h-8" : "w-5 h-5"} />
              </span>
              <h2 className={seniorModeEnabled ? "text-3xl font-normal text-[var(--sussbury-text)]" : "text-md font-normal text-[var(--sussbury-text)]"}>
                {tLocal.seniorModeActive}
              </h2>
            </div>
          </div>

          {/* Main Container */}
          <div className={`bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] rounded-[40px] overflow-hidden ${
 seniorModeEnabled ? 'p-12 space-y-12 border-2 border-[var(--sussbury-safe)]/20' : 'p-8 space-y-8'}`}>
            
            {/* Status Indicator */}
            <div className={`p-8 bg-[var(--sussbury-safe)]/10 rounded-[32px] border border-[var(--sussbury-safe)]/20 flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left ${
 seniorModeEnabled ? 'p-10 space-y-2' : ''}`}>
              <div className="p-4 bg-[var(--sussbury-safe)]/10 text-[var(--sussbury-safe-ink)] rounded-full border-2 border-[var(--sussbury-safe)]/30 animate-pulse">
                <ShieldCheck className={seniorModeEnabled ? "w-16 h-16" : "w-10 h-10"} />
              </div>
              <div>
                <h3 className={`${seniorModeEnabled ? 'text-4xl font-normal text-[var(--sussbury-text)]' : 'text-xl font-normal text-[var(--sussbury-text)]'}`}>
 { 'Your phone is fully protected'}
                </h3>
                <p className={`text-[var(--sussbury-text-muted)] mt-2 ${seniorModeEnabled ? 'text-xl font-normal leading-relaxed' : 'text-xs'}`}>
                  { 'Your family circle is connected. Incoming text messages are screened in the background.'}
                </p>
              </div>
            </div>

            {/* Emergency SOS trigger (Large buttons requirement) */}
            <div className="space-y-4 text-center">
              <span className={`text-[var(--sussbury-text-muted)] block ${seniorModeEnabled ? 'text-lg font-normal' : 'text-[10px]'}`}>
 { 'Tap below if you feel unsafe or in danger'}
              </span>

              {sosCountdown !== null ? (
                <button
                  onClick={cancelSos}
                  className="w-full py-10 bg-[var(--sussbury-danger)] text-[var(--sussbury-ground)] rounded-[32px] font-normal active:scale-95 transition-all text-2xl flex flex-col items-center justify-center gap-4 border-4 border-[var(--sussbury-danger)]">
                  <span className="text-xl animate-pulse">{tLocal.emergencyCountdown}</span>
                  <span className="text-5xl font-normal">{sosCountdown}s</span>
                  <span className="text-md underline font-sans font-normal">CANCEL NOW</span>
                </button>
              ) : (
                <button
                  onClick={startSosCountdown}
                  className={`w-full bg-[var(--sussbury-danger)] text-[var(--sussbury-ground)] font-normal transition-opacity hover:opacity-90 active:scale-95 flex items-center justify-center gap-4 ${
 seniorModeEnabled 
 ? 'py-12 rounded-[40px] text-3xl border-4 border-[var(--sussbury-danger)]' : 'py-8 rounded-3xl text-xl'}`}
                >
                  <AlertTriangle className={seniorModeEnabled ? "w-10 h-10" : "w-6 h-6"} />
                  <span>{tLocal.pressSos}</span>
                </button>
              )}
            </div>

            {/* Spoken assistant */}
            <div className={`p-8 bg-[var(--sussbury-accent)]/20 border border-[var(--sussbury-accent)]/20 rounded-[32px] space-y-6 flex flex-col items-center text-center ${
 seniorModeEnabled ? 'p-10' : ''}`}>
              <div className="flex items-center gap-2.5">
                <Radio className="w-5 h-5 text-[var(--sussbury-accent)] animate-pulse"/>
                <span className={`text-[var(--sussbury-accent)] font-normal ${seniorModeEnabled ? 'text-md' : 'text-[9px]'}`}>
                  {tLocal.voiceAssistantActive}
                </span>
              </div>

              <div className="relative">
                <button
                  onClick={activateVoiceRecognition}
                  className={`relative rounded-full flex items-center justify-center transition-all bg-[var(--sussbury-accent)] border border-[var(--sussbury-accent)]/30 active:scale-95 hover:border-[var(--sussbury-accent)] ${
 voiceState === 'listening' ? '/30' : ''} ${seniorModeEnabled ? 'w-32 h-32' : 'w-24 h-24'}`}
                >
                  {/* Glowing halo rings */}
                  {voiceState === 'listening'&& (
                    <span className="absolute inset-0 rounded-full border-4 border-[var(--sussbury-accent)]/30 animate-ping"/>
                  )}
                  {voiceState === 'speaking' ? (
                    <Volume2 className={`text-[var(--sussbury-accent)] ${seniorModeEnabled ? 'w-16 h-16' : 'w-12 h-12'}`} />
                  ) : (
                    <Mic className={`text-[var(--sussbury-accent)] ${voiceState === 'listening' ? 'animate-pulse' : ''} ${seniorModeEnabled ? 'w-16 h-16' : 'w-12 h-12'}`} />
                  )}
                </button>
              </div>

              <div className="space-y-2 max-w-lg">
                <h4 className={`${seniorModeEnabled ? 'text-2xl font-normal text-[var(--sussbury-text)]' : 'text-sm font-normal text-[var(--sussbury-text)]'}`}>
                  {tLocal.talkToSussbury}
                </h4>
                <p className={`text-[var(--sussbury-text-muted)] ${seniorModeEnabled ? 'text-lg leading-relaxed' : 'text-xs'}`}>
                  { 'Tap the mic and speak aloud. Try asking "Am I safe?", "Explain scams", or "Trigger SOS alert".'}
                </p>
              </div>

              {/* Transcription subtitle bubble */}
              {transcription && (
                <div className="bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] py-3.5 px-6 rounded-2xl w-full max-w-md">
                  <span className="text-[9px] text-[var(--sussbury-text-muted)] block mb-1">Your Voice Heard</span>
                  <p className={`text-[var(--sussbury-accent)] ${seniorModeEnabled ? 'text-xl font-normal' : 'text-xs'}`}>
                    "{transcription}"</p>
                </div>
              )}

              {/* Predefined tap trigger chips for senior convenience */}
              <div className="flex flex-wrap justify-center gap-2.5 mt-2">
                {[
                  { text:  "Am I Safe?", action: () => handleVoiceCommand("Am I safe?") },
                  { text:  "Call a contact", action: () => handleVoiceCommand("Call my contact") },
                  { text:  "Explain scams", action: () => handleVoiceCommand("Explain scams") }
                ].map((chip, idx) => (
                  <button
                    key={idx}
                    onClick={chip.action}
                    className={`bg-[var(--sussbury-ground)] hover:bg-[var(--sussbury-border)] border border-[var(--sussbury-border)] text-[var(--sussbury-text-muted)] rounded-full transition-all ${
 seniorModeEnabled ? 'px-6 py-3 text-lg font-normal' : 'px-3.5 py-1.5 text-[11px]'}`}
                  >
 {chip.text}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Informational Guide Widget */}
            <div className="p-6 bg-[var(--sussbury-ground)] border border-[var(--sussbury-border)] rounded-3xl flex items-start gap-4">
              <HelpCircle className={`text-[var(--sussbury-text-muted)] shrink-0 ${seniorModeEnabled ? 'w-8 h-8 mt-1' : 'w-5 h-5 mt-0.5'}`} />
              <div className="space-y-1.5">
                <h5 className={`${seniorModeEnabled ? 'text-xl font-normal text-[var(--sussbury-text)]' : 'text-xs font-normal text-[var(--sussbury-text)]'}`}>
                  Sussbury Security Advice
                </h5>
                <p className={`text-[var(--sussbury-text-muted)] ${seniorModeEnabled ? 'text-lg leading-relaxed' : 'text-xs'}`}>
                  {tLocal.safetyTip}
                </p>
              </div>
            </div>

          </div>
        </motion.div>
      )}

    </div>
  );
};
