import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Factory, Mail, Phone, ShieldCheck, Sparkles, Store, User } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/Toast';
import { AuthShell } from '../../components/layout/AuthShell';

type ActivityType = 'fabricante' | 'negocio';
const VOLUME_OPTIONS = {
  fabricante: [
    { label: '1 - 25 carteles', detail: 'Taller inicial o artesanal', value: '1-25' },
    { label: '26 - 50 carteles', detail: 'Taller en crecimiento', value: '26-50' },
    { label: '51 - 150 carteles', detail: 'Producción gráfica sostenida', value: '51-150' },
    { label: '150+ carteles', detail: 'Producción y distribución a escala', value: '150+' },
  ],
  negocio: [
    { label: '1 - 3 carteles', detail: 'Un local o mostrador', value: '1-3' },
    { label: '4 - 10 carteles', detail: 'Un local con varios espacios', value: '4-10' },
    { label: '11+ carteles', detail: 'Varios sectores o sucursales', value: '11+' },
  ],
};

export const RegisterView: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { registerUser } = useAuth();
  const { success, error: toastError } = useToast();
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [activity, setActivity] = useState<ActivityType>(params.get('tipo') === 'fabricante' ? 'fabricante' : 'negocio');
  const [volume, setVolume] = useState(params.get('tipo') === 'fabricante' ? '1-25' : '1-3');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const plan = params.get('plan') || undefined;

  const validatePersonal = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Ingresá tu nombre y apellido.';
    if (!/^\\S+@\\S+\\.\\S+$/.test(email.trim())) next.email = 'Ingresá un correo electrónico válido.';
    if (whatsapp.replace(/\\D/g, '').length < 8) next.whatsapp = 'Ingresá un WhatsApp con código de área.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const completeRegistration = async () => {
    setLoading(true);
    try {
      const result = await registerUser({ name: name.trim(), email: email.trim().toLowerCase(), whatsapp: whatsapp.trim(), activity, volume, plan });
      if ('accountExists' in result) {
        navigate(`/ingresar?existing=1&email=${encodeURIComponent(email.trim().toLowerCase())}`, { replace: true });
        return;
      }
      if ('pendingVerification' in result) {
        success('Revisá tu correo', 'Te enviamos un código de seis dígitos para verificar tu correo y activar la cuenta.');
        navigate(`/ingresar?registered=1&email=${encodeURIComponent(email.trim().toLowerCase())}`, { replace: true });
        return;
      }
      success('¡Cuenta creada!', `Bienvenido a Tábora, ${result.user.name}.`);
      navigate(activity === 'fabricante' ? '/fabricante?welcome=1' : '/resumen?welcome=1', { replace: true });
    } catch (err) {
      toastError('No pudimos completar el registro', err instanceof Error ? err.message : 'Error inesperado al crear la cuenta.');
    } finally { setLoading(false); }
  };

  const volumes = VOLUME_OPTIONS[activity];
  const titles = ['Tus datos de acceso', '¿Qué actividad realizás?', 'Confirmá y creá tu cuenta'];

  return (
    <AuthShell>
      <section className="bx" aria-labelledby="register-title">
        <div>
          <div className="steps">{[1,2,3].map(n => <i key={n} className={step >= n ? 'on' : ''} />)}</div>
          <p className="hp" style={{ marginTop: 0 }}>Paso {step} de 3</p>
          <h1 id="register-title">{titles[step - 1]}</h1>
          <p className="sb">{step === 1 ? 'Tus datos y un código de seis dígitos para verificar tu correo.' : step === 2 ? 'Así preparamos las herramientas que vas a ver en tu panel.' : 'Revisá la información antes de confirmar.'}</p>
        </div>
        <div className="form">
          {step === 1 && (
            <form className="field" onSubmit={e => { e.preventDefault(); if (validatePersonal()) setStep(2); }}>
              <div className="auth-field"><label htmlFor="rn">Tu nombre</label><input id="rn" autoComplete="name" required value={name} onChange={e => setName(e.target.value)} placeholder="Cómo te llamás" />{errors.name && <p className="er">{errors.name}</p>}</div>
              <div className="auth-field"><label htmlFor="re">Tu correo electrónico</label><input id="re" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="vos@comercio.com" />{errors.email && <p className="er">{errors.email}</p>}</div>
              <div className="auth-field"><label htmlFor="rw">WhatsApp con código de área</label><input id="rw" type="tel" autoComplete="tel" required value={whatsapp} onChange={e => setWhatsapp(e.target.value)} placeholder="11 5263-8900" />{errors.whatsapp && <p className="er">{errors.whatsapp}</p>}</div>
              <div className="auth-inline-note"><ShieldCheck size={16} style={{display:'inline',marginRight:7}}/>Sin contraseña: verificás tu correo con un código de seis dígitos.</div>
              <button className="btn p" type="submit">Continuar <ArrowRight size={17}/></button>
              <div className="alt">¿Ya tenés una cuenta? <Link to="/ingresar">Ingresar</Link></div>
            </form>
          )}
          {step === 2 && (
            <div className="field">
              <div className="auth-grid">
                <button type="button" onClick={() => {setActivity('negocio');setVolume('1-3')}} className={'auth-choice'+(activity==='negocio'?' selected':'')}><span className="auth-choice-icon"><Store size={24}/></span><strong>Tengo un comercio</strong><small>Quiero carteles para mi local</small></button>
                <button type="button" onClick={() => {setActivity('fabricante');setVolume('1-25')}} className={'auth-choice'+(activity==='fabricante'?' selected':'')}><span className="auth-choice-icon"><Factory size={24}/></span><strong>Fabrico carteles</strong><small>Quiero ofrecer carteles a comercios</small></button>
              </div>
              <div className="auth-field"><label>¿Qué rol tenés?</label><div className="auth-grid">
                {['Dueño/a','Encargado/a','Marketing','Otro'].map(role => <button key={role} type="button" className={'btn'+(role==='Dueño/a'?' p':'')} style={{minHeight:40,padding:'0 10px'}} onClick={() => setErrors(e => ({...e,role}))}>{role}</button>)}
              </div></div>
              <div className="auth-field"><label>Volumen aproximado</label><div style={{display:'grid',gap:7}}>{volumes.map(option => <button key={option.value} type="button" className={'auth-volume'+(volume===option.value?' selected':'')} onClick={() => setVolume(option.value)}><span><strong>{option.label}</strong><small>{option.detail}</small></span>{volume===option.value&&<CheckCircle2 size={18}/>}</button>)}</div></div>
              <div className="auth-step-actions"><button className="btn" type="button" onClick={() => setStep(1)}><ArrowLeft size={15}/> Volver</button><button className="btn p" type="button" onClick={() => setStep(3)}>Continuar <ArrowRight size={17}/></button></div>
            </div>
          )}
          {step === 3 && (
            <div className="field">
              <div className="auth-summary"><div><span>Nombre</span><strong>{name}</strong></div><div><span>Correo</span><strong>{email}</strong></div><div><span>WhatsApp</span><strong>{whatsapp}</strong></div><div><span>Cuenta</span><strong>{activity==='fabricante'?'Fabricante':'Comercio'}</strong></div><div><span>Volumen</span><strong>{volumes.find(v=>v.value===volume)?.label||volume}</strong></div>{plan&&<div><span>Plan</span><strong>{plan}</strong></div>}</div>
              <div className="auth-inline-note"><ShieldCheck size={16} style={{display:'inline',marginRight:7}}/>Al confirmar, Tábora crea tu cuenta y envía un código para verificar tu correo.</div>
              <div className="auth-step-actions"><button className="btn" type="button" disabled={loading} onClick={() => setStep(2)}><ArrowLeft size={15}/> Volver</button><button className="btn p" type="button" disabled={loading} onClick={completeRegistration}>{loading?'Creando cuenta...':'Crear mi cuenta'} <Sparkles size={17}/></button></div>
            </div>
          )}
        </div>
      </section>
    </AuthShell>
  );
};
