import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, Check, Copy, Layers, Plus, QrCode, Search, Store, Tag, Users } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useTheme } from '../../lib/themeContext';
import { api, Tenant, Cartel, BusinessAtRisk, ManufacturerPlan, ManufacturerStaffUser, InvoiceItem, ReplacementOrder } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../lib/formatters';
import { getShortUrl, getShortUrlDisplay } from '../../lib/urls';
import { ManufacturerAtRiskModal } from './ManufacturerAtRiskModal';
import { QuickBusinessModal } from './QuickBusinessModal';
import { CreateCartelModal } from './CreateCartelModal';
import { BatchImportModal } from './BatchImportModal';
import { ReplaceCartelSheet } from '../business/ReplaceCartelSheet';
import { ManufacturerNetworkSection } from './ManufacturerNetworkSection';
import { PrintKitView } from './PrintKitView';
import { ManufacturerBillingView } from './ManufacturerBillingView';
import { ReplacementOrdersView } from './ReplacementOrdersView';

type Tab = 'resumen' | 'clientes' | 'lotes' | 'planes' | 'cobros' | 'marca';
type ManufacturerSummary = {
  businessesCount:number;
  activeCartelesCount:number;
  atRiskCount:number;
  scans30d:number;
  qrScans30d:number;
  nfcScans30d:number;
  scansByDay:Array<{day:string;scans:number}>;
  topCartel:{id:string;name:string;scans:number}|null;
  mrr:number|null;
};
const money = (value:number, currency='ARS') => new Intl.NumberFormat('es-AR',{style:'currency',currency,maximumFractionDigits:0}).format(value);
const dateLabel = (value:string) => { const date=new Date(value); return Number.isNaN(date.getTime())?value:date.toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'numeric'}); };

