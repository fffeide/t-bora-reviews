import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, Check, Copy, Layers, MessageCircle, Plus, QrCode, RefreshCw, Search, Store, Tag, Users, X } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useTheme } from '../../lib/themeContext';
import { api, Tenant, Cartel, BusinessAtRisk, ManufacturerStaffUser, ReplacementOrder } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../lib/formatters';
import { getShortUrl, getShortUrlDisplay } from '../../lib/urls';

type Tab='resumen'|'clientes'|'lotes'|'planes'|'cobros'|'marca';
type ManufacturerSummary={businessesCount:number;activeCartelesCount:number;atRiskCount:number;scans30d:number;qrScans30d:number;nfcScans30d:number;scansByDay:Array<{day:string;scans:number}>;topCartel:{id:string;name:string;scans:number}|null;mrr:number|null};
const brandPalette=[{name:'Ámbar',value:'#ffbf1f',className:'swatch-star'},{name:'Celeste',value:'#42bfd1',className:'swatch-cyan'},{name:'Coral',value:'#df7777',className:'swatch-coral'},{name:'Naranja',value:'#ed9b48',className:'swatch-orange'},{name:'Verde',value:'#79b879',className:'swatch-green'}];
const dateLabel=(value:string)=>{const date=new Date(value);return Number.isNaN(date.getTime())?value:date.toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'numeric'});};

