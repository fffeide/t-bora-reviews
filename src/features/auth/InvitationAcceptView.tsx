import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../lib/authContext';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { BrandLogo } from '../../components/ui/Avatar';

type InvitationInfo = {
  valid: boolean;
  tenantName: string;
  tenantType: string;
  role: string;
  roleLabel: string;
  expiresAt: string;
};

export const InvitationAcceptView: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { requestEmailCode, verifyEmailCode, isAuthenticated, user, tenant } = useAuth();
  const { success, error: toastError } = useToast();
  const [invitation, setInvitation] = useState<InvitationInfo | null>(null);
  const [loadingInvitation, setLoadingInvitation] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [acceptingExisting, setAcceptingExisting] = useState(false);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (!api.getInvitationInfo) throw new Error('Las invitaciones no están disponibles en este entorno.');
        const result = await api.getInvitationInfo(token);
        if (active) setInvitation(result);
      } catch (err) {
        if (active) toastError('Invitación no disponible', err instanceof Error ? err.message : 'El enlace venció o ya fue utilizado.');
      } finally {
        if (active) setLoadingInvitation(false);
      }
    };
    load();
    return () => { active = false; };
  }, [token]);

  const sendCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      toastError('Revisá tus datos', 'Ingresá tu nombre y un correo válido.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await requestEmailCode(cleanEmail, { invitationToken: token, name: name.trim(), ...(invitation?.role === 'business_owner' ? { businessName: businessName.trim() } : {}) });
      setCodeSent(true);
      success('Revisá tu correo', result.message || 'Te enviamos un código de seis dígitos.');
    } catch (err) {
      toastError('No pudimos enviar el código', err instanceof Error ? err.message : 'Intentá nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const acceptForCurrentBusiness = async () => {
    setAcceptingExisting(true);
    try {
      if (!api.acceptManufacturerBusinessInvite) throw new Error('La vinculación de carteles no está disponible.');
      const result = await api.acceptManufacturerBusinessInvite(token);
      success('Cartel vinculado', `El nuevo cartel de ${result.manufacturerName} ya está en tu comercio.`);
      navigate('/carteles', { replace: true });
    } catch (err) {
      toastError('No se pudo vincular el cartel', err instanceof Error ? err.message : 'Intentá nuevamente.');
    } finally {
      setAcceptingExisting(false);
    }
  };

  const acceptInvitation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      toastError('Código incompleto', 'Ingresá los seis números que recibiste.');
      return;
    }
    setSubmitting(true);
    try {
      await verifyEmailCode(email.trim().toLowerCase(), code, token);
      success('¡Listo!', 'Ya tenés acceso al espacio.');
      navigate('/panel', { replace: true });
    } catch (err) {
      toastError('No pudimos aceptar la invitación', err instanceof Error ? err.message : 'Revisá el código o pedí uno nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="aurora-stage min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-3">
          <Link to="/" className="inline-flex p-3 rounded-2xl bg-white/10 border border-white/20"><BrandLogo showToqueBadge={false}/></Link>
          <h1 className="text-2xl font-bold text-white">Vinculá tu nuevo cartel</h1>
          <p className="text-sm text-white/65">Un enlace único conecta el cartel con tu comercio y el fabricante que te lo entregó.</p>
        </div>
        <Card className="p-6 space-y-5 border-white/20 bg-[rgba(10,20,36,0.96)] text-white">
          {loadingInvitation ? <p className="text-sm text-white/65">Verificando invitación…</p> : invitation ? <>
            <div className="rounded-xl border border-cyan-300/20 bg-cyan-300/10 p-4">
              <p className="text-xs text-white/60">Te invitaron a</p>
              <h2 className="text-lg font-bold mt-1">{invitation.tenantName}</h2>
              <p className="text-sm text-cyan-100 mt-1">{invitation.roleLabel}</p>
              <p className="text-[11px] text-white/50 mt-2">Vence: {new Date(invitation.expiresAt).toLocaleString('es-AR')}</p>
            </div>
            {isAuthenticated && user?.role === 'business_owner' && tenant?.type === 'business' && invitation.role === 'business_owner' && invitation.tenantType === 'manufacturer' ? <div className="space-y-4"><p className="text-sm text-white/70">Vas a sumar un cartel de <b>{invitation.tenantName}</b> a <b>{tenant.name}</b>. No se crea otra cuenta ni otro comercio.</p><Button type="button" isLoading={acceptingExisting} onClick={acceptForCurrentBusiness} className="w-full justify-center bg-white text-slate-900" rightIcon={<ArrowRight size={16}/>}>Vincular cartel a mi comercio</Button></div> : !codeSent ? <form onSubmit={sendCode} className="space-y-4">
              <label className="block text-xs font-medium">Nombre y apellido<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name" required className="mt-2 w-full rounded-xl bg-black/30 border border-white/20 px-4 py-3 text-sm" placeholder="Tu nombre"/></label>
              {invitation.role === 'business_owner' && invitation.tenantType === 'manufacturer' && <label className="block text-xs font-medium">Nombre de tu comercio<input value={businessName} onChange={e=>setBusinessName(e.target.value)} autoComplete="organization" required minLength={2} maxLength={120} className="mt-2 w-full rounded-xl bg-black/30 border border-white/20 px-4 py-3 text-sm" placeholder="Cómo se llama tu negocio"/></label>}
              <label className="block text-xs font-medium">Correo electrónico<input value={email} onChange={e=>setEmail(e.target.value)} type="email" autoComplete="email" required className="mt-2 w-full rounded-xl bg-black/30 border border-white/20 px-4 py-3 text-sm" placeholder="vos@correo.com"/></label>
              <Button type="submit" isLoading={submitting} className="w-full justify-center bg-white text-slate-900" rightIcon={<ArrowRight size={16}/>}>Enviarme un código</Button>
            </form> : <form onSubmit={acceptInvitation} className="space-y-4">
              <div className="text-xs text-white/65 flex items-center gap-2"><Mail size={15}/> Código enviado a {email}</div>
              <label className="block text-xs font-medium">Código de 6 dígitos<input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required className="mt-2 w-full rounded-xl bg-black/30 border border-white/20 px-4 py-3 text-center text-xl tracking-[.4em] font-mono" placeholder="000000"/></label>
              <p className="text-[11px] text-white/50">El código vence en 10 minutos y se usa una sola vez. La invitación se cierra al aceptarla.</p>
              <Button type="submit" disabled={code.length!==6} isLoading={submitting} className="w-full justify-center bg-white text-slate-900" rightIcon={<ShieldCheck size={16}/>}>Aceptar invitación</Button>
              <button type="button" onClick={()=>setCodeSent(false)} className="w-full text-xs text-white/60 hover:text-white">Cambiar correo</button>
            </form>}
          </> : <div className="space-y-3 text-center"><p className="text-sm text-white/70">Este enlace venció, ya se usó o fue revocado.</p><Link to="/ingresar" className="inline-flex text-sm underline">Ir a ingresar</Link></div>}
        </Card>
      </div>
    </div>
  );
};

export default InvitationAcceptView;
