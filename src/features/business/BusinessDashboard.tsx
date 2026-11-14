import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Copy, ExternalLink, Plus, QrCode, ScanLine, Star, Trash2, Users, Wifi } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { api, Alert, Cartel, GoogleReviewsProfile, Scan, StaffMember, StatsSummary } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../lib/formatters';
import { getShortUrl } from '../../lib/urls';

type BusinessTab='resumen'|'resenas'|'carteles'|'equipo'|'cuenta';

export const BusinessDashboard: React.FC = () => {
  const {tenant,user,updateTenantState}=useAuth();
  const {success,error:toastError}=useToast();
  const location=useLocation();
  const navigate=useNavigate();
  const businessId=tenant?.type==='business'?tenant.id:'';
  const isProPlan=tenant?.plan==='pro';
  const tab:BusinessTab=location.pathname==='/resenas'?'resenas':location.pathname==='/carteles'?'carteles':location.pathname==='/equipo'?'equipo':location.pathname==='/cuenta'?'cuenta':'resumen';
  const [range,setRange]=useState<7|30>(7);
  const [showCreate,setShowCreate]=useState(false);
  const [cartelName,setCartelName]=useState('');
  const [cartelLocation,setCartelLocation]=useState('');
  const [savingCartel,setSavingCartel]=useState(false);
  const [reviewUrl,setReviewUrl]=useState(tenant?.reviewUrl||'');
  const [savingLink,setSavingLink]=useState(false);
  const [businessName,setBusinessName]=useState(tenant?.name||'');
  const [savingAccount,setSavingAccount]=useState(false);
  const [inviteBusy,setInviteBusy]=useState(false);

  useEffect(()=>{setReviewUrl(tenant?.reviewUrl||'');setBusinessName(tenant?.name||'')},[tenant?.id,tenant?.reviewUrl,tenant?.name]);

  const statsQuery=useDataQuery<StatsSummary>({queryFn:()=>api.getStats(businessId,range),enabled:!!businessId});
  const cartelesQuery=useDataQuery<Cartel[]>({queryFn:()=>api.listCarteles(businessId),enabled:!!businessId});
  const scansQuery=useDataQuery<Scan[]>({queryFn:()=>api.listRecentScans(businessId,12),enabled:!!businessId});
  const googleQuery=useDataQuery<GoogleReviewsProfile>({queryFn:()=>isProPlan?api.getGoogleReviewsProfile(businessId):Promise.resolve({isConnected:false}),enabled:!!businessId});
  const alertsQuery=useDataQuery<Alert[]>({queryFn:()=>isProPlan?api.listAlerts(businessId):Promise.resolve([]),enabled:!!businessId});
  const staffQuery=useDataQuery<StaffMember[]>({queryFn:()=>isProPlan?api.listStaff(businessId):Promise.resolve([]),enabled:!!businessId});
  const invitesQuery=useDataQuery<Array<{id:string;role:'staff';expiresAt:string;createdAt:string}>>({queryFn:()=>api.listBusinessInvites?api.listBusinessInvites():Promise.resolve([]),enabled:!!businessId&&isProPlan});

  useEffect(()=>{if(businessId)void statsQuery.refetch()},[range,businessId]);
  const stats=statsQuery.data;
  const carteles=cartelesQuery.data||[];
  const activeCarteles=carteles.filter(c=>c.status==='active');
  const top=stats?.topCarteles||[];
  const maxTop=Math.max(1,...top.map(c=>c.scans));
  const maxDay=Math.max(1,...(stats?.scansByDay||[]).map(d=>d.total));
  const qrShare=stats&&stats.totalScans?Math.round(stats.qrScans/stats.totalScans*100):0;
  const nfcShare=stats&&stats.totalScans?Math.round(stats.nfcScans/stats.totalScans*100):0;
  const scans=scansQuery.data||[];
  const alerts=alertsQuery.data||[];
  const google=googleQuery.data;
  const staff=staffQuery.data||[];
  const invites=invitesQuery.data||[];
  const firstName=user?.name?.trim().split(/\s+/)[0]||'';
  const prominentAlert=useMemo(()=>alerts.find(a=>!a.read)||null,[alerts]);

  useEffect(()=>{
    const params=new URLSearchParams(location.search);
    const claim=params.get('claim')||params.get('codigo')||params.get('link');
    if(claim&&businessId){
      api.claimCartelesByGoogleMapsUrl(businessId,claim).then(async result=>{
        if(result.claimedCount){success('Cartel vinculado','Ya podés ver sus toques desde el panel.');await Promise.all([cartelesQuery.refetch(),statsQuery.refetch()]);}
        else toastError('No encontramos carteles pendientes','El enlace no coincide con un cartel pendiente.');
      }).catch(err=>toastError('No se pudo vincular',err instanceof Error?err.message:'Error'));
    }
  },[businessId]);

  const copy=async(value:string)=>{try{await navigator.clipboard.writeText(value);success('Copiado al portapapeles')}catch{toastError('No se pudo copiar','Revisá los permisos del navegador.')}};
  const saveReviewLink=async()=>{
    if(!tenant)return;
    if(reviewUrl&&!/^https?:\/\//i.test(reviewUrl)){toastError('Enlace inválido','Pegá un enlace completo de Google Maps.');return;}
    setSavingLink(true);
    try{const updated=await api.updateTenant(tenant.id,{reviewUrl:reviewUrl.trim()});updateTenantState({reviewUrl:updated.reviewUrl});success('Destino actualizado','Los carteles van a usar el enlace guardado.');}
    catch(err){toastError('No se pudo guardar el enlace',err instanceof Error?err.message:'Error');}
    finally{setSavingLink(false);}
  };
  const connectGoogle=async()=>{
    try{if(!api.startGoogleBusinessOAuth)throw new Error('La conexión con Google no está disponible.');const result=await api.startGoogleBusinessOAuth();window.location.assign(result.authorizationUrl);}
    catch(err){toastError('No se pudo conectar Google',err instanceof Error?err.message:'Error');}
  };
  const createCartel=async(event:React.FormEvent)=>{
    event.preventDefault();
    if(!businessId||!cartelName.trim()){toastError('Falta el nombre','Escribí dónde va a estar el cartel.');return;}
    const target=reviewUrl.trim()||tenant?.reviewUrl||'';
    if(!target){toastError('Falta el destino','Primero guardá el enlace de tu ficha de Google Maps.');navigate('/resenas');return;}
    setSavingCartel(true);
    try{await api.createCartel({businessId,name:cartelName.trim(),locationDescription:cartelLocation.trim(),targetUrl:target,nfcEnabled:true,qrEnabled:true});setCartelName('');setCartelLocation('');setShowCreate(false);await Promise.all([cartelesQuery.refetch(),statsQuery.refetch()]);success('Cartel creado','Ya está vinculado a tu comercio.');}
    catch(err){toastError('No se pudo crear el cartel',err instanceof Error?err.message:'Error');}
    finally{setSavingCartel(false);}
  };
  const toggleCartel=async(cartel:Cartel)=>{
    try{await api.updateCartel(cartel.id,{status:cartel.status==='active'?'inactive':'active'});await cartelesQuery.refetch();success(cartel.status==='active'?'Cartel pausado':'Cartel reactivado');}
    catch(err){toastError('No se pudo actualizar',err instanceof Error?err.message:'Error');}
  };
  const removeCartel=async(cartel:Cartel)=>{
    if(!window.confirm('¿Retirar este cartel? El enlace dejará de estar activo.'))return;
    try{await api.deleteCartel(cartel.id);await cartelesQuery.refetch();success('Cartel retirado');}
    catch(err){toastError('No se pudo retirar',err instanceof Error?err.message:'Error');}
  };
  const createInvite=async()=>{
    setInviteBusy(true);
    try{if(!api.createBusinessInvite)throw new Error('Las invitaciones del equipo no están disponibles.');const result=await api.createBusinessInvite({expiresInHours:72});await copy(result.inviteUrl);await invitesQuery.refetch();}
    catch(err){toastError('No se pudo crear la invitación',err instanceof Error?err.message:'Error');}
    finally{setInviteBusy(false);}
  };
  const revokeInvite=async(id:string)=>{
    try{if(!api.revokeBusinessInvite)throw new Error('No se pueden revocar invitaciones en este entorno.');await api.revokeBusinessInvite(id);await invitesQuery.refetch();success('Invitación revocada');}
    catch(err){toastError('No se pudo revocar',err instanceof Error?err.message:'Error');}
  };
  const saveAccount=async()=>{
    if(!tenant||!businessName.trim())return;
    setSavingAccount(true);
    try{const updated=await api.updateTenant(tenant.id,{name:businessName.trim()});updateTenantState({name:updated.name});success('Datos actualizados');}
    catch(err){toastError('No se pudieron guardar los cambios',err instanceof Error?err.message:'Error');}
    finally{setSavingAccount(false);}
  };

  const pageTitle={resumen:['¡Buenas, '+(firstName||'')+'!','Así viene '+(tenant?.name||'tu comercio')+' hoy.'],resenas:['Reseñas de Google','El destino de tus carteles y la conexión con tu Perfil de Empresa.'],carteles:['Carteles','Cada cartel tiene un enlace único con QR y NFC.'],equipo:['Equipo','Invitá a las personas que trabajan con vos.'],cuenta:['Cuenta','Tus datos y la configuración de tu comercio.']}[tab];
  const heading=<div className="ph"><div><h1>{pageTitle[0]}</h1><p>{pageTitle[1]}</p></div>{tab==='carteles'&&<button className="btn p" onClick={()=>setShowCreate(!showCreate)}><Plus size={16}/> Agregar cartel</button>}{tab==='equipo'&&isProPlan&&<button className="btn p" onClick={createInvite} disabled={inviteBusy}><Plus size={16}/> {inviteBusy?'Creando...':'Invitar persona'}</button>}</div>;

  if(!businessId)return <section className="cd"><h2>No encontramos un comercio activo</h2><p className="hp">Elegí un espacio de comercio para abrir este panel.</p></section>;
  if(statsQuery.isLoading||cartelesQuery.isLoading)return <div className="space-y-4"><div className="h-8 w-56 rounded-xl bg-[#111113] animate-pulse"/><div className="kp">{[1,2,3,4].map(n=><div key={n} className="k loading-kpi"/>)}</div><div className="cd loading-panel"/></div>;
  if(statsQuery.isError||!stats)return <section className="cd"><h2>No pudimos cargar tus estadísticas</h2><p className="hp">{statsQuery.error?.message||'Intentá nuevamente.'}</p><button className="btn p" onClick={()=>{void statsQuery.refetch();void cartelesQuery.refetch()}}>Reintentar</button></section>;

  return <div className="approved-panel-content">
    {heading}
    {tab==='resumen'&&<>
      {prominentAlert&&<div className="cd warning-card"><div className="hd"><h2>{prominentAlert.title}</h2><span className="bd am">Aviso</span></div><p className="hp">{prominentAlert.message}</p></div>}
      <div className="tabs tabs-spaced">{([7,30] as const).map(n=><button key={n} className={range===n?'on':''} onClick={()=>setRange(n)}>Últimos {n} días</button>)}</div>
      <div className="kp">
        <div className="k tint-lavender"><div className="ki"><ScanLine size={18}/></div><span>Toques al cartel</span><b>{formatNumber(stats.totalScans)}</b><small>Escaneos QR y NFC</small></div>
        <div className="k tint-amber"><div className="ki"><QrCode size={18}/></div><span>Toques por QR</span><b>{formatNumber(stats.qrScans)}</b><small>Lecturas con cámara</small></div>
        <div className="k tint-green"><div className="ki"><Wifi size={18}/></div><span>Toques por NFC</span><b>{formatNumber(stats.nfcScans)}</b><small>Lecturas por proximidad</small></div>
        <div className="k tint-cyan"><div className="ki"><QrCode size={18}/></div><span>Carteles activos</span><b>{formatNumber(activeCarteles.length)}</b><small>De {carteles.length} registrados</small></div>
      </div>
      <div className="bk">
        <section className="cd"><div className="hd"><h2>Toques por día</h2><span className="lv">Datos reales</span></div><div className="ch">{stats.scansByDay.slice(-7).map((day,i)=>{const height=Math.max(2,Math.round(day.total/maxDay*100));return <div className="chart-col" key={day.date+'-'+i} data-v={day.total+' toques'}><svg className="chart-svg" viewBox="0 0 24 100" preserveAspectRatio="none"><rect className="chart-bar" x="2" y={100-height} width="20" height={height} rx="4"/></svg><small>{day.date}</small></div>})}</div></section>
        <section className="cd"><h2>Cómo llegan</h2><div className="donut-wrap"><svg className="donut-svg" viewBox="0 0 100 100"><circle className="donut-track" cx="50" cy="50" r="38"/><circle className="donut-value" cx="50" cy="50" r="38" strokeDasharray={`${qrShare*2.387} ${238.76-qrShare*2.387}`} transform="rotate(-90 50 50)"/></svg><span>{qrShare}% QR</span></div><div className="lg"><div><i className="legend-qr"/>QR <b className="push-right">{qrShare}%</b></div><div><i className="legend-nfc"/>NFC <b className="push-right">{nfcShare}%</b></div></div></section>
      </div>
      <div className="bk">
        <section className="cd"><h2>Rendimiento por cartel</h2>{top.map(item=><div key={item.cartelId} className="spaced-list"><div className="row-between"><span>{item.name}</span><span className="m">{formatNumber(item.scans)} toques</span></div><div className="bar"><progress className="bar-progress" max={maxTop} value={item.scans}/></div></div>)}{!top.length&&<div className="empty">Todavía no hay actividad por cartel.</div>}</section>
        <section className="cd"><div className="hd"><h2>Actividad reciente</h2><span className="lv">Registro</span></div>{scans.slice(0,6).map(scan=>{const cartel=carteles.find(c=>c.id===scan.cartelId);return <div className="fd" key={scan.id}><div><time>{new Date(scan.timestamp).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})}</time><span>{cartel?.name||'Cartel'} · {scan.channel==='nfc'?'NFC':'QR'}</span></div></div>})}{!scans.length&&<div className="empty">Todavía no hay actividad reciente.</div>}</section>
      </div>
    </>}
    {tab==='resenas'&&<>
      <section className="cd section-top"><div className="hd"><h2>Destino de tus carteles</h2><span className={'bd '+(reviewUrl||tenant?.reviewUrl?'ok':'am')}>{reviewUrl||tenant?.reviewUrl?'Configurado':'Falta configurar'}</span></div><label htmlFor="review-url">Link de tu ficha de Google Maps</label><div className="field-inline"><input className="field-grow" id="review-url" value={reviewUrl} onChange={e=>setReviewUrl(e.target.value)} placeholder="https://maps.app.goo.gl/..."/><button className="btn p" onClick={saveReviewLink} disabled={savingLink}>{savingLink?'Guardando...':'Guardar'}</button></div><p className="hp">Si cambia tu enlace, lo actualizás acá y los carteles conservan sus códigos.</p></section>
      <section className="cd"><div className="hd"><h2>Perfil de Empresa en Google</h2><span className={'bd '+(google?.isConnected?'ok':'mu')}>{google?.isConnected?'Conectado':'Sin conectar'}</span></div>
        {!isProPlan?<><p className="hp">La conexión directa con Perfil de Empresa en Google está disponible en el plan Pro.</p><button className="btn p" onClick={()=>navigate('/precios')}>Ver opciones Pro <ArrowRight size={14}/></button></>:google?.isConnected?<><div className="row"><div className="t"><b>{google.businessName||tenant?.name}</b><small>{google.rating?google.rating.toFixed(1)+' estrellas · ':''}{google.reviewCount??0} reseñas registradas</small></div><span className="bd ok"><Check size={12}/> Conectado</span></div><p className="hp">Tábora consulta el promedio y la cantidad de reseñas; no almacena el texto de las opiniones.</p></>:<><p className="hp">Conectá el perfil para consultar el promedio de estrellas y la cantidad de reseñas desde Tábora.</p><button className="btn p" onClick={connectGoogle}>Conectar Google <ExternalLink size={14}/></button></>}
      </section>
      <section className="cd"><h2>Actividad de tus carteles</h2>{carteles.map(c=><div className="row" key={c.id}><div className="t"><b>{c.name}</b><small>{c.scansCount||0} toques registrados</small></div><span className="bd">{c.status}</span></div>)}</section>
    </>}
    {tab==='carteles'&&<>
      {showCreate&&<section className="cd section-top"><div className="hd"><h2>Agregar cartel</h2><button className="btn s" onClick={()=>setShowCreate(false)}>Cerrar</button></div><form onSubmit={createCartel} className="g2"><div><label htmlFor="cartel-name">Nombre del cartel</label><input id="cartel-name" required value={cartelName} onChange={e=>setCartelName(e.target.value)} placeholder="Ej. Mostrador"/></div><div><label htmlFor="cartel-location">Ubicación</label><input id="cartel-location" value={cartelLocation} onChange={e=>setCartelLocation(e.target.value)} placeholder="Ej. Caja principal"/></div><div className="acts"><button className="btn p" type="submit" disabled={savingCartel}>{savingCartel?'Creando...':'Crear cartel'}</button></div></form></section>}
      <section className="cd section-top">{carteles.map(c=><div className="row row-wrap" key={c.id}><div className="av avatar-lavender"><QrCode size={18}/></div><div className="t"><b>{c.name}</b><small>{c.locationDescription||'Sin ubicación'} · <span className="m">{c.shortCode}</span> · {formatNumber(c.scansCount||0)} toques</small></div><span className={'bd '+(c.status==='active'?'ok':'mu')}>{c.status==='active'?'Activo':'Pausado'}</span><div className="acts"><button className="btn s" onClick={()=>copy(getShortUrl(c.shortCode))}><Copy size={13}/> Enlace</button><button className="btn s" onClick={()=>toggleCartel(c)}>{c.status==='active'?'Pausar':'Reactivar'}</button><button className="btn s dg" onClick={()=>removeCartel(c)}><Trash2 size={13}/></button></div></div>)}{!carteles.length&&<div className="empty">Todavía no tenés carteles. Creá el primero para empezar a medir los toques.</div>}</section>
      <section className="cd section-tinted-cyan"><h2>¿Te llegó un cartel nuevo?</h2><p className="hp">Ingresá el código de activación desde el enlace que te compartió el fabricante. Si tenés un código, abrí el enlace de invitación para vincularlo.</p></section>
    </>}
    {tab==='equipo'&&<section className="cd section-top">
      {!isProPlan?<><h2>Equipo de tu comercio</h2><p className="hp">La administración del equipo está disponible en el plan Pro.</p><button className="btn p" onClick={()=>navigate('/precios')}>Ver planes</button></>:<>
        <div className="hd"><h2>Personas del equipo</h2><button className="btn p" onClick={createInvite} disabled={inviteBusy}><Plus size={15}/> Invitar persona</button></div>
        {staff.map(member=><div className="row" key={member.id}><div className="av avatar-lavender">{member.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{member.name}</b><small>{member.role} · {member.scansThisMonth} toques este mes</small></div><span className="bd">{member.active===false?'Inactivo':'Activo'}</span></div>)}
        {!staff.length&&<div className="empty">Todavía no hay integrantes adicionales.</div>}
        <div className="cd"><h2>Invitaciones pendientes</h2>{invites.map(invite=><div className="row" key={invite.id}><div className="t"><b>Colaborador</b><small>Vence {new Date(invite.expiresAt).toLocaleDateString('es-AR')}</small></div><button className="btn s dg" onClick={()=>revokeInvite(invite.id)}>Revocar</button></div>)}{!invites.length&&<div className="empty">No hay invitaciones pendientes.</div>}</div>
      </>}
    </section>}
    {tab==='cuenta'&&<section className="cd section-top">
      <div className="hd"><h2>Datos del comercio</h2><span className="bd vi">Cuenta activa</span></div>
      <div className="auth-field"><label htmlFor="business-name">Nombre del comercio</label><input id="business-name" value={businessName} onChange={e=>setBusinessName(e.target.value)}/></div>
      <div className="row"><div className="t"><b>Usuario principal</b><small>{user?.name||'—'} · {user?.email||tenant?.contactEmail}</small></div></div>
      <div className="row"><div className="t"><b>Identificador del espacio</b><small className="m">{tenant?.slug||tenant?.id}</small></div></div>
      <div className="row"><div className="t"><b>Plan</b><small>{tenant?.plan||'Sin plan informado'}</small></div></div>
      <div className="acts actions-spaced"><button className="btn p" onClick={saveAccount} disabled={savingAccount||!businessName.trim()}>{savingAccount?'Guardando...':'Guardar cambios'}</button></div>
    </section>}
  </div>;
};

export default BusinessDashboard;
