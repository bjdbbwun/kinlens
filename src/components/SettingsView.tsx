import React from 'react';
import { Languages, Moon, Sun, User, HelpCircle, LogOut, ChevronRight } from 'lucide-react';
import { AppLanguage } from '../constants/translations';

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

const COPY = {
  en: {
    title: 'Settings',
    profile: 'Account',
    language: 'Language',
    appearance: 'Appearance',
    light: 'Light',
    dark: 'Dark',
    help: 'Help',
    logout: 'Log out',
    unknownUser: 'You',
  },
  ar: {
    title: 'الإعدادات',
    profile: 'الحساب',
    language: 'اللغة',
    appearance: 'الشكل',
    light: 'فاتح',
    dark: 'غامق',
    help: 'المساعدة',
    logout: 'تسجيل الخروج',
    unknownUser: 'أنت',
  },
};

export const SettingsView = ({ language, setLanguage, theme, setTheme, user, profile, onLogout, onOpenHelp }: SettingsViewProps) => {
  const uiLanguage = language === 'Auto' ? 'Arabic' : language;
  const c = uiLanguage === 'Arabic' ? COPY.ar : COPY.en;
  const initial = profile?.full_name?.[0] || user?.email?.[0] || 'S';

  const languages: { name: AppLanguage; label: string }[] = [
    { name: 'Arabic', label: 'الدارجة' },
    { name: 'English', label: 'English' },
    { name: 'French', label: 'Français' },
    { name: 'Spanish', label: 'Español' },
    { name: 'German', label: 'Deutsch' },
    { name: 'Dutch', label: 'Nederlands' },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-6" dir={uiLanguage === 'Arabic' ? 'rtl' : 'ltr'}>
      <h1 className="text-2xl font-normal tracking-tight text-[var(--sussbury-text)]">{c.title}</h1>

      <section className="overflow-hidden rounded-2xl border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)]">
        <div className="border-b border-[var(--sussbury-border)] p-5">
          <h2 className="flex items-center gap-2 text-xs text-[var(--sussbury-text-muted)]">
            <User className="h-4 w-4" />
            {c.profile}
          </h2>
          <div className="mt-4 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--sussbury-navy)] text-lg text-[var(--sussbury-ivory)]">
              {initial}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm text-[var(--sussbury-text)]">{profile?.full_name || c.unknownUser}</p>
              <p dir="ltr" className="truncate text-xs text-[var(--sussbury-text-muted)]">{user?.email}</p>
            </div>
          </div>
        </div>

        <div className="space-y-6 p-5">
          <div className="space-y-3">
            <h2 className="flex items-center gap-2 text-xs text-[var(--sussbury-text-muted)]">
              <Languages className="h-4 w-4" />
              {c.language}
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {languages.map((lang) => (
                <button
                  key={lang.name}
                  onClick={() => setLanguage(lang.name)}
                  className={`rounded-xl px-3 py-2.5 text-xs transition-colors ${
                    language === lang.name
                      ? 'bg-[var(--sussbury-navy)] text-[var(--sussbury-ivory)]'
                      : 'bg-[var(--sussbury-ground)] text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-text)]'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="flex items-center gap-2 text-xs text-[var(--sussbury-text-muted)]">
              {theme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              {c.appearance}
            </h2>
            <div className="flex gap-2">
              <button
                onClick={() => setTheme('light')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs transition-colors ${
                  theme === 'light'
                    ? 'bg-[var(--sussbury-navy)] text-[var(--sussbury-ivory)]'
                    : 'bg-[var(--sussbury-ground)] text-[var(--sussbury-text-muted)]'
                }`}
              >
                <Sun className="h-4 w-4" />
                {c.light}
              </button>
              <button
                onClick={() => setTheme('dark')}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs transition-colors ${
                  theme === 'dark'
                    ? 'bg-[var(--sussbury-navy)] text-[var(--sussbury-ivory)]'
                    : 'bg-[var(--sussbury-ground)] text-[var(--sussbury-text-muted)]'
                }`}
              >
                <Moon className="h-4 w-4" />
                {c.dark}
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-[var(--sussbury-border)] p-5">
          <div className="flex flex-col gap-2">
            <button
              onClick={onOpenHelp}
              className="flex w-full items-center justify-between rounded-xl p-3 text-[var(--sussbury-text-muted)] transition-colors hover:bg-[var(--sussbury-ground)]"
            >
              <span className="flex items-center gap-3">
                <HelpCircle className="h-5 w-5" />
                <span className="text-sm">{c.help}</span>
              </span>
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
            <button
              onClick={onLogout}
              className="flex w-full items-center justify-between rounded-xl p-3 text-[var(--sussbury-danger-ink)] transition-colors hover:bg-[var(--sussbury-danger)]/10"
            >
              <span className="flex items-center gap-3">
                <LogOut className="h-5 w-5" />
                <span className="text-sm">{c.logout}</span>
              </span>
            </button>
          </div>
        </div>
      </section>

      <p className="pb-6 text-center text-[10px] text-[var(--sussbury-text-muted)]">Sussbury v1.1.0</p>
    </div>
  );
};
