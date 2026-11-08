import React,{useCallback,useEffect,useState} from 'react';
import {api,GoogleBusinessAccount,GoogleBusinessConnection,GoogleBusinessLocation,GoogleReviewsProfile} from '../../api';
import {Card} from '../../components/ui/Card';
import {Button} from '../../components/ui/Button';
import {useToast} from '../../components/ui/Toast';
import {useAuth} from '../../lib/authContext';
import {Link2,RefreshCw,ShieldCheck,Unplug,Building2,MapPin} from 'lucide-react';

export const GoogleBusinessConnectionCard:React.FC=()=>{
 const [connection,setConnection]=useState<GoogleBusinessConnection|null>(null);
 const [profile,setProfile]=useState<GoogleReviewsProfile|null>(null);
 const [accounts,setAccounts]=useState<GoogleBusinessAccount[]>([]);
 const [locations,setLocations]=useState<GoogleBusinessLocation[]>([]);
 const [accountName,setAccountName]=useState('');
 const [locationName,setLocationName]=useState('');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [problem,setProblem]=useState('');
 const {success,error:toastError}=useToast();
 const {tenant}=useAuth();
 const load=useCallback(async()=>{
  if(!api.getGoogleBusinessConnection){setProblem('La conexión con Google no está disponible en este modo.');setLoading(false);return;}
  setLoading(true);setProblem('');
  try{
   const current=await api.getGoogleBusinessConnection();setConnection(current);
   setAccountName(current.accountName||'');setLocationName(current.locationName||'');
   setAccounts(current.isConnected&&api.listGoogleBusinessAccounts?await api.listGoogleBusinessAccounts():[]);
   setLocations(current.isConnected&&current.accountName&&api.listGoogleBusinessLocations?await api.listGoogleBusinessLocations():[]);
   setProfile(current.isConnected&&current.locationName&&tenant?.id?await api.getGoogleReviewsProfile(tenant.id):null);
  }catch(e){setProblem(e instanceof Error?e.message:'No pudimos consultar Google.');}
  finally{setLoading(false);}
 },[tenant?.id]);
 useEffect(()=>{void load();},[load]);
 const connect=async()=>{if(!api.startGoogleBusinessOAuth)return;setBusy(true);setProblem('');try{const r=await api.startGoogleBusinessOAuth();window.location.assign(r.authorizationUrl);}catch(e){setProblem(e instanceof Error?e.message:'No pudimos iniciar OAuth.');setBusy(false);}};
 const saveAccount=async()=>{if(!accountName||!api.selectGoogleBusinessAccount)return;setBusy(true);try{await api.selectGoogleBusinessAccount(accountName);success('Cuenta seleccionada','Ahora elegí la ubicación.');setLocationName('');await load();}catch(e){toastError('No pudimos seleccionar la cuenta',e instanceof Error?e.message:'Intentá nuevamente.');}finally{setBusy(false);}};
 const saveLocation=async()=>{if(!locationName||!api.selectGoogleBusinessLocation)return;setBusy(true);try{await api.selectGoogleBusinessLocation(locationName);success('Ubicación conectada','Tábora ya puede consultar las métricas disponibles.');await load();}catch(e){toastError('No pudimos conectar la ubicación',e instanceof Error?e.message:'Intentá nuevamente.');}finally{setBusy(false);}};
 const disconnect=async()=>{if(!api.disconnectGoogleBusiness||!window.confirm('¿Desconectar Google Business Profile de este comercio?'))return;setBusy(true);try{await api.disconnectGoogleBusiness();setConnection({isConnected:false});setAccounts([]);setLocations([]);setAccountName('');setLocationName('');success('Google desconectado','Se eliminó la credencial guardada para este comercio.');}catch(e){toastError('No pudimos desconectar Google',e instanceof Error?e.message:'Intentá nuevamente.');}finally{setBusy(false);}};
 return <Card className="p-6 space-y-4 border-white/20 bg-white/10 backdrop-blur-md">
  <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-2"><div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center"><Link2 className="w-4 h-4 text-cyan-300"/></div><div><h3 className="font-headline text-base font-bold text-white">Google Business Profile</h3><p className="text-[11px] text-white/55">Conectá la ficha real de tu comercio.</p></div></div><Button variant="secondary" size="sm" onClick={()=>void load()} disabled={loading||busy} icon={<RefreshCw className="w-3.5 h-3.5"/>}>Actualizar</Button></div>
  {problem&&<div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{problem}</div>}
  {loading?<p className="text-xs text-white/60">Consultando conexión...</p>:!connection?.isConnected?<div className="space-y-3"><p className="text-xs text-white/70">Autorizá a Tábora a consultar las métricas de reseñas de una ficha que administrás. Esta conexión no publica respuestas ni modifica tu perfil.</p><Button variant="primary" onClick={()=>void connect()} disabled={busy} icon={<ShieldCheck className="w-4 h-4"/>}>Conectar con Google</Button></div>:
  <div className="space-y-4"><div className="flex items-center gap-2 text-xs text-emerald-200"><ShieldCheck className="w-4 h-4"/><span>Cuenta autorizada</span></div>
   {connection.locationTitle&&<div className="rounded-xl bg-black/20 border border-white/10 p-3"><div className="flex items-center gap-2 text-white text-sm font-semibold"><MapPin className="w-4 h-4 text-cyan-300"/>{connection.locationTitle}</div><p className="text-[10px] text-white/50 mt-1">Ubicación vinculada a este comercio.</p></div>}
   {profile?.isConnected&&<div className="grid grid-cols-2 gap-3">
    <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] uppercase tracking-wide text-white/45">Calificación Google</p><p className="mt-1 text-2xl font-bold text-white">{typeof profile.rating==='number'?profile.rating.toFixed(1)+' / 5':'—'}</p></div>
    <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] uppercase tracking-wide text-white/45">Reseñas totales</p><p className="mt-1 text-2xl font-bold text-white">{typeof profile.reviewCount==='number'?profile.reviewCount.toLocaleString('es-AR'):'—'}</p></div>
   </div>}
   {!connection.accountName&&<div className="space-y-2"><label className="flex items-center gap-2 text-xs text-white/80"><Building2 className="w-4 h-4"/>Cuenta de Google</label><select value={accountName} onChange={e=>setAccountName(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/20 text-white text-xs px-3 py-2.5"><option value="">Elegí una cuenta</option>{accounts.map(a=><option key={a.name} value={a.name}>{a.accountName||a.name}</option>)}</select><Button variant="primary" onClick={()=>void saveAccount()} disabled={!accountName||busy}>Continuar</Button></div>}
   {connection.accountName&&<div className="space-y-2"><label className="flex items-center gap-2 text-xs text-white/80"><MapPin className="w-4 h-4"/>Ubicación del comercio</label><select value={locationName} onChange={e=>setLocationName(e.target.value)} className="w-full rounded-xl bg-slate-950 border border-white/20 text-white text-xs px-3 py-2.5"><option value="">Elegí una ubicación</option>{locations.map(l=><option key={l.name} value={l.name}>{l.title||l.name}</option>)}</select><Button variant="primary" onClick={()=>void saveLocation()} disabled={!locationName||busy}>Guardar ubicación</Button></div>}
   <div className="pt-2 border-t border-white/10 flex justify-end"><Button variant="secondary" size="sm" onClick={()=>void disconnect()} disabled={busy} icon={<Unplug className="w-3.5 h-3.5"/>}>Desconectar Google</Button></div>
  </div>}
 </Card>;
};
