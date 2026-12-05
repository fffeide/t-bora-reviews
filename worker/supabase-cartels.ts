/**
 * Supabase-backed cartel, scan and redirect endpoints.
 * All privileged calls follow encrypted-session, tenant and role validation.
 */
import type { Hono } from 'hono';
import { supabaseServiceRest, type SupabaseBindings } from './supabase';
import { resolveSupabaseRequestIdentity } from './supabase-auth';
import type { SupabaseSessionBindings } from './supabase-auth-session';

interface ReviewsEnv extends SupabaseBindings, SupabaseSessionBindings {
  SUPABASE_AUTH_ENABLED?: string; SUPABASE_REVIEWS_ENABLED?: string;
}
type Cartel = {
  id:string; tenant_id:string; business_id:string; manufacturer_id:string|null; short_code:string;
  name:string; location_description:string|null; target_url:string;
  status:'active'|'inactive'|'replaced'|'trash'; nfc_enabled:boolean; qr_enabled:boolean;
  lineage_id:string|null; replaced_by_cartel_id:string|null; replaced_cartel_id:string|null;
  replacement_reason:string|null; deleted_at:string|null; created_at:string; updated_at:string;
  scans_count?:number; last_scanned_at?:string|null;
};
type Stats={lineage_id:string;scans_count:number;last_scanned_at:string|null};
const fail=(c:any,s:number,code:string,message:string)=>c.json({error:{code,message}},s,{'Cache-Control':'no-store'});
const active=(env:ReviewsEnv)=>env.SUPABASE_REVIEWS_ENABLED==='true';
function mapCartel(r:Cartel){return{
  id:r.id,tenantId:r.tenant_id,businessId:r.business_id,manufacturerId:r.manufacturer_id||undefined,
  shortCode:r.short_code,name:r.name,locationDescription:r.location_description||'',targetUrl:r.target_url,
  nfcEnabled:Boolean(r.nfc_enabled),qrEnabled:Boolean(r.qr_enabled),status:r.status,createdAt:r.created_at,
  updatedAt:r.updated_at,deletedAt:r.deleted_at||undefined,scansCount:Number(r.scans_count||0),
  lastScannedAt:r.last_scanned_at||undefined,replacedByCartelId:r.replaced_by_cartel_id||undefined,
  replacedCartelId:r.replaced_cartel_id||undefined,replacementReason:r.replacement_reason||undefined,
};}
function validGoogleUrl(value:string){try{
  const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
  const h=u.hostname.toLowerCase(),p=u.pathname.toLowerCase();
  if(['maps.app.goo.gl','g.page','maps.google.com','maps.google.com.ar'].includes(h))return true;
  if(h==='search.google.com')return p.startsWith('/local/writereview');
  return ['google.com','google.com.ar','www.google.com','www.google.com.ar'].includes(h)&&(p==='/maps'||p.startsWith('/maps/'));
}catch{return false;}}
function newShortCode(){const a='abcdefghjkmnpqrstuvwxyz23456789',limit=Math.floor(256/a.length)*a.length;let s='';
  while(s.length<7)for(const b of crypto.getRandomValues(new Uint8Array(16))){if(b<limit)s+=a[b%a.length];if(s.length===7)break;}return s;}
const getRows=<T>(env:ReviewsEnv,path:string)=>supabaseServiceRest<T[]>(env,path);
const insertRow=<T>(env:ReviewsEnv,table:string,body:unknown)=>supabaseServiceRest<T[]>(env,table+'?select=*',{
  method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(body)});
const updateRows=<T>(env:ReviewsEnv,path:string,body:unknown)=>supabaseServiceRest<T[]>(env,path,{
  method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify(body)});
