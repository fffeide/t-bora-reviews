/**
 * Tábora Reviews — Panel principal.
 * Estructura adaptada del HTML aprobado: sidebar mate, navegación ultramar y
 * contenido centrado. Conserva las rutas y permisos reales de Reviews.
 */
import React, { useEffect, useState } from 'react';
import '../../styles/panel-matte.css';
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, QrCode, FileText, User as UserIcon, LogOut, Building2,
  Sparkles, WifiOff, Share2, Users, Settings, Shield, Activity, Printer,
  RotateCcw, CreditCard, Store, ArrowRight
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../ui/Toast';

export const AppLayout: React.FC = () => {
  const { user, tenant, tenantOptions, switchTenant, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { success, error: toastError } = useToast();
  const [isSwitchingTenant, setIsSwitchingTenant] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const online = () => setIsOffline(false);
    const offline = () => setIsOffline(true);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  const handleTenantChange = async (tenantId: string) => {
    if (!tenantId || tenantId === tenant?.id) return;
    setIsSwitchingTenant(true);
    try {
      await switchTenant(tenantId);
      success('Comercio cambiado', 'Ahora estás trabajando en el espacio seleccionado.');
      navigate('/panel');
    } catch (err) {
      toastError('No se pudo cambiar de comercio', err instanceof Error ? err.message : 'Intentá nuevamente.');
    } finally {
      setIsSwitchingTenant(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      success('Sesión finalizada', 'Has cerrado sesión correctamente.');
      navigate('/login');
    } catch {
      navigate('/login');
    }
  };

  const isManufacturer = user?.role === 'manufacturer_admin' || tenant?.type === 'manufacturer';
  const isAdmin = user?.role === 'platform_admin' || tenant?.type === 'platform';
  const isBusiness = !isManufacturer && !isAdmin;
  const isProPlan = tenant?.plan === 'pro';
  const activeManufacturerTab = new URLSearchParams(location.search).get('tab') || 'tablero';

  const navClass = ({ isActive }: { isActive: boolean }) =>
    'pm-nav-link' + (isActive ? ' is-active' : '');

  const manufacturerItems = [
    { id: 'tablero', label: 'Tablero', icon: LayoutDashboard },
    { id: 'carteles', label: 'Carteles', icon: QrCode },
    { id: 'negocios', label: 'Comercios', icon: Store },
    { id: 'kit_impresion', label: 'Kit de impresión', icon: Printer },
    { id: 'reposiciones', label: 'Reposiciones', icon: RotateCcw },
    { id: 'equipo', label: 'Equipo del taller', icon: Users },
    { id: 'plan_facturacion', label: 'Plan y cupo', icon: CreditCard },
  ];

  const mobileItems = isAdmin
    ? [
        { to: '/admin', label: 'Admin', icon: Shield },
        { to: '/status', label: 'Estado', icon: Activity },
        { to: '/ui', label: 'Galería', icon: Sparkles },
        { to: '/cuenta', label: 'Cuenta', icon: UserIcon },
      ]
    : isManufacturer
      ? [
          { to: '/fabricante', label: 'Taller', icon: Building2 },
          { to: '/cuenta', label: 'Cuenta', icon: UserIcon },
        ]
      : [
          { to: '/resumen', label: 'Resumen', icon: LayoutDashboard },
          { to: '/carteles', label: 'Carteles', icon: QrCode },
          { to: '/canales', label: 'Canales', icon: Share2 },
          { to: '/reportes', label: 'Reportes', icon: FileText },
          { to: '/cuenta', label: 'Cuenta', icon: UserIcon },
        ];

  return (
    <div className="theme-panel pm-app-shell min-h-screen text-[#f1f1ee]">
      {isOffline && (
        <div role="status" className="pm-offline-banner">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Sin conexión. Mostrando los datos disponibles.</span>
        </div>
      )}

      <aside className="pm-sidebar hidden md:flex">
        <Link to="/" className="pm-brand" aria-label="Tábora Reviews, inicio">
          <span className="pm-brand-mark"><i /></span>
          <span><strong>tábora</strong><small>reviews</small></span>
        </Link>

        <div className="pm-business-box">
          <div className="flex items-center justify-between gap-2">
            <strong className="truncate">{tenant?.name || (isManufacturer ? 'Mi taller' : 'Mi comercio')}</strong>
            <span className="pm-role-tag">{isAdmin ? 'Admin' : isManufacturer ? 'Fabricante' : 'Comercio'}</span>
          </div>
          <small className="block truncate">{user?.name || user?.email || 'Cuenta activa'}</small>
          {tenantOptions.length > 1 && (
            <label className="pm-tenant-select">
              <span className="sr-only">Comercio activo</span>
              <Building2 className="w-3.5 h-3.5" />
              <select
                aria-label="Cambiar comercio activo"
                value={tenant?.id || ''}
                disabled={isSwitchingTenant}
                onChange={(event) => void handleTenantChange(event.target.value)}
              >
                {tenantOptions.map((option) => (
                  <option key={option.id} value={option.id}>{option.name}</option>
                ))}
              </select>
              {isSwitchingTenant && <span className="text-[10px]">…</span>}
            </label>
          )}
        </div>

        {isBusiness && (
          <Link to="/precios" className={'pm-plan-card ' + (isProPlan ? 'pm-plan-pro' : 'pm-plan-free')}>
            <span>Tu plan</span>
            <strong>{isProPlan ? 'Pro' : 'Gratis'}</strong>
            <small>{isProPlan ? 'Herramientas habilitadas' : 'Estadísticas básicas y carteles'}</small>
            {!isProPlan && <span className="pm-plan-link">Conocer Pro <ArrowRight className="w-3 h-3" /></span>}
          </Link>
        )}

        <nav className="pm-sidebar-nav" aria-label="Navegación principal">
          {isAdmin ? (
            <>
              <NavLink to="/admin" className={navClass}><Shield /><span>Super Admin</span></NavLink>
              <NavLink to="/status" className={navClass}><Activity /><span>Estado del sistema</span></NavLink>
              <NavLink to="/ui" className={navClass}><Sparkles /><span>Galería UI</span></NavLink>
            </>
          ) : isManufacturer ? (
            manufacturerItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname.startsWith('/fabricante') && activeManufacturerTab === item.id;
              return (
                <Link
                  key={item.id}
                  to={'/fabricante?tab=' + item.id}
                  className={'pm-nav-link' + (active ? ' is-active' : '')}
                >
                  <Icon /><span>{item.label}</span>
                </Link>
              );
            })
          ) : (
            <>
              <NavLink to="/resumen" className={navClass}><LayoutDashboard /><span>Resumen</span></NavLink>
              <NavLink to="/carteles" className={navClass}><QrCode /><span>Mis carteles</span></NavLink>
              <NavLink to="/canales" className={navClass}><Share2 /><span>Canales</span></NavLink>
              <NavLink to="/reportes" className={navClass}><FileText /><span>Reportes</span></NavLink>
              {isProPlan && <NavLink to="/equipo" className={navClass}><Users /><span>Equipo</span></NavLink>}
            </>
          )}
          <div className="pm-nav-separator" />
          <NavLink to="/cuenta" className={navClass}><Settings /><span>{isManufacturer ? 'Mi cuenta y red' : 'Mi cuenta'}</span></NavLink>
        </nav>

        <div className="pm-sidebar-footer">
          <button type="button" onClick={handleLogout}><LogOut /><span>Cerrar sesión</span></button>
        </div>
      </aside>

      <div className="pm-main-column">
        <header className="pm-mobile-header md:hidden">
          <Link to="/" className="pm-brand" aria-label="Tábora Reviews, inicio">
            <span className="pm-brand-mark"><i /></span>
            <span><strong>tábora</strong><small>reviews</small></span>
          </Link>
          <span className="pm-mobile-user">{user?.name?.trim().charAt(0) || 'U'}</span>
        </header>

        <main className="pm-main-content">
          <Outlet />
        </main>
      </div>

      <nav className="pm-mobile-nav md:hidden" aria-label="Navegación móvil">
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = item.to === '/fabricante'
            ? location.pathname.startsWith('/fabricante')
            : location.pathname === item.to;
          return (
            <NavLink key={item.to} to={item.to} className={'pm-mobile-nav-item' + (active ? ' is-active' : '')}>
              <Icon />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};

export default AppLayout;
