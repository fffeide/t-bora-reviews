import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleUserRound, Copy, ExternalLink, LogOut, Plus, QrCode, ScanLine, Star, Trash2, UserRoundCog, X } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { api, Alert, Cartel, GoogleReviewsProfile, Scan, StaffMember, StatsSummary } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../lib/formatters';
import { getQrUrl, getShortUrl } from '../../lib/urls';
import { QRPreview } from '../../components/ui/QRPreview';
import { validateGoogleReviewUrl } from '../../lib/urlValidator';
import { StartTodo, StartTodoItem } from './StartTodo';

const RUBROS=['Café','Restaurante','Panadería','Peluquería','Barbería','Kiosco','Heladería','Gimnasio','Tienda','Otro'];
const greeting=()=>{const h=new Date().getHours();return h>=6&&h<13?'Buen día':h>=13&&h<20?'Buenas tardes':'Buenas noches';};

type BusinessTab='resumen'|'resenas'|'carteles'|'equipo'|'comercio'|'cuenta';

export const BusinessDashboard: React.FC = () => {
  const {tenant,user,updateTenantState,logout,markUserOnboarded}=useAuth();
  const {success,error:toastError}=useToast();
  const location=useLocation();
  const navigate=useNavigate();
  // La bienvenida ya no es una ventana con todos los datos: es la lista "Para empezar" de Inicio.
  useEffect(()=>{if(new URLSearchParams(location.search).has('welcome'))navigate('/resumen',{replace:true});},[location.search]);
  const businessId=tenant?.type==='business'?tenant.id:'';
  const isProPlan=tenant?.plan==='pro';
  const isBusinessOwner=user?.role==='business_owner';
  const tab:BusinessTab=location.pathname==='/resenas'?'resenas':location.pathname==='/carteles'?'carteles':location.pathname==='/equipo'?'equipo':location.pathname==='/comercio'?'comercio':location.pathname==='/cuenta'?'cuenta':'resumen';
  const [range,setRange]=useState<7|30>(7);
  const [reviewUrl,setReviewUrl]=useState(tenant?.reviewUrl||'');
  const [savingLink,setSavingLink]=useState(false);
  const [profile,setProfile]=useState({name:tenant?.name||'',category:tenant?.category||'',address:tenant?.address||'',city:tenant?.city||'',phone:tenant?.phone||'',website:tenant?.website||''});
  const [savingAccount,setSavingAccount]=useState(false);
  const [confirmLogout,setConfirmLogout]=useState(false);
  const [inviteBusy,setInviteBusy]=useState(false);
  const [showCreateCartel,setShowCreateCartel]=useState(false);
  const [newCartelName,setNewCartelName]=useState('');
  const [newCartelLocation,setNewCartelLocation]=useState('');
  const [newCartelUrl,setNewCartelUrl]=useState(tenant?.reviewUrl||'');
  const [creatingCartel,setCreatingCartel]=useState(false);
  const [cartelError,setCartelError]=useState('');
  const [selectedQrCartel,setSelectedQrCartel]=useState<Cartel|null>(null);

  useEffect(()=>{setReviewUrl(tenant?.reviewUrl||'');setProfile({name:tenant?.name||'',category:tenant?.category||'',address:tenant?.address||'',city:tenant?.city||'',phone:tenant?.phone||'',website:tenant?.website||''})},[tenant?.id,tenant?.reviewUrl,tenant?.name,tenant?.category,tenant?.address,tenant?.city,tenant?.phone,tenant?.website]);

  const statsQuery=useDataQuery<StatsSummary>({queryFn:()=>api.getStats(businessId,range),enabled:!!businessId});
  const cartelesQuery=useDataQuery<Cartel[]>({queryFn:()=>api.listCarteles(businessId),enabled:!!businessId});
  const scansQuery=useDataQuery<Scan[]>({queryFn:()=>api.listRecentScans(businessId,12),enabled:!!businessId});
  const googleQuery=useDataQuery<GoogleReviewsProfile>({queryFn:()=>isProPlan?api.getGoogleReviewsProfile(businessId):Promise.resolve({isConnected:false}),enabled:!!businessId});
  const alertsQuery=useDataQuery<Alert[]>({queryFn:()=>isProPlan?api.listAlerts(businessId):Promise.resolve([]),enabled:!!businessId});
  const staffQuery=useDataQuery<StaffMember[]>({queryFn:()=>isProPlan?api.listStaff(businessId):Promise.resolve([]),enabled:!!businessId});
  const invitesQuery=useDataQuery<Array<{id:string;role:'staff';expiresAt:string;createdAt:string}>>({queryFn:()=>api.listBusinessInvites?api.listBusinessInvites():Promise.resolve([]),enabled:!!businessId&&isProPlan&&isBusinessOwner});

  useEffect(()=>{if(businessId)void statsQuery.refetch()},[range,businessId]);
  const stats=statsQuery.data;
  const carteles=cartelesQuery.data||[];
  const activeCarteles=carteles.filter(c=>c.status==='active');
  const ownCarteles=carteles.filter(c=>!c.manufacturerId);
  const isManufacturerAssociated=Boolean(tenant?.manufacturerId||carteles.some(c=>!!c.manufacturerId));
  const currentMonthKey=new Date().toISOString().slice(0,7);
  const monthlyOwnCarteles=ownCarteles.filter(c=>c.createdAt?.slice(0,7)===currentMonthKey).length;
  const monthlyPosterLimit=isProPlan?100:10;
  const canCreateOwnCartel=!isManufacturerAssociated&&monthlyOwnCarteles<monthlyPosterLimit;
  const manufacturerDisplayName=tenant?.assignedManufacturerName||'tu fabricante';
  const top=stats?.topCarteles||[];
  const maxTop=Math.max(1,...top.map(c=>c.scans));
  const maxDay=Math.max(1,...(stats?.scansByDay||[]).map(d=>d.total));
  const scans=scansQuery.data||[];
  const alerts=alertsQuery.data||[];
  const google=googleQuery.data;
  const staff=staffQuery.data||[];
  const invites=invitesQuery.data||[];
  const firstName=user?.name?.trim().split(/\s+/)[0]||'';
  const prominentAlert=useMemo(()=>alerts.find(a=>!a.read)||null,[alerts]);

  const startTodos:StartTodoItem[]=[
    {id:'ficha',label:'Pegá el link de tu ficha de Google',hint:'Es a donde van a llegar tus clientes desde el cartel.',to:'/resenas',done:Boolean(tenant?.reviewUrl)},
    {id:'datos',label:'Completá el rubro y la dirección',hint:'Lo cargás en Mi comercio cuando quieras.',to:'/comercio',done:Boolean(tenant?.category&&tenant?.address)},
    {id:'cartel',label:isManufacturerAssociated?'Vinculá tu primer cartel':'Creá tu primer cartel',hint:isManufacturerAssociated?manufacturerDisplayName+' te pasa el enlace.':'Te damos el QR listo para imprimir.',to:'/carteles',done:carteles.length>0},
    {id:'probar',label:'Probá el cartel con tu celular',hint:'Escaneá el QR: el primer toque aparece acá.',to:'/carteles',done:Boolean((stats?.totalScans||0)>0||carteles.some(c=>(c.scansCount||0)>0))},
    ...(isProPlan?[{id:'equipo',label:'Sumá a tu equipo',to:'/equipo',done:staff.length>0}]:[]),
  ];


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
  const createOwnCartel=async(event:React.FormEvent)=>{
    event.preventDefault();
    setCartelError('');
    if(!tenant)return;
    const validation=validateGoogleReviewUrl(newCartelUrl);
    if(!validation.isValid){setCartelError(validation.error||'Pegá un enlace válido de Google Maps.');return;}
    setCreatingCartel(true);
    try{
      const created=await api.createCartel({
        businessId:tenant.id,
        name:newCartelName.trim(),
        locationDescription:newCartelLocation.trim(),
        targetUrl:validation.sanitizedUrl||newCartelUrl.trim(),
      });
      await cartelesQuery.refetch();
      setSelectedQrCartel(created);
      setShowCreateCartel(false);
      setNewCartelName('');
      setNewCartelLocation('');
      setNewCartelUrl(tenant.reviewUrl||'');
      success('Cartel creado','Tu código QR ya está listo para descargar e imprimir.');
    }catch(err){setCartelError(err instanceof Error?err.message:'No pudimos crear el cartel. Intentá nuevamente.');}
    finally{setCreatingCartel(false);}
  };
  const saveAccount=async(event?:React.FormEvent)=>{
    event?.preventDefault();
    if(!tenant||profile.name.trim().length<2)return;
    if(profile.website.trim()&&!/^https?:\/\//i.test(profile.website.trim())){toastError('Revisá la página web','Escribila completa, por ejemplo https://tucomercio.com.ar');return;}
    setSavingAccount(true);
    try{
      const patch={name:profile.name.trim(),category:profile.category.trim(),address:profile.address.trim(),city:profile.city.trim(),phone:profile.phone.trim(),website:profile.website.trim()};
      const updated=await api.updateTenant(tenant.id,patch);
      updateTenantState({name:updated.name,category:updated.category,address:updated.address,city:updated.city,phone:updated.phone,website:updated.website});
      success('Guardado');
    }
    catch(err){toastError('No se pudieron guardar los cambios',err instanceof Error?err.message:'Error');}
    finally{setSavingAccount(false);}
  };
  const handleLogout=async()=>{
    if(!confirmLogout){setConfirmLogout(true);return;}
    try{await logout();navigate('/login');}
    catch{navigate('/login');}
  };

  const pageTitle={resumen:[greeting()+(tenant?.name?', '+tenant.name:'')+'.','Lo importante de tus carteles, de un vistazo.'],resenas:['Reseñas de Google','El destino de tus carteles y la conexión con tu Perfil de Empresa.'],carteles:['Carteles','Cada cartel tiene un enlace único con QR y NFC.'],equipo:['Equipo','Invitá a las personas que trabajan con vos.'],comercio:['Mi comercio','Los datos de tu local. Los podés cambiar cuando quieras.'],cuenta:['Cuenta','Tus datos, tu plan y tu sesión.']}[tab];
  const heading=<div className="ph"><div><h1>{pageTitle[0]}</h1><p>{pageTitle[1]}</p></div>{tab==='equipo'&&isProPlan&&isBusinessOwner&&<button className="btn p" onClick={createInvite} disabled={inviteBusy}><Plus size={16}/> {inviteBusy?'Creando...':'Invitar persona'}</button>}{tab==='carteles'&&user?.role==='business_owner'&&!isManufacturerAssociated&&<button className="btn p" onClick={()=>{if(canCreateOwnCartel){setCartelError('');setShowCreateCartel(true);}else{navigate('/precios');}}}>{canCreateOwnCartel?<><Plus size={16}/> Crear cartel</>:'Ampliar plan'}</button>}</div>;

  if(!businessId)return <section className="cd"><h2>No encontramos un comercio activo</h2><p className="hp">Elegí un espacio de comercio para abrir este panel.</p></section>;
  if(statsQuery.isLoading||cartelesQuery.isLoading)return <><div className="space-y-4"><div className="h-8 w-56 rounded-xl bg-[var(--surface)] animate-pulse"/><div className="kp">{[1,2,3,4].map(n=><div key={n} className="k loading-kpi"/>)}</div><div className="cd loading-panel"/></div></>;
  if(statsQuery.isError||!stats)return <><section className="cd"><h2>No pudimos cargar tus estadísticas</h2><p className="hp">{statsQuery.error?.message||'Intentá nuevamente.'}</p><button className="btn p" onClick={()=>{void statsQuery.refetch();void cartelesQuery.refetch()}}>Reintentar</button></section></>;

  return <>
  <div className="approved-panel-content">
    {tab==='equipo'&&<button type="button" className="mc-back" onClick={()=>navigate('/comercio')}><ArrowLeft size={15}/>Mi comercio</button>}
    {heading}
    {tab==='resumen'&&<>
      {prominentAlert&&<div className="cd warning-card"><div className="hd"><h2>{prominentAlert.title}</h2><span className="bd am">Aviso</span></div><p className="hp">{prominentAlert.message}</p></div>}
      <div className="tabs tabs-spaced">{([7,30] as const).map(n=><button key={n} className={range===n?'on':''} onClick={()=>setRange(n)}>Últimos {n} días</button>)}</div>
      <div className="kp">
        <div className="k tint-cyan"><div className="ki"><ScanLine size={18}/></div><span>Toques al cartel</span><b>{formatNumber(stats.totalScans)}</b></div>
        <div className="k tint-amber"><div className="ki"><Star size={18}/></div><span>Días con actividad</span><b>{stats.scansByDay.filter(day=>day.total>0).length}</b></div>
        <div className="k tint-green"><div className="ki"><ScanLine size={18}/></div><span>Promedio diario</span><b>{formatNumber(Math.round(stats.totalScans/range))}</b></div>
        <div className="k tint-lavender"><div className="ki"><QrCode size={18}/></div><span>Carteles activos</span><b>{formatNumber(activeCarteles.length)}</b></div>
      </div>
      <div className="todo-wrap">{isBusinessOwner&&tenant&&<StartTodo storeKey={'tabora-reviews:start-todo:'+tenant.id} todos={startTodos} onNavigate={to=>navigate(to)} onClose={()=>{if(user?.hasSeenOnboarding===false)void markUserOnboarded(user.id).catch(()=>undefined);}}/>}</div>
      <div className="bk">
        <section className="cd"><div className="hd"><h2>Toques por día</h2></div><div className="ch">{stats.scansByDay.slice(-range).map((day,i)=>{const height=Math.max(2,Math.round(day.total/maxDay*100));return <div className="chart-col" key={day.date+'-'+i} data-v={day.total+' toques'}><svg className="chart-svg" viewBox="0 0 24 100" preserveAspectRatio="none"><rect className="chart-bar" x="2" y={100-height} width="20" height={height} rx="4"/></svg><small>{range===7||i%5===4?day.date.slice(8,10)+'/'+day.date.slice(5,7):''}</small></div>})}</div></section>
        <section className="cd"><h2>Resumen del período</h2><div className="spaced-list"><div className="row-between"><span className="hp">Interacciones registradas</span><b className="m">{formatNumber(stats.totalScans)}</b></div><div className="row-between"><span className="hp">Días con actividad</span><b className="m">{stats.scansByDay.filter(day=>day.total>0).length} / {range}</b></div><div className="row-between"><span className="hp">Carteles activos</span><b className="m">{activeCarteles.length}</b></div></div><p className="hp">Mostramos interacciones totales sin separar QR y NFC, porque el canal puede no quedar identificado en todos los accesos.</p></section>
      </div>
      <div className="bk">
        <section className="cd"><h2>Rendimiento por cartel</h2>{top.map(item=><div key={item.cartelId} className="spaced-list"><div className="row-between"><span>{item.name}</span><span className="m">{formatNumber(item.scans)} toques</span></div><div className="bar"><progress className="bar-progress" max={maxTop} value={item.scans}/></div></div>)}{!top.length&&<div className="empty">Todavía no hay actividad por cartel.</div>}</section>
        <section className="cd"><div className="hd"><h2>Actividad reciente</h2><span className="lv">Registro</span></div>{scans.slice(0,6).map(scan=>{const cartel=carteles.find(c=>c.id===scan.cartelId);return <div className="fd" key={scan.id}><div><time>{new Date(scan.timestamp).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})}</time><span>{cartel?.name||'Cartel'} · {scan.channel==='nfc'?'NFC':scan.channel==='qr'?'QR':'Canal no identificado'}</span></div></div>})}{!scans.length&&<div className="empty">Todavía no hay actividad reciente.</div>}</section>
      </div>
    </>}
    {tab==='resenas'&&<>
      <section className="cd section-top"><div className="hd"><h2>Destino de tus carteles</h2><span className={'bd '+(reviewUrl||tenant?.reviewUrl?'ok':'am')}>{reviewUrl||tenant?.reviewUrl?'Configurado':'Falta configurar'}</span></div>{isBusinessOwner?<><label htmlFor="review-url">Link de tu ficha de Google Maps</label><div className="field-inline"><input className="field-grow" id="review-url" value={reviewUrl} onChange={e=>setReviewUrl(e.target.value)} placeholder="https://maps.app.goo.gl/..."/><button className="btn p" onClick={saveReviewLink} disabled={savingLink}>{savingLink?'Guardando...':'Guardar'}</button></div><p className="hp">Si cambia tu enlace, lo actualizás acá y los carteles conservan sus códigos.</p></>:<p className="hp">{tenant?.reviewUrl||'Todavía no hay un enlace configurado.'} · Solo el titular puede modificar este destino.</p>}</section>
      <section className="cd"><div className="hd"><h2>Perfil de Empresa en Google</h2><span className={'bd '+(google?.isConnected?'ok':'mu')}>{google?.isConnected?'Conectado':'Sin conectar'}</span></div>
        {!isProPlan?<><p className="hp">La conexión directa con Perfil de Empresa en Google está disponible en el plan Pro.</p><button className="btn p" onClick={()=>navigate('/precios')}>Ver opciones Pro <ArrowRight size={14}/></button></>:google?.isConnected?<><div className="row"><div className="t"><b>{google.businessName||tenant?.name}</b><small>{google.rating?google.rating.toFixed(1)+' estrellas · ':''}{google.reviewCount??0} reseñas registradas</small></div><span className="bd ok"><Check size={12}/> Conectado</span></div><p className="hp">Tábora consulta el promedio y la cantidad de reseñas; no almacena el texto de las opiniones.</p></>:<><p className="hp">Conectá el perfil para consultar el promedio de estrellas y la cantidad de reseñas desde Tábora.</p><button className="btn p" onClick={connectGoogle}>Conectar Google <ExternalLink size={14}/></button></>}
      </section>
      <section className="cd"><h2>Actividad de tus carteles</h2>{carteles.map(c=><div className="row" key={c.id}><div className="t"><b>{c.name}</b><small>{c.scansCount||0} toques registrados</small></div><span className="bd">{c.status}</span></div>)}</section>
    </>}
    {tab==='carteles'&&<>
      {selectedQrCartel&&<section className="cd qr-download-panel">
        <div className="hd"><div><h2>QR listo para imprimir</h2><p className="hp">{selectedQrCartel.name} · {selectedQrCartel.shortCode}</p></div><button className="btn s" onClick={()=>setSelectedQrCartel(null)} aria-label="Cerrar vista del QR"><X size={15}/></button></div>
        <QRPreview url={getQrUrl(selectedQrCartel.shortCode)} shortCode={selectedQrCartel.shortCode} cartelName={selectedQrCartel.name} size={220} plan={tenant?.plan==='pro'?'pro':'free'}/>
        <p className="hp">Descargá el PNG en alta resolución y colocá el QR en tu cartel físico.</p>
      </section>}
      {showCreateCartel&&<section className="cd section-top">
        <div className="hd"><div><h2>Crear un cartel</h2><p className="hp">Configurá el destino y generá un QR con enlace permanente.</p></div><button className="btn s" onClick={()=>setShowCreateCartel(false)} aria-label="Cerrar formulario"><X size={15}/></button></div>
        <form className="field" onSubmit={createOwnCartel}>
          <div className="auth-field"><label htmlFor="new-cartel-name">Nombre del cartel</label><input id="new-cartel-name" value={newCartelName} onChange={e=>setNewCartelName(e.target.value)} required maxLength={100} placeholder="Ej. Mostrador principal"/></div>
          <div className="auth-field"><label htmlFor="new-cartel-location">Ubicación (opcional)</label><input id="new-cartel-location" value={newCartelLocation} onChange={e=>setNewCartelLocation(e.target.value)} maxLength={160} placeholder="Ej. Caja, mesa 1, recepción"/></div>
          <div className="auth-field"><label htmlFor="new-cartel-url">Enlace de reseñas de Google</label><input id="new-cartel-url" type="url" value={newCartelUrl} onChange={e=>setNewCartelUrl(e.target.value)} required placeholder="https://maps.app.goo.gl/..."/></div>
          {cartelError&&<div className="auth-error" role="alert">{cartelError}</div>}
          <div className="acts actions-spaced"><button className="btn s" type="button" onClick={()=>setShowCreateCartel(false)}>Cancelar</button><button className="btn p" type="submit" disabled={creatingCartel||!newCartelName.trim()||!newCartelUrl.trim()}>{creatingCartel?'Creando...':'Crear y generar QR'} <ArrowRight size={14}/></button></div>
        </form>
      </section>}
      <section className="cd section-top">
        {carteles.map(c=><div className="row row-wrap" key={c.id}>
          <div className="av avatar-lavender"><QrCode size={18}/></div>
          <div className="t"><b>{c.name}</b><small>{c.locationDescription||'Sin ubicación'} · <span className="m">{c.shortCode}</span> · {formatNumber(c.scansCount||0)} toques</small></div>
          <span className={'bd '+(c.status==='active'?'ok':'mu')}>{c.status==='active'?'Activo':'Pausado'}</span>
          <div className="acts">
            <button className="btn s" onClick={()=>copy(getShortUrl(c.shortCode))}><Copy size={13}/> Enlace</button>
            <button className="btn s" onClick={()=>setSelectedQrCartel(c)}><QrCode size={13}/> Descargar QR</button>
            <button className="btn s" onClick={()=>toggleCartel(c)}>{c.status==='active'?'Pausar':'Reactivar'}</button>
            <button className="btn s dg" onClick={()=>removeCartel(c)}><Trash2 size={13}/></button>
          </div>
        </div>)}
        {!carteles.length&&<div className="empty">{isManufacturerAssociated?'Todavía no hay carteles vinculados. '+manufacturerDisplayName+' puede enviarte un enlace para agregar el primero.':'Todavía no tenés carteles. Creá el primero para empezar a recibir visitas.'}</div>}
      </section>
      {isManufacturerAssociated?<section className="cd section-tinted-cyan"><h2>¿Necesitás otro cartel?</h2><p className="hp">{manufacturerDisplayName} te va a compartir un enlace único para vincularlo a tu comercio.</p></section>:monthlyOwnCarteles>=monthlyPosterLimit?<section className="cd section-tinted-cyan"><h2>Alcanzaste el límite mensual</h2><p className="hp">Este mes usaste tus {monthlyPosterLimit} carteles disponibles. Podés consultar las opciones para ampliar tu capacidad.</p><button className="btn s" onClick={()=>navigate('/precios')}>Ver opciones <ArrowRight size={14}/></button></section>:null}
    </>}
    {tab==='equipo'&&<section className="cd section-top">
      <div className="hd"><h2>Tu equipo</h2><span className="bd vi">{isBusinessOwner?'Cuenta principal':'Acceso de colaborador'}</span></div>
      <div className="row"><div className="av avatar-lavender">{(user?.name||'T').slice(0,1).toUpperCase()}</div><div className="t"><b>{user?.name||'Usuario'}</b><small>{user?.email||tenant?.contactEmail} · {isBusinessOwner?'Titular':'Colaborador'}</small></div><span className="bd ok">Vos</span></div>
      {!isProPlan&&isBusinessOwner?<div className="cd section-tinted-cyan"><h3>¿Trabajás con más personas?</h3><p className="hp">Podés sumar integrantes y organizar los accesos de tu comercio con las herramientas de equipo.</p><button className="btn s" onClick={()=>navigate('/precios')}>Conocer las funciones de equipo <ArrowRight size={14}/></button></div>:<>
        <div className="hd"><h2>Personas del equipo</h2>{isBusinessOwner&&<button className="btn p" onClick={createInvite} disabled={inviteBusy}><Plus size={15}/> Invitar persona</button>}</div>
        {staff.map(member=><div className="row" key={member.id}><div className="av avatar-lavender">{member.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{member.name}</b><small>{member.role} · {member.scansThisMonth} toques este mes</small></div><span className="bd">{member.active===false?'Inactivo':'Activo'}</span></div>)}
        {!staff.length&&<div className="empty">Todavía no hay integrantes adicionales.</div>}
        {isBusinessOwner&&<div className="cd"><h2>Invitaciones pendientes</h2>{invites.map(invite=><div className="row" key={invite.id}><div className="t"><b>Colaborador</b><small>Vence {new Date(invite.expiresAt).toLocaleDateString('es-AR')}</small></div><button className="btn s dg" onClick={()=>revokeInvite(invite.id)}>Revocar</button></div>)}{!invites.length&&<div className="empty">No hay invitaciones pendientes.</div>}</div>}
      </>}
    </section>}
    {tab==='comercio'&&<>
      <div className="mc-links">
        <button type="button" className="mc-link" onClick={()=>navigate('/equipo')}>
          <span className="mc-link-ic"><UserRoundCog size={18}/></span>
          <span className="mc-link-tx"><b>Equipo</b><small>Las personas que atienden y ven los carteles con vos.</small></span>
          <ChevronRight size={18} className="mc-link-go" aria-hidden="true"/>
        </button>
        <button type="button" className="mc-link" onClick={()=>navigate('/cuenta')}>
          <span className="mc-link-ic"><CircleUserRound size={18}/></span>
          <span className="mc-link-tx"><b>Cuenta</b><small>Tus datos, tu plan y cerrar sesión.</small></span>
          <ChevronRight size={18} className="mc-link-go" aria-hidden="true"/>
        </button>
      </div>
      <section className="cd">
        <div className="hd"><div><h2>Tu comercio</h2><p className="hp">Así te ven tus clientes y tu fabricante de carteles.</p></div></div>
        {isBusinessOwner?<form onSubmit={saveAccount}>
          <div className="mc-grid">
            <div className="full"><label htmlFor="mc-name">Nombre</label><input id="mc-name" maxLength={120} value={profile.name} onChange={e=>setProfile({...profile,name:e.target.value})} placeholder="Café del Parque"/></div>
            <div className="full"><label htmlFor="mc-category">Rubro</label><input id="mc-category" maxLength={80} value={profile.category} onChange={e=>setProfile({...profile,category:e.target.value})} placeholder="Café, peluquería, kiosco..."/>
              <div className="chips" role="group" aria-label="Rubros sugeridos">{RUBROS.map(r=><button key={r} type="button" className={profile.category===r?'on':''} aria-pressed={profile.category===r} onClick={()=>setProfile({...profile,category:r})}>{r}</button>)}</div>
            </div>
            <div><label htmlFor="mc-address">Dirección</label><input id="mc-address" maxLength={240} value={profile.address} onChange={e=>setProfile({...profile,address:e.target.value})} placeholder="Ej.: Av. Corrientes 1234"/></div>
            <div><label htmlFor="mc-city">Localidad</label><input id="mc-city" maxLength={120} value={profile.city} onChange={e=>setProfile({...profile,city:e.target.value})} placeholder="Ej.: Villa Martelli"/></div>
            <div><label htmlFor="mc-phone">Teléfono</label><input id="mc-phone" type="tel" maxLength={32} value={profile.phone} onChange={e=>setProfile({...profile,phone:e.target.value})} placeholder="11 5555 5555"/></div>
            <div><label htmlFor="mc-web">Página web (opcional)</label><input id="mc-web" type="url" maxLength={240} value={profile.website} onChange={e=>setProfile({...profile,website:e.target.value})} placeholder="https://tucomercio.com.ar"/></div>
          </div>
          <div className="acts actions-spaced"><button className="btn p" type="submit" disabled={savingAccount||profile.name.trim().length<2}>{savingAccount?'Guardando...':'Guardar cambios'}</button></div>
        </form>:<>
          <div className="acct-row"><span>Nombre</span><b>{tenant?.name}</b></div>
          {tenant?.category&&<div className="acct-row"><span>Rubro</span><b>{tenant.category}</b></div>}
          {tenant?.address&&<div className="acct-row"><span>Dirección</span><b>{[tenant.address,tenant.city].filter(Boolean).join(', ')}</b></div>}
          <p className="hp">Solo el titular puede modificar los datos del comercio.</p>
        </>}
      </section>
    </>}
    {tab==='cuenta'&&<>
      <section className="cd section-top">
        <div className="hd"><h2>Tus datos</h2></div>
        <div className="acct-row"><span>Nombre</span><b>{user?.name||'—'}</b></div>
        <div className="acct-row"><span>Correo</span><b>{user?.email||tenant?.contactEmail||'—'}</b></div>
        <div className="acct-row"><span>Comercio</span><b>{tenant?.name||'—'}</b></div>
        <div className="acct-row"><span>Rol</span><b>{isBusinessOwner?'Titular':'Colaborador'}</b></div>
      </section>
      <section className="cd">
        <div className="hd"><h2>Tu plan</h2><span className="bd vi">{isProPlan?'Pro':'Inicial'}</span></div>
        <p className="hp">{isProPlan?'Tenés equipo, conexión con tu Perfil de Empresa en Google y hasta 100 carteles por mes.':'Tenés tus carteles y las estadísticas de toques. Con Pro sumás equipo y la conexión con tu Perfil de Empresa en Google.'}</p>
        {!isProPlan&&<div className="acts actions-spaced"><button className="btn s" onClick={()=>navigate('/precios')}>Ver planes <ArrowRight size={14}/></button></div>}
      </section>
      <section className="cd">
        <div className="hd"><h2>Sesión</h2></div>
        <p className="hp">Cerrá tu sesión en este dispositivo.</p>
        <div className="acts actions-spaced">
          {confirmLogout&&<button className="btn s" onClick={()=>setConfirmLogout(false)}>Cancelar</button>}
          <button className="btn s dg" onClick={handleLogout}><LogOut size={14}/>{confirmLogout?'Confirmar cierre de sesión':'Cerrar sesión'}</button>
        </div>
      </section>
    </>}
  </div>
  </>;
};

export default BusinessDashboard;