async function identity(c:any){const i=await resolveSupabaseRequestIdentity(c.req.raw,c.env);if(i?.refreshedCookie)c.header('Set-Cookie',i.refreshedCookie);return i;}
const isBusiness=(i:any)=>i?.tenant?.type==='business'&&['business_owner','business_staff'].includes(i.user?.role);
const isOwner=(i:any)=>isBusiness(i)&&i.user.role==='business_owner';
const isManufacturer=(i:any)=>i?.tenant?.type==='manufacturer'&&['manufacturer_admin','manufacturer_staff','manufacturer_viewer'].includes(i.user?.role);
async function findCartel(env:ReviewsEnv,id:string):Promise<Cartel|null>{
  const a=await getRows<Cartel>(env,'cartels?select=*&id=eq.'+encodeURIComponent(id)+'&limit=1');if(a[0])return a[0];
  const b=await getRows<Cartel>(env,'cartels?select=*&short_code=eq.'+encodeURIComponent(id)+'&limit=1');return b[0]||null;
}
async function stats(env:ReviewsEnv,businessId:string){
  const a=await supabaseServiceRest<Stats[]>(env,'rpc/business_cartel_scan_stats',{method:'POST',body:JSON.stringify({p_business_id:businessId})});
  return new Map(a.map(x=>[x.lineage_id,x]));
}
async function listStands(c:any){const i=await identity(c);if(!isBusiness(i))return fail(c,403,'FORBIDDEN','No tenés permisos para acceder a estos carteles.');
  const trash=c.req.query('includeTrash')==='true'?'':'&status=not.in.(trash,replaced)';
  const [stands,s]=await Promise.all([getRows<Cartel>(c.env,'cartels?select=*&business_id=eq.'+encodeURIComponent(i.tenant.id)+trash+'&order=created_at.desc'),stats(c.env,i.tenant.id)]);
  return c.json(stands.map(r=>{const x=s.get(r.lineage_id||r.id);return mapCartel({...r,scans_count:x?.scans_count||0,last_scanned_at:x?.last_scanned_at||null});}),200,{'Cache-Control':'no-store'});}
async function createStand(c:any){const i=await identity(c);if(!isOwner(i))return fail(c,403,'FORBIDDEN','Solo el titular del comercio puede crear carteles.');
  const b=await c.req.json().catch(()=>null) as any,name=typeof b?.name==='string'?b.name.trim():'',loc=typeof b?.locationDescription==='string'?b.locationDescription.trim():'',url=typeof b?.targetUrl==='string'?b.targetUrl.trim():'';
  if(!name||name.length>100||loc.length>160||!validGoogleUrl(url))return fail(c,400,'INVALID_CARTEL','Completá el nombre y usá un enlace HTTPS válido de Google Reseñas.');
  const businesses=await getRows<any>(c.env,'tenants?select=id,type,status,plan,manufacturer_id&id=eq.'+encodeURIComponent(i.tenant.id)+'&limit=1'),biz=businesses[0];
  if(!biz||biz.type!=='business'||biz.status!=='active')return fail(c,404,'BUSINESS_NOT_FOUND','No encontramos el comercio activo.');
  const linked=await getRows<any>(c.env,'cartels?select=id&business_id=eq.'+encodeURIComponent(i.tenant.id)+'&manufacturer_id=not.is.null&limit=1');
  if(biz.manufacturer_id||linked.length)return fail(c,403,'MANUFACTURER_SUPPLIED_CARTELS','Los nuevos carteles de tu comercio se gestionan con el fabricante que te los proporciona.');
  const start=new Date();start.setUTCDate(1);start.setUTCHours(0,0,0,0);
  const own=await getRows<any>(c.env,'cartels?select=id&business_id=eq.'+encodeURIComponent(i.tenant.id)+'&manufacturer_id=is.null&status=neq.trash&replaced_cartel_id=is.null&created_at=gte.'+encodeURIComponent(start.toISOString())+'&limit=1000');
  const cap=biz.plan==='pro'?100:10;if(own.length>=cap)return fail(c,409,'PLAN_LIMIT_REACHED','Tu plan incluye '+cap+' carteles nuevos por mes. Los reemplazos físicos no consumen cupo.');
  let code='';for(let n=0;n<8;n++){const x=newShortCode(),[a,d]=await Promise.all([getRows<any>(c.env,'cartels?select=id&short_code=eq.'+x+'&limit=1'),getRows<any>(c.env,'business_staff?select=id&short_code=eq.'+x+'&limit=1')]);if(!a.length&&!d.length){code=x;break;}}
  if(!code)return fail(c,503,'CODE_GENERATION_FAILED','No pudimos generar un enlace único. Intentá otra vez.');
  const id=crypto.randomUUID();try{const inserted=await insertRow<Cartel>(c.env,'cartels',{id,tenant_id:i.tenant.id,business_id:i.tenant.id,manufacturer_id:null,short_code:code,name,location_description:loc,target_url:url,status:'active',nfc_enabled:b?.nfcEnabled!==false,qr_enabled:b?.qrEnabled!==false,lineage_id:id});if(!inserted[0])throw new Error('CARTEL_INSERT_EMPTY');return c.json(mapCartel(inserted[0]),201);}
  catch{return fail(c,409,'CODE_GENERATION_CONFLICT','El enlace generado acaba de ocuparse. Volvé a intentarlo.');}}
