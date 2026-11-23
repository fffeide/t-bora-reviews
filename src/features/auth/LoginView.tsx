import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/Toast';
import { AuthShell } from '../../components/layout/AuthShell';

export const LoginView: React.FC = () => {
  const { user, isAuthenticated, requestEmailCode, verifyEmailCode, verifyMagicLink } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const magicLinkToken = params.get('token');
  const [step, setStep] = useState<'email' | 'code'>(params.get('registered') === '1' ? 'code' : 'email');
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState('');
  const codeFormRef = useRef<HTMLFormElement>(null);
  const autoSubmittedCode = useRef<string | null>(null);
  const [loading, setLoading] = useState(Boolean(magicLinkToken));
  const [error, setError] = useState('');
  const magicLinkAttempted = useRef<string | null>(null);

  useEffect(() => {
    if (magicLinkToken || !isAuthenticated || !user || loading) return;
    if (user.role === 'platform_admin') navigate('/admin', { replace: true });
    else if (['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(user.role)) navigate('/fabricante', { replace: true });
    else navigate('/resumen', { replace: true });
  }, [isAuthenticated, user, loading, navigate, magicLinkToken]);

  useEffect(() => {
    if (!magicLinkToken || magicLinkAttempted.current === magicLinkToken) return;
    // El token es de un solo uso. El ref evita consumirlo dos veces cuando
    // React StrictMode repite los efectos durante el montaje en desarrollo.
    magicLinkAttempted.current = magicLinkToken;

    const activateAccount = async () => {
      setLoading(true);
      setError('');
      try {
        await verifyMagicLink(magicLinkToken);
        success('Cuenta activada', 'Tu correo quedó verificado y ya podés entrar al panel del comercio.');
        navigate('/panel', { replace: true });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'El enlace de acceso venció o ya fue utilizado.';
        setError(message);
        toastError('No pudimos activar tu cuenta', message);
      } finally {
        setLoading(false);
      }
    };
    void activateAccount();
  }, [magicLinkToken, verifyMagicLink, success, navigate, toastError]);

  useEffect(() => {
    if (step === 'code' && code.length === 6 && !loading && autoSubmittedCode.current !== code) {
      autoSubmittedCode.current = code;
      codeFormRef.current?.requestSubmit();
    }
  }, [code, step, loading]);

  const handleSendCode = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) { setError('Escribí un correo electrónico válido.'); return; }
    setLoading(true);
    try {
      const result = await requestEmailCode(cleanEmail);
      setStep('code');
      success('Revisá tu correo', result.message || 'Si el correo corresponde a una cuenta, te enviamos un código.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos enviar el código.';
      setError(message); toastError('No pudimos enviar el código', message);
    } finally { setLoading(false); }
  };

  const handleVerifyCode = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    const cleanCode = code.replace(/\\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(cleanCode)) { setError('El código tiene que tener 6 números.'); return; }
    setLoading(true);
    try {
      await verifyEmailCode(email.trim().toLowerCase(), cleanCode);
      success('¡Bienvenido a Tábora!', 'Tu sesión se inició correctamente.');
      navigate('/panel', { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Código inválido o vencido.';
      setError(message); toastError('No pudimos verificar el código', message);
    } finally { setLoading(false); }
  };

  const handleResend = async () => {
    setError(''); setLoading(true);
    try {
      const result = await requestEmailCode(email.trim().toLowerCase());
      success('Código reenviado', result.message || 'Si el correo corresponde a una cuenta, te enviamos un código nuevo.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Todavía no podés reenviar el código.';
      setError(message); toastError('No pudimos reenviar el código', message);
    } finally { setLoading(false); }
  };

  return (
    <AuthShell>
      <section className="bx" aria-labelledby="login-title">
        <div>
          <h1 id="login-title">{magicLinkToken && loading ? 'Activando tu cuenta…' : step === 'email' ? 'Ingresá a tu panel' : 'Revisá tu correo'}</h1>
          <p className="sb">{magicLinkToken && loading ? 'Estamos verificando tu enlace seguro. No cierres esta ventana.' : step === 'email' ? 'Sin contraseñas. Te mandamos un código único de 6 dígitos por correo.' : <>Te mandamos un código de 6 números a <b>{email}</b>. Vence en 10 minutos.</>}</p>
        </div>
        <div className="form">
          {params.get('existing') === '1' && <div className="auth-notice" role="status">Ya existe una cuenta con este correo. Ingresá desde acá para continuar.</div>}
          {params.get('registered') === '1' && <div className="auth-success" role="status">Tu cuenta fue creada. Verificá el correo para activar el acceso.</div>}
          {error && <div className="auth-error" role="alert">{error}</div>}
          {magicLinkToken && loading ? <p className="hp" role="status">Validando el enlace de invitación…</p> : step === 'email' ? (
            <form className="field" onSubmit={handleSendCode}>
              <div><label htmlFor="le1">Tu correo electrónico</label><input id="le1" type="email" autoComplete="email" required placeholder="nombre@comercio.com" value={email} onChange={e => setEmail(e.target.value)} /></div>
              <button className="btn p" type="submit" disabled={loading}>{loading ? 'Enviando código...' : <>Enviar código <ArrowRight size={17}/></>}</button>
              <div className="alt">¿Todavía no tenés cuenta? <Link to="/registro">Crear cuenta</Link></div>
            </form>
          ) : (
            <form ref={codeFormRef} className="field" onSubmit={handleVerifyCode}>
              <div><label htmlFor="lc">Código de 6 dígitos</label><input id="lc" className="m otp-input" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={e => { const next=e.target.value.replace(/\D/g,'').slice(0,6); if(next!==code) autoSubmittedCode.current=null; setCode(next); }} /></div>
              <button className="btn p" type="submit" disabled={loading || code.length !== 6}>{loading ? 'Verificando...' : <>Ingresar <ArrowRight size={17}/></>}</button>
              <div className="acts auth-actions-between">
                <button className="btn s" type="button" disabled={loading} onClick={() => {setStep('email');setCode('');setError('')}}>← Cambiar correo</button>
                <button className="btn s" type="button" disabled={loading} onClick={handleResend}><RefreshCw size={14}/> Reenviar código</button>
              </div>
            </form>
          )}
        </div>
      </section>
    </AuthShell>
  );
};
