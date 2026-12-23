import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Upload, Table2, FileDown, Settings, LogOut, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useUpload } from '../context/UploadContext';

const NAV = [
  { to: '/upload', label: 'Upload & Preview', short: 'Upload', icon: Upload },
  { to: '/calculations', label: 'Calculations', short: 'Totals', icon: Table2 },
  { to: '/exports', label: 'Exports & Msg', short: 'Export', icon: FileDown },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, dbMode, theme, setTheme, logout } = useAuth();
  const { scanning, scannedDone, scannedTotal, queue } = useUpload();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:flex md:w-60 md:flex-col shrink-0 sticky top-0 h-screen justify-between"
        style={{ backgroundColor: 'var(--bg)', borderRight: '1px solid var(--border)' }}
      >
        <div>
          <div className="px-5 py-5" style={{ borderBottom: '1px solid var(--border)' }}>
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded flex items-center justify-center font-bold text-sm"
                style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-fg)' }}
              >
                SC
              </div>
              <div>
                <div className="font-bold text-sm tracking-tight leading-tight">Spendzz_Calculator</div>
                <div className="text-[11px]" style={{ color: 'var(--fg-subtle)' }}>
                  {dbMode === 'neon' ? 'Neon Postgres · Live' : 'Local SQLite · Ready'}
                </div>
              </div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${isActive ? '' : 'hover:opacity-80'
                  }`
                }
                style={({ isActive }) =>
                  isActive
                    ? { backgroundColor: 'var(--btn-bg)', color: 'var(--btn-fg)' }
                    : { color: 'var(--fg-muted)' }
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1">{label}</span>
                {to === '/upload' && (scanning || queue.length > 0) && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums" style={{ border: '1px solid currentColor' }}>
                    {scanning ? `${scannedDone}/${scannedTotal}` : queue.length}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="p-3 space-y-2" style={{ borderTop: '1px solid var(--border)' }}>
          <div className="px-2 py-1">
            <div className="text-sm font-semibold truncate">{user?.name}</div>
            <div className="text-xs capitalize" style={{ color: 'var(--fg-subtle)' }}>
              {user?.role} · {user?.email}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="bw-btn-outline flex-1 py-1.5 text-xs"
              title="Toggle Light / Dark B&W Theme"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="bw-btn-outline flex-1 py-1.5 text-xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header
        className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3"
        style={{ backgroundColor: 'var(--bg)', borderBottom: '1px solid var(--border)' }}
      >
        <div className="flex items-center gap-2">
          <div
            className="w-7 h-7 rounded flex items-center justify-center font-bold text-xs"
            style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-fg)' }}
          >
            SC
          </div>
          <span className="font-bold text-sm">Spendzz_Calculator</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            className="bw-btn-outline p-1.5"
            aria-label="Toggle theme"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="bw-btn-outline p-1.5"
            aria-label="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 md:p-6 pb-24 md:pb-8 max-w-6xl w-full mx-auto">
        {scanning && location.pathname !== '/upload' && (
          <div
            className="mb-4 px-4 py-2.5 rounded-md flex items-center justify-between gap-3 text-xs font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--btn-bg)', color: 'var(--btn-fg)' }}
            onClick={() => navigate('/upload')}
          >
            <span>
              Uploading &amp; scanning in background ({scannedDone} / {scannedTotal})…
            </span>
            <span className="underline shrink-0">View Queue</span>
          </div>
        )}
        {children}
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4"
        style={{ backgroundColor: 'var(--bg)', borderTop: '1px solid var(--border)' }}
      >
        {NAV.map(({ to, short, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className="flex flex-col items-center justify-center py-2.5 text-[11px] font-medium gap-1"
            style={({ isActive }) =>
              isActive
                ? { backgroundColor: 'var(--btn-bg)', color: 'var(--btn-fg)' }
                : { color: 'var(--fg-muted)' }
            }
          >
            <Icon className="w-4 h-4" />
            {short}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
