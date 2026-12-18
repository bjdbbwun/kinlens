import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mail, Lock, User, Eye, EyeOff, Shield, ShieldCheck, CheckCircle2, Loader2, X } from 'lucide-react';
import { productLine } from '../constants/product-line';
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


// The screen someone meets before they trust the product with anything. It says
// the same three things in Darija as in English: what this is, what to do, and
// what happens if it does not work.
const AUTH_COPY = {
  en: {
    asideTitle: 'Check the link. See the reasons.',
    tagline: 'Check before you trust',
    signInTitle: 'Sign in',
    createTitle: 'Create account',
    google: 'Continue with Google',
    fullName: 'Full Name',
    guardian: 'Guardian',
    senior: 'Senior',
    email: 'Email address',
    password: 'Password',
    confirm: 'Confirm Password',
    agreeLead: 'I agree to the',
    terms: 'Terms of Service',
    and: 'and',
    privacy: 'Privacy Policy',
    forgot: 'Forgot Password?',
    submitSignIn: 'Sign In',
    submitCreate: 'Create Account',
    noAccount: "Don't have an account? ",
    signUp: 'Sign Up',
    haveAccount: 'Already have an account? ',
    resetTitle: 'Reset Password',
    resetBody: "Enter your email and we'll send you a reset link",
    resetSend: 'Send Reset Link',
    resetBack: 'Back to Sign In',
    errMismatch: 'That email and password do not match.',
    errRate: 'Too many attempts. Wait a minute and try again.',
    errServer: 'We could not reach the server. Check your connection and try again.',
    errTerms: 'Please agree to the Terms and Privacy Policy',
    resetSent: 'Reset link sent. Check your email.',
    errOauth: 'Signing in with Google did not work. Try again in a moment.',
  },
  ar: {
    asideTitle: 'افحص الرابط. اقرأ الأسباب.',
    tagline: 'تحقق قبل أن تثق',
    signInTitle: 'دخول',
    createTitle: 'إنشاء حساب',
    google: 'المتابعة عبر Google',
    fullName: 'الاسم الكامل',
    guardian: 'أنا أحمي',
    senior: 'أنا المحمي',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    confirm: 'تأكيد كلمة المرور',
    agreeLead: 'أوافق على',
    terms: 'شروط الاستخدام',
    and: 'و',
    privacy: 'سياسة الخصوصية',
    forgot: 'نسيت كلمة المرور؟',
    submitSignIn: 'دخول',
    submitCreate: 'إنشاء الحساب',
    noAccount: 'ليس لديك حساب؟ ',
    signUp: 'سجّل',
    haveAccount: 'لديك حساب؟ ',
    resetTitle: 'تغيير كلمة المرور',
    resetBody: 'اكتب بريدك وسنرسل لك رابطاً.',
    resetSend: 'أرسل الرابط',
    resetBack: 'العودة إلى الدخول',
    errMismatch: 'البريد أو كلمة المرور غير صحيحين.',
    errRate: 'محاولات كثيرة. انتظر قليلاً وأعد المحاولة.',
    errServer: 'تعذر الوصول إلى الخادم. تحقق من الاتصال وأعد المحاولة.',
    errTerms: 'يجب الموافقة على الشروط وسياسة الخصوصية.',
    resetSent: 'أرسلنا الرابط. تحقق من بريدك.',
    errOauth: 'تعذر الدخول عبر Google. أعد المحاولة بعد قليل.',
  },
};

const GoogleIcon = () => (
  <svg width="24" height="24"viewBox="0 0 24 24"fill="none"xmlns="http://www.w3.org/2000/svg">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"fill="#34A853"/>
    <path d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"fill="#EA4335"/>
  </svg>
);

