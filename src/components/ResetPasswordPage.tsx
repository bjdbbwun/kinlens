import React, { useState } from 'react';
import { Lock, Eye, EyeOff, Loader2, CheckCircle2 } from 'lucide-react';
import supabase from '../lib/supabase';
import { useNavigate } from 'react-router-dom';

// The page a password-reset email lands on. It was the last screen still built
// on the old blue palette - blue links, a white card floating on a coloured
// gradient, pill inputs and a shadow - so it is written here on the tokens the
// rest of the app uses: one flat surface, one jade primary, no gradients.
const COPY = {
  en: {
    tagline: 'Check before you trust',
    done: 'Your password is updated',
    doneBody: 'Taking you back to sign in.',
    title: 'Set a new password',
    body: 'Enter your new password twice.',
    password: 'New password',
    confirm: 'Confirm password',
    submit: 'Update password',
    show: 'Show password',
    hide: 'Hide password',
    mismatch: 'The two passwords are not the same.',
  },
  ar: {
    tagline: 'تحقق قبل أن تثق',
    done: 'تم تحديث كلمة المرور',
    doneBody: 'سنعيدك إلى صفحة الدخول.',
    title: 'ضع كلمة مرور جديدة',
    body: 'اكتب كلمة المرور الجديدة مرتين.',
    password: 'كلمة المرور الجديدة',
    confirm: 'تأكيد كلمة المرور',
    submit: 'تحديث كلمة المرور',
    show: 'إظهار كلمة المرور',
    hide: 'إخفاء كلمة المرور',
    mismatch: 'كلمتا المرور غير متطابقتين.',
  },
};

export const ResetPasswordPage = ({ dark = true, language = 'Arabic' }: { dark?: boolean; language?: string }) => {
  const c = language === 'Arabic' ? COPY.ar : COPY.en;
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || password !== confirmPassword) {
      setError(c.mismatch);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setSuccess(true);
      setTimeout(() => navigate('/'), 3000);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const field =
    'w-full rounded-[22px] border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] py-3.5 text-[15px] font-normal text-[var(--sussbury-text)] placeholder:text-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)]';

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--sussbury-ground)] px-4 py-10 text-[var(--sussbury-text)]" dir={language === 'Arabic' ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-[420px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src={dark ? '/brand/wordmark-dark.svg' : '/brand/wordmark-light.svg'} alt="Sussbury" width={129} height={30} className="h-auto w-[129px] select-none" />
          <p className="mt-2 text-xs text-[var(--sussbury-text-muted)]">{c.tagline}</p>
        </div>

        <div className="rounded-[22px] border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] p-5 sm:p-7">
          {success ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto mb-4 h-9 w-9 text-[var(--sussbury-safe-ink)]" />
              <h1 className="text-[23px] font-normal leading-tight tracking-tight">
                {c.done}
              </h1>
              <p className="mt-1.5 text-[13px] font-normal leading-relaxed text-[var(--sussbury-text-muted)]">
                {c.doneBody}
              </p>
            </div>
          ) : (
            <>
              <div className="mb-5">
                <h1 className="text-[23px] font-normal leading-tight tracking-tight">
                  {c.title}
                </h1>
                <p className="mt-1.5 text-[13px] font-normal leading-relaxed text-[var(--sussbury-text-muted)]">
                  {c.body}
                </p>
              </div>

              <form onSubmit={handleReset} className="space-y-3">
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sussbury-text-muted)] ltr:left-4 rtl:right-4" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className={`${field} ltr:pl-11 ltr:pr-11 rtl:pr-11 rtl:pl-11`}
                    placeholder={c.password}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? c.hide : c.show}
                    className="absolute top-1/2 h-9 w-9 -translate-y-1/2 rounded-full text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-text)] ltr:right-2 rtl:left-2"
                  >
                    {showPassword ? <EyeOff className="mx-auto h-5 w-5" /> : <Eye className="mx-auto h-5 w-5" />}
                  </button>
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sussbury-text-muted)] ltr:left-4 rtl:right-4" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className={`${field} ltr:pl-11 rtl:pr-11`}
                    placeholder={c.confirm}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>

                {error && (
                  <p className="rounded-xl border border-[var(--sussbury-danger)]/40 bg-[var(--sussbury-danger)]/10 px-4 py-3 text-[13px] font-normal text-[var(--sussbury-danger-ink)]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="mt-1 flex h-12 w-full items-center justify-center rounded-[22px] bg-[var(--sussbury-accent)] text-[15px] font-normal text-[var(--sussbury-ground)] transition-opacity disabled:opacity-60"
                >
                  {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : c.submit}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
