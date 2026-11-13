import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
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
  const [volume, setVolume] = useState('1-3');
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const plan = params.get('plan') || undefined;

  const validatePersonal = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = 'Ingresá tu nombre y apellido.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Ingresá un correo electrónico válido.';
    if (whatsapp.replace(/\D/g, '').length < 8) next.whatsapp = 'Ingresá un WhatsApp con código de área.';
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
    } finally {
      setLoading(false);
    }
  };

  const volumes = VOLUME_OPTIONS[activity];
  const titles = ['Tus datos personales y correo de acceso', '¿Qué actividad realizás?', 'Confirmá tus datos y creá tu cuenta'];

  return (
    <AuthShell>
      <section className="auth-content auth-register-content" aria-labelledby="register-title">
        <header className="auth-heading">
          <p className="auth-step-label">CREÁ TU CUENTA · PASO {step} DE 3</p>
          <h1 id="register-title">{titles[step - 1]}</h1>
          <p>{step === 1 ? 'Completá tus datos para crear tu acceso seguro.' : step === 2 ? 'Así preparamos las herramientas que vas a ver en tu panel.' : 'Revisá la información antes de confirmar.'}</p>
        </header>

        <div className="auth-form-card auth-register-card">
          <div className="auth-progress" role="progressbar" aria-label={`Paso ${step} de 3`} aria-valuemin={1} aria-valuemax={3} aria-valuenow={step}>
            {[1, 2, 3].map(n => <i key={n} className={step >= n ? 'active' : ''} />)}
          </div>

          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.form key="step1" onSubmit={event => { event.preventDefault(); if (validatePersonal()) setStep(2); }} className="auth-fields" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: .2 }}>
                <div className="auth-field">
                  <label htmlFor="register-name">Nombre y apellido *</label>
                  <div className="auth-input-icon"><User aria-hidden="true" /><input id="register-name" autoComplete="name" required value={name} onChange={e => setName(e.target.value)} placeholder="Cómo te llamás" /></div>
                  {errors.name && <p className="auth-field-error">{errors.name}</p>}
                </div>
                <div className="auth-field">
                  <label htmlFor="register-email">Correo electrónico *</label>
                  <div className="auth-input-icon"><Mail aria-hidden="true" /><input id="register-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="nombre@comercio.com" /></div>
                  {errors.email && <p className="auth-field-error">{errors.email}</p>}
                </div>
                <div className="auth-field">
                  <label htmlFor="register-whatsapp">WhatsApp con código de área *</label>
                  <div className="auth-input-icon"><Phone aria-hidden="true" /><input id="register-whatsapp" type="tel" autoComplete="tel" required value={whatsapp} onChange={e => setWhatsapp(e.target.value)} placeholder="11 5263-8900" /></div>
                  {errors.whatsapp && <p className="auth-field-error">{errors.whatsapp}</p>}
                </div>
                <div className="auth-inline-note"><ShieldCheck size={16} /> No necesitás crear una contraseña. Verificás tu correo con un código de seis dígitos.</div>
                <button type="submit" className="auth-primary">Continuar a tu actividad <ArrowRight size={17} /></button>
              </motion.form>
            )}

            {step === 2 && (
              <motion.div key="step2" className="auth-fields" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: .2 }}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button type="button" onClick={() => { setActivity('fabricante'); setVolume('1-25'); }} className={`auth-choice ${activity === 'fabricante' ? 'selected' : ''}`}>
                    <span className="auth-choice-icon"><Factory size={22} /></span>
                    <strong>Soy fabricante</strong>
                    <small>Taller, imprenta o fabricante de carteles.</small>
                  </button>
                  <button type="button" onClick={() => { setActivity('negocio'); setVolume('1-3'); }} className={`auth-choice ${activity === 'negocio' ? 'selected' : ''}`}>
                    <span className="auth-choice-icon"><Store size={22} /></span>
                    <strong>Soy dueño de un negocio</strong>
                    <small>Comercio, local o empresa que usa carteles.</small>
                  </button>
                </div>
                <div className="auth-field">
                  <label>¿Qué volumen manejás aproximadamente?</label>
                  <div className="grid gap-2">
                    {volumes.map(option => (
                      <button key={option.value} type="button" onClick={() => setVolume(option.value)} className={`auth-volume-option ${volume === option.value ? 'selected' : ''}`}>
                        <span><strong>{option.label}</strong><small>{option.detail}</small></span>
                        {volume === option.value && <CheckCircle2 size={18} />}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="auth-step-actions">
                  <button type="button" className="auth-secondary" onClick={() => setStep(1)}><ArrowLeft size={15} /> Volver</button>
                  <button type="button" className="auth-primary" onClick={() => setStep(3)}>Continuar <ArrowRight size={17} /></button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div key="step3" className="auth-fields" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: .2 }}>
                <div className="auth-summary">
                  <div><span>Nombre</span><strong>{name}</strong></div>
                  <div><span>Correo de acceso</span><strong>{email}</strong></div>
                  <div><span>WhatsApp</span><strong>{whatsapp}</strong></div>
                  <div><span>Actividad</span><strong>{activity === 'fabricante' ? 'Fabricante' : 'Negocio'}</strong></div>
                  <div><span>Volumen estimado</span><strong>{volumes.find(v => v.value === volume)?.label || volume}</strong></div>
                  {plan && <div><span>Plan seleccionado</span><strong>{plan}</strong></div>}
                </div>
                <div className="auth-inline-note"><ShieldCheck size={16} /> Al confirmar, Tábora creará tu cuenta y enviará un código para verificar tu correo. No se activa ningún acceso con códigos de prueba.</div>
                <div className="auth-step-actions">
                  <button type="button" className="auth-secondary" onClick={() => setStep(2)} disabled={loading}><ArrowLeft size={15} /> Volver</button>
                  <button type="button" className="auth-primary" onClick={completeRegistration} disabled={loading}>{loading ? 'Creando cuenta...' : 'Crear cuenta y verificar correo'} <Sparkles size={17} /></button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <footer className="auth-register-footer">¿Ya tenés una cuenta? <Link to="/ingresar">Ingresar con código</Link></footer>
        </div>
        <p className="auth-caption">Tábora Reviews · Registro seguro</p>
      </section>
    </AuthShell>
  );
};
