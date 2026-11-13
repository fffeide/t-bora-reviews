import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ShieldCheck, KeyRound, RefreshCw } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { AuthShell } from '../../components/layout/AuthShell';
import { useToast } from '../../components/ui/Toast';

export const LoginView: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, requestEmailCode, verifyEmailCode } = useAuth();
  const { success, error: toastError } = useToast();
  const [email, setEmail] = useState(() => params.get('email')?.trim().toLowerCase() || '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(params.get('registered') === '1');
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user && !submitting && !verified) {
      if (user.role === 'platform_admin') navigate('/admin', { replace: true });
      else if (['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(user.role)) navigate('/fabricante', { replace: true });
      else navigate('/resumen', { replace: true });
    }
  }, [isAuthenticated, user, submitting, verified, navigate]);

  const sendCode = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^\\S+@\\S+\\.\\S+$/.test(value)) {
      toastError('Revisá tu correo', 'Ingresá una dirección de correo válida.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await requestEmailCode(value);
      setCodeSent(true);
      success('Revisá tu correo', result.message || 'Si el correo corresponde a una cuenta, te enviamos un código.');
    } catch (err) {
      toastError('No pudimos enviar el código', err instanceof Error ? err.message : 'Intentá más tarde.');
    } finally { setSubmitting(false); }
  };

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^\\d{6}$/.test(code)) {
      toastError('Código incompleto', 'Ingresá los seis números que recibiste por correo.');
      return;
    }
    setSubmitting(true);
    try {
      await verifyEmailCode(value, code);
      setVerified(true);
      navigate('/panel', { replace: true });
    } catch (err) {
      toastError('No pudimos verificar el código', err instanceof Error ? err.message : 'Revisá el código o pedí uno nuevo.');
    } finally { setSubmitting(false); }
  };

  return (
    <AuthShell>
      <section className="tr-auth-content" aria-labelledby="login-title">
        <header className="tr-auth-heading">
          <h1 id="login-title">{codeSent ? 'Revisá tu correo' : 'Ingresá a tu panel'}</h1>
          <p>{codeSent ? <>Enviamos un código de 6 números a <strong>{email}</strong>. Vence en 10 minutos.</> : 'Sin contraseñas. Te mandamos un código único de 6 dígitos por correo.'}</p>
        </header>
        <div className="tr-auth-form">
          {params.get('existing') === '1' && <div role="status" className="tr-auth-notice">Ya existe una cuenta con este correo. Ingresá desde acá para continuar; no necesitás registrarte otra vez.</div>}
          {params.get('registered') === '1' && <div role="status" className="tr-auth-success">¡Tu cuenta fue creada! Te enviamos un código para verificar el correo y activar el acceso.</div>}
          {!codeSent ? (
            <form onSubmit={sendCode} className="tr-auth-fields">
              <div className="tr-auth-field">
                <label htmlFor="login-email">Tu correo electrónico</label>
                <input id="login-email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="nombre@comercio.com" />
              </div>
              <button type="submit" disabled={submitting} className="tr-auth-primary">
                {submitting ? 'Enviando código...' : 'Recibir código de 6 dígitos'} <ArrowRight size={17} />
              </button>
            </form>
          ) : (
            <form onSubmit={verifyCode} className="tr-auth-fields">
              <div className="tr-auth-field">
                <label htmlFor="login-otp-code">Código de 6 dígitos</label>
                <div className="tr-auth-code-wrap"><KeyRound size={17} aria-hidden="true" /><input id="login-otp-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={e => setCode(e.target.value.replace(/\\D/g, '').slice(0, 6))} placeholder="000000" /></div>
                <p className="tr-auth-help">Vence en 10 minutos · Se usa una sola vez · Máximo 5 intentos.</p>
              </div>
              <button type="submit" disabled={submitting || code.length !== 6} className="tr-auth-primary">
                {submitting ? 'Verificando...' : 'Confirmar e ingresar'} <ShieldCheck size={17} />
              </button>
              <div className="tr-auth-actions">
                <button type="button" onClick={() => { setCodeSent(false); setCode(''); }}>← Cambiar correo</button>
                <button type="button" disabled={submitting} onClick={() => sendCode()}><RefreshCw size={14} /> Reenviar código</button>
              </div>
            </form>
          )}
          <footer className="tr-auth-alt">
            <span><ShieldCheck size={15} /> Sesión segura sin contraseñas</span>
            <Link to="/registro">Crear cuenta</Link>
          </footer>
        </div>
        <p className="tr-auth-caption">Tábora Reviews · Acceso seguro por correo</p>
      </section>
    </AuthShell>
  );
};
