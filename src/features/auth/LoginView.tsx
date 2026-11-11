import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Mail, ArrowRight, ShieldCheck, KeyRound } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { BrandLogo } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';

export const LoginView: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, requestEmailCode, verifyEmailCode } = useAuth();
  const { success, error: toastError } = useToast();
  const [email, setEmail] = useState('');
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

  const sendCode = async () => {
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

  const verifyCode = async () => {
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
    <div className="aurora-stage min-h-screen flex items-center justify-center p-4 selection:bg-white/20 selection:text-white">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="flex justify-center"><Link to="/" className="p-3 rounded-2xl bg-white/10 border border-white/20"><BrandLogo showToqueBadge={false}/></Link></div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">Ingresar a Tábora Reviews</h1>
          <p className="text-xs text-white/70 max-w-sm mx-auto">Te mandamos un código al correo. No necesitás contraseña ni abrir enlaces.</p>
        </div>
        <Card className="p-6 sm:p-7 space-y-5 border-white/20 bg-[rgba(10,20,36,0.96)] backdrop-blur-2xl shadow-2xl">
          {params.get('registered') === '1' && <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-100">¡Listo! Ya te enviamos un código al correo que usaste al registrarte. Ingresalo acá.</div>}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-white/90">Correo electrónico</label>
            <div className="relative"><Mail className="absolute left-3.5 top-3 w-4 h-4 text-white/50"/><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="vos@tucorreo.com" className="w-full pl-10 pr-4 py-3 rounded-xl bg-black/40 border border-white/20 text-white placeholder-white/30 text-sm focus:outline-none focus:border-white"/></div>
          </div>
          {codeSent && <div className="space-y-2">
            <label className="block text-xs font-medium text-white/90">Código de 6 dígitos</label>
            <div className="relative"><KeyRound className="absolute left-3.5 top-3 w-4 h-4 text-white/50"/><input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="000000" className="w-full pl-10 pr-4 py-3 rounded-xl bg-black/40 border border-white/20 text-white placeholder-white/30 text-lg tracking-[.35em] font-mono focus:outline-none focus:border-white"/></div>
            <p className="text-[11px] text-white/50">El código vence en 10 minutos y se puede usar una sola vez.</p>
          </div>}
          {!codeSent ? <Button type="button" onClick={sendCode} isLoading={submitting} className="w-full justify-center bg-white text-slate-900 hover:bg-slate-100 font-semibold" rightIcon={<ArrowRight className="w-4 h-4"/>}>Enviarme un código</Button> : <div className="space-y-2">
            <Button type="button" onClick={verifyCode} isLoading={submitting} disabled={code.length!==6} className="w-full justify-center bg-white text-slate-900 hover:bg-slate-100 font-semibold" rightIcon={<ShieldCheck className="w-4 h-4"/>}>Verificar e ingresar</Button>
            <button type="button" onClick={sendCode} disabled={submitting} className="w-full text-center text-xs text-white/65 hover:text-white py-2">Volver a enviar el código</button>
          </div>}
          <div className="pt-3 border-t border-white/10 text-center"><p className="text-xs text-white/60 mb-2">¿Todavía no tenés una cuenta?</p><Link to="/registro" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-semibold text-white">Crear cuenta</Link></div>
        </Card>
        <p className="text-center text-xs text-white/45">Tábora Reviews · Acceso seguro por correo</p>
      </div>
    </div>
  );
};
