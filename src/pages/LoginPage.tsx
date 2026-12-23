import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock, Sun, Moon, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login, theme, setTheme } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string })?.from || '/upload';

  const [checkingSetup, setCheckingSetup] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // Real login form (no demo accounts, no pre-filled credentials)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // First-run Admin Setup form (only shown on a brand-new empty DB with 0 users)
  const [adminName, setAdminName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .setupStatus()
      .then((res) => setNeedsSetup(Boolean(res.needsSetup)))
      .catch(() => setNeedsSetup(false))
      .finally(() => setCheckingSetup(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err: any) {
      setError(err.message || 'Invalid email or password.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await api.setupAdmin({
        name: adminName.trim(),
        email: email.trim(),
        password,
      });
      await login(email.trim(), password);
      navigate('/upload', { replace: true });
    } catch (err: any) {
      setError(err.message || 'Setup failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      <div className="absolute top-4 right-4">
        <button
          type="button"
          className="bw-btn-outline py-1.5 px-3 text-xs"
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
        >
          {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          {theme === 'light' ? 'Dark B&W' : 'Light B&W'}
        </button>
      </div>

      <div className="bw-card w-full max-w-sm p-7 space-y-6">
        <div className="text-center space-y-2">
          <div
            className="w-11 h-11 rounded-md mx-auto flex items-center justify-center font-bold text-lg"
            style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-fg)' }}
          >
            SC
          </div>
          <h1 className="text-xl font-bold tracking-tight">Spendzz_Calculator</h1>
          <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            {needsSetup
              ? 'First-Time Setup — Create Admin Account'
              : 'Sign in with your team account'}
          </p>
        </div>

        {error && (
          <div
            className="p-2.5 text-xs rounded text-center font-medium"
            style={{ border: '1px solid var(--border-strong)', backgroundColor: 'var(--bg-muted)' }}
          >
            {error}
          </div>
        )}

        {checkingSetup ? (
          <div className="py-6 text-center text-xs" style={{ color: 'var(--fg-muted)' }}>
            Loading…
          </div>
        ) : needsSetup ? (
          <form onSubmit={handleSetup} className="space-y-3.5">
            <div>
              <label className="text-xs font-medium block mb-1">Admin Full Name</label>
              <input
                type="text"
                className="bw-input"
                required
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Your full name"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Admin Email</label>
              <input
                type="email"
                className="bw-input"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Create Password (min 8 chars)</label>
              <input
                type="password"
                className="bw-input"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Strong password"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Confirm Password</label>
              <input
                type="password"
                className="bw-input"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>
            <button type="submit" className="bw-btn w-full py-2.5 mt-1" disabled={busy}>
              <ShieldCheck className="w-4 h-4" />
              {busy ? 'Creating Admin…' : 'Create Admin Account'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="text-xs font-medium block mb-1">Email</label>
              <input
                type="email"
                className="bw-input"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
              />
            </div>
            <div>
              <label className="text-xs font-medium block mb-1">Password</label>
              <input
                type="password"
                className="bw-input"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
              />
            </div>
            <button type="submit" className="bw-btn w-full py-2.5 mt-1" disabled={busy}>
              <Lock className="w-3.5 h-3.5" />
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        )}

        <p className="text-center text-[11px] pt-2" style={{ color: 'var(--fg-subtle)', borderTop: '1px solid var(--border)' }}>
          {needsSetup
            ? 'This setup screen disables itself permanently once the first admin account is created.'
            : 'Need an account or password reset? Contact your team admin.'}
        </p>
      </div>
    </div>
  );
}