export const ManufacturerDashboard:React.FC=()=>{
  const {tenant,user,updateTenantState}=useAuth();
  const {brandColor,setBrandColor}=useTheme();
  const {success,error:toastError}=useToast();
  const manufacturerId=tenant?.type==='manufacturer'?tenant.id:'';
  const canManage=user?.role==='manufacturer_admin'||user?.role==='manufacturer_staff';
  const canManageTeam=user?.role==='manufacturer_admin';
  const canUseRiskAlerts=tenant?.plan==='pro'||tenant?.plan==='fabrica';
  const [params,setParams]=useSearchParams();
  const activeTab=(params.get('tab') as Tab)||'resumen';
  const setTab=(tab:Tab)=>setParams({tab});
  const [search,setSearch]=useState('');
  const [cartelSearch,setCartelSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState<'todos'|'riesgo'>('todos');
  const [selectedBusiness,setSelectedBusiness]=useState<Tenant|null>(null);

  const [merchantInvite,setMerchantInvite]=useState<{url:string;expiresAt:string}|null>(null);
  const [creatingInvite,setCreatingInvite]=useState(false);

  const [riskDetail,setRiskDetail]=useState<BusinessAtRisk|null>(null);
  const [replaceTarget,setReplaceTarget]=useState<Cartel|null>(null);
  const [replaceReason,setReplaceReason]=useState<ReplacementOrder['reason']>('broken');
  const [replaceName,setReplaceName]=useState('');
  const [replaceLocation,setReplaceLocation]=useState('');
  const [replacing,setReplacing]=useState(false);

  const [brandName,setBrandName]=useState(tenant?.name||'');
  const [brandColorInput,setBrandColorInput]=useState(brandColor||tenant?.brandColor||'#ffbf1f');
  const [brandLogo,setBrandLogo]=useState(tenant?.brandLogo||'');
  const [savingBrand,setSavingBrand]=useState(false);
  useEffect(()=>{
    if(!tenant)return;
    setBrandName(tenant.name||'');
    setBrandColorInput(tenant.brandColor||'#ffbf1f');
    setBrandLogo(tenant.brandLogo||'');
    if(tenant.brandColor)setBrandColor(tenant.brandColor);
  },[tenant?.id,tenant?.name,tenant?.brandColor,tenant?.brandLogo,setBrandColor]);

  const businessesQuery=useDataQuery<Tenant[]>({queryFn:()=>api.listBusinesses(manufacturerId)});
  const cartelesQuery=useDataQuery<Cartel[]>({queryFn:()=>api.listManufacturerCarteles?api.listManufacturerCarteles():Promise.reject(new Error('El servicio de carteles del fabricante no está disponible.'))});
  const riskQuery=useDataQuery<BusinessAtRisk[]>({queryFn:()=>api.getBusinessesAtRisk(manufacturerId),enabled:canUseRiskAlerts});
  const summaryQuery=useDataQuery<ManufacturerSummary|null>({queryFn:()=>api.getManufacturerSummary?api.getManufacturerSummary():Promise.resolve(null as ManufacturerSummary|null)});
  const staffQuery=useDataQuery<ManufacturerStaffUser[]>({queryFn:()=>canManageTeam?api.listManufacturerStaff(manufacturerId):Promise.resolve([])});

  const businesses=businessesQuery.data||[];
  const carteles=useMemo(()=>(cartelesQuery.data||[]).filter(c=>c.manufacturerId===manufacturerId&&c.status!=='trash'),[cartelesQuery.data,manufacturerId]);
  const risks=canUseRiskAlerts?(riskQuery.data||[]):[];
  const summary=summaryQuery.data;
  const staff=staffQuery.data||[];
  const filteredCarteles=useMemo(()=>carteles.filter(c=>{
    const query=cartelSearch.trim().toLowerCase();
    if(!query)return true;
    const businessName=businesses.find(b=>b.id===c.businessId)?.name||'';
    return c.name.toLowerCase().includes(query)||businessName.toLowerCase().includes(query)||getShortUrlDisplay(c.shortCode).toLowerCase().includes(query);
  }),[carteles,businesses,cartelSearch]);
  const filteredBusinesses=useMemo(()=>businesses.filter(b=>{
    const matchesSearch=!search||b.name.toLowerCase().includes(search.toLowerCase())||b.contactEmail.toLowerCase().includes(search.toLowerCase());
    const matchesStatus=statusFilter==='todos'||risks.some(r=>r.business.id===b.id);
    return matchesSearch&&matchesStatus;
  }),[businesses,search,statusFilter,risks]);
  const series=summary?.scansByDay||[];
  const maxSeries=Math.max(1,...series.map(item=>item.scans));
  const chartPoints=series.map((item,index)=>`${series.length<=1?150:10+(index/(series.length-1))*280},${90-(item.scans/maxSeries)*70}`).join(' ');
  const atRiskCount=canUseRiskAlerts?(summary?.atRiskCount??risks.length):0;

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
      await cartelesQuery.refetch();
      setReplaceTarget(null);success('Reemplazo creado',`El nuevo cartel ${result.newCartel.shortCode} conserva el historial.`);
    }catch(err){toastError('No se pudo reemplazar el cartel',err instanceof Error?err.message:'Error');}
    finally{setReplacing(false);}
  };
  const contactRisk=(risk:BusinessAtRisk)=>{
    const message=`Hola ${risk.business.name}, ¿cómo estás? Vimos que hace un tiempo no registrás actividad en tus carteles. Si necesitás ayuda, estamos para darte una mano.`;
    const phone=(risk.business.phone||'').replace(/\D/g,'');
    if(phone)window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`,'_blank','noopener,noreferrer');
    else void copyText(message);
  };
  const dismissRisk=async(businessId:string)=>{
    try{
      if(!api.dismissManufacturerRisk)throw new Error('La opción para descartar alertas no está disponible.');
      await api.dismissManufacturerRisk(manufacturerId,businessId);
      await riskQuery.refetch();
      success('Alerta descartada','Volverá a aparecer si el comercio acumula otros 14 días sin actividad.');
    }catch(err){toastError('No se pudo descartar la alerta',err instanceof Error?err.message:'Error');}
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
    if(!tenant)return;
    if(!/^#(?:[0-9a-f]{3}){1,2}$/i.test(brandColorInput.trim())){toastError('Color inválido','Ingresá un color HEX válido, por ejemplo #42bfd1.');return;}
    setSavingBrand(true);
    try{
      const updated=await api.updateTenantBrand(tenant.id,{name:brandName.trim(),brandColor:brandColorInput,brandLogo:brandLogo.trim()});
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
    lotes:['Carteles','Carteles individuales registrados en tu red.'],
    planes:['Planes','Tu plan actual, capacidad y uso.'],
    cobros:['Cobros','Facturas y movimientos registrados por Tábora.'],
    marca:['Cuenta','Identidad de tu taller y accesos del equipo.'],
  }[activeTab]||['Resumen',''];
  const pageHeader=<div className="ph"><div><h1>{heading[0]}</h1><p>{heading[1]}</p></div>{canManage&&(activeTab==='resumen'||activeTab==='clientes')&&<button className="btn p" onClick={()=>void createMerchantInvite()} disabled={creatingInvite}><Plus size={16}/> {creatingInvite?'Creando enlace...':'Invitar comercio'}</button>}</div>;

  if(businessesQuery.isLoading||cartelesQuery.isLoading)return <div className="space-y-4"><div className="h-8 w-56 rounded-xl bg-[var(--surface)] animate-pulse"/><div className="kp">{[1,2,3,4].map(n=><div key={n} className="k loading-kpi"/>)}</div><div className="cd loading-panel"/></div>;
  if(businessesQuery.isError||cartelesQuery.isError)return <div className="cd"><h2>No pudimos cargar los datos del taller</h2><p className="hp">{businessesQuery.error?.message||cartelesQuery.error?.message}</p><button className="btn p" onClick={()=>{void businessesQuery.refetch();void cartelesQuery.refetch()}}>Reintentar</button></div>;

  return <div className="approved-panel-content">
    {pageHeader}
    {riskDetail&&<section className="cd"><div className="hd"><h2>{riskDetail.business.name}</h2><button className="btn s" onClick={()=>setRiskDetail(null)}><X size={14}/> Cerrar</button></div><p className="hp">{riskDetail.daysWithoutScans===null?'No hay actividad registrada.':riskDetail.daysWithoutScans+' días sin toques.'}</p><div className="row"><div className="t"><b>{riskDetail.business.contactEmail}</b><small>{riskDetail.business.phone||'Sin WhatsApp registrado'}</small></div><button className="btn p" onClick={()=>contactRisk(riskDetail)}><MessageCircle size={14}/> Contactar comercio</button></div></section>}
    {activeTab==='resumen'&&<>
      <div className="kp">
        <div className="k tint-cyan"><div className="ki"><Store size={18}/></div><span>Comercios vinculados</span><b>{formatNumber(summary?.businessesCount??businesses.length)}</b></div>
        <div className="k tint-amber"><div className="ki"><QrCode size={18}/></div><span>Carteles activos</span><b>{formatNumber(summary?.activeCartelesCount??carteles.filter(c=>c.status==='active').length)}</b></div>
        <div className="k tint-green"><div className="ki"><Activity size={18}/></div><span>Escaneos · 30 días</span><b>{summary?formatNumber(summary.scans30d):'—'}</b></div>
        {canUseRiskAlerts&&<div className="k tint-coral"><div className="ki"><Users size={18}/></div><span>Comercios en riesgo</span><b>{formatNumber(atRiskCount)}</b></div>}
      </div>
      <div className="bk">
        <section className="cd"><div className="hd"><h2>Últimos 30 días</h2></div>
          {series.length?<div className="network-chart-wrap"><svg className="network-line-chart" viewBox="0 0 300 110" role="img" aria-label="Interacciones diarias de los últimos 30 días" preserveAspectRatio="none"><line x1="10" y1="90" x2="290" y2="90" stroke="rgba(255,255,255,.12)" strokeWidth="1"/><line x1="10" y1="55" x2="290" y2="55" stroke="rgba(255,255,255,.08)" strokeWidth="1"/><line x1="10" y1="20" x2="290" y2="20" stroke="rgba(255,255,255,.08)" strokeWidth="1"/><polyline points={chartPoints} fill="none" stroke="var(--star)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/></svg><div className="row-between hp"><span>{dateLabel(series[0].day)}</span><span>{dateLabel(series[series.length-1].day)}</span></div></div>:<div className="empty">Todavía no hay una serie diaria disponible.</div>}
        </section>
        <section className="cd"><div className="hd"><h2>Actividad destacada</h2></div>
          {summary?.topCartel?<div className="row"><div className="av avatar-lavender"><QrCode size={18}/></div><div className="t"><b>{summary.topCartel.name}</b><small>Cartel con más actividad</small></div><strong className="m">{formatNumber(summary.topCartel.scans)} toques</strong></div>:<div className="empty">Todavía no hay un cartel destacado.</div>}
          {canUseRiskAlerts&&<div className="row"><div className="av avatar-coral">!</div><div className="t"><b>Comercios en riesgo</b><small>{atRiskCount} requieren seguimiento</small></div><button className="btn s" onClick={()=>setTab('clientes')}>Ver comercios</button></div>}
        </section>
      </div>
    </>}
    {activeTab==='clientes'&&<>
      {merchantInvite&&<section className="cd section-top"><div className="hd"><h2>Enlace de alta para un comercio</h2><span className="bd ok">Activo</span></div><p className="hp">Compartí este enlace con tu cliente. Si todavía no tiene cuenta, completa el alta; si ya está dentro de su comercio, el nuevo cartel se agrega a ese mismo espacio. Cada enlace corresponde a un solo cartel de {tenant?.name||'tu taller'}.</p><div className="field-inline"><input className="field-grow" readOnly value={merchantInvite.url}/><button className="btn p" onClick={()=>copyText(merchantInvite.url)}><Copy size={14}/> Copiar</button></div><p className="hp">Vence: {dateLabel(merchantInvite.expiresAt)}. Cada enlace es único y se puede utilizar una sola vez.</p></section>}
      {selectedBusiness&&<section className="cd"><div className="hd"><div><h2>{selectedBusiness.name}</h2><p className="hp">{selectedBusiness.contactEmail} · {carteles.filter(c=>c.businessId===selectedBusiness.id&&c.status==='active').length} carteles activos</p></div><button className="btn s" onClick={()=>setSelectedBusiness(null)}><X size={14}/> Cerrar</button></div>{carteles.filter(c=>c.businessId===selectedBusiness.id&&c.status==='active').map(c=><div className="row" key={c.id}><div className="av avatar-cyan"><QrCode size={17}/></div><div className="t"><b>{c.name}</b><small>{getShortUrl(c.shortCode)}</small></div><button className="btn s" onClick={()=>copyText(getShortUrl(c.shortCode))}><Copy size={13}/> Copiar enlace</button></div>)}{!carteles.some(c=>c.businessId===selectedBusiness.id&&c.status==='active')&&<div className="empty">Este comercio no tiene carteles activos.</div>}</section>}
      <section className="cd section-top manufacturer-business-list"><div className="hd"><div className="search-control"><Search size={16}/><input aria-label="Buscar comercio" placeholder="Buscar por nombre o correo" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="tabs">{(['todos',...(canUseRiskAlerts?['riesgo' as const]:[])] as const).map(s=><button key={s} className={statusFilter===s?'on':''} onClick={()=>setStatusFilter(s)}>{s==='todos'?'Todos':'En riesgo'}</button>)}</div></div>
        {filteredBusinesses.map((business,i)=>{const count=carteles.filter(c=>c.businessId===business.id).length;const risk=risks.find(r=>r.business.id===business.id);return <div className="row" key={business.id}><div className={`av ${['avatar-cyan','avatar-coral','avatar-amber','avatar-green'][i%4]}`}>{business.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{business.name}</b><small>{business.contactEmail} · {count} carteles</small></div><span className={'bd '+(risk?'am':'ok')}>{risk?'En riesgo':'Vinculado'}</span>{risk&&canUseRiskAlerts&&<button type="button" className="btn s" aria-label={`Descartar alerta de ${business.name}`} title="Descartar alerta" onClick={()=>void dismissRisk(business.id)}><X size={13}/></button>}<div className="acts"><button className="btn s" onClick={()=>setSelectedBusiness(business)}>Ver perfil</button>{risk&&<button className="btn s" onClick={()=>setRiskDetail(risk)}>Detalle</button>}</div></div>})}
        {!filteredBusinesses.length&&<div className="empty">Todavía no hay comercios vinculados. Creá un enlace de alta y compartilo con tu cliente.</div>}
      </section>
      <section className="cd"><h2>Equipo del taller</h2><p className="hp">La administración de usuarios del taller está en Cuenta.</p><button className="btn s manufacturer-team-cta" onClick={()=>window.location.assign('/cuenta')}>Administrar equipo</button></section>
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
      <section className="cd manufacturer-carteles-list"><div className="hd"><h2>Carteles fabricados</h2><div className="search-control"><Search size={16}/><input aria-label="Buscar cartel" placeholder="Buscar por comercio o enlace" value={cartelSearch} onChange={e=>setCartelSearch(e.target.value)}/></div></div>
        {filteredCarteles.map(c=>{const businessIndex=businesses.findIndex(b=>b.id===c.businessId);const avatarClass=['avatar-cyan','avatar-coral','avatar-amber','avatar-green'][Math.max(0,businessIndex)%4];const atRisk=risks.some(r=>r.business.id===c.businessId);const statusLabel=atRisk&&c.status==='active'?'En riesgo':c.status==='active'?'Activo':c.status==='inactive'?'Pausado':c.status==='replaced'?'Reemplazado':c.status;return <div className="row row-wrap" key={c.id}><div className={`av ${avatarClass}`}><QrCode size={18}/></div><div className="t"><b>Cartel nuevo</b><small><a href={getShortUrl(c.shortCode)} target="_blank" rel="noopener noreferrer">{getShortUrl(c.shortCode)}</a></small></div><span className={'bd '+(atRisk?'am':c.status==='active'?'ok':'mu')}>{statusLabel}</span><div className="acts"><button className="btn s" onClick={()=>copyText(getShortUrl(c.shortCode))}><Copy size={13}/> Copiar enlace</button>{canManage&&<button className="btn s" onClick={()=>{setReplaceTarget(c);setReplaceName(c.name);setReplaceLocation(c.locationDescription||'');}}><RefreshCw size={13}/> Reemplazar</button>}</div></div>})}
        {!filteredCarteles.length&&<div className="empty">{carteles.length?'No hay carteles que coincidan con la búsqueda.':'Todavía no hay carteles asociados a este fabricante.'}</div>}
      </section>
    </>}
    {activeTab==='planes'&&<section className="cd section-top">
      <div className="hd"><h2>Planes del taller</h2><span className="bd vi">En preparación</span></div>
      <p className="hp">Estamos definiendo los planes, sus límites y sus precios antes de habilitar contrataciones.</p>
      <div className="empty">Tu espacio sigue disponible. Por ahora no hay suscripciones, ampliaciones de cupo ni cobros activos desde Tábora.</div>
    </section>}
    {activeTab==='cobros'&&<section className="cd section-top">
      <div className="hd"><h2>Facturación</h2><span className="bd vi">No habilitada</span></div>
      <div className="empty">Todavía no procesamos pagos ni emitimos facturas desde este panel. Cuando la integración esté lista, acá vas a poder consultar tus movimientos reales.</div>
    </section>}
    {activeTab==='marca'&&<>
      <section className="cd section-top"><div className="hd"><h2>Identidad del taller</h2></div>
        <div className="g2"><div><label htmlFor="brand-name">Nombre comercial</label><input id="brand-name" value={brandName} onChange={e=>setBrandName(e.target.value)}/></div><div><label htmlFor="brand-color">Color principal</label><div className="brand-color-picker"><input id="brand-color" type="text" inputMode="text" autoCapitalize="off" spellCheck={false} maxLength={7} pattern="#[0-9A-Fa-f]{6}" value={brandColorInput} onChange={e=>setBrandColorInput(e.target.value)} aria-describedby="brand-color-help"/><div className="brand-color-swatches">{brandPalette.map(color=><button key={color.value} type="button" className={`brand-color-swatch ${color.className}`} aria-label={color.name} aria-pressed={brandColorInput.toLowerCase()===color.value} onClick={()=>setBrandColorInput(color.value)}/>)}</div><p id="brand-color-help" className="hp">Elegí un tono o escribí su código HEX.</p></div></div></div>
        <div className="field-spaced"><label htmlFor="brand-logo">Logo del taller</label><input id="brand-logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>handleBrandLogoFile(e.target.files?.[0])}/><p className="hp">Subí una imagen desde tu dispositivo. PNG, JPG o WebP · hasta 220 KB.</p>{brandLogo&&<button type="button" className="btn s" onClick={()=>setBrandLogo('')}>Quitar logo</button>}</div>
        <div className="acts actions-spaced"><button className="btn p" disabled={!canManageTeam||savingBrand||!brandName.trim()} onClick={saveBrand}>{savingBrand?'Guardando...':'Guardar identidad'}</button></div>
      </section>
      <section className="cd"><div className="hd"><h2>Vista previa</h2></div><div className="brand-preview">{brandLogo?<img className="brand-preview-logo" src={brandLogo} alt={brandName||'Logo del taller'}/>:<div className="brand-preview-mark">{(brandName||tenant?.name||'T').slice(0,1).toUpperCase()}</div>}<h3>{brandName||tenant?.name}</h3></div></section>
      <section className="cd"><div className="hd"><h2>Equipo del taller</h2><span className="bd">{staff.length} integrantes</span></div>
        {staff.map(member=><div className="row" key={member.id}><div className="av avatar-lavender">{member.name.slice(0,1).toUpperCase()}</div><div className="t"><b>{member.name}</b><small>{member.email} · {member.role}</small></div>{member.role!=='owner'&&canManageTeam&&<button className="btn s dg" onClick={async()=>{try{await api.removeManufacturerStaff(manufacturerId,member.id);await staffQuery.refetch();success('Integrante eliminado')}catch(err){toastError('No se pudo quitar',err instanceof Error?err.message:'Error')}}}>Quitar</button>}</div>)}
        {!staff.length&&<div className="empty">No hay integrantes adicionales en el equipo.</div>}
        {canManageTeam&&<div className="acts actions-spaced"><button className="btn" onClick={()=>inviteTeam('admin')}><Plus size={14}/> Invitar administrador</button><button className="btn" onClick={()=>inviteTeam('viewer')}><Plus size={14}/> Invitar lector</button></div>}
      </section>
    </>}
  </div>;
};

export default ManufacturerDashboard;
