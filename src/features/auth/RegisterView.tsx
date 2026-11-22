import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Factory, Layers, RefreshCw, ShieldCheck, Sparkles, Store } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { api, Tenant } from '../../api';
import { useToast } from '../../components/ui/Toast';
import { AuthShell } from '../../components/layout/AuthShell';

type ActivityType='fabricante'|'negocio';
type PlanChoice='free'|'pro'|'taller'|'fabrica';

export const RegisterView:React.FC=()=>{
  const [params]=useSearchParams();
  const navigate=useNavigate();
  const {registerUser,verifyEmailCode,requestEmailCode,tenant,updateTenantState}=useAuth();
  const {success,error:toastError}=useToast();
  const [step,setStep]=useState<1|2|3>(1);
  const [activity,setActivity]=useState<ActivityType>(params.get('tipo')==='fabricante'?'fabricante':'negocio');
  const [name,setName]=useState('');
  const [businessName,setBusinessName]=useState('');
  const [email,setEmail]=useState('');
  const [code,setCode]=useState('');
  const codeFormRef=useRef<HTMLFormElement>(null);
  const autoSubmittedCode=useRef<string|null>(null);
  const [acceptedLegal,setAcceptedLegal]=useState(false);
  const [verificationSent,setVerificationSent]=useState(false);
  const [businessRole,setBusinessRole]=useState('Dueño/a');
  const [teamSize,setTeamSize]=useState('1');
  const [category,setCategory]=useState('');
  const [plan,setPlan]=useState<PlanChoice>(activity==='fabricante'?'taller':'free');
  const [loading,setLoading]=useState(false);
  const [fieldError,setFieldError]=useState('');

  useEffect(()=>{
    if(step===1&&verificationSent&&code.length===6&&!loading&&autoSubmittedCode.current!==code){
      autoSubmittedCode.current=code;
      codeFormRef.current?.requestSubmit();
    }
  },[step,verificationSent,code,loading]);

  const handleRegister=async(event:React.FormEvent)=>{
    event.preventDefault();setFieldError('');
    if(!acceptedLegal){setFieldError('Tenés que aceptar los Términos y la Política de Privacidad para crear tu cuenta.');return;}
    if(name.trim().length<2||businessName.trim().length<2||!/^\S+@\S+\.\S+$/.test(email.trim())){setFieldError('Completá tu nombre, el nombre del comercio y un correo válido.');return;}
    setLoading(true);
    try{
      const result=await registerUser({name:name.trim(),businessName:businessName.trim(),email:email.trim().toLowerCase(),activity,volume:teamSize,plan:activity==='fabricante'?'taller':'free'});
      if('accountExists'in result){navigate(`/ingresar?existing=1&email=${encodeURIComponent(email.trim().toLowerCase())}`,{replace:true});return;}
      if('pendingVerification'in result){setVerificationSent(true);success('Revisá tu correo','Te enviamos un código de seis dígitos para verificar tu cuenta.');return;}
      setStep(2);
    }catch(err){toastError('No pudimos iniciar el registro',err instanceof Error?err.message:'Error inesperado.');}
    finally{setLoading(false);}
  };

  const resendCode=async()=>{
    setLoading(true);setFieldError('');
    try{await requestEmailCode(email.trim().toLowerCase());success('Código reenviado','Revisá tu correo electrónico.');}
    catch(err){setFieldError(err instanceof Error?err.message:'No pudimos reenviar el código.');}
    finally{setLoading(false);}
  };

  const handleVerify=async(event:React.FormEvent)=>{
    event.preventDefault();setFieldError('');
    if(!/^\d{6}$/.test(code.replace(/\D/g,'').slice(0,6))){setFieldError('El código tiene que tener seis números.');return;}
    setLoading(true);
    try{await verifyEmailCode(email.trim().toLowerCase(),code.replace(/\D/g,'').slice(0,6));success('Correo verificado','Tu cuenta ya está activa.');setStep(2);}
    catch(err){setFieldError(err instanceof Error?err.message:'Código inválido o vencido.');}
    finally{setLoading(false);}
  };

  const continueToPlan=async()=>{
    setLoading(true);
    try{
      if(tenant&&activity==='negocio'&&category.trim()){
        const updated:Tenant=await api.updateTenant(tenant.id,{category:category.trim()});
        updateTenantState({category:updated.category});
      }
      setPlan(activity==='fabricante'?'taller':'free');
      setStep(3);
    }catch(err){toastError('No pudimos guardar los datos del negocio',err instanceof Error?err.message:'Error');}
    finally{setLoading(false);}
  };

  const finish=async()=>{
    setLoading(true);
    try{
      if(tenant){
        if(activity==='negocio'&&plan==='pro'){
          if(!api.upgradeBusinessPlan)throw new Error('La contratación del plan Pro no está disponible desde este entorno.');
          const updated=await api.upgradeBusinessPlan(tenant.id,'pro');updateTenantState({plan:updated.plan});
        }else if(activity==='fabricante'&&plan==='fabrica'){
          if(!api.subscribeManufacturer)throw new Error('La contratación del plan Fábrica no está disponible desde este entorno.');
          const result=await api.subscribeManufacturer('fabrica');window.location.assign(result.checkoutUrl);return;
        }
      }
      success('¡Todo listo!','Tu espacio ya está preparado.');
      navigate(activity==='fabricante'?'/fabricante?tab=resumen':'/resumen?welcome=1',{replace:true});
    }catch(err){toastError('No pudimos completar la configuración',err instanceof Error?err.message:'Error');}
    finally{setLoading(false);}
  };

  const stepTitles=['Tu cuenta','Conocé tu actividad','Elegí cómo empezar'];
  const isManufacturer=activity==='fabricante';
  const selectedPlan=plan==='free'?'Inicial':plan==='pro'?'Pro':plan==='fabrica'?'Fábrica':'Taller';

  return <AuthShell>
    <section className="bx" aria-labelledby="register-title">
      <div>
        <div className="steps">{[1,2,3].map(n=><i key={n} className={step>=n?'on':''}/>)}</div>
        <h1 id="register-title">{verificationSent&&step===1?'Verificá tu cuenta':stepTitles[step-1]}</h1>
        <p className="sb">{step===1?(verificationSent?'Ingresá el código que enviamos a '+email+'.':'Creá tu cuenta y entra panel.') :step===2?'Contanos un poco más para preparar tu panel.':'Revisá tu configuración antes de entrar.'}</p>
      </div>
      <div className="form">
        {fieldError&&<div className="auth-error" role="alert">{fieldError}</div>}
        {step===1&&!verificationSent&&<form className="field" onSubmit={handleRegister}>
          <div className="auth-grid">
            <button type="button" className={'auth-choice'+(activity==='negocio'?' selected':'')} onClick={()=>{setActivity('negocio');setPlan('free')}}><span className="auth-choice-icon"><Store size={22}/></span><strong>Tengo un comercio</strong><small>Quiero gestionar mis carteles y reseñas</small></button>
            <button type="button" className={'auth-choice'+(activity==='fabricante'?' selected':'')} onClick={()=>{setActivity('fabricante');setPlan('taller')}}><span className="auth-choice-icon"><Factory size={22}/></span><strong>Fabrico carteles</strong><small>Quiero administrar mi red de comercios</small></button>
          </div>
          <div className="auth-field"><label htmlFor="reg-name">Tu nombre y apellido</label><input id="reg-name" autoComplete="name" required value={name} onChange={e=>setName(e.target.value)} placeholder="Cómo te llamás"/></div>
          <div className="auth-field"><label htmlFor="reg-business">Nombre del {isManufacturer?'taller':'comercio'}</label><input id="reg-business" required value={businessName} onChange={e=>setBusinessName(e.target.value)} placeholder={isManufacturer?'Nombre de tu taller':'Nombre de tu negocio'}/></div>
          <div className="auth-field"><label htmlFor="reg-email">Tu correo electrónico</label><input id="reg-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="vos@comercio.com"/></div>
          <div className="auth-inline-note"><ShieldCheck size={16} className="inline-note-icon"/>Sin contraseña: verificás tu correo con un código de seis dígitos.</div>
          <label className="auth-legal-check"><input type="checkbox" checked={acceptedLegal} onChange={e=>setAcceptedLegal(e.target.checked)} required/><span>Al crear mi cuenta, acepto los <Link to="/terms" target="_blank" rel="noreferrer">Términos y Condiciones</Link> y la <Link to="/privacy" target="_blank" rel="noreferrer">Política de Privacidad</Link>.</span></label>
          <button className="btn p" type="submit" disabled={loading||!acceptedLegal}>{loading?'Enviando...':'Continuar'} <ArrowRight size={17}/></button>
          <div className="alt">¿Ya tenés una cuenta? <Link to="/ingresar">Ingresar</Link></div>
        </form>}
        {step===1&&verificationSent&&<form ref={codeFormRef} className="field" onSubmit={handleVerify}>
          <div className="auth-field"><label htmlFor="reg-code">Código de 6 dígitos</label><input id="reg-code" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>{const next=e.target.value.replace(/\D/g,'').slice(0,6);if(next!==code)autoSubmittedCode.current=null;setCode(next);}} placeholder="000000" className="otp-input"/></div>
          <button className="btn p" type="submit" disabled={loading||code.length!==6}>{loading?'Verificando...':'Ingresar'} <ArrowRight size={17}/></button>
          <div className="auth-step-actions"><button className="btn s" type="button" disabled={loading} onClick={()=>{setVerificationSent(false);setCode('');setFieldError('')}}>← Volver a los datos</button><button className="btn s" type="button" disabled={loading} onClick={resendCode}><RefreshCw size={14}/> Reenviar código</button></div>
        </form>}
        {step===2&&<div className="field">
          <div className="auth-field"><label>¿Cuál es tu rol?</label><div className="auth-grid">{(isManufacturer?['Dueño/a','Producción','Administración','Ventas']:['Dueño/a','Encargado/a','Marketing','Otro']).map(role=><button key={role} type="button" className={'auth-choice auth-choice-compact'+(businessRole===role?' selected':'')} onClick={()=>setBusinessRole(role)}><strong>{role}</strong></button>)}</div></div>
          <div className="auth-field"><label>¿Cuántas personas forman el equipo?</label><div className="auth-option-list">{[{label:'Solo yo',value:'1'},{label:'2 a 5 personas',value:'2-5'},{label:'6 a 10 personas',value:'6-10'},{label:'11 o más',value:'11+'}].map(option=><button key={option.value} type="button" className={'auth-volume'+(teamSize===option.value?' selected':'')} onClick={()=>setTeamSize(option.value)}><span><strong>{option.label}</strong></span>{teamSize===option.value&&<CheckCircle2 size={18}/>}</button>)}</div></div>
          <div className="auth-field"><label htmlFor="reg-category">Rubro o actividad</label><input id="reg-category" value={category} onChange={e=>setCategory(e.target.value)} placeholder={isManufacturer?'Cartelería, impresión, gráfica...':'Gastronomía, indumentaria, servicios...'}/></div>
          <div className="auth-step-actions"><button className="btn" type="button" onClick={()=>setStep(1)}><ArrowLeft size={15}/> Volver</button><button className="btn p" type="button" onClick={continueToPlan} disabled={loading}>{loading?'Guardando...':'Continuar'} <ArrowRight size={17}/></button></div>
        </div>}
        {step===3&&<div className="field">
          <div className="auth-grid">
            {isManufacturer?<>
              <button type="button" className={'auth-choice'+(plan==='taller'?' selected':'')} onClick={()=>setPlan('taller')}><span className="auth-choice-icon"><Factory size={22}/></span><strong>Taller</strong><small>Para producción y gestión de comercios.</small></button>
              <button type="button" className={'auth-choice'+(plan==='fabrica'?' selected':'')} onClick={()=>setPlan('fabrica')}><span className="auth-choice-icon"><Layers size={22}/></span><strong>Fábrica</strong><small>Para una operación de mayor escala.</small></button>
            </>:<>
              <button type="button" className={'auth-choice'+(plan==='free'?' selected':'')} onClick={()=>setPlan('free')}><span className="auth-choice-icon"><Store size={22}/></span><strong>Inicial</strong><small>Empezá a gestionar tus carteles y estadísticas.</small></button>
              <button type="button" className={'auth-choice'+(plan==='pro'?' selected':'')} onClick={()=>setPlan('pro')}><span className="auth-choice-icon"><Sparkles size={22}/></span><strong>Pro</strong><small>Herramientas avanzadas para tu comercio.</small></button>
            </>}
          </div>
          <div className="auth-summary"><div><span>Tu nombre</span><strong>{name}</strong></div><div><span>Espacio</span><strong>{businessName}</strong></div><div><span>Correo</span><strong>{email}</strong></div><div><span>Rol</span><strong>{businessRole}</strong></div><div><span>Equipo</span><strong>{teamSize}</strong></div><div><span>Plan elegido</span><strong>{selectedPlan}</strong></div></div>
          <div className="auth-inline-note"><ShieldCheck size={16} className="inline-note-icon"/>No mostramos precios hasta confirmar las condiciones vigentes de tu cuenta.</div>
          <div className="auth-step-actions"><button className="btn" type="button" disabled={loading} onClick={()=>setStep(2)}><ArrowLeft size={15}/> Volver</button><button className="btn p" type="button" disabled={loading} onClick={finish}>{loading?'Preparando...':'Entrar a Tábora'} <Sparkles size={17}/></button></div>
        </div>}
      </div>
    </section>
  </AuthShell>;
};

export default RegisterView;
