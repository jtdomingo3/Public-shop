import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import appLogo from '../../assets/app-logo.png';
import {
  getRememberDevice,
  getSavedOwnerEmail,
  ownerSupabase,
  saveOwnerEmail,
  setRememberDevice,
} from '../lib/ownerTypes';
import { unlockAudio } from '../lib/platform';

interface LoginScreenProps {
  onSignedIn: () => void;
}

export function LoginScreen({ onSignedIn }: LoginScreenProps) {
  const [email, setEmail] = useState(() => getSavedOwnerEmail());
  const [password, setPassword] = useState('');
  const [rememberDevice, setRememberDeviceState] = useState(() => getRememberDevice());
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    setErrorMsg(null);
    setLoading(true);

    try {
      setRememberDevice(rememberDevice);

      const { error } = await ownerSupabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        setErrorMsg(error.message || 'Invalid email or password.');
        return;
      }

      saveOwnerEmail(email, rememberDevice);
      onSignedIn();
    } catch {
      setErrorMsg('Network error. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F0F6FC] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto h-20 w-20 overflow-hidden rounded-[22px] shadow-lg ring-2 ring-[#0B5CAD]/15">
            <img src={appLogo} alt="Chabz Loyalty logo" className="h-full w-full object-cover" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-[#0F2137]">
            Chabz Loyalty
          </h1>
          <p className="mt-1 text-sm text-[#647D99]">
            Sign in with your shop&apos;s dedicated owner account.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="panel-card space-y-4 rounded-[24px] p-6">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#C02626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label htmlFor="owner-email" className="mb-1.5 block text-xs font-bold tracking-wide text-[#3B536E] uppercase">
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
              className="w-full rounded-xl border border-[#B6CBE2] bg-[#F5F9FF] px-4 py-3 text-[15px] font-medium text-[#0F2137] placeholder:text-[#8EA3BA] focus:border-[#0B5CAD] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="owner-password" className="mb-1.5 block text-xs font-bold tracking-wide text-[#3B536E] uppercase">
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
                className="w-full rounded-xl border border-[#B6CBE2] bg-[#F5F9FF] py-3 pr-11 pl-4 text-[15px] font-medium text-[#0F2137] placeholder:text-[#8EA3BA] focus:border-[#0B5CAD] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#647D99] hover:bg-[#E6EFF9] hover:text-[#0F2137] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-[#D6E3F0] bg-[#F4F8FD] px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(e) => setRememberDeviceState(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#0B5CAD]"
            />
            <span className="text-xs leading-snug text-[#3B536E]">
              <strong className="block font-bold text-[#0F2137]">Keep me signed in on this device</strong>
              Sign in once — uncheck if you want to log in every time you open the app.
            </span>
          </label>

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
                <Lock className="h-4 w-4 text-[#F7B94B]" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#647D99]">
          Only the session token is stored locally — never your password.
        </p>
      </div>
    </div>
  );
}
