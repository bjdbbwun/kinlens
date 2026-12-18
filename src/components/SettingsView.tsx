import React from 'react';
import { motion } from 'motion/react';
import { Languages, Moon, Sun, Shield, Bell, User, HelpCircle, LogOut, ChevronRight } from 'lucide-react';
import { translations, AppLanguage } from '../constants/translations';

interface SettingsViewProps {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  user: any;
  profile: any;
  onLogout: () => void;
  onOpenHelp: () => void;
}

export const SettingsView = ({ language, setLanguage, theme, setTheme, user, profile, onLogout, onOpenHelp }: SettingsViewProps) => {
  const uiLanguage = language === 'Auto' ? 'English' : language;
  const t = translations[uiLanguage];
  const initial = profile?.full_name?.[0] || user?.email?.[0] || 'U';

  const languages: { code: string, name: AppLanguage }[] = [
    { code: 'AUTO', name: 'Auto' },
    { code: 'AR', name: 'Arabic' },
    { code: 'EN', name: 'English' },
    { code: 'FR', name: 'French' },
    { code: 'ES', name: 'Spanish' },
    { code: 'DE', name: 'German' },
    { code: 'NL', name: 'Dutch' }
  ];

  return (
    <div className="space-y-8 max-w-2xl mx-auto" dir={ 'ltr'}>
      <header className="mb-12">
        <h2 className="text-3xl font-normal text-[var(--sussbury-text)] dark:text-[var(--sussbury-text)]">
          { 'Settings'}
        </h2>
      </header>

      <section className="bg-[var(--sussbury-surface)] dark:bg-[var(--sussbury-surface)] rounded-[32px] border border-[var(--sussbury-border)] dark:border-[var(--sussbury-border)] overflow-hidden ">
        <div className="p-6 border-b border-[var(--sussbury-border)] dark:border-[var(--sussbury-border)]">
          <h3 className="text-sm font-normal text-[var(--sussbury-text-muted)] flex items-center gap-2">
            <User className="w-4 h-4" />
            { 'Profile'}
          </h3>
          <div className="mt-6 flex items-center gap-4">
            <div className="w-16 h-16 rounded-full flex items-center justify-center bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] text-2xl font-normal">
              {initial}
            </div>
            <div>
              <h4 className="text-lg font-normal text-[var(--sussbury-text)] dark:text-[var(--sussbury-text)]">{profile?.full_name || 'User'}</h4>
              <p className="text-sm text-[var(--sussbury-text-muted)]">{user?.email}</p>
            </div>
          </div>
        </div>

        <div className="p-8 space-y-8">
          {/* Language Selection */}
          <div className="space-y-4">
            <h3 className="text-xs font-normal text-[var(--sussbury-text-muted)] flex items-center gap-2">
              <Languages className="w-4 h-4" />
              { 'Language'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {languages.map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => setLanguage(lang.name)}
                  className={`px-4 py-3 rounded-2xl text-xs font-normal transition-all ${
 language === lang.name 
 ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] ' 
 : 'bg-[var(--sussbury-ground)] dark:bg-[var(--sussbury-ground)] text-[var(--sussbury-text-muted)] dark:text-[var(--sussbury-text-muted)] hover:bg-[var(--sussbury-ground)] dark:hover:bg-[var(--sussbury-border)]'
 }`}
                >
                  {lang.name === 'Arabic' ? 'الدارجة' : lang.name}
                </button>
              ))}
            </div>
          </div>

          {/* Theme Toggle */}
          <div className="space-y-4">
            <h3 className="text-xs font-normal text-[var(--sussbury-text-muted)] flex items-center gap-2">
              {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              { 'Appearance'}
            </h3>
            <div className="flex bg-[var(--sussbury-ground)] dark:bg-[var(--sussbury-ground)] p-1.5 rounded-[20px] border border-[var(--sussbury-border)] dark:border-[var(--sussbury-border)]">
              <button
                onClick={() => setTheme('light')}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-[14px] text-xs font-normal transition-all ${
 theme === 'light' ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)]' : 'text-[var(--sussbury-text-muted)]'
 }`}
              >
                <Sun className="w-4 h-4" />
                { 'Light'}
              </button>
              <button
                onClick={() => setTheme('dark')}
                className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-[14px] text-xs font-normal transition-all ${
 theme === 'dark' ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)]' : 'text-[var(--sussbury-text-muted)]'
 }`}
              >
                <Moon className="w-4 h-4" />
                { 'Dark'}
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 bg-[var(--sussbury-ground)] dark:bg-[var(--sussbury-ground)] border-t border-[var(--sussbury-border)] dark:border-[var(--sussbury-border)] px-8 py-6">
          <div className="flex flex-col gap-3">
             <button 
               onClick={onOpenHelp}
               className="flex items-center justify-between p-4 rounded-2xl hover:bg-[var(--sussbury-ground)] dark:hover:bg-[var(--sussbury-ground)] transition-all text-[var(--sussbury-text-muted)] dark:text-[var(--sussbury-text-muted)] w-full"
             >
               <div className="flex items-center gap-3">
                 <HelpCircle className="w-5 h-5 text-[var(--sussbury-text-muted)]" />
                 <span className="font-normal">{ 'Help Center'}</span>
               </div>
               <ChevronRight className={`w-4 h-4 ${ ''}`} />
             </button>
             <button 
               onClick={onLogout}
               className="flex items-center justify-between p-4 rounded-2xl hover:bg-[var(--sussbury-danger)]/10 transition-all text-[var(--sussbury-danger-ink)] w-full"
             >
               <div className="flex items-center gap-3">
                 <LogOut className="w-5 h-5 text-[var(--sussbury-danger-ink)]" />
                 <span className="font-normal">{ 'Log Out'}</span>
               </div>
             </button>
          </div>
        </div>
      </section>

      <div className="text-center text-[10px] text-[var(--sussbury-text-muted)] font-normal leading-loose pb-12">
        Sussbury v1.1.0
      </div>
    </div>
  );
};
