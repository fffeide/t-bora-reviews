import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mail, KeyRound, ArrowRight, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/Toast';
import { AuthShell } from '../../components/layout/AuthShell';

export const LoginView: React.FC = () => {
  const { user, isAuthenticated, requestEmailCode, verifyEmailCode } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [step, setStep] = useState<'email' | 'code'>(params.get('registered') === '1' ? 'code' : 'email');
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAuthenticated || !user || loading) return;
    if (user.role === 'platform_admin') navigate('/admin', { replace: true });
    else if (['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(user.role)) navigate('/fabricante', { replace: true });
    else navigate('/resumen', { replace: true });
  }, [isAuthenticated, user, loading, navigate]);

  const handleSendCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError('Escribí un correo electrónico válido.');
      return;
    }
    setLoading(true);
    try {
      const result = await requestEmailCode(cleanEmail);
      setStep('code');
      success('Revisá tu correo', result.message || 'Si el correo corresponde a una cuenta, te enviamos un código.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos enviar el código.';
      setError(message);
      toastError('No pudimos enviar el código', message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('El código tiene que tener 6 números.');
      return;
    }
    setLoading(true);
    try {
      await verifyEmailCode(cleanEmail, cleanCode);
      success('¡Bienvenido a Tábora!', 'Tu sesión se inició correctamente.');
      const role = user?.role;
      if (role === 'platform_admin') navigate('/admin', { replace: true });
      else if (role && ['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(role)) navigate('/fabricante', { replace: true });
      else navigate('/resumen', { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Código inválido o vencido.';
      setError(message);
      toastError('No pudimos verificar el código', message);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    setLoading(true);
    try {
      const result = await requestEmailCode(email.trim().toLowerCase());
      success('Código reenviado', result.message || 'Si el correo corresponde a una cuenta, te enviamos un código nuevo.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Todavía no podés reenviar el código.';
      setError(message);
      toastError('No pudimos reenviar el código', message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <section className="auth-content" aria-labelledby="login-title">
        <header className="auth-heading">
          <h1 id="login-title">{step === 'email' ? 'Ingresá a tu panel' : 'Revisá tu correo'}</h1>
          <p>{step === 'email' ? 'Sin contraseñas. Te enviamos un código único de 6 dígitos por correo electrónico.' : <>Enviamos un código de 6 números a <strong>{email}</strong>. Vence en 10 minutos.</>}</p>
        </header>
        <div className="auth-form-card">
          {params.get('existing') === '1' && <div className="auth-notice" role="status">Ya existe una cuenta con este correo. Ingresá desde acá para continuar; no necesitás registrarte otra vez.</div>}
          {params.get('registered') === '1' && <div className="auth-success" role="status">¡Tu cuenta fue creada! Te enviamos un código para verificar el correo y activar el acceso.</div>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          {step === 'email' ? (
            <form onSubmit={handleSendCode} className="auth-fields">
              <div className="auth-field">
                <label htmlFor="login-email">Tu correo electrónico</label>
                <div className="auth-input-icon"><Mail aria-hidden="true" /><input id="login-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="nombre@comercio.com" /></div>
              </div>
              <button type="submit" disabled={loading} className="auth-primary">{loading ? 'Enviando código...' : 'Recibir código de 6 dígitos'} <ArrowRight size={17} /></button>
            </form>
          ) : (
            <form onSubmit={handleVerifyCode} className="auth-fields">
              <div className="auth-field">
                <label htmlFor="login-otp-code">Código de 6 dígitos</label>
                <div className="auth-input-icon"><KeyRound aria-hidden="true" /><input id="login-otp-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></div>
                <p className="auth-help">Vence en 10 minutos · Se usa una sola vez · Máximo 5 intentos.</p>
              </div>
              <button type="submit" disabled={loading || code.length !== 6} className="auth-primary">{loading ? 'Verificando...' : 'Confirmar e ingresar'} <ArrowRight size={17} /></button>
              <div className="auth-actions">
                <button type="button" onClick={() => { setStep('email'); setCode(''); setError(''); }}>← Cambiar correo</button>
                <button type="button" disabled={loading} onClick={handleResend}><RefreshCw size={14} /> Reenviar código</button>
              </div>
            </form>
          )}
          <footer className="auth-form-footer">
            <span><ShieldCheck size={15} /> Sesión segura sin contraseñas</span>
            <Link to="/registro">Crear cuenta</Link>
          </footer>
        </div>
        <p className="auth-caption">Tábora Reviews · Acceso seguro por correo</p>
      </section>
    </AuthShell>
  );
};