export const ManufacturerDashboard: React.FC = () => {
  const { tenant, user, updateTenantState } = useAuth();
  const { brandColor, setBrandColor } = useTheme();
  const { success, error: toastError } = useToast();
  const manufacturerId = tenant?.type === 'manufacturer' ? tenant.id : '';
  const canManage = user?.role === 'manufacturer_admin' || user?.role === 'manufacturer_staff';
  const canManageTeam = user?.role === 'manufacturer_admin';
  const [params,setParams] = useSearchParams();
  const activeTab = (params.get('tab') as Tab) || 'resumen';
  const setTab = (tab:Tab) => setParams({tab});
  const [search,setSearch] = useState('');
  const [statusFilter,setStatusFilter] = useState<'todos'|'riesgo'>('todos');
  const [showQuickBusiness,setShowQuickBusiness] = useState(false);
  const [showCreateCartel,setShowCreateCartel] = useState(false);
  const [showBatchImport,setShowBatchImport] = useState(false);
  const [atRiskTarget,setAtRiskTarget] = useState<BusinessAtRisk|null>(null);
  const [replaceTarget,setReplaceTarget] = useState<Cartel|null>(null);
  const [brandName,setBrandName] = useState(tenant?.name||'');
  const [brandColorInput,setBrandColorInput] = useState(brandColor||tenant?.brandColor||'#bec8ff');
  const [brandLogo,setBrandLogo] = useState(tenant?.brandLogo||'');
  const [savingBrand,setSavingBrand] = useState(false);

  const businessesQuery = useDataQuery<Tenant[]>({queryFn:()=>api.listBusinesses(manufacturerId)});
  const cartelesQuery = useDataQuery<Cartel[]>({queryFn:()=>api.listManufacturerCarteles?api.listManufacturerCarteles():Promise.reject(new Error('El servicio de carteles del fabricante no está disponible.'))});
  const riskQuery = useDataQuery<BusinessAtRisk[]>({queryFn:()=>api.getBusinessesAtRisk(manufacturerId)});
  const summaryQuery = useDataQuery<ManufacturerSummary|null>({queryFn:()=>api.getManufacturerSummary?api.getManufacturerSummary():Promise.resolve(null as ManufacturerSummary|null)});
  const planQuery = useDataQuery<ManufacturerPlan>({queryFn:()=>api.getManufacturerPlan(manufacturerId)});
  const invoicesQuery = useDataQuery<InvoiceItem[]>({queryFn:()=>api.listInvoices(manufacturerId)});
  const staffQuery = useDataQuery<ManufacturerStaffUser[]>({queryFn:()=>canManageTeam?api.listManufacturerStaff(manufacturerId):Promise.resolve([])});
  const replacementsQuery = useDataQuery<ReplacementOrder[]>({queryFn:()=>api.listReplacementOrders(manufacturerId)});

  const businesses = businessesQuery.data || [];
  const carteles = useMemo(()=> (cartelesQuery.data||[]).filter(c=>c.manufacturerId===manufacturerId && c.status!=='trash'),[cartelesQuery.data,manufacturerId]);
  const risks = riskQuery.data || [];
  const summary = summaryQuery.data;
  const plan = planQuery.data;
  const invoices = invoicesQuery.data || [];
  const staff = staffQuery.data || [];
  const replacements = replacementsQuery.data || [];
  const filteredBusinesses = useMemo(()=>businesses.filter(b=>{
    const matchesSearch = !search || b.name.toLowerCase().includes(search.toLowerCase()) || b.contactEmail.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter==='todos' || risks.some(risk=>risk.business.id===b.id);
    return matchesSearch && matchesStatus;
  }),[businesses,search,statusFilter]);
  const totalScans = summary?.scans30d ?? null;
  const paid = invoices.filter(i=>i.status==='paid').reduce((sum,i)=>sum+i.amount,0);
  const pending = invoices.filter(i=>i.status==='pending').reduce((sum,i)=>sum+i.amount,0);
  const series = summary?.scansByDay || [];
  const maxSeries = Math.max(1,...series.map(x=>x.scans));
  const atRiskCount = summary?.atRiskCount ?? risks.length;

  const inviteBusiness = async (business:Tenant) => {
    try {
      if (!api.inviteBusiness) throw new Error('Las invitaciones a comercios no están disponibles.');
      const invitation = await api.inviteBusiness(business.id);
      if (!invitation?.inviteToken) throw new Error('El servidor no generó un enlace válido.');
      const url = `${window.location.origin}/invitacion/${encodeURIComponent(invitation.inviteToken)}`;
      await navigator.clipboard.writeText(url);
      success('Invitación copiada','El comercio puede completar su acceso desde ese enlace.');
    } catch(err) { toastError('No se pudo invitar al comercio',err instanceof Error?err.message:'Intentá nuevamente.'); }
  };

  const saveBrand = async () => {
    if (!tenant) return;
    setSavingBrand(true);
    try {
      const updated=await api.updateTenantBrand(tenant.id,{name:brandName.trim(),brandColor:brandColorInput,brandLogo:brandLogo.trim()||undefined});
      updateTenantState({name:updated.name,brandColor:updated.brandColor,brandLogo:updated.brandLogo});
      setBrandColor(brandColorInput);
      success('Marca actualizada','Los cambios quedaron guardados.');
    } catch(err) { toastError('No se pudo guardar la marca',err instanceof Error?err.message:'Error'); }
    finally { setSavingBrand(false); }
  };

  const copyText = async (value:string) => {
    try { await navigator.clipboard.writeText(value); success('Copiado al portapapeles'); }
    catch { toastError('No se pudo copiar','Revisá los permisos del navegador.'); }
  };

  const heading = {
    resumen:['¡Buenas, '+(tenant?.name||'fabricante')+'!','Así viene tu red de comercios hoy.'],
    clientes:['Comercios','Los negocios vinculados a tu taller y su actividad.'],
    lotes:['Lotes','Carteles y códigos registrados en tu red.'],
    planes:['Planes','Tu plan actual, capacidad y uso.'],
    cobros:['Cobros','Facturas y movimientos registrados por Tábora.'],
    marca:['Marca','Identidad de tu taller y accesos del equipo.'],
  }[activeTab] || ['Resumen',''];
  const pageHeader = <div className="ph"><div><h1>{heading[0]}</h1><p>{heading[1]}</p></div>{canManage&&(activeTab==='resumen'||activeTab==='clientes')&&<button className="btn p" onClick={()=>setShowQuickBusiness(true)}><Plus size={16}/> Invitar comercio</button>}{canManage&&activeTab==='lotes'&&<div className="acts"><button className="btn" onClick={()=>setShowBatchImport(true)}>Importar CSV</button><button className="btn p" onClick={()=>setShowCreateCartel(true)}><Plus size={16}/> Crear cartel</button></div>}</div>;

  if (businessesQuery.isLoading || cartelesQuery.isLoading) return <div className="space-y-4"><div className="h-8 w-56 rounded-xl bg-[#111113] animate-pulse"/><div className="kp">{[1,2,3,4].map(n=><div key={n} className="k loading-kpi"/>)}</div><div className="cd loading-panel"/></div>;
  if (businessesQuery.isError || cartelesQuery.isError) return <div className="cd"><h2>No pudimos cargar los datos del taller</h2><p className="hp">{businessesQuery.error?.message||cartelesQuery.error?.message}</p><button className="btn p" onClick={()=>{void businessesQuery.refetch();void cartelesQuery.refetch()}}>Reintentar</button></div>;

  return (
    <div className="approved-panel-content">
      {pageHeader}
      {activeTab==='resumen'&&<>
        <div className="kp">
          <div className="k tint-lavender"><div className="ki"><Store size={18}/></div><span>Comercios vinculados</span><b>{formatNumber(summary?.businessesCount??businesses.length)}</b><small>En tu red de trabajo</small></div>
          <div className="k tint-amber"><div className="ki"><QrCode size={18}/></div><span>Carteles activos</span><b>{formatNumber(summary?.activeCartelesCount??carteles.filter(c=>c.status==='active').length)}</b><small>Carteles registrados en tu red</small></div>
          <div className="k tint-cyan"><div className="ki"><Activity size={18}/></div><span>Escaneos · 30 días</span><b>{totalScans===null?'—':formatNumber(totalScans)}</b><small>{totalScans===null?'Métrica no disponible':'Escaneos QR y NFC registrados'}</small></div>
          <div className="k tint-coral"><div className="ki"><Users size={18}/></div><span>Comercios en riesgo</span><b>{formatNumber(atRiskCount)}</b><small>Sin actividad reciente</small></div>
        </div>
        <div className="bk">
          <section className="cd"><div className="hd"><h2>Toques de la red</h2><span className="lv">Últimos 30 días</span></div>
            {series.length? <div className="ch">{series.slice(-7).map((item,i)=>{const height=Math.max(2,Math.round(item.scans/maxSeries*100));return <div className="chart-col" key={item.day} data-v={item.scans+' toques'}><svg className="chart-svg" viewBox="0 0 24 100" preserveAspectRatio="none"><rect className="chart-bar" x="2" y={100-height} width="20" height={height} rx="4"/></svg><small>{new Date(item.day+'T12:00:00').toLocaleDateString('es-AR',{weekday:'short'})}</small></div>})}</div>:<div className="empty">Todavía no hay una serie diaria disponible.</div>}
          </section>
          <section className="cd"><div className="hd"><h2>Actividad destacada</h2><span className="bd vi">Datos reales</span></div>
            {summary?.topCartel?<div className="row"><div className="av avatar-lavender"><QrCode size={18}/></div><div className="t"><b>{summary.topCartel.name}</b><small>Cartel con más actividad</small></div><strong className="m">{formatNumber(summary.topCartel.scans)} toques</strong></div>:<div className="empty">Todavía no hay un cartel destacado.</div>}
            <div className="row"><div className="av avatar-coral">!</div><div className="t"><b>Comercios en riesgo</b><small>{atRiskCount} requieren seguimiento</small></div><button className="btn s" onClick={()=>setTab('clientes')}>Ver comercios</button></div>
          </section>
        </div>
        <section className="cd"><div className="hd"><h2>Comercios que necesitan atención</h2><button className="btn s" onClick={()=>setTab('clientes')}>Ver todos</button></div>
          {risks.slice(0,4).map((risk,i)=><div className="row" key={risk.business.id}><div className={`av ${['avatar-lavender','avatar-cyan','avatar-amber','avatar-violet'][i%4]}`}>{risk.business.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{risk.business.name}</b><small>{risk.daysWithoutScans===null?'Sin datos de actividad':risk.daysWithoutScans+' días sin toques'}</small></div><button className="btn s" onClick={()=>setAtRiskTarget(risk)}>Ver detalle</button></div>)}
          {!risks.length&&<div className="empty">No hay comercios marcados en riesgo.</div>}
        </section>
      </>}
      {activeTab==='clientes'&&<>
        <section className="cd section-top">
          <div className="hd"><div className="search-control"><Search size={16}/><input aria-label="Buscar comercio" placeholder="Buscar por nombre o correo" value={search} onChange={e=>setSearch(e.target.value)} /></div>
            <div className="tabs">{(['todos','riesgo'] as const).map(s=><button key={s} className={statusFilter===s?'on':''} onClick={()=>setStatusFilter(s)}>{s}</button>)}</div>
          </div>
          {filteredBusinesses.map((business,i)=>{const count=carteles.filter(c=>c.businessId===business.id).length;const risk=risks.find(r=>r.business.id===business.id);return <div className="row" key={business.id}><div className={`av ${['avatar-lavender','avatar-cyan','avatar-amber','avatar-violet'][i%4]}`}>{business.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{business.name}</b><small>{business.contactEmail} · {count} carteles</small></div><span className={'bd '+(risk?'am':'ok')}>{risk?'En riesgo':'Vinculado'}</span><div className="acts">{risk&&<button className="btn s" onClick={()=>setAtRiskTarget(risk)}>Detalle</button>}<button className="btn s" onClick={()=>inviteBusiness(business)}><Copy size={13}/> Invitar</button></div></div>})}
          {!filteredBusinesses.length&&<div className="empty">No hay comercios que coincidan con la búsqueda.</div>}
        </section>
        <section className="cd"><h2>Red de fabricantes</h2><p className="hp">Configurá la presencia pública, materiales, formatos y catálogo del taller.</p><ManufacturerNetworkSection tenant={tenant} onUpdated={()=>{void businessesQuery.refetch();void cartelesQuery.refetch();}} /></section>
        <section className="cd"><h2>Equipo del taller</h2><p className="hp">La administración de usuarios del taller está en la sección Marca.</p><button className="btn s" onClick={()=>setTab('marca')}>Administrar equipo</button></section>
      </>}
      {activeTab==='lotes'&&<>
        <div className="kp kp-three">
          <div className="k tint-lavender"><div className="ki"><Layers size={18}/></div><span>Carteles registrados</span><b>{carteles.length}</b><small>En tu red de fabricación</small></div>
          <div className="k tint-green"><div className="ki"><Check size={18}/></div><span>Activos</span><b>{carteles.filter(c=>c.status==='active').length}</b><small>En funcionamiento</small></div>
          <div className="k tint-amber"><div className="ki"><Tag size={18}/></div><span>Pausados o reemplazados</span><b>{carteles.filter(c=>c.status!=='active').length}</b><small>Revisá su estado</small></div>
        </div>
        <section className="cd"><div className="hd"><h2>Carteles fabricados</h2><span className="bd vi">Datos del servidor</span></div>
          {carteles.map(c=><div className="row" key={c.id}><div className="av avatar-lavender"><QrCode size={18}/></div><div className="t"><b>{c.name}</b><small>{c.businessId} · {getShortUrlDisplay(c.shortCode)} · {formatNumber(c.scansCount||0)} toques</small></div><span className={'bd '+(c.status==='active'?'ok':'mu')}>{c.status}</span><div className="acts"><button className="btn s" onClick={()=>copyText(getShortUrl(c.shortCode))}><Copy size={13}/></button>{canManage&&<button className="btn s" onClick={()=>setReplaceTarget(c)}>Reemplazo</button>}</div></div>)}
          {!carteles.length&&<div className="empty">Todavía no hay carteles asociados a este fabricante.</div>}
        </section>
        <section className="cd"><h2>Kit de impresión</h2><PrintKitView carteles={carteles} businesses={businesses}/></section>
        <section className="cd"><h2>Pedidos de reposición</h2><ReplacementOrdersView orders={replacements} onOrderUpdated={()=>void replacementsQuery.refetch()}/></section>
      </>}
      {activeTab==='planes'&&<section className="cd section-top">
        <div className="hd"><h2>Plan del taller</h2>{plan&&<span className={'bd '+(plan.status==='active'?'ok':'am')}>{plan.status==='active'?'Activo':plan.status==='past_due'?'Pago pendiente':'Período de gracia'}</span>}</div>
        {plan?<><div className="kp kp-three">
          <div className="k tint-lavender"><span>Plan</span><b className="metric-large">{plan.planName}</b><small>Suscripción actual</small></div>
          <div className="k tint-cyan"><span>Cupo utilizado</span><b>{plan.cartelesUsed}/{plan.cartelesLimit}</b><small>Carteles incluidos</small></div>
          <div className="k tint-green"><span>Precio mensual</span><b className="metric-large">{money(plan.pricePerMonth,plan.currency||'ARS')}</b><small>Según tu plan vigente</small></div>
        </div><div className="usage-block"><div className="row-between"><span className="hp">Uso del cupo</span><b className="m">{Math.min(100,Math.round(plan.cartelesUsed/Math.max(1,plan.cartelesLimit)*100))}%</b></div><div className="bar"><progress className="bar-progress" max={Math.max(1,plan.cartelesLimit)} value={plan.cartelesUsed}/></div></div>
        <div className="row"><div className="t"><b>Próxima facturación</b><small>{dateLabel(plan.nextBillingDate)}</small></div><span className="bd">{plan.paymentMethod.brand} ···· {plan.paymentMethod.last4}</span></div>
        {plan.status==='grace_period'&&<p className="hp">Te quedan {plan.graceDaysRemaining} días del período de gracia.</p>}
        <div className="cd"><ManufacturerBillingView plan={plan} invoices={invoices} manufacturerId={manufacturerId} onPlanUpdated={()=>void planQuery.refetch()}/></div>
        </>:<div className="empty">No hay información de plan disponible para esta cuenta.</div>}
      </section>}
      {activeTab==='cobros'&&<section className="cd section-top">
        <div className="hd"><h2>Facturación</h2><span className="bd vi">Movimientos reales</span></div>
        <div className="kp kp-two">
          <div className="k tint-green"><span>Facturado y pagado</span><b className="metric-large-xl">{money(paid)}</b><small>Facturas pagadas</small></div>
          <div className="k tint-amber"><span>Pendiente</span><b className="metric-large-xl">{money(pending)}</b><small>Facturas pendientes</small></div>
        </div>
        {invoices.map(invoice=><div className="row" key={invoice.id}><div className="t"><b>{invoice.number}</b><small>{dateLabel(invoice.date)}</small></div><strong className="m">{money(invoice.amount,invoice.currency||'ARS')}</strong><span className={'bd '+(invoice.status==='paid'?'ok':'am')}>{invoice.status==='paid'?'Pagado':'Pendiente'}</span></div>)}
        {!invoices.length&&<div className="empty">Todavía no hay facturas para mostrar.</div>}
      </section>}
      {activeTab==='marca'&&<>
        <section className="cd section-top"><div className="hd"><h2>Identidad del taller</h2><span className="bd vi">Marca</span></div>
          <div className="g2"><div><label htmlFor="brand-name">Nombre comercial</label><input id="brand-name" value={brandName} onChange={e=>setBrandName(e.target.value)} /></div><div><label htmlFor="brand-color">Color principal</label><input id="brand-color" type="color" value={brandColorInput} onChange={e=>setBrandColorInput(e.target.value)} /></div></div>
          <div className="field-spaced"><label htmlFor="brand-logo">URL del logo (opcional)</label><input id="brand-logo" value={brandLogo} onChange={e=>setBrandLogo(e.target.value)} placeholder="https://..." /></div>
          <div className="acts actions-spaced"><button className="btn p" disabled={!canManage||savingBrand||!brandName.trim()} onClick={saveBrand}>{savingBrand?'Guardando...':'Guardar identidad'}</button></div>
        </section>
        <section className="cd"><div className="hd"><h2>Vista previa de marca</h2><span className="bd vi">Marca blanca</span></div><div className="brand-preview">{brandLogo?<img className="brand-preview-logo" src={brandLogo} alt={brandName||'Logo del taller'}/>:<div className="brand-preview-mark">{(brandName||tenant?.name||'T').slice(0,1).toUpperCase()}</div>}<h3>{brandName||tenant?.name}</h3><p className="hp">{tenant?.slug||'slug'}.tabora.ar</p></div></section>
        <section className="cd"><div className="hd"><h2>Equipo del taller</h2><span className="bd">{staff.length} integrantes</span></div>
          {staff.map(member=><div className="row" key={member.id}><div className="av avatar-lavender">{member.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{member.name}</b><small>{member.email} · {member.role}</small></div>{member.role!=='owner'&&canManageTeam&&<button className="btn s dg" onClick={async()=>{try{await api.removeManufacturerStaff(manufacturerId,member.id);await staffQuery.refetch();success('Integrante eliminado')}catch(err){toastError('No se pudo quitar',err instanceof Error?err.message:'Error')}}}>Quitar</button>}</div>)}
          {!staff.length&&<div className="empty">No hay integrantes adicionales en el equipo.</div>}
          {canManageTeam&&<div className="acts actions-spaced"><button className="btn" onClick={async()=>{try{if(!api.createManufacturerInvite)throw new Error('Las invitaciones del equipo no están disponibles.');const invite=await api.createManufacturerInvite(manufacturerId,{role:'admin',expiresInHours:72});await copyText(invite.inviteUrl)}catch(err){toastError('No se pudo crear la invitación',err instanceof Error?err.message:'Error')}}}><Plus size={14}/> Invitar administrador</button><button className="btn" onClick={async()=>{try{if(!api.createManufacturerInvite)throw new Error('Las invitaciones del equipo no están disponibles.');const invite=await api.createManufacturerInvite(manufacturerId,{role:'viewer',expiresInHours:72});await copyText(invite.inviteUrl)}catch(err){toastError('No se pudo crear la invitación',err instanceof Error?err.message:'Error')}}}><Plus size={14}/> Invitar lector</button></div>}
        </section>
      </>}
      <ManufacturerAtRiskModal isOpen={!!atRiskTarget} onClose={()=>setAtRiskTarget(null)} atRiskItem={atRiskTarget}/>
      <CreateCartelModal isOpen={showCreateCartel} onClose={()=>setShowCreateCartel(false)} manufacturerId={manufacturerId} onCartelesCreated={()=>{void cartelesQuery.refetch();void planQuery.refetch()}}/>
      <QuickBusinessModal isOpen={showQuickBusiness} onClose={()=>setShowQuickBusiness(false)} manufacturerId={manufacturerId} onBusinessCreated={()=>{void businessesQuery.refetch();void cartelesQuery.refetch();void planQuery.refetch()}}/>
      <BatchImportModal isOpen={showBatchImport} onClose={()=>setShowBatchImport(false)} manufacturerId={manufacturerId} onImportComplete={()=>{void businessesQuery.refetch();void cartelesQuery.refetch();void planQuery.refetch()}}/>
      <ReplaceCartelSheet isOpen={!!replaceTarget} onClose={()=>setReplaceTarget(null)} cartel={replaceTarget} onSuccess={()=>{void cartelesQuery.refetch();void replacementsQuery.refetch()}}/>
    </div>
  );
};

export default ManufacturerDashboard;
