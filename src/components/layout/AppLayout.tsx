import React, { useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, CreditCard, LayoutDashboard, LogOut, QrCode, Settings, Shield, Sparkles, Store, Users, WifiOff, Star, UserRound } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../ui/Toast';
import '../../styles/panel-matte.css';

type NavItem = { id: string; label: string; icon: React.ComponentType<{ size?: number }> ; to: string };

export const AppLayout: React.FC = () => {
  const { user, tenant, tenantOptions, switchTenant, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { success, error: toastError } = useToast();
  const [switching, setSwitching] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);
  React.useEffect(() => {
    const online=()=>setOffline(false), down=()=>setOffline(true);
    window.addEventListener('online',online); window.addEventListener('offline',down);
    return ()=>{window.removeEventListener('online',online);window.removeEventListener('offline',down)};
  }, []);

  const manufacturer = user?.role.startsWith('manufacturer_') || tenant?.type === 'manufacturer';
  const admin = user?.role === 'platform_admin' || tenant?.type === 'platform';
  const activeTab = new URLSearchParams(location.search).get('tab') || (location.pathname === '/fabricante' ? 'resumen' : '');
  const manufacturerItems: NavItem[] = [
    {id:'resumen',label:'Resumen',icon:LayoutDashboard,to:'/fabricante?tab=resumen'},
    {id:'clientes',label:'Comercios',icon:Store,to:'/fabricante?tab=clientes'},
    {id:'lotes',label:'Carteles',icon:QrCode,to:'/fabricante?tab=lotes'},
    {id:'planes',label:'Planes',icon:Star,to:'/fabricante?tab=planes'},
    {id:'cobros',label:'Cobros',icon:CreditCard,to:'/fabricante?tab=cobros'},
    {id:'cuenta',label:'Cuenta',icon:UserRound,to:'/cuenta'},
  ];
  const businessItems: NavItem[] = [
    {id:'resumen',label:'Resumen',icon:LayoutDashboard,to:'/resumen'},
    {id:'resenas',label:'Reseñas de Google',icon:Star,to:'/resenas'},
    {id:'carteles',label:'Carteles',icon:QrCode,to:'/carteles'},
    {id:'equipo',label:'Equipo',icon:Users,to:'/equipo'},
    {id:'cuenta',label:'Cuenta',icon:UserRound,to:'/cuenta'},
  ];
  const adminItems: NavItem[] = [
    {id:'admin',label:'Administración',icon:Shield,to:'/admin'},
    {id:'status',label:'Estado del sistema',icon:Activity,to:'/status'},
    {id:'ui',label:'Galería UI',icon:Sparkles,to:'/ui'},
    {id:'cuenta',label:'Cuenta',icon:UserRound,to:'/cuenta'},
  ];
  const items = admin ? adminItems : manufacturer ? manufacturerItems : businessItems;
  const active = (item:NavItem) => manufacturer ? (item.id==='cuenta' ? location.pathname==='/cuenta' : activeTab===item.id) : location.pathname===item.to;
  const changeTenant = async (id:string) => {
    if(!id||id===tenant?.id)return;
    setSwitching(true);
    try{await switchTenant(id);success('Espacio cambiado');navigate('/panel')}
    catch(err){toastError('No se pudo cambiar de espacio',err instanceof Error?err.message:'Intentá nuevamente.')}
    finally{setSwitching(false)}
  };
  const handleLogout=async()=>{if(!confirmLogout){setConfirmLogout(true);return;}try{await logout();navigate('/login')}catch{navigate('/login')}};

  return (
    <div className="approved-panel">
      {offline&&<div role="status" className="offline-banner"><WifiOff size={14}/> Sin conexión. Mostrando los datos disponibles.</div>}
      <div className="ap">
        <aside>
          <Link to="/" className="logo" aria-label="Tábora Reviews, inicio"><i/>tábora</Link>
          <div className="biz">
            <span className="bd vi sidebar-role">{admin?'Admin':manufacturer?'Fabricante':'Comercio'}</span>
            <b>{tenant?.name || (manufacturer?'Mi taller':admin?'Plataforma':'Mi comercio')}</b>
            <small>{user?.email || 'Cuenta activa'}</small>
            {tenantOptions.length>1&&<select aria-label="Cambiar espacio" value={tenant?.id||''} disabled={switching} onChange={e=>changeTenant(e.target.value)} className="tenant-select">{tenantOptions.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}</select>}
          </div>
          <nav>
            {items.map(item=>{const Icon=item.icon;return <Link key={item.id} to={item.to} className={active(item)?'on':''} aria-current={active(item)?'page':undefined}><Icon size={18}/>{item.label}</Link>})}
          </nav>
          <div className="asf">
            {confirmLogout&&<button type="button" onClick={()=>setConfirmLogout(false)}>Cancelar</button>}
            <button type="button" onClick={handleLogout}><LogOut size={16}/>{confirmLogout?'Confirmar cierre de sesión':'Cerrar sesión'}</button>
          </div>
        </aside>
        <main>
          <Outlet/>
        </main>
      </div>
      <div className="mb">
        {items.map(item=>{const Icon=item.icon;return <Link key={item.id} to={item.to} className={active(item)?'on':''} aria-current={active(item)?'page':undefined}><Icon size={18}/><span>{item.label}</span></Link>})}
      </div>
    </div>
  );
};
