import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mail, Lock, User, Eye, EyeOff, Shield, ShieldCheck, CheckCircle2, Loader2, Apple, X } from 'lucide-react';
import supabase from '../lib/supabase';
import { translations, AppLanguage } from '../constants/translations';

interface AuthPageProps {
  language: Exclude<AppLanguage, 'Auto'>;
  // The wordmark is artwork with a colour baked in, so this page has to know
  // which ground it is standing on. In light mode the dark-ground file is
  // cream on cream and all but disappears.
  dark?: boolean;
  onSuccess: () => void;
  onLanguageChange?: (language: Exclude<AppLanguage, 'Auto'>) => void;
}

const GoogleIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
  </svg>
);

const AppleIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="white">
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/>
  </svg>
);

const SussburyLogo = ({ className = "" }: { className?: string }) => (
  <div className={`flex items-center gap-3 ${className}`}>
    {/* The scaffold pointed this at /image_0.png, which was never in the repo. */}
    <ShieldCheck className="w-8 h-8 text-[var(--sussbury-accent)]" />
    <h1 className="text-[28px] font-normal tracking-[-0.5px] text-[var(--sussbury-accent)] select-none">
      Sussbury
    </h1>
  </div>
);

export const AuthPage = ({ language, onSuccess, onLanguageChange, dark = true }: AuthPageProps) => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'guardian' | 'senior'>('guardian');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordStrength, setPasswordStrength] = useState(0); // 0-3
  const [showForgotModal, setShowForgotModal] = useState(false);

  const isRtl = language === 'Arabic';
  const t = translations[language];

  useEffect(() => {
    // Basic password strength calculation
    let strength = 0;
    if (password.length > 5) strength++;
    if (/[A-Z]/.test(password) && /[0-9]/.test(password)) strength++;
    if (/[^A-Za-z0-9]/.test(password)) strength++;
    setPasswordStrength(strength);
  }, [password]);

  const validate = () => {
    if (!email || !password) {
      setError(isRtl ? 'يرجى ملء جميع الحقول المطلوبة' : 'Please fill in all required fields');
      return false;
    }
    if (!isLogin) {
      if (!fullName) {
        setError(isRtl ? 'يرجى إدخال اسمك الكامل' : 'Please enter your full name');
        return false;
      }
      if (password !== confirmPassword) {
        setError(isRtl ? 'كلمات المرور غير متطابقة' : 'Passwords do not match');
        return false;
      }
      if (!agreedToTerms) {
        setError(isRtl ? 'يرجى الموافقة على الشروط والأحكام وسياسة الخصوصية' : 'Please agree to the Terms and Privacy Policy');
        return false;
      }
    }
    return true;
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setError(null);
    console.log(`Starting ${isLogin ? 'Login' : 'Sign Up'} attempt for:`, email);

    try {
      if (isLogin) {
        const { error, data } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          console.error("Supabase Login Error:", error);
          throw error;
        }
        console.log("Login successful:", data.user?.id);
        onSuccess();
      } else {
        const { error, data } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName, role: role },
            emailRedirectTo: `${window.location.origin}/auth/callback`
          }
        });
        if (error) {
          console.error("Supabase Sign-Up Error:", error);
          throw error;
        }
        console.log("Sign-up successful:", data.user?.id);
        onSuccess();
      }
    } catch (err: any) {
      console.error("Authentication Catch Block:", err);
      // The message a person can act on, not the one the service returns.
      const raw = String(err?.message ?? "");
      const plain = isRtl
        ? /invalid|credential/i.test(raw)
          ? 'البريد الإلكتروني أو كلمة المرور غير مطابقة.'
          : /rate|too many/i.test(raw)
            ? 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.'
            : 'تعذّر الاتصال. تحقق من الشبكة وحاول مرة أخرى.'
        : /invalid|credential/i.test(raw)
          ? 'That email and password do not match.'
          : /rate|too many/i.test(raw)
            ? 'Too many attempts. Wait a minute and try again.'
            : 'We could not reach the server. Check your connection and try again.';
      setError(plain);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'apple') => {
    setIsLoading(true);
    setError(null);
    console.log(`Initializing ${provider} OAuth flow...`);
    
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`
        }
      });
      
      if (error) {
        console.error(`${provider} OAuth Error:`, error);
        throw error;
      }
      
      console.log(`${provider} OAuth session initiated`);
    } catch (err: any) {
      console.error(`${provider} OAuth Catch Block:`, err);
      setError(err.message || `Failed to initialize ${provider} login`);
      setIsLoading(false);
    }
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="relative min-h-[100dvh] overflow-x-hidden bg-[var(--sussbury-ground)] font-sans text-[var(--sussbury-text)]">

      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-[1120px] flex-col px-5 pb-10 pt-6 sm:px-8 lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-20 lg:py-14">

        {/* Desktop: the left column has to earn its space */}
        <aside className="hidden lg:block">
          <h2 className="mt-11 max-w-[13ch] text-[42px] font-normal leading-[1.06] tracking-tight text-[var(--sussbury-text)]">
            {isRtl ? 'افحص الرابط، واعرف الأسباب.' : 'Check the link. See the reasons.'}
          </h2>
          <p className="mt-5 max-w-[36ch] text-[15px] font-normal leading-relaxed text-[var(--sussbury-text)]/45">
            {isRtl
              ? 'تطبيق أمان الروابط للعائلات: افحص رابطًا مشبوهًا، واقرأ ما قاسه الفحص، وشاهد من يرتبط بمن وأي تنبيهات وصلت.'
              : 'A link-safety app for families: scan a suspicious link, read what the scan measured, and see who is linked to whom and which alerts came in.'}
          </p>
        </aside>

        <section className="w-full">
          {/* The stacked lockup with the chosen tagline sits here, above the
              form, where the promise matters most. */}
          <div className="mb-6 flex flex-col items-center text-center">
            <img src={dark ? '/brand/stacked-dark.svg' : '/brand/stacked-light.svg'} alt="Sussbury" width={129} height={50} className="h-auto w-[129px] select-none" />
            <p dir="rtl" className="mt-2.5 text-xs text-[var(--sussbury-text-muted)]" style={{ fontFamily: 'var(--sussbury-font-ar)' }}>
              شوف قبل ما تثق
            </p>
          </div>
          <div className="w-full rounded-[22px] border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] p-5 sm:p-7">
            <div className="mb-5">
              <h1 className="text-[23px] font-normal leading-tight tracking-tight text-[var(--sussbury-text)]">
                {isLogin ? (isRtl ? 'تسجيل الدخول' : 'Sign in') : (isRtl ? 'إنشاء حساب' : 'Create account')}
              </h1>
              <p className="mt-1.5 text-[13px] font-normal leading-relaxed text-[var(--sussbury-text-muted)]">
                {isLogin
                  ? (isRtl ? 'ببريدك الإلكتروني، أو تابع باستخدام Google أو Apple.' : 'With your email, or continue with Google or Apple.')
                  : (isRtl ? 'أنشئ حسابك بالبريد الإلكتروني، أو تابع باستخدام Google أو Apple.' : 'Create your account with email, or continue with Google or Apple.')}
              </p>
            </div>

          <form onSubmit={handleAuth} className="space-y-6">
            <AnimatePresence mode="wait">
              {!isLogin && (
                <motion.div
                  key="signup-fields"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-6 overflow-hidden"
                >
                  <div className="relative group">
                    <input
                      type="text"
                      className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !fullName ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${isRtl ? 'pr-12 pl-4 text-right' : 'pl-12 pr-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                      placeholder={isRtl ? 'الاسم الكامل' : 'Full Name'}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                    <div className={`absolute top-[7px] ${isRtl ? 'right-[7px]' : 'left-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                      <User className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <button
                      type="button"
                      onClick={() => setRole('guardian')}
                      className={`flex flex-col items-center gap-3 p-4 rounded-2xl border-2 transition-all ${role === 'guardian' ? 'border-[var(--sussbury-accent)] bg-[var(--sussbury-accent)]/10' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] opacity-60 hover:opacity-100 hover:border-[var(--sussbury-accent)]/50'}`}
                    >
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${role === 'guardian' ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-text)] shadow-lg shadow-none' : 'bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)]'}`}>
                        <Shield className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-normal text-[var(--sussbury-text)]">{isRtl ? 'حارس' : 'Guardian'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('senior')}
                      className={`flex flex-col items-center gap-3 p-4 rounded-2xl border-2 transition-all ${role === 'senior' ? 'border-[var(--sussbury-accent)] bg-[var(--sussbury-accent)]/10' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] opacity-60 hover:opacity-100 hover:border-[var(--sussbury-accent)]/50'}`}
                    >
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${role === 'senior' ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-text)] shadow-lg shadow-none' : 'bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)]'}`}>
                        <User className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-normal text-[var(--sussbury-text)]">{isRtl ? 'أحد كبار السن' : 'Senior'}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="relative group">
              <input
                type="email"
                className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !email ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${isRtl ? 'pr-12 pl-4 text-right' : 'pl-12 pr-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                placeholder={isRtl ? 'البريد الإلكتروني' : 'Email address'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <div className={`absolute top-[7px] ${isRtl ? 'right-[7px]' : 'left-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                <Mail className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]" />
              </div>
            </div>

            <div className="space-y-2">
              <div className="relative group">
                <input
                  type={showPassword ? 'text' : 'password'}
                  className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !password ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${isRtl ? 'pr-12 pl-12 text-right' : 'pl-12 pr-12'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                  placeholder={isRtl ? 'كلمة المرور' : 'Password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <div className={`absolute top-[7px] ${isRtl ? 'right-[7px]' : 'left-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                  <Lock className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]" />
                </div>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className={`absolute top-[8px] ${isRtl ? 'left-[8px]' : 'right-[8px]'} w-[36px] h-[36px] rounded-full flex items-center justify-center text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-accent)] transition-colors`}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              
              {!isLogin && (
                <div className="flex gap-1.5 px-4">
                  <div className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${passwordStrength >= 1 ? 'bg-[var(--sussbury-danger)]' : 'bg-[var(--sussbury-border)]'}`} />
                  <div className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${passwordStrength >= 2 ? 'bg-[var(--sussbury-unknown)]' : 'bg-[var(--sussbury-border)]'}`} />
                  <div className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${passwordStrength >= 3 ? 'bg-[var(--sussbury-safe)]' : 'bg-[var(--sussbury-border)]'}`} />
                </div>
              )}
            </div>

            <AnimatePresence>
              {!isLogin && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-6 overflow-hidden"
                >
                  <div className="relative group">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !confirmPassword ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${isRtl ? 'pr-12 pl-4 text-right' : 'pl-12 pr-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                      placeholder={isRtl ? 'تأكيد كلمة المرور' : 'Confirm Password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                    <div className={`absolute top-[7px] ${isRtl ? 'right-[7px]' : 'left-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                      <Lock className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]" />
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <button
                      type="button"
                      onClick={() => setAgreedToTerms(!agreedToTerms)}
                      className={`shrink-0 w-6 h-6 rounded-full border-2 transition-all flex items-center justify-center ${agreedToTerms ? 'bg-[var(--sussbury-accent)] border-[var(--sussbury-accent)]' : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)]'}`}
                    >
                      {agreedToTerms && <CheckCircle2 className="w-4 h-4 text-[var(--sussbury-text)]" />}
                    </button>
                    <span className="text-[14px] text-[var(--sussbury-text-muted)] leading-snug">
                      {isRtl ? 'أوافق على ' : 'I agree to the '}
                      <a href="#" className="text-[var(--sussbury-accent)] font-normal hover:underline" target="_blank">{isRtl ? 'الشروط والأحكام' : 'Terms of Service'}</a>
                      {isRtl ? ' و ' : ' and '}
                      <a href="#" className="text-[var(--sussbury-accent)] font-normal hover:underline" target="_blank">{isRtl ? 'سياسة الخصوصية' : 'Privacy Policy'}</a>
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {isLogin && (
              <div className="flex justify-end px-2">
                <button 
                  type="button"
                  onClick={() => setShowForgotModal(true)}
                  className="text-sm font-normal text-[var(--sussbury-accent)] hover:underline"
                >
                  {isRtl ? 'نسيت كلمة المرور؟' : 'Forgot Password?'}
                </button>
              </div>
            )}

            {error && (
              <div className="p-4 bg-[var(--sussbury-danger)]/10 border border-[var(--sussbury-danger)]/20 rounded-2xl flex flex-col gap-2 text-[var(--sussbury-danger)] text-xs font-normal">
                <div className="flex items-center gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-[var(--sussbury-danger)]" />
                  {error}
                </div>
                {error.toLowerCase().includes('redirect_uri') && (
                  <div className="mt-2 pt-2 border-t border-[var(--sussbury-danger)]/10 text-[10px] text-[var(--sussbury-danger)] leading-relaxed font-mono">
                    💡 TROUBLESHOOTING: Ensure the Redirect URL is added to Supabase — Auth — Settings — Allowed Redirect URLs.
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || (!isLogin && !agreedToTerms)}
              className={`w-full h-[52px] rounded-[26px] ${isLoading || (!isLogin && !agreedToTerms) ? 'bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)] cursor-not-allowed' : 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] hover:brightness-105 active:scale-95'} font-normal text-base transition-all flex items-center justify-center`}
              onClick={(e) => {
                if (!isLogin && !agreedToTerms) {
                  e.preventDefault();
                  setError(isRtl ? 'يرجى الموافقة على الشروط والخصوصية' : 'Please agree to the Terms and Privacy Policy');
                }
              }}
            >
              {isLoading ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                isLogin ? (isRtl ? 'تسجيل الدخول' : 'Sign In') : (isRtl ? 'إنشاء حساب' : 'Create Account')
              )}
            </button>
          </form>

            <div className="relative my-6 flex items-center justify-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[var(--sussbury-border)]" />
              </div>
              <span className="relative bg-[var(--sussbury-surface)] px-3 text-[10px] font-normal text-[var(--sussbury-text-muted)]">
                {isRtl ? 'أو تابع باستخدام' : 'Or continue with'}
              </span>
            </div>

            {/* Social sign-in, below the form */}
            <div className="flex items-start justify-center gap-10">
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOAuth('google')}
                  aria-label="Continue with Google"
                  className="group flex h-12 w-12 items-center justify-center rounded-full border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] transition-all hover:scale-105 hover:border-[var(--sussbury-accent)]"
                >
                  <span className="transition-transform group-active:scale-90">
                    <GoogleIcon />
                  </span>
                </button>
                <span className="text-[11px] font-normal text-[var(--sussbury-text)]">Google</span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOAuth('apple')}
                  aria-label="Continue with Apple"
                  className="group flex h-12 w-12 items-center justify-center rounded-full border border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] transition-all hover:scale-105 hover:border-[var(--sussbury-accent)]"
                >
                  <span className="transition-transform group-active:scale-95">
                    <AppleIcon />
                  </span>
                </button>
                <span className="text-[11px] font-normal text-[var(--sussbury-text)]">Apple</span>
              </div>
            </div>
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => {
                  setIsLogin(!isLogin);
                  setError(null);
                }}
                className="text-[13px] font-normal text-[var(--sussbury-text-muted)]"
              >
                {isLogin ? (
                  <>
                    {isRtl ? 'ليس لديك حساب؟ ' : "Don't have an account? "}
                    <span className="font-normal text-[var(--sussbury-accent)] hover:underline">{isRtl ? 'إنشاء حساب جديد' : 'Sign Up'}</span>
                  </>
                ) : (
                  <>
                    {isRtl ? 'لديك حساب بالفعل؟ ' : 'Already have an account? '}
                    <span className="font-normal text-[var(--sussbury-accent)] hover:underline">{isRtl ? 'تسجيل الدخول' : 'Sign In'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Phones only: one short line under the form */}
          <p className="mt-6 text-center text-[13px] font-normal leading-relaxed text-[var(--sussbury-text)]/35 lg:hidden">
            {isRtl ? 'افحص رابطًا مشبوهًا واعرف أسباب النتيجة.' : 'Check a suspicious link and see why it got its verdict.'}
          </p>
        </section>

        {/* The footer carries the language switcher and nothing else. */}
        <footer className="mt-8 grid grid-cols-3 items-center justify-items-center gap-x-2 gap-y-1 sm:flex sm:flex-wrap sm:justify-center lg:col-span-2">
          {(['English', 'Arabic', 'French', 'Spanish', 'German', 'Dutch'] as const).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onLanguageChange?.(name)}
              className={`rounded-lg px-2.5 py-1 text-[11px] transition-colors ${
                language === name
                  ? 'text-[var(--sussbury-accent)]'
                  : 'text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-text)]'
              }`}
            >
              {name}
            </button>
          ))}
        </footer>
      </div>

      {/* Forgot Password Modal */}
      <AnimatePresence>
        {showForgotModal && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="w-full max-w-[420px] bg-[var(--sussbury-surface)] border border-[var(--sussbury-accent)]/15 rounded-[24px] p-8 md:p-10 shadow-2xl relative"
            >
              <button 
                onClick={() => setShowForgotModal(false)}
                className="absolute top-6 right-6 w-9 h-9 rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-accent)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="text-center space-y-4 mb-8">
                <div className="w-16 h-16 bg-[var(--sussbury-accent)]/10 rounded-full flex items-center justify-center mx-auto">
                  <Lock className="w-8 h-8 text-[var(--sussbury-accent)]" />
                </div>
                <h3 className="text-2xl font-normal text-[var(--sussbury-text)]">
                  {isRtl ? 'استعادة كلمة المرور' : 'Reset Password'}
                </h3>
                <p className="text-[var(--sussbury-text-muted)] text-sm font-normal">
                  {isRtl ? 'أدخل بريدك الإلكتروني وسنرسل لك رابط استعادة كلمة المرور' : "Enter your email and we'll send you a reset link"}
                </p>
              </div>

              <div className="relative group mb-6">
                <input
                  type="email"
                  className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] ${isRtl ? 'pr-12 pl-4 text-right' : 'pl-12 pr-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                  placeholder={isRtl ? 'البريد الإلكتروني' : 'Email address'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <div className={`absolute top-[7px] ${isRtl ? 'right-[7px]' : 'left-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                  <Mail className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]" />
                </div>
              </div>

              <button
                onClick={async () => {
                  if (!email) return;
                  setIsLoading(true);
                  try {
                    await supabase.auth.resetPasswordForEmail(email, {
                      redirectTo: `${window.location.origin}/reset-password`
                    });
                    alert(isRtl ? 'تم إرسال رابط الاستعادة إلى بريدك الإلكتروني' : 'Reset link sent! Check your email.');
                    setShowForgotModal(false);
                  } catch (err: any) {
                    alert(err.message);
                  } finally {
                    setIsLoading(false);
                  }
                }}
                className="w-full h-[52px] rounded-[26px] bg-[var(--sussbury-accent)] hover:brightness-105 text-[var(--sussbury-ground)] font-normal text-base transition-all flex items-center justify-center"
              >
                {isLoading ? <Loader2 className="w-6 h-6 animate-spin" /> : (isRtl ? 'إرسال رابط الاستعادة' : 'Send Reset Link')}
              </button>
              
              <button 
                onClick={() => setShowForgotModal(false)}
                className="w-full mt-4 text-sm font-normal text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-accent)]"
              >
                {isRtl ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
