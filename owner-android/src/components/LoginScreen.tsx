import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, QrCode } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { unlockAudio } from '../lib/platform';

interface LoginScreenProps {
  onSignedIn: () => void;
}

export function LoginScreen({ onSignedIn }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    setErrorMsg(null);
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMsg(error.message || 'Invalid email or password.');
        return;
      }

      onSignedIn();
    } catch {
      setErrorMsg('Network error. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F4F5F3] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div
            className="mx-auto flex h-16 w-16 items-center justify-center rounded-[20px] shadow-md"
            style={{ background: 'linear-gradient(145deg, #12664C 0%, #093B2C 100%)' }}
          >
            <QrCode className="h-8 w-8 text-[#F5B041]" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-[#151916]">
            Loyalty Owner
          </h1>
          <p className="mt-1 text-sm text-[#6C766E]">
            Sign in to approve scans and manage your counter.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="panel-card space-y-4 rounded-[24px] p-6">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-[#FEF3F2] px-3.5 py-2.5 text-sm text-[#B42318]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="owner-email" className="mb-1.5 block text-xs font-bold tracking-wide text-[#475049] uppercase">
              Owner Email
            </label>
            <input
              id="owner-email"
              type="email"
              autoComplete="email"
              required
              placeholder="owner@yourshop.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] px-4 py-3 text-[15px] font-medium text-[#151916] placeholder:text-[#98A19A] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="owner-password" className="mb-1.5 block text-xs font-bold tracking-wide text-[#475049] uppercase">
              Password
            </label>
            <div className="relative">
              <input
                id="owner-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-[#C2C8BE] bg-[#FAFBFA] py-3 pr-11 pl-4 text-[15px] font-medium text-[#151916] placeholder:text-[#98A19A] focus:border-[#0F5A43] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#6C766E] hover:bg-[#ECEEE9] hover:text-[#151916] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-[15px] font-bold cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4 text-[#F5B041]" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#6C766E]">
          Use your Supabase Auth owner account credentials.
        </p>
      </div>
    </div>
  );
}
