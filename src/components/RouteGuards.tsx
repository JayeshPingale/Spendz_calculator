import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm" style={{ color: 'var(--fg-muted)' }}>
        Checking session…
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
}

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user || user.role !== 'admin') {
    return (
      <div className="bw-card p-6 text-center">
        <p className="font-semibold text-base mb-1">Admin Access Required</p>
        <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
          Only administrators can manage resets, history restores, members, or AI API keys.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}
