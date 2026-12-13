import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, CircleUserRound, ExternalLink, LayoutDashboard, LogOut, QrCode, ScanLine, Shield, Palette, Sparkles, Star, Store, WifiOff } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../ui/Toast';
import { Wordmark } from '../brand/Wordmark';
import '../../styles/panel-matte.css';

type NavItem = {
  id: string;
  label: string;
  short?: string;
  icon: React.ComponentType<{ size?: number }>;
  to: string;
  /** En el celular no entra en la barra de abajo (se abre desde Mi comercio). */
  dock?: false;
};
type NavGroup = { group: string; items: NavItem[] };

// Equipo se abre desde Mi comercio, como en el panel de Tábora.
const INSIDE_COMERCIO = ['/equipo'];

export const AppLayout: React.FC = () => {
  const { user, tenant, tenantOptions, switchTenant, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { success, error: toastError } = useToast();
  const [switching, setSwitching] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);
  React.useEffect(() => {
    const online = () => setOffline(false), down = () => setOffline(true);
    window.addEventListener('online', online); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', online); window.removeEventListener('offline', down); };
  }, []);

  const manufacturer = user?.role.startsWith('manufacturer_') || tenant?.type === 'manufacturer';
  const admin = user?.role === 'platform_admin' || tenant?.type === 'platform';
  const businessOwner = user?.role === 'business_owner';
  const activeTab = new URLSearchParams(location.search).get('tab') || (location.pathname === '/fabricante' ? 'resumen' : '');

  const manufacturerNav: NavGroup[] = [
    { group: 'Día a día', items: [
      { id: 'resumen', label: 'Resumen', icon: LayoutDashboard, to: '/fabricante?tab=resumen' },
      { id: 'clientes', label: 'Comercios', icon: Store, to: '/fabricante?tab=clientes' },
      { id: 'lotes', label: 'Carteles', icon: QrCode, to: '/fabricante?tab=lotes' },
    ] },
    { group: 'Tu taller', items: [
      // Planes y Cobros todavía no tienen nada andando: vuelven cuando se puedan contratar.
      { id: 'marca', label: 'Marca', icon: Palette, to: '/fabricante?tab=marca' },
      { id: 'cuenta', label: 'Cuenta', icon: CircleUserRound, to: '/cuenta' },
    ] },
  ];
  const businessNav: NavGroup[] = [
    { group: 'Día a día', items: [
      { id: 'resumen', label: 'Inicio', icon: LayoutDashboard, to: '/resumen' },
      { id: 'resenas', label: 'Reseñas de Google', short: 'Reseñas', icon: Star, to: '/resenas' },
      { id: 'carteles', label: 'Carteles', icon: ScanLine, to: '/carteles' },
    ] },
    { group: 'Tu comercio', items: [
      { id: 'comercio', label: 'Mi comercio', short: 'Comercio', icon: Store, to: '/comercio' },
      { id: 'cuenta', label: 'Cuenta', icon: CircleUserRound, to: '/cuenta', dock: false },
    ] },
  ];
  const adminNav: NavGroup[] = [
    { group: 'Plataforma', items: [
      { id: 'admin', label: 'Administración', icon: Shield, to: '/admin' },
      { id: 'status', label: 'Estado del sistema', icon: Activity, to: '/status' },
      { id: 'ui', label: 'Galería UI', icon: Sparkles, to: '/ui' },
      { id: 'cuenta', label: 'Cuenta', icon: CircleUserRound, to: '/cuenta' },
    ] },
  ];
  const groups = admin ? adminNav : manufacturer ? manufacturerNav : businessNav;
  const items = groups.flatMap(g => g.items);
  const active = (item: NavItem) => {
    if (manufacturer) return item.id === 'cuenta' ? location.pathname === '/cuenta' : activeTab === item.id;
    if (item.id === 'comercio') return location.pathname === '/comercio' || INSIDE_COMERCIO.includes(location.pathname);
    return location.pathname === item.to;
  };

  const changeTenant = async (id: string) => {
    if (!id || id === tenant?.id) return;
    setSwitching(true);
    try { await switchTenant(id); success('Espacio cambiado'); navigate('/panel'); }
    catch (err) { toastError('No se pudo cambiar de espacio', err instanceof Error ? err.message : 'Intentá nuevamente.'); }
    finally { setSwitching(false); }
  };
  const handleLogout = async () => { try { await logout(); } finally { navigate('/login'); } };

  // Como "Ver mi Hub" en Tábora: abre la ficha de Google a la que llevan los carteles.
  const reviewUrl = !manufacturer && !admin ? tenant?.reviewUrl : '';

  return (
    <div className="approved-panel">
      {offline && <div role="status" className="offline-banner"><WifiOff size={14} /> Sin conexión. Mostrando los datos disponibles.</div>}
      <div className="ap">
        <aside>
          <Link to="/panel" className="logo" aria-label="Tábora Reviews, inicio del panel"><Wordmark /></Link>
          {tenantOptions.length > 1 && (
            <div className="tenant-switch">
              <select aria-label="Cambiar espacio" value={tenant?.id || ''} disabled={switching} onChange={e => changeTenant(e.target.value)}>
                {tenantOptions.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select>
            </div>
          )}
          <nav aria-label="Secciones del panel">
            {groups.map(group => (
              <React.Fragment key={group.group}>
                <div className="nav-sep">{group.group}</div>
                {group.items.map(item => {
                  const Icon = item.icon;
                  const on = active(item);
                  return <Link key={item.id} to={item.to} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><Icon size={18} />{item.label}</Link>;
                })}
              </React.Fragment>
            ))}
          </nav>
          <div className="asf">
            {!manufacturer && !admin && (reviewUrl
              ? <a href={reviewUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} />Ver mi ficha de Google</a>
              : businessOwner && <button type="button" onClick={() => navigate('/resenas')}><ExternalLink size={16} />Conectá tu ficha</button>)}
            {/* El titular del comercio cierra sesión desde Cuenta; el resto lo tiene acá. */}
            {!businessOwner && <button type="button" onClick={handleLogout} title={user?.email}><LogOut size={16} />Salir</button>}
          </div>
        </aside>
        <main>
          <Outlet />
        </main>
      </div>
      <div className="mb">
        {items.filter(item => item.dock !== false || !businessOwner).map(item => {
          const Icon = item.icon;
          const on = active(item);
          return <Link key={item.id} to={item.to} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}><Icon size={18} /><span>{item.short || item.label}</span></Link>;
        })}
      </div>
    </div>
  );
};