async function testScan(c:any){const i=await identity(c);if(!isBusiness(i))return fail(c,403,'FORBIDDEN','No tenés permisos para probar este cartel.');
  const b=await c.req.json().catch(()=>null) as any,ch=b?.channel==='nfc'?'nfc':b?.channel==='qr'?'qr':null;if(!ch)return fail(c,400,'INVALID_CHANNEL','Canal de prueba no válido.');
  const r=await findCartel(c.env,c.req.param('id'));if(!r||r.business_id!==i.tenant.id||r.status!=='active'||(ch==='nfc'&&!r.nfc_enabled)||(ch==='qr'&&!r.qr_enabled))return fail(c,404,'NOT_FOUND','Cartel o canal no disponible.');
  await insertRow(c.env,'scans',{id:crypto.randomUUID(),cartel_id:r.id,channel:ch,is_test:true});return c.json({targetUrl:r.target_url,cartel:mapCartel(r),test:true});}
async function replaceStand(c:any){const i=await identity(c),bo=isOwner(i),mw=isManufacturer(i)&&['manufacturer_admin','manufacturer_staff'].includes(i.user.role);
  if(!bo&&!mw)return fail(c,403,'FORBIDDEN','No tenés permisos para reemplazar este cartel.');
  const b=await c.req.json().catch(()=>null) as any,r=await findCartel(c.env,c.req.param('id')),scope=bo?'business':'manufacturer';
  if(!r||r.status!=='active'||(bo?r.business_id!==i.tenant.id:r.manufacturer_id!==i.tenant.id))return fail(c,404,'NOT_FOUND','Cartel activo no encontrado en tu red.');
  const name=typeof b?.name==='string'?b.name.trim():r.name,loc=typeof b?.locationDescription==='string'?b.locationDescription.trim():(r.location_description||''),url=typeof b?.targetUrl==='string'?b.targetUrl.trim():r.target_url;
  const reasons=['broken','lost','chip_failure','design_update'],reason=reasons.includes(b?.reason)?b.reason:'design_update';
  if(!name||name.length>100||loc.length>160||!validGoogleUrl(url))return fail(c,400,'INVALID_REPLACEMENT','Revisá el nombre, la ubicación y el enlace de Google.');
  const out=await supabaseServiceRest<{old:Cartel;new:Cartel}>(c.env,'rpc/replace_cartel',{method:'POST',body:JSON.stringify({p_old_id:r.id,p_tenant_id:i.tenant.id,p_scope:scope,p_new_id:crypto.randomUUID(),p_name:name,p_location_description:loc,p_target_url:url,p_reason:reason,p_archived_short_code:'old-'+r.id.replace(/-/g,'')})});
  return c.json({old:mapCartel(out.old),new:mapCartel(out.new)},201);}
async function testLink(c:any){const i=await identity(c);if(!isBusiness(i))return fail(c,403,'FORBIDDEN','No tenés permisos para probar este enlace.');
  const r=await findCartel(c.env,c.req.param('id'));if(!r||r.business_id!==i.tenant.id)return fail(c,404,'NOT_FOUND','Cartel no encontrado.');
  const valid=r.status==='active'&&validGoogleUrl(r.target_url)&&(r.nfc_enabled||r.qr_enabled);return c.json({valid,httpStatus:valid?302:404,finalUrl:valid?r.target_url:''});}
async function qrUrl(c:any){const i=await identity(c);if(!isBusiness(i))return fail(c,403,'FORBIDDEN','No tenés permisos para acceder a este cartel.');
  const r=await findCartel(c.env,c.req.param('id'));if(!r||r.business_id!==i.tenant.id||!r.qr_enabled)return fail(c,404,'NOT_FOUND','Cartel o QR no disponible.');
  return c.json({qrUrl:'https://r.tabora.ar/'+r.short_code+'?via=qr'});}
async function getStand(c:any){const i=await identity(c);if(!isBusiness(i))return fail(c,403,'FORBIDDEN','No tenés permisos para acceder a este cartel.');
  const r=await findCartel(c.env,c.req.param('id'));if(!r||r.business_id!==i.tenant.id)return fail(c,404,'NOT_FOUND','Cartel no encontrado.');
  const s=await stats(c.env,i.tenant.id),x=s.get(r.lineage_id||r.id);return c.json(mapCartel({...r,scans_count:x?.scans_count||0,last_scanned_at:x?.last_scanned_at||null}));}
