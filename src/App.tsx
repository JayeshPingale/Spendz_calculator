import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { UploadProvider } from './context/UploadContext';
import { AuthGuard } from './components/RouteGuards';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { UploadPage } from './pages/UploadPage';
import { CalculationsPage } from './pages/CalculationsPage';
import { ExportsPage } from './pages/ExportsPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <AuthProvider>
      <UploadProvider>
        <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/upload"
            element={
              <AuthGuard>
                <Layout>
                  <UploadPage />
                </Layout>
              </AuthGuard>
            }
          />
          <Route
            path="/calculations"
            element={
              <AuthGuard>
                <Layout>
                  <CalculationsPage />
                </Layout>
              </AuthGuard>
            }
          />
          <Route
            path="/exports"
            element={
              <AuthGuard>
                <Layout>
                  <ExportsPage />
                </Layout>
              </AuthGuard>
            }
          />
          <Route
            path="/settings"
            element={
              <AuthGuard>
                <Layout>
                  <SettingsPage />
                </Layout>
              </AuthGuard>
            }
          />
          <Route path="*" element={<Navigate to="/upload" replace />} />
        </Routes>
      </BrowserRouter>
      </UploadProvider>
    </AuthProvider>
  );
}