const SussburyLogo = ({ className = ""}: { className?: string }) => (
  <div className={`flex items-center gap-3 ${className}`}>
    {/* The scaffold pointed this at /image_0.png, which was never in the repo. */}
    <ShieldCheck className="w-8 h-8 text-[var(--sussbury-accent)]"/>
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
  const [role, setRole] = useState<'guardian'| 'senior'>('guardian');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordStrength, setPasswordStrength] = useState(0); // 0-3
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const t = translations[language];
  const c = language === 'Arabic' ? AUTH_COPY.ar : AUTH_COPY.en;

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
      setError( 'Please fill in all required fields');
      return false;
    }
    if (!isLogin) {
      if (!fullName) {
        setError( 'Please enter your full name');
        return false;
      }
      if (password !== confirmPassword) {
        setError( 'Passwords do not match');
        return false;
      }
      if (!agreedToTerms) {
        setError(c.errTerms);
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
      const plain =  /invalid|credential/i.test(raw)
          ? c.errMismatch : /rate|too many/i.test(raw)
            ? c.errRate : c.errServer;
      setError(plain);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuth = async (provider: 'google'| 'apple') => {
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
      setError(c.errOauth);
      setIsLoading(false);
    }
  };

  return (
    <div dir={language === 'Arabic' ? 'rtl' : 'ltr'} className="relative min-h-[100dvh] overflow-x-hidden bg-[var(--sussbury-ground)] font-sans text-[var(--sussbury-text)]">

      <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-[1120px] flex-col px-5 pb-10 pt-6 sm:px-8 lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-20 lg:py-14">

        {/* Desktop: the left column has to earn its space */}
        <aside className="hidden lg:block">
          <h2 className="mt-11 max-w-[13ch] text-[42px] font-normal leading-[1.06] tracking-tight text-[var(--sussbury-text)]">
            {c.asideTitle}
          </h2>
          <p className="mt-5 max-w-[36ch] text-[15px] font-normal leading-relaxed text-[var(--sussbury-text)]/45">
            {productLine(language)}
          </p>
        </aside>

        <section className="w-full">
          {/* The stacked lockup with the chosen tagline sits here, above the
              form, where the promise matters most. */}
          <div className="mb-6 flex flex-col items-center text-center">
            <img src={dark ? '/brand/wordmark-dark.svg' : '/brand/wordmark-light.svg'} alt="Sussbury" width={129} height={30} className="h-auto w-[129px] select-none"/>
            <p className="mt-2 text-xs text-[var(--sussbury-text-muted)]">{c.tagline}</p>
          </div>
          <div className="w-full">
            <div className="mb-5">
              <h1 className="text-[23px] font-normal leading-tight tracking-tight text-[var(--sussbury-text)]">
                {isLogin ? c.signInTitle : c.createTitle}
              </h1>
            </div>

            {/* One provider row, not two: Apple is not enabled in the auth
                project, so a Continue with Apple button would be a door that
                does not open. It comes back the day Apple is enabled. */}
            <div className="mt-6 space-y-2">
              <button
                type="button"
                onClick={() => handleOAuth('google')}
                className="flex h-[52px] w-full items-center justify-center gap-3 rounded-[26px] border border-[var(--sussbury-border)] text-[15px] font-normal text-[var(--sussbury-text)] transition-all hover:border-[var(--sussbury-accent)]/60"
              >
                <GoogleIcon />
                {c.google}
              </button>
            </div>
          <div className="my-6 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-[var(--sussbury-border)]" />
          </div>

          <form onSubmit={handleAuth} className="space-y-6">
            <AnimatePresence mode="wait">
              {!isLogin && (
                <motion.div
                  key="signup-fields"initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto'}}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-6 overflow-hidden">
                  <div className="relative group">
                    <input
                      type="text" className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !fullName ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${ 'ps-12 pe-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                      placeholder={c.fullName}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                    <div className={`absolute top-[7px] ${ 'start-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                      <User className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]"/>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <button
                      type="button" onClick={() => setRole('guardian')}
                      className={`flex flex-col items-center gap-3 p-4 rounded-2xl border-2 transition-all ${role === 'guardian' ? 'border-[var(--sussbury-accent)] bg-[var(--sussbury-accent)]/10' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] opacity-60 hover:opacity-100 hover:border-[var(--sussbury-accent)]/50'}`}
                    >
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${role === 'guardian' ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] ' : 'bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)]'}`}>
                        <Shield className="w-5 h-5"/>
                      </div>
                      <span className="text-xs font-normal text-[var(--sussbury-text)]">{c.guardian}</span>
                    </button>
                    <button
                      type="button" onClick={() => setRole('senior')}
                      className={`flex flex-col items-center gap-3 p-4 rounded-2xl border-2 transition-all ${role === 'senior' ? 'border-[var(--sussbury-accent)] bg-[var(--sussbury-accent)]/10' : 'border-[var(--sussbury-border)] bg-[var(--sussbury-surface)] opacity-60 hover:opacity-100 hover:border-[var(--sussbury-accent)]/50'}`}
                    >
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${role === 'senior' ? 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] ' : 'bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)]'}`}>
                        <User className="w-5 h-5"/>
                      </div>
                      <span className="text-xs font-normal text-[var(--sussbury-text)]">{c.senior}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="relative group">
              <input
                type="email" className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !email ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${ 'ps-12 pe-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                placeholder={c.email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <div className={`absolute top-[7px] ${ 'start-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                <Mail className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]"/>
              </div>
            </div>

            <div className="space-y-2">
              <div className="relative group">
                <input
                  type={showPassword ? 'text' : 'password'}
                  className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !password ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${ 'ps-12 pe-12'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                  placeholder={c.password}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <div className={`absolute top-[7px] ${ 'start-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                  <Lock className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]"/>
                </div>
                <button
                  type="button" onClick={() => setShowPassword(!showPassword)}
                  className={`absolute top-[8px] ${ 'end-[8px]'} w-[36px] h-[36px] rounded-full flex items-center justify-center text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-accent)] transition-colors`}
                >
                  {showPassword ? <EyeOff className="w-5 h-5"/> : <Eye className="w-5 h-5"/>}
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
                  animate={{ opacity: 1, height: 'auto'}}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-6 overflow-hidden">
                  <div className="relative group">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border ${error && !confirmPassword ? 'border-[var(--sussbury-danger)]/50' : 'border-[var(--sussbury-border)]'} ${ 'ps-12 pe-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                      placeholder={c.confirm}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                    <div className={`absolute top-[7px] ${ 'start-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                      <Lock className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]"/>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <button
                      type="button" onClick={() => setAgreedToTerms(!agreedToTerms)}
                      className={`shrink-0 w-6 h-6 rounded-full border-2 transition-all flex items-center justify-center ${agreedToTerms ? 'bg-[var(--sussbury-accent)] border-[var(--sussbury-accent)]' : 'bg-[var(--sussbury-surface)] border-[var(--sussbury-border)]'}`}
                    >
                      {agreedToTerms && <CheckCircle2 className="w-4 h-4 text-[var(--sussbury-text)]"/>}
                    </button>
                    <span className="text-[14px] text-[var(--sussbury-text-muted)] leading-snug">
                      {c.agreeLead}
                      <a href="#" className="text-[var(--sussbury-accent)] font-normal hover:underline"target="_blank">{c.terms}</a>
                      {c.and}
                      <a href="#" className="text-[var(--sussbury-accent)] font-normal hover:underline"target="_blank">{c.privacy}</a>
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {isLogin && (
              <div className="flex justify-end px-2">
                <button 
                  type="button" onClick={() => setShowForgotModal(true)}
                  className="text-sm font-normal text-[var(--sussbury-accent)] hover:underline">
                  {c.forgot}
                </button>
              </div>
            )}

            {error && (
              <div className="p-4 bg-[var(--sussbury-danger)]/10 border border-[var(--sussbury-danger)]/20 rounded-2xl flex flex-col gap-2 text-[var(--sussbury-danger-ink)] text-xs font-normal">
                <div className="flex items-center gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-[var(--sussbury-danger)]"/>
                  {error}
                </div>
              </div>
            )}

            <button
              type="submit" disabled={isLoading || (!isLogin && !agreedToTerms)}
              className={`w-full h-[52px] rounded-[26px] ${isLoading || (!isLogin && !agreedToTerms) ? 'bg-[var(--sussbury-surface)] text-[var(--sussbury-text-muted)] cursor-not-allowed' : 'bg-[var(--sussbury-accent)] text-[var(--sussbury-ground)] hover:brightness-105 active:scale-95'} font-normal text-base transition-all flex items-center justify-center`}
              onClick={(e) => {
                if (!isLogin && !agreedToTerms) {
                  e.preventDefault();
                  setError(c.errTerms);
                }
              }}
            >
              {isLoading ? (
                <Loader2 className="w-6 h-6 animate-spin"/>
              ) : (
                isLogin ? c.submitSignIn : c.submitCreate
              )}
            </button>
          </form>

            <div className="mt-6 text-center">
              <button
                type="button" onClick={() => {
                  setIsLogin(!isLogin);
                  setError(null);
                }}
                className="text-[13px] font-normal text-[var(--sussbury-text-muted)]">
                {isLogin ? (
                  <>
                    {c.noAccount}
                    <span className="font-normal text-[var(--sussbury-accent)] hover:underline">{c.signUp}</span>
                  </>
                ) : (
                  <>
                    {c.haveAccount}
                    <span className="font-normal text-[var(--sussbury-accent)] hover:underline">{ 'Sign In'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

        </section>

        {/* The footer carries the language switcher and nothing else. */}
        <footer className="mt-8 grid grid-cols-3 items-center justify-items-center gap-x-1 gap-y-1 sm:flex sm:flex-wrap sm:justify-center lg:col-span-2">
          {(['Arabic', 'English', 'French', 'Spanish', 'German', 'Dutch'] as const).map((name) => (
            <button
              key={name}
              type="button" onClick={() => onLanguageChange?.(name)}
              className={`rounded-lg px-1.5 py-1 text-[11px] transition-colors ${
                language === name
                  ? 'text-[var(--sussbury-accent)]' : 'text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-text)]'}`}
            >
              {name === 'Arabic' ? 'الدارجة' : name}
            </button>
          ))}
        </footer>
      </div>

      {/* Forgot Password Modal */}
      <AnimatePresence>
        {showForgotModal && (
          <div className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-black/50 ">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="w-full max-w-[420px] bg-[var(--sussbury-surface)] border border-[var(--sussbury-accent)]/15 rounded-[24px] p-8 md:p-10 relative">
              <button 
                onClick={() => setShowForgotModal(false)}
                className="absolute top-6 right-6 w-9 h-9 rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-accent)] transition-colors">
                <X className="w-5 h-5"/>
              </button>

              <div className="text-center space-y-4 mb-8">
                <div className="w-16 h-16 bg-[var(--sussbury-accent)]/10 rounded-full flex items-center justify-center mx-auto">
                  <Lock className="w-8 h-8 text-[var(--sussbury-accent)]"/>
                </div>
                <h3 className="text-2xl font-normal text-[var(--sussbury-text)]">
                  {c.resetTitle}
                </h3>
                <p className="text-[var(--sussbury-text-muted)] text-sm font-normal">
                  {c.resetBody}
                </p>
              </div>

              <div className="relative group mb-6">
                <input
                  type="email" className={`w-full h-[52px] rounded-[26px] bg-[var(--sussbury-surface)] border border-[var(--sussbury-border)] ${ 'ps-12 pe-4'} text-[15px] font-normal text-[var(--sussbury-text)] placeholder-[var(--sussbury-text-muted)] focus:outline-none focus:border-[var(--sussbury-accent)] focus:ring-[3px] focus:ring-[var(--sussbury-accent)]/10 transition-all`}
                  placeholder={c.email}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <div className={`absolute top-[7px] ${ 'start-[7px]'} w-[38px] h-[38px] rounded-full bg-[var(--sussbury-surface)] flex items-center justify-center`}>
                  <Mail className="w-[18px] h-[18px] text-[var(--sussbury-text-muted)]"/>
                </div>
              </div>

              {resetSent && (
                <p className="mb-4 rounded-xl border border-[var(--sussbury-safe)]/30 bg-[var(--sussbury-safe)]/10 px-4 py-3 text-[13px] font-normal text-[var(--sussbury-safe-ink)]">
                  {c.resetSent}
                </p>
              )}

              <button
                onClick={async () => {
                  if (!email) return;
                  setIsLoading(true);
                  setError(null);
                  try {
                    await supabase.auth.resetPasswordForEmail(email, {
                      redirectTo: `${window.location.origin}/reset-password`
                    });
                    setError(null);
                    setResetSent(true);
                    setShowForgotModal(false);
                  } catch (err: any) {
                    setError(err.message);
                  } finally {
                    setIsLoading(false);
                  }
                }}
                className="w-full h-[52px] rounded-[26px] bg-[var(--sussbury-accent)] hover:brightness-105 text-[var(--sussbury-ground)] font-normal text-base transition-all flex items-center justify-center">
                {isLoading ? <Loader2 className="w-6 h-6 animate-spin"/> : c.resetSend}
              </button>
              
              <button 
                onClick={() => setShowForgotModal(false)}
                className="w-full mt-4 text-sm font-normal text-[var(--sussbury-text-muted)] hover:text-[var(--sussbury-accent)]">
                {c.resetBack}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