async function updateStand(c:any){const i=await identity(c);if(!isOwner(i))return fail(c,403,'FORBIDDEN','Solo el titular del comercio puede modificar carteles.');
  const b=await c.req.json().catch(()=>null) as any,r=await findCartel(c.env,c.req.param('id'));if(!r||r.business_id!==i.tenant.id)return fail(c,404,'NOT_FOUND','Cartel no encontrado.');
  if(r.status==='replaced')return fail(c,409,'CARTEL_REPLACED','Este cartel fue reemplazado y su enlace anterior ya no se puede reactivar.');
  const p:Record<string,unknown>={updated_at:new Date().toISOString()};
  if(typeof b?.name==='string'){const v=b.name.trim();if(!v||v.length>100)return fail(c,400,'INVALID_NAME','El nombre del cartel no es válido.');p.name=v;}
  if(typeof b?.locationDescription==='string'){const v=b.locationDescription.trim();if(v.length>160)return fail(c,400,'INVALID_LOCATION','La ubicación es demasiado larga.');p.location_description=v;}
  if(typeof b?.targetUrl==='string'){const v=b.targetUrl.trim();if(!validGoogleUrl(v))return fail(c,400,'INVALID_URL','Solo se permiten enlaces HTTPS oficiales de Google.');p.target_url=v;}
  if(typeof b?.nfcEnabled==='boolean')p.nfc_enabled=b.nfcEnabled;if(typeof b?.qrEnabled==='boolean')p.qr_enabled=b.qrEnabled;
  if(typeof b?.status==='string'){const st=['retirado','trash'].includes(b.status)?'trash':['activo','active'].includes(b.status)?'active':b.status==='inactive'?'inactive':null;if(!st)return fail(c,400,'INVALID_STATUS','Estado de cartel no válido.');p.status=st;p.deleted_at=st==='trash'?new Date().toISOString():null;}
  if(Object.keys(p).length===1)return c.json(mapCartel(r));
  const out=await updateRows<Cartel>(c.env,'cartels?id=eq.'+encodeURIComponent(r.id)+'&business_id=eq.'+encodeURIComponent(i.tenant.id),p);if(!out[0])return fail(c,404,'NOT_FOUND','Cartel no encontrado.');return c.json(mapCartel(out[0]));}
async function detail(c:any){const i=await identity(c);if(!isBusiness(i))return fail(c,403,'FORBIDDEN','No tenés permisos para ver este cartel.');
  const r=await findCartel(c.env,c.req.param('id'));if(!r||r.business_id!==i.tenant.id)return fail(c,404,'NOT_FOUND','Cartel no encontrado.');
  const d=await supabaseServiceRest<any>(c.env,'rpc/cartel_scan_detail',{method:'POST',body:JSON.stringify({p_business_id:i.tenant.id,p_lineage_id:r.lineage_id||r.id})});
  return c.json({cartel:mapCartel(r),totalScans:Number(d.totalScans||0),monthScans:Number(d.monthScans||0),nfcScans:Number(d.nfcScans||0),qrScans:Number(d.qrScans||0),peakHour:d.peakHour||'Sin datos suficientes',peakDay:d.peakDay||'Sin datos suficientes',
    privacyMessage:'No registramos el dispositivo ni la ubicación del visitante. Guardamos el cartel, el canal y la fecha; si se usa un enlace asignado a un colaborador, también registramos ese código de equipo para atribuir la interacción al comercio.',
    timeline:(d.timeline||[]).map((s:any)=>({id:s.id,cartelId:r.id,type:'scan',title:'Interacción registrada',description:s.channel==='nfc'?'Acceso mediante chip NFC':s.channel==='qr'?'Acceso mediante código QR':'Acceso mediante enlace sin canal identificado',timestamp:s.created_at})).concat([{id:'created-'+r.id,cartelId:r.id,type:'created',title:'Cartel creado',description:'Enlace permanente de redirección asignado',timestamp:r.created_at}])});}
async function manufacturerStands(c:any){const i=await identity(c);if(!isManufacturer(i))return fail(c,403,'FORBIDDEN','No tenés permisos para ver los carteles de este fabricante.');
  const r=await getRows<Cartel>(c.env,'cartels?select=*&manufacturer_id=eq.'+encodeURIComponent(i.tenant.id)+'&status=not.in.(trash,replaced)&order=created_at.desc');
  return c.json(r.map(x=>mapCartel({...x,scans_count:0,last_scanned_at:null})));}

