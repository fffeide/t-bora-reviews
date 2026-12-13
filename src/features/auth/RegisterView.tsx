import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/Toast';
import { AuthShell } from '../../components/layout/AuthShell';

type ActivityType = 'fabricante' | 'negocio';

/**
 * Registro corto, como el de Tábora: nombre, comercio y correo; después el código y al panel.
 * El rubro, la dirección y el link de Google se cargan desde "Para empezar", en el panel.
 * Los fabricantes de carteles entran por el enlace de abajo (o con ?tipo=fabricante).
 */
export const RegisterView: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { registerUser, verifyEmailCode, requestEmailCode } = useAuth();
  const { success, error: toastError } = useToast();
  const activity: ActivityType = params.get('tipo') === 'fabricante' ? 'fabricante' : 'negocio';
  const isManufacturer = activity === 'fabricante';
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const codeFormRef = useRef<HTMLFormElement>(null);
  const autoSubmittedCode = useRef<string | null>(null);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fieldError, setFieldError] = useState('');

  const panelPath = isManufacturer ? '/fabricante?tab=resumen' : '/resumen';
  const cleanEmail = () => email.trim().toLowerCase();

  useEffect(() => {
    if (verificationSent && code.length === 6 && !loading && autoSubmittedCode.current !== code) {
      autoSubmittedCode.current = code;
      codeFormRef.current?.requestSubmit();
    }
  }, [verificationSent, code, loading]);

  const switchActivity = (next: ActivityType) => {
    setFieldError('');
    const nextParams = new URLSearchParams(params);
    if (next === 'fabricante') nextParams.set('tipo', 'fabricante'); else nextParams.delete('tipo');
    setParams(nextParams, { replace: true });
  };

  const handleRegister = async (event: React.FormEvent) => {
    event.preventDefault(); setFieldError('');
    if (name.trim().length < 2) { setFieldError('Escribí tu nombre.'); return; }
    if (businessName.trim().length < 2) { setFieldError(isManufacturer ? 'Escribí el nombre de tu taller.' : 'Escribí el nombre de tu comercio.'); return; }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setFieldError('Revisá el correo.'); return; }
    if (!acceptedLegal) { setFieldError('Para crear la cuenta tenés que aceptar los Términos y la Política de Privacidad.'); return; }
    setLoading(true);
    try {
      const result = await registerUser({ name: name.trim(), businessName: businessName.trim(), email: cleanEmail(), activity, volume: '1', plan: isManufacturer ? 'taller' : 'free' });
      if ('accountExists' in result) { navigate(`/ingresar?existing=1&email=${encodeURIComponent(cleanEmail())}`, { replace: true }); return; }
      if ('pendingVerification' in result) { setVerificationSent(true); return; }
      navigate(panelPath, { replace: true });
    } catch (err) { toastError('No pudimos crear la cuenta', err instanceof Error ? err.message : 'Error inesperado.'); }
    finally { setLoading(false); }
  };

  const resendCode = async () => {
    setLoading(true); setFieldError('');
    try { await requestEmailCode(cleanEmail()); success('Código reenviado', 'Revisá tu correo.'); }
    catch (err) { setFieldError(err instanceof Error ? err.message : 'No pudimos reenviar el código.'); }
    finally { setLoading(false); }
  };

  const handleVerify = async (event: React.FormEvent) => {
    event.preventDefault(); setFieldError('');
    const clean = code.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(clean)) { setFieldError('El código tiene seis números.'); return; }
    setLoading(true);
    try { await verifyEmailCode(cleanEmail(), clean); navigate(panelPath, { replace: true }); }
    catch (err) { setFieldError(err instanceof Error ? err.message : 'El código no es válido o ya venció.'); }
    finally { setLoading(false); }
  };

  return <AuthShell>
    <section className="bx" aria-labelledby="register-title">
      <div>
        <div className="steps" aria-hidden="true"><i className="on" /><i className={verificationSent ? 'on' : ''} /></div>
        <h1 id="register-title">{verificationSent ? 'Revisá tu correo' : isManufacturer ? 'Creá tu cuenta de fabricante' : 'Creá tu cuenta'}</h1>
        <p className="sb">{verificationSent
          ? <>Te mandamos un código de 6 números a <b>{cleanEmail()}</b>. Vence en 10 minutos.</>
          : isManufacturer ? 'Para administrar los carteles que hacés para tus comercios.' : 'En un minuto tenés tu panel y tu primer cartel.'}</p>
      </div>
      <div className="form">
        {fieldError && <div className="auth-error" role="alert">{fieldError}</div>}
        {!verificationSent && <form className="field" noValidate onSubmit={handleRegister}>
          <div className="auth-field"><label htmlFor="reg-name">Tu nombre</label><input id="reg-name" autoComplete="name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Cómo te llamás" /></div>
          <div className="auth-field"><label htmlFor="reg-business">{isManufacturer ? 'Nombre del taller' : 'Nombre del comercio'}</label><input id="reg-business" required maxLength={120} value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder={isManufacturer ? 'Gráfica del Parque' : 'Café del Parque'} /></div>
          <div className="auth-field"><label htmlFor="reg-email">Tu correo electrónico</label><input id="reg-email" type="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="vos@comercio.com" /></div>
          <label className="auth-legal-check"><input type="checkbox" checked={acceptedLegal} onChange={e => setAcceptedLegal(e.target.checked)} required /><span>Acepto los <Link to="/terms" target="_blank" rel="noreferrer">Términos y Condiciones</Link> y la <Link to="/privacy" target="_blank" rel="noreferrer">Política de Privacidad</Link>.</span></label>
          <button className="btn p" type="submit" disabled={loading || !acceptedLegal}>{loading ? 'Un momento...' : <>Continuar <ArrowRight size={17} /></>}</button>
          <div className="alt">¿Ya tenés una cuenta? <Link to="/ingresar">Ingresar</Link></div>
          <div className="alt">{isManufacturer
            ? <>¿Tenés un comercio? <button type="button" className="link-btn" onClick={() => switchActivity('negocio')}>Creá tu cuenta de comercio</button></>
            : <>¿Fabricás carteles? <button type="button" className="link-btn" onClick={() => switchActivity('fabricante')}>Creá tu cuenta de fabricante</button></>}</div>
        </form>}
        {verificationSent && <form ref={codeFormRef} className="field" noValidate onSubmit={handleVerify}>
          <div className="auth-field"><label htmlFor="reg-code">Código de 6 dígitos</label><input id="reg-code" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" autoFocus maxLength={6} value={code} onChange={e => { const next = e.target.value.replace(/\D/g, '').slice(0, 6); if (next !== code) autoSubmittedCode.current = null; setCode(next); }} placeholder="000000" className="otp-input" /></div>
          <button className="btn p" type="submit" disabled={loading || code.length !== 6}>{loading ? 'Verificando...' : <>Crear mi cuenta <ArrowRight size={17} /></>}</button>
          <div className="auth-step-actions"><button className="btn s" type="button" disabled={loading} onClick={() => { setVerificationSent(false); setCode(''); setFieldError(''); }}>← Cambiar correo</button><button className="btn s" type="button" disabled={loading} onClick={resendCode}><RefreshCw size={14} /> Reenviar</button></div>
        </form>}
      </div>
    </section>
  </AuthShell>;
};

export default RegisterView;
