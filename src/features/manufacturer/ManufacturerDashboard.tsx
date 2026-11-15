import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, Check, Copy, Download, Layers, MessageCircle, Plus, QrCode, RefreshCw, Search, Store, Tag, Users, X } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useTheme } from '../../lib/themeContext';
import { api, Tenant, Cartel, BusinessAtRisk, ManufacturerPlan, ManufacturerStaffUser, InvoiceItem, ReplacementOrder } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../lib/formatters';
import { getShortUrl, getShortUrlDisplay } from '../../lib/urls';

type Tab='resumen'|'clientes'|'lotes'|'planes'|'cobros'|'marca';
type ManufacturerSummary={businessesCount:number;activeCartelesCount:number;atRiskCount:number;scans30d:number;qrScans30d:number;nfcScans30d:number;scansByDay:Array<{day:string;scans:number}>;topCartel:{id:string;name:string;scans:number}|null;mrr:number|null};
const money=(value:number,currency='ARS')=>new Intl.NumberFormat('es-AR',{style:'currency',currency,maximumFractionDigits:0}).format(value);
const dateLabel=(value:string)=>{const date=new Date(value);return Number.isNaN(date.getTime())?value:date.toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'numeric'});};

export const ManufacturerDashboard:React.FC=()=>{
  const {tenant,user,updateTenantState}=useAuth();
  const {brandColor,setBrandColor}=useTheme();
  const {success,error:toastError}=useToast();
  const manufacturerId=tenant?.type==='manufacturer'?tenant.id:'';
  const canManage=user?.role==='manufacturer_admin'||user?.role==='manufacturer_staff';
  const canManageTeam=user?.role==='manufacturer_admin';
  const [params,setParams]=useSearchParams();
  const activeTab=(params.get('tab') as Tab)||'resumen';
  const setTab=(tab:Tab)=>setParams({tab});
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState<'todos'|'riesgo'>('todos');

  const [merchantInvite,setMerchantInvite]=useState<{url:string;expiresAt:string}|null>(null);
  const [creatingInvite,setCreatingInvite]=useState(false);

  const [riskDetail,setRiskDetail]=useState<BusinessAtRisk|null>(null);
  const [replaceTarget,setReplaceTarget]=useState<Cartel|null>(null);
  const [replaceReason,setReplaceReason]=useState<ReplacementOrder['reason']>('broken');
  const [replaceName,setReplaceName]=useState('');
  const [replaceLocation,setReplaceLocation]=useState('');
  const [replacing,setReplacing]=useState(false);
  const [addingPack,setAddingPack]=useState(false);

  const [brandName,setBrandName]=useState(tenant?.name||'');
  const [brandColorInput,setBrandColorInput]=useState(brandColor||tenant?.brandColor||'#bec8ff');
  const [brandLogo,setBrandLogo]=useState(tenant?.brandLogo||'');
  const [savingBrand,setSavingBrand]=useState(false);
  useEffect(()=>{
    if(!tenant)return;
    setBrandName(tenant.name||'');
    setBrandColorInput(tenant.brandColor||'#bec8ff');
    setBrandLogo(tenant.brandLogo||'');
    if(tenant.brandColor)setBrandColor(tenant.brandColor);
  },[tenant?.id,tenant?.name,tenant?.brandColor,tenant?.brandLogo,setBrandColor]);

  const businessesQuery=useDataQuery<Tenant[]>({queryFn:()=>api.listBusinesses(manufacturerId)});
  const cartelesQuery=useDataQuery<Cartel[]>({queryFn:()=>api.listManufacturerCarteles?api.listManufacturerCarteles():Promise.reject(new Error('El servicio de carteles del fabricante no está disponible.'))});
  const riskQuery=useDataQuery<BusinessAtRisk[]>({queryFn:()=>api.getBusinessesAtRisk(manufacturerId)});
  const summaryQuery=useDataQuery<ManufacturerSummary|null>({queryFn:()=>api.getManufacturerSummary?api.getManufacturerSummary():Promise.resolve(null as ManufacturerSummary|null)});
  const planQuery=useDataQuery<ManufacturerPlan>({queryFn:()=>api.getManufacturerPlan(manufacturerId)});
  const invoicesQuery=useDataQuery<InvoiceItem[]>({queryFn:()=>api.listInvoices(manufacturerId)});
  const staffQuery=useDataQuery<ManufacturerStaffUser[]>({queryFn:()=>canManageTeam?api.listManufacturerStaff(manufacturerId):Promise.resolve([])});
  const replacementsQuery=useDataQuery<ReplacementOrder[]>({queryFn:()=>api.listReplacementOrders(manufacturerId)});

  const businesses=businessesQuery.data||[];
  const carteles=useMemo(()=>(cartelesQuery.data||[]).filter(c=>c.manufacturerId===manufacturerId&&c.status!=='trash'),[cartelesQuery.data,manufacturerId]);
  const risks=riskQuery.data||[];
  const summary=summaryQuery.data;
  const plan=planQuery.data;
  const invoices=invoicesQuery.data||[];
  const staff=staffQuery.data||[];
  const replacements=replacementsQuery.data||[];
  const filteredBusinesses=useMemo(()=>businesses.filter(b=>{
    const matchesSearch=!search||b.name.toLowerCase().includes(search.toLowerCase())||b.contactEmail.toLowerCase().includes(search.toLowerCase());
    const matchesStatus=statusFilter==='todos'||risks.some(r=>r.business.id===b.id);
    return matchesSearch&&matchesStatus;
  }),[businesses,search,statusFilter,risks]);
  const paid=invoices.filter(i=>i.status==='paid').reduce((sum,i)=>sum+i.amount,0);
  const pending=invoices.filter(i=>i.status==='pending').reduce((sum,i)=>sum+i.amount,0);
  const series=summary?.scansByDay||[];
  const maxSeries=Math.max(1,...series.map(item=>item.scans));
  const chartPoints=series.map((item,index)=>`${series.length<=1?150:10+(index/(series.length-1))*280},${90-(item.scans/maxSeries)*70}`).join(' ');
  const atRiskCount=summary?.atRiskCount??risks.length;

  const copyText=async(value:string)=>{
    try{await navigator.clipboard.writeText(value);success('Copiado al portapapeles');}
    catch{toastError('No se pudo copiar','Revisá los permisos del navegador.');}
  };
  const createMerchantInvite=async()=>{
    setCreatingInvite(true);
    try{
      if(!api.createManufacturerBusinessInvite)throw new Error('Los enlaces de alta para comercios todavía no están disponibles.');
      const invitation=await api.createManufacturerBusinessInvite(manufacturerId);
      setMerchantInvite({url:invitation.inviteUrl,expiresAt:invitation.expiresAt});
      await copyText(invitation.inviteUrl);
      success('Enlace creado','Es único, queda asociado a tu taller y vence en 30 días.');
    }catch(err){toastError('No se pudo crear el enlace',err instanceof Error?err.message:'Error');}
    finally{setCreatingInvite(false);}
  };
  const executeReplacement=async(event:React.FormEvent)=>{
    event.preventDefault();if(!replaceTarget)return;setReplacing(true);
    try{
      const result=await api.replaceCartel(replaceTarget.id,{name:replaceName.trim()||replaceTarget.name,locationDescription:replaceLocation.trim()||replaceTarget.locationDescription,reason:replaceReason});
      await Promise.all([cartelesQuery.refetch(),replacementsQuery.refetch()]);
      setReplaceTarget(null);success('Reemplazo creado',`El nuevo cartel ${result.newCartel.shortCode} conserva el historial.`);
    }catch(err){toastError('No se pudo reemplazar el cartel',err instanceof Error?err.message:'Error');}
    finally{setReplacing(false);}
  };
  const updateReplacementStatus=async(order:ReplacementOrder)=>{
    const next=order.status==='pending'?'in_progress':'completed';
    try{await api.updateReplacementOrderStatus(order.id,next);await replacementsQuery.refetch();success(next==='completed'?'Reposición completada':'Reposición en proceso');}
    catch(err){toastError('No se pudo actualizar la reposición',err instanceof Error?err.message:'Error');}
  };
  const addPack=async(packSize:number)=>{
    setAddingPack(true);
    try{await api.addCartelesPack(manufacturerId,packSize);await planQuery.refetch();success('Cupo ampliado',`Se agregaron ${packSize} carteles al cupo.`);}
    catch(err){toastError('No se pudo ampliar el cupo',err instanceof Error?err.message:'Error');}
    finally{setAddingPack(false);}
  };
  const openPrintKit=async(business:Tenant)=>{
    if(!api.getPrintKit){toastError('Kit no disponible','La exportación todavía no está habilitada.');return;}
    try{const kit=await api.getPrintKit(business.id);window.open(kit.pdfUrl,'_blank','noopener,noreferrer');}
    catch(err){toastError('No se pudo abrir el kit',err instanceof Error?err.message:'Error');}
  };
  const contactRisk=(risk:BusinessAtRisk)=>{
    const message=`Hola ${risk.business.name}, ¿cómo estás? Vimos que hace un tiempo no registrás actividad en tus carteles. Si necesitás ayuda, estamos para darte una mano.`;
    const phone=(risk.business.phone||'').replace(/\D/g,'');
    if(phone)window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`,'_blank','noopener,noreferrer');
    else void copyText(message);
  };
  const handleBrandLogoFile=(file?:File)=>{
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){toastError('Formato no compatible','Elegí una imagen PNG, JPG o WebP.');return;}
    if(file.size>200*1024){toastError('La imagen es muy pesada','El logo debe pesar hasta 200 KB.');return;}
    const reader=new FileReader();
    reader.onload=()=>{if(typeof reader.result==='string')setBrandLogo(reader.result);};
    reader.onerror=()=>toastError('No se pudo leer la imagen','Probá con otro archivo.');
    reader.readAsDataURL(file);
  };
  const saveBrand=async()=>{
    if(!tenant)return;setSavingBrand(true);
    try{
      const updated=await api.updateTenantBrand(tenant.id,{name:brandName.trim(),brandColor:brandColorInput,brandLogo:brandLogo.trim()||undefined});
      updateTenantState({name:updated.name,brandColor:updated.brandColor,brandLogo:updated.brandLogo});
      setBrandColor(brandColorInput);success('Marca actualizada','Los cambios quedaron guardados.');
    }catch(err){toastError('No se pudo guardar la marca',err instanceof Error?err.message:'Error');}
    finally{setSavingBrand(false);}
  };
  const inviteTeam=async(role:'admin'|'viewer')=>{
    try{
      if(!api.createManufacturerInvite)throw new Error('Las invitaciones del equipo no están disponibles.');
      const invite=await api.createManufacturerInvite(manufacturerId,{role,expiresInHours:72});
      await copyText(invite.inviteUrl);
    }catch(err){toastError('No se pudo crear la invitación',err instanceof Error?err.message:'Error');}
  };

  const heading={
    resumen:['¡Buenas, '+(tenant?.name||'fabricante')+'!','Así viene tu red de comercios hoy.'],
    clientes:['Comercios','Los negocios vinculados a tu taller y su actividad.'],
    lotes:['Lotes','Carteles y códigos registrados en tu red.'],
    planes:['Planes','Tu plan actual, capacidad y uso.'],
    cobros:['Cobros','Facturas y movimientos registrados por Tábora.'],
    marca:['Marca','Identidad de tu taller y accesos del equipo.'],
  }[activeTab]||['Resumen',''];
  const pageHeader=<div className="ph"><div><h1>{heading[0]}</h1><p>{heading[1]}</p></div>{canManage&&(activeTab==='resumen'||activeTab==='clientes')&&<button className="btn p" onClick={()=>void createMerchantInvite()} disabled={creatingInvite}><Plus size={16}/> {creatingInvite?'Creando enlace...':'Invitar comercio'}</button>}</div>;

  if(businessesQuery.isLoading||cartelesQuery.isLoading)return <div className="space-y-4"><div className="h-8 w-56 rounded-xl bg-[#111113] animate-pulse"/><div className="kp">{[1,2,3,4].map(n=><div key={n} className="k loading-kpi"/>)}</div><div className="cd loading-panel"/></div>;
  if(businessesQuery.isError||cartelesQuery.isError)return <div className="cd"><h2>No pudimos cargar los datos del taller</h2><p className="hp">{businessesQuery.error?.message||cartelesQuery.error?.message}</p><button className="btn p" onClick={()=>{void businessesQuery.refetch();void cartelesQuery.refetch()}}>Reintentar</button></div>;

  return <div className="approved-panel-content">
    {pageHeader}
    {riskDetail&&<section className="cd"><div className="hd"><h2>{riskDetail.business.name}</h2><button className="btn s" onClick={()=>setRiskDetail(null)}><X size={14}/> Cerrar</button></div><p className="hp">{riskDetail.daysWithoutScans===null?'No hay actividad registrada.':riskDetail.daysWithoutScans+' días sin toques.'}</p><div className="row"><div className="t"><b>{riskDetail.business.contactEmail}</b><small>{riskDetail.business.phone||'Sin WhatsApp registrado'}</small></div><button className="btn p" onClick={()=>contactRisk(riskDetail)}><MessageCircle size={14}/> Contactar comercio</button></div></section>}
    {activeTab==='resumen'&&<>
      <div className="kp">
        <div className="k tint-lavender"><div className="ki"><Store size={18}/></div><span>Comercios vinculados</span><b>{formatNumber(summary?.businessesCount??businesses.length)}</b><small>En tu red de trabajo</small></div>
        <div className="k tint-amber"><div className="ki"><QrCode size={18}/></div><span>Carteles activos</span><b>{formatNumber(summary?.activeCartelesCount??carteles.filter(c=>c.status==='active').length)}</b><small>Carteles registrados en tu red</small></div>
        <div className="k tint-cyan"><div className="ki"><Activity size={18}/></div><span>Escaneos · 30 días</span><b>{summary?formatNumber(summary.scans30d):'—'}</b><small>{summary?'Escaneos QR y NFC registrados':'Métrica no disponible'}</small></div>
        <div className="k tint-coral"><div className="ki"><Users size={18}/></div><span>Comercios en riesgo</span><b>{formatNumber(atRiskCount)}</b><small>Sin interacciones durante 14 días o más</small></div>
      </div>
      <div className="bk">
        <section className="cd"><div className="hd"><h2>Actividad de la red</h2><span className="lv">Últimos 30 días</span></div>
          {series.length?<div className="network-chart-wrap"><svg className="network-line-chart" viewBox="0 0 300 110" role="img" aria-label="Interacciones diarias de los últimos 30 días" preserveAspectRatio="none"><line x1="10" y1="90" x2="290" y2="90" stroke="rgba(255,255,255,.12)" strokeWidth="1"/><line x1="10" y1="55" x2="290" y2="55" stroke="rgba(255,255,255,.08)" strokeWidth="1"/><line x1="10" y1="20" x2="290" y2="20" stroke="rgba(255,255,255,.08)" strokeWidth="1"/><polyline points={chartPoints} fill="none" stroke="#bec8ff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/></svg><div className="row-between hp"><span>{dateLabel(series[0].day)}</span><span>{dateLabel(series[series.length-1].day)}</span></div></div>:<div className="empty">Todavía no hay una serie diaria disponible.</div>}
        </section>
        <section className="cd"><div className="hd"><h2>Actividad destacada</h2><span className="bd vi">Datos reales</span></div>
          {summary?.topCartel?<div className="row"><div className="av avatar-lavender"><QrCode size={18}/></div><div className="t"><b>{summary.topCartel.name}</b><small>Cartel con más actividad</small></div><strong className="m">{formatNumber(summary.topCartel.scans)} toques</strong></div>:<div className="empty">Todavía no hay un cartel destacado.</div>}
          <div className="row"><div className="av avatar-coral">!</div><div className="t"><b>Comercios en riesgo</b><small>{atRiskCount} requieren seguimiento</small></div><button className="btn s" onClick={()=>setTab('clientes')}>Ver comercios</button></div>
        </section>
      </div>
      <section className="cd"><div className="hd"><div><h2>Comercios que necesitan atención</h2><p className="hp">Se consideran en riesgo cuando ninguno de sus carteles registra interacciones reales durante 14 días o más.</p></div><button className="btn s" onClick={()=>setTab('clientes')}>Ver todos</button></div>
        {risks.slice(0,4).map((risk,i)=><div className="row" key={risk.business.id}><div className={`av ${['avatar-lavender','avatar-cyan','avatar-amber','avatar-violet'][i%4]}`}>{risk.business.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{risk.business.name}</b><small>{risk.daysWithoutScans===null?'Sin datos de actividad':risk.daysWithoutScans+' días sin toques'}</small></div><button className="btn s" onClick={()=>setRiskDetail(risk)}>Ver detalle</button><button className="btn s" onClick={()=>contactRisk(risk)}><MessageCircle size={13}/> Contactar</button></div>)}
        {!risks.length&&<div className="empty">No hay comercios marcados en riesgo.</div>}
      </section>
    </>}
    {activeTab==='clientes'&&<>
      {merchantInvite&&<section className="cd section-top"><div className="hd"><h2>Enlace de alta para un comercio</h2><span className="bd ok">Activo</span></div><p className="hp">Compartí este enlace con tu cliente. Si todavía no tiene cuenta, completa el alta; si ya está dentro de su comercio, el nuevo cartel se agrega a ese mismo espacio. Cada enlace corresponde a un solo cartel de {tenant?.name||'tu taller'}.</p><div className="field-inline"><input className="field-grow" readOnly value={merchantInvite.url}/><button className="btn p" onClick={()=>copyText(merchantInvite.url)}><Copy size={14}/> Copiar</button></div><p className="hp">Vence: {dateLabel(merchantInvite.expiresAt)}. Cada enlace es único y se puede utilizar una sola vez.</p></section>}
      <section className="cd section-top"><div className="hd"><div className="search-control"><Search size={16}/><input aria-label="Buscar comercio" placeholder="Buscar por nombre o correo" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="tabs">{(['todos','riesgo'] as const).map(s=><button key={s} className={statusFilter===s?'on':''} onClick={()=>setStatusFilter(s)}>{s==='todos'?'Todos':'En riesgo'}</button>)}</div></div>
        {filteredBusinesses.map((business,i)=>{const count=carteles.filter(c=>c.businessId===business.id).length;const risk=risks.find(r=>r.business.id===business.id);return <div className="row" key={business.id}><div className={`av ${['avatar-lavender','avatar-cyan','avatar-amber','avatar-violet'][i%4]}`}>{business.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{business.name}</b><small>{business.contactEmail} · {count} carteles</small></div><span className={'bd '+(risk?'am':'ok')}>{risk?'En riesgo':'Vinculado'}</span><div className="acts">{risk&&<button className="btn s" onClick={()=>setRiskDetail(risk)}>Detalle</button>}{api.getPrintKit&&<button className="btn s" onClick={()=>openPrintKit(business)}><Download size={13}/> Kit</button>}</div></div>})}
        {!filteredBusinesses.length&&<div className="empty">Todavía no hay comercios vinculados. Creá un enlace de alta y compartilo con tu cliente.</div>}
      </section>
      <section className="cd"><h2>Equipo del taller</h2><p className="hp">La administración de usuarios del taller está en la sección Marca.</p><button className="btn s" onClick={()=>setTab('marca')}>Administrar equipo</button></section>
    </>}
    {activeTab==='lotes'&&<>
      <div className="kp kp-three">
        <div className="k tint-lavender"><div className="ki"><Layers size={18}/></div><span>Carteles registrados</span><b>{carteles.length}</b><small>En tu red de fabricación</small></div>
        <div className="k tint-green"><div className="ki"><Check size={18}/></div><span>Activos</span><b>{carteles.filter(c=>c.status==='active').length}</b><small>En funcionamiento</small></div>
        <div className="k tint-amber"><div className="ki"><Tag size={18}/></div><span>Pausados o reemplazados</span><b>{carteles.filter(c=>c.status!=='active').length}</b><small>Revisá su estado</small></div>
      </div>
      {replaceTarget&&<section className="cd section-top"><div className="hd"><h2>Reemplazar cartel</h2><button className="btn s" onClick={()=>setReplaceTarget(null)}><X size={14}/> Cerrar</button></div><form className="g2" onSubmit={executeReplacement}>
        <div><label htmlFor="replace-name">Nombre</label><input id="replace-name" value={replaceName} onChange={e=>setReplaceName(e.target.value)}/></div>
        <div><label htmlFor="replace-location">Ubicación</label><input id="replace-location" value={replaceLocation} onChange={e=>setReplaceLocation(e.target.value)}/></div>
        <div className="field-full"><label htmlFor="replace-reason">Motivo</label><select id="replace-reason" value={replaceReason} onChange={e=>setReplaceReason(e.target.value as ReplacementOrder['reason'])}><option value="broken">Roto</option><option value="lost">Perdido</option><option value="chip_failure">El chip NFC no funciona</option><option value="design_update">Cambio de diseño</option></select></div>
        <div className="field-full auth-inline-note">El nuevo cartel hereda el historial del anterior y no consume cupo adicional.</div>
        <div className="acts"><button className="btn p" type="submit" disabled={replacing}>{replacing?'Procesando...':'Confirmar reemplazo'}</button></div>
      </form></section>}
      <section className="cd section-top"><div className="hd"><h2>Carteles fabricados</h2><span className="bd vi">Datos del servidor</span></div>
        {carteles.map(c=><div className="row row-wrap" key={c.id}><div className="av avatar-lavender"><QrCode size={18}/></div><div className="t"><b>{c.name}</b><small>{c.businessId} · {getShortUrlDisplay(c.shortCode)} · {formatNumber(c.scansCount||0)} toques</small></div><span className={'bd '+(c.status==='active'?'ok':'mu')}>{c.status}</span><div className="acts"><button className="btn s" onClick={()=>copyText(getShortUrl(c.shortCode))}><Copy size={13}/> Enlace</button>{canManage&&<button className="btn s" onClick={()=>{setReplaceTarget(c);setReplaceName(c.name);setReplaceLocation(c.locationDescription||'');}}><RefreshCw size={13}/> Reemplazar</button>}</div></div>)}
        {!carteles.length&&<div className="empty">Todavía no hay carteles asociados a este fabricante.</div>}
      </section>
      <section className="cd"><div className="hd"><h2>Pedidos de reposición</h2><span className="bd">{replacements.length} solicitudes</span></div>
        {replacements.map(order=><div className="row" key={order.id}><div className="t"><b>{order.cartelName}</b><small>{order.businessName} · {order.reason} · {dateLabel(order.requestedAt)}</small></div><span className={'bd '+(order.status==='completed'?'ok':order.status==='in_progress'?'vi':'am')}>{order.status==='pending'?'Pendiente':order.status==='in_progress'?'En proceso':'Completada'}</span>{canManage&&order.status!=='completed'&&<button className="btn s" onClick={()=>updateReplacementStatus(order)}>{order.status==='pending'?'Tomar pedido':'Marcar completada'}</button>}</div>)}
        {!replacements.length&&<div className="empty">No hay solicitudes de reposición.</div>}
      </section>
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
      <div className="cd"><div className="hd"><h2>Ampliar capacidad</h2><span className="lv">Packs adicionales</span></div><p className="hp">Sumá carteles al cupo de tu plan sin cambiar de suscripción.</p><div className="acts"><button className="btn" disabled={addingPack} onClick={()=>addPack(10)}>+10 carteles</button><button className="btn" disabled={addingPack} onClick={()=>addPack(25)}>+25 carteles</button><button className="btn p" disabled={addingPack} onClick={()=>addPack(50)}>+50 carteles</button></div></div>
      </>:<div className="empty">No hay información de plan disponible para esta cuenta.</div>}
    </section>}
    {activeTab==='cobros'&&<section className="cd section-top">
      <div className="hd"><h2>Facturación</h2><span className="bd vi">Movimientos reales</span></div>
      <div className="kp kp-two"><div className="k tint-green"><span>Facturado y pagado</span><b className="metric-large-xl">{money(paid)}</b><small>Facturas pagadas</small></div><div className="k tint-amber"><span>Pendiente</span><b className="metric-large-xl">{money(pending)}</b><small>Facturas pendientes</small></div></div>
      {invoices.map(invoice=><div className="row" key={invoice.id}><div className="t"><b>{invoice.number}</b><small>{dateLabel(invoice.date)}</small></div><strong className="m">{money(invoice.amount,invoice.currency||'ARS')}</strong><span className={'bd '+(invoice.status==='paid'?'ok':'am')}>{invoice.status==='paid'?'Pagado':'Pendiente'}</span></div>)}
      {!invoices.length&&<div className="empty">Todavía no hay facturas para mostrar.</div>}
    </section>}
    {activeTab==='marca'&&<>
      <section className="cd section-top"><div className="hd"><h2>Identidad del taller</h2><span className="bd vi">Marca</span></div>
        <div className="g2"><div><label htmlFor="brand-name">Nombre comercial</label><input id="brand-name" value={brandName} onChange={e=>setBrandName(e.target.value)}/></div><div><label htmlFor="brand-color">Color principal</label><input id="brand-color" type="color" value={brandColorInput} onChange={e=>setBrandColorInput(e.target.value)}/></div></div>
        <div className="field-spaced"><label htmlFor="brand-logo">Logo del taller</label><input id="brand-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>handleBrandLogoFile(e.target.files?.[0])}/><p className="hp">Subí una imagen desde tu dispositivo. PNG, JPG o WebP · hasta 220 KB.</p>{brandLogo&&<button type="button" className="btn s" onClick={()=>setBrandLogo('')}>Quitar logo</button>}</div>
        <div className="acts actions-spaced"><button className="btn p" disabled={!canManageTeam||savingBrand||!brandName.trim()} onClick={saveBrand}>{savingBrand?'Guardando...':'Guardar identidad'}</button></div>
      </section>
      <section className="cd"><div className="hd"><h2>Vista previa de marca</h2><span className="bd vi">Marca blanca</span></div><div className="brand-preview">{brandLogo?<img className="brand-preview-logo" src={brandLogo} alt={brandName||'Logo del taller'}/>:<div className="brand-preview-mark">{(brandName||tenant?.name||'T').slice(0,1).toUpperCase()}</div>}<h3>{brandName||tenant?.name}</h3><p className="hp">{tenant?.slug||'slug'}.tabora.ar</p></div></section>
      <section className="cd"><div className="hd"><h2>Equipo del taller</h2><span className="bd">{staff.length} integrantes</span></div>
        {staff.map(member=><div className="row" key={member.id}><div className="av avatar-lavender">{member.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{member.name}</b><small>{member.email} · {member.role}</small></div>{member.role!=='owner'&&canManageTeam&&<button className="btn s dg" onClick={async()=>{try{await api.removeManufacturerStaff(manufacturerId,member.id);await staffQuery.refetch();success('Integrante eliminado')}catch(err){toastError('No se pudo quitar',err instanceof Error?err.message:'Error')}}}>Quitar</button>}</div>)}
        {!staff.length&&<div className="empty">No hay integrantes adicionales en el equipo.</div>}
        {canManageTeam&&<div className="acts actions-spaced"><button className="btn" onClick={()=>inviteTeam('admin')}><Plus size={14}/> Invitar administrador</button><button className="btn" onClick={()=>inviteTeam('viewer')}><Plus size={14}/> Invitar lector</button></div>}
      </section>
    </>}
  </div>;
};

export default ManufacturerDashboard;