async function recordScan(c:any,r:Cartel,ch:'qr'|'nfc'|'unknown',staffId?:string){const work=supabaseServiceRest(c.env,'rpc/record_cartel_scan',{method:'POST',body:JSON.stringify({p_scan_id:crypto.randomUUID(),p_cartel_id:r.id,p_channel:ch,p_staff_id:staffId||null})}).catch(()=>undefined);try{c.executionCtx.waitUntil(work);}catch{await work;}}
async function redirect(c:any,code:string){if(!/^[a-zA-Z0-9_-]{4,40}$/.test(code))return c.text('Cartel no encontrado',404);
  const staff=await getRows<any>(c.env,'business_staff?select=id,tenant_id&short_code=eq.'+encodeURIComponent(code)+'&active=eq.true&limit=1');
  if(staff[0]){const posters=await getRows<Cartel>(c.env,'cartels?select=*&business_id=eq.'+encodeURIComponent(staff[0].tenant_id)+'&status=eq.active&qr_enabled=eq.true&order=created_at.desc&limit=1'),r=posters[0];
    if(!r||!validGoogleUrl(r.target_url))return c.text('Cartel no encontrado',404);await recordScan(c,r,'qr',staff[0].id);return new Response(null,{status:302,headers:{Location:r.target_url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});}
  const a=await getRows<Cartel>(c.env,'cartels?select=*&short_code=eq.'+encodeURIComponent(code)+'&status=eq.active&limit=1'),r=a[0],via=c.req.query('via'),ch=via==='nfc'?'nfc':via==='qr'?'qr':'unknown';
  if(!r||!validGoogleUrl(r.target_url)||(ch==='nfc'&&!r.nfc_enabled)||(ch==='qr'&&!r.qr_enabled)||(ch==='unknown'&&!r.nfc_enabled&&!r.qr_enabled))return c.text('Cartel no encontrado',404);
  await recordScan(c,r,ch);return new Response(null,{status:302,headers:{Location:r.target_url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});}
async function dispatch(c:any){if(c.env.SUPABASE_AUTH_ENABLED!=='true')return fail(c,503,'SUPABASE_AUTH_NOT_ENABLED','La autenticación nueva todavía no está habilitada.');
  const p=new URL(c.req.url).pathname,m=c.req.method;
  if(p==='/api/business/stands'){if(m==='GET')return listStands(c);if(m==='POST')return createStand(c);}
  if(/^\/api\/business\/stands\/[^/]+\/detail$/.test(p)&&m==='GET')return detail(c);
  if(/^\/api\/business\/stands\/[^/]+\/qr$/.test(p)&&m==='GET')return qrUrl(c);
  if(/^\/api\/business\/stands\/[^/]+\/test-scan$/.test(p)&&m==='POST')return testScan(c);
  if(/^\/api\/business\/stands\/[^/]+\/replace$/.test(p)&&m==='POST')return replaceStand(c);
  if(/^\/api\/business\/stands\/[^/]+\/test-link$/.test(p)&&m==='POST')return testLink(c);
  if(/^\/api\/business\/stands\/[^/]+$/.test(p)){if(m==='GET')return getStand(c);if(m==='PATCH')return updateStand(c);}
  return fail(c,503,'SUPABASE_REVIEWS_ROUTE_NOT_READY','Esta operación todavía no está migrada.');}
export function registerSupabaseCartelRoutes<T extends ReviewsEnv>(app:Hono<{Bindings:T}>){
  const intercept=async(c:any,next:any)=>active(c.env)?dispatch(c):next();
  app.use('/api/business/stands',intercept);app.use('/api/business/stands/*',intercept);
  app.use('/api/manufacturer/stands',async(c:any,next:any)=>{if(!active(c.env))return next();if(c.env.SUPABASE_AUTH_ENABLED!=='true')return fail(c,503,'SUPABASE_AUTH_NOT_ENABLED','La autenticación nueva todavía no está habilitada.');if(c.req.method==='GET')return manufacturerStands(c);return fail(c,503,'SUPABASE_REVIEWS_ROUTE_NOT_READY','Esta operación todavía no está migrada.');});
  const pub=async(c:any,next:any)=>{if(!active(c.env)||new URL(c.req.url).hostname!=='r.tabora.ar'||c.req.method!=='GET')return next();return redirect(c,c.req.param('shortCode'));};
  app.use('/r/:shortCode',pub);app.use('/:shortCode',pub);
}
