import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mail, ArrowRight, ShieldCheck, KeyRound, RefreshCw } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { AuthShell } from '../../components/layout/AuthShell';
import { BrandLogo } from '../../components/ui/Avatar';
import { useToast } from '../../components/ui/Toast';

export const LoginView: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, requestEmailCode, verifyEmailCode, verifyToken } = useAuth();
  const { success, error: toastError } = useToast();
  const [email, setEmail] = useState(() => params.get('email')?.trim().toLowerCase() || '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(params.get('registered') === '1');
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    if (isAuthenticated && user && !params.get('token') && !submitting && !verified) {
      if (user.role === 'platform_admin') navigate('/admin', { replace: true });
      else if (['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(user.role)) navigate('/fabricante', { replace: true });
      else navigate('/resumen', { replace: true });
    }
  }, [isAuthenticated, user, submitting, verified, navigate, params]);

  useEffect(() => {
    const token = params.get('token');
    if (!token || verified || submitting) return;
    setVerified(true);
    setSubmitting(true);
    void verifyToken(token).then(() => {
      navigate('/resumen?activation=1', { replace: true });
    }).catch((err) => {
      toastError('El enlace venció o ya fue utilizado', err instanceof Error ? err.message : 'Pedile al fabricante un enlace nuevo.');
    }).finally(() => setSubmitting(false));
  }, [params, verified, submitting, verifyToken, navigate, toastError]);

  const sendCode = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(value)) {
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
    } finally {
      setSubmitting(false);
    }
  };

  const verifyCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const value = email.trim().toLowerCase();
    if (!/^\d{6}$/.test(code)) {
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
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <div className="prototype-login-heading sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link to="/" className="inline-flex items-center justify-center lg:hidden">
          <span className="rounded-2xl border border-[#242426] bg-[#111113] p-3"><BrandLogo showToqueBadge={false} /></span>
        </Link>
        <h1 className="font-display mt-6 lg:mt-0 text-3xl font-extrabold text-[#f1f1ee]">
          {codeSent ? 'Revisá tu correo' : 'Ingresá a tu panel'}
        </h1>
        <p className="mt-2 text-sm text-[#9c9c98]">
          {codeSent ? `Enviamos un código de 6 números a ${email}. Vence en 10 minutos.` : 'Sin contraseñas. Te enviamos un código único de 6 dígitos por correo electrónico.'}
        </p>
      </div>
      <div className="prototype-login-content mt-8 sm:mx-auto sm:w-full sm:max-w-md space-y-5">
        <div className="prototype-login-card rounded-3xl bg-[#111113] border border-[#242426] p-6 sm:p-8 space-y-6">
          {params.get('existing') === '1' && <div role="status" className="p-3.5 rounded-xl bg-[#bec8ff]/10 border border-[#bec8ff]/30 text-xs text-[#f1f1ee]">Ya existe una cuenta con este correo. Ingresá desde acá para continuar; no necesitás registrarte otra vez.</div>}
          {params.get('registered') === '1' && <div role="status" className="p-3.5 rounded-xl bg-[#2fb36a]/10 border border-[#2fb36a]/30 text-xs text-[#f1f1ee]">¡Tu cuenta fue creada! Te enviamos un código para verificar el correo y activar el acceso.</div>}
          {!codeSent ? (
            <form onSubmit={sendCode} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#f1f1ee] mb-1.5">Tu correo electrónico</label>
                <div className="relative"><Mail className="w-4 h-4 text-[#9c9c98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input id="login-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="nombre@comercio.com" className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-[#18181b] border border-[#242426] text-sm text-[#f1f1ee] placeholder-[#9c9c98]/50 focus:outline-none focus:border-[#bec8ff]" />
                </div>
              </div>
              <button type="submit" disabled={submitting} className="w-full py-3.5 px-4 rounded-xl bg-[#bec8ff] hover:bg-[#d6daf6] text-[#0c0c0c] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50">
                <span>{submitting ? 'Enviando código...' : 'Recibir código de 6 dígitos'}</span><ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={verifyCode} className="space-y-4">
              <div>
                <label htmlFor="login-otp-code" className="block text-xs font-medium text-[#f1f1ee] mb-1.5">Código de 6 dígitos</label>
                <div className="relative"><KeyRound className="w-4 h-4 text-[#9c9c98] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input id="login-otp-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="000000" className="w-full pl-10 pr-3.5 py-3 rounded-xl bg-[#18181b] border border-[#242426] text-lg font-mono tracking-[0.3em] text-[#f1f1ee] placeholder-[#9c9c98]/40 focus:outline-none focus:border-[#bec8ff]" />
                </div>
                <p className="text-[11px] text-[#9c9c98] mt-1.5">Vence en 10 minutos · Se usa una sola vez · Máximo 5 intentos.</p>
              </div>
              <button type="submit" disabled={submitting || code.length !== 6} className="w-full py-3.5 px-4 rounded-xl bg-[#bec8ff] hover:bg-[#d6daf6] text-[#0c0c0c] font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50">
                <span>{submitting ? 'Verificando...' : 'Confirmar e ingresar'}</span><ShieldCheck className="w-4 h-4" />
              </button>
              <div className="flex items-center justify-between pt-2 text-xs">
                <button type="button" onClick={()=>{setCodeSent(false);setCode('');}} className="text-[#9c9c98] hover:text-[#f1f1ee] underline">Cambiar correo</button>
                <button type="button" disabled={submitting} onClick={()=>sendCode()} className="inline-flex items-center gap-1.5 text-[#bec8ff] hover:underline disabled:opacity-50"><RefreshCw className="w-3.5 h-3.5" />Reenviar código</button>
              </div>
            </form>
          )}
          <div className="pt-4 border-t border-[#242426] flex items-center justify-between text-xs text-[#9c9c98]">
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-[#2fb36a]" />Sesión segura sin contraseñas</span>
            <Link to="/registro" className="text-[#bec8ff] font-semibold hover:underline">Crear cuenta</Link>
          </div>
        </div>
        <p className="text-center text-xs text-[#555552]">Tábora Reviews · Acceso seguro por correo</p>
      </div>
    </AuthShell>
  );
};
