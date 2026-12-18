import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import supabase from '../lib/supabase';
import { Loader2 } from 'lucide-react';

export default function AuthCallbackPage() {
  const navigate = useNavigate();

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        navigate('/');
      }
    });

    // Handle the initial check
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        navigate('/');
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[var(--sussbury-ground)] flex flex-col items-center justify-center font-sans text-[#0070f3] font-normal gap-6">
      <Loader2 className="w-16 h-16 animate-spin" />
      <div className="flex flex-col items-center gap-2">
        <span>Authenticating...</span>
        <span className="text-xs text-[var(--sussbury-text)]/40 font-normal">Verifying Neural Credentials</span>
      </div>
    </div>
  );
}
