import React, { lazy, Suspense } from 'react';
import { MotionConfig } from 'motion/react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/authContext';
import { ThemeProvider } from './lib/themeContext';
import { ToastProvider } from './components/ui/Toast';
import { AppLayout } from './components/layout/AppLayout';
import { RoleProtectedRoute } from './components/auth/RoleProtectedRoute';
import { SiteFooter } from './components/layout/SiteFooter';
import { CookieBanner } from './features/public/CookieBanner';

const LandingView = lazy(() => import('./features/public/LandingView').then(m => ({ default: m.LandingView })));
const PricingView = lazy(() => import('./features/public/PricingView').then(m => ({ default: m.PricingView })));
const LoginView = lazy(() => import('./features/auth/LoginView').then(m => ({ default: m.LoginView })));
const RegisterView = lazy(() => import('./features/auth/RegisterView').then(m => ({ default: m.RegisterView })));
const InvitationAcceptView = lazy(() => import('./features/auth/InvitationAcceptView').then(m => ({ default: m.InvitationAcceptView })));
const ArrepentimientoView = lazy(() => import('./features/public/ArrepentimientoView').then(m => ({ default: m.ArrepentimientoView })));
const UiGalleryView = lazy(() => import('./features/public/UiGalleryView').then(m => ({ default: m.UiGalleryView })));
const LegalPageView = lazy(() => import('./features/public/LegalPageView').then(m => ({ default: m.LegalPageView })));
const NotFoundView = lazy(() => import('./features/public/NotFoundView').then(m => ({ default: m.NotFoundView })));
const RedirectScanView = lazy(() => import('./features/public/RedirectScanView').then(m => ({ default: m.RedirectScanView })));
const BusinessDashboard = lazy(() => import('./features/business/BusinessDashboard').then(m => ({ default: m.BusinessDashboard })));
const AccountView = lazy(() => import('./features/business/AccountView').then(m => ({ default: m.AccountView })));
const ManufacturerDashboard = lazy(() => import('./features/manufacturer/ManufacturerDashboard').then(m => ({ default: m.ManufacturerDashboard })));
const AdminDashboard = lazy(() => import('./features/admin/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const StatusPageView = lazy(() => import('./features/status/StatusPageView').then(m => ({ default: m.StatusPageView })));



const ConditionalSiteChrome: React.FC = () => {
  const { pathname } = useLocation();
  const isWorkspace = /^\/(resumen|resenas|carteles|equipo|cuenta|fabricante|admin|login|ingresar|registro|comenzar|invitacion)(\/|$)/.test(pathname);
  if (isWorkspace) return null;
  return <><SiteFooter /><CookieBanner /></>;
};

const AccountRouter: React.FC = () => {
  const { user } = useAuth();
  if (user?.role === 'business_owner' || user?.role === 'business_staff') return <BusinessDashboard />;
  return <AccountView />;
};

// Redirección dinámica según el rol del usuario
const DynamicPanelRedirect: React.FC = () => {
  const { user } = useAuth();
  if (user?.role === 'platform_admin') return <Navigate to="/admin" replace />;
  if (user?.role === 'manufacturer_admin' || user?.role === 'manufacturer_staff' || user?.role === 'manufacturer_viewer') return <Navigate to="/fabricante" replace />;
  return <Navigate to="/resumen" replace />;
};

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <MotionConfig reducedMotion="user">
          <BrowserRouter>
            <Suspense fallback={<div role="status" className="min-h-screen grid place-items-center text-sm text-white/70">Cargando Tábora Reviews...</div>}>
            <Routes>
              {/* Página Principal (Home con Hero RIVR + Secciones Toque) */}
              <Route path="/" element={<LandingView />} />

              {/* Página dedicada de Precios y Tarifas */}
              <Route path="/precios" element={<PricingView />} />

              {/* Registro y autenticación */}
              <Route path="/login" element={<LoginView />} />
              <Route path="/ingresar" element={<LoginView />} />
              <Route path="/registro" element={<RegisterView />} />
              <Route path="/invitacion/:token" element={<InvitationAcceptView />} />
              <Route path="/comenzar" element={<RegisterView />} />

              {/* Redirección rápida de escaneo de cartel físico (/r/:shortCode) */}
              <Route path="/r/:shortCode" element={<RedirectScanView />} />

              {/* Rutas de Paneles montadas sobre AppLayout */}
              <Route element={<AppLayout />}>
                {/* 1. Panel de Negocio (Exclusivo comercios y staff) */}
                <Route element={<RoleProtectedRoute allowedRoles={['business_owner', 'business_staff']} />}>
                  <Route path="/resumen" element={<BusinessDashboard />} />
                  <Route path="/resenas" element={<BusinessDashboard />} />
                  <Route path="/carteles" element={<BusinessDashboard />} />
                  <Route path="/equipo" element={<BusinessDashboard />} />
                  <Route path="/canales" element={<Navigate to="/resenas" replace />} />
                  <Route path="/reportes" element={<Navigate to="/resumen" replace />} />
                </Route>

                {/* 2. Panel de Fabricante (Exclusivo imprentas y talleres) */}
                <Route element={<RoleProtectedRoute allowedRoles={['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer']} />}>
                  <Route path="/fabricante" element={<ManufacturerDashboard />} />
                  <Route path="/fabricante/*" element={<ManufacturerDashboard />} />
                </Route>

                {/* 3. Panel de Super Admin (Exclusivo administradores de plataforma) */}
                <Route element={<RoleProtectedRoute allowedRoles={['platform_admin']} />}>
                  <Route path="/admin" element={<AdminDashboard />} />
                  <Route path="/admin/*" element={<AdminDashboard />} />
                </Route>

                {/* 4. Configuración de Cuenta y Perfil (Para cualquier usuario autenticado) */}
                <Route element={<RoleProtectedRoute allowedRoles={['business_owner', 'business_staff', 'manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer', 'platform_admin']} />}>
                  <Route path="/cuenta" element={<AccountRouter />} />
                </Route>
              </Route>

              {/* Redirecciones canónicas que respetan el rol */}
              <Route
                path="/panel"
                element={
                  <RoleProtectedRoute allowedRoles={['business_owner', 'business_staff', 'manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer', 'platform_admin']}>
                    <DynamicPanelRedirect />
                  </RoleProtectedRoute>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <RoleProtectedRoute allowedRoles={['business_owner', 'business_staff', 'manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer', 'platform_admin']}>
                    <DynamicPanelRedirect />
                  </RoleProtectedRoute>
                }
              />

              {/* Monitor de Estado en Vivo */}
              <Route path="/status" element={<StatusPageView />} />

              {/* Galería de Componentes UI */}
              <Route path="/ui" element={<UiGalleryView />} />

              {/* Páginas Legales y Auxiliares */}
              <Route path="/terminos" element={<Navigate to="/terms" replace />} />
              <Route path="/terms" element={<LegalPageView forcedDocId="terminos" />} />
              <Route path="/eula" element={<LegalPageView forcedDocId="eula" />} />
              <Route path="/privacidad" element={<Navigate to="/privacy" replace />} />
              <Route path="/privacy" element={<LegalPageView forcedDocId="privacidad" />} />
              <Route path="/cookies" element={<Navigate to="/privacy" replace />} />
              <Route path="/arrepentimiento" element={<ArrepentimientoView />} />

              {/* 404 No Encontrado */}
              <Route path="*" element={<NotFoundView />} />
            </Routes>
            </Suspense>
            <ConditionalSiteChrome />
          </BrowserRouter>
          </MotionConfig>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
