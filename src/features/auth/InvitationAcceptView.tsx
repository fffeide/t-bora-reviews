import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../lib/authContext';
import { useToast } from '../../components/ui/Toast';
import { AuthShell } from '../../components/layout/AuthShell';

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
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (!api.getInvitationInfo) throw new Error('Las invitaciones no están disponibles.');
        const result = await api.getInvitationInfo(token);
        if (active) setInvitation(result);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'El enlace venció o ya fue utilizado.');
      } finally {
        if (active) setLoadingInvitation(false);
      }
    };
    load();
    return () => { active = false; };
  }, [token]);

  const isManufacturerCartelInvite = invitation?.tenantType === 'manufacturer' && invitation.role === 'business_owner';

  const sendCode = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    if (name.trim().length < 2 || (isManufacturerCartelInvite && businessName.trim().length < 2) || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError('Revisá tu nombre, el nombre del comercio y el correo.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await requestEmailCode(cleanEmail, {
        invitationToken: token,
        name: name.trim(),
        ...(isManufacturerCartelInvite ? { businessName: businessName.trim() } : {}),
      });
      setCodeSent(true);
      success('Revisá tu correo', result.message || 'Te enviamos un código de seis dígitos.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos enviar el código.';
      setError(message);
      toastError('No pudimos enviar el código', message);
    } finally {
      setSubmitting(false);
    }
  };

  const acceptForCurrentAccount = async () => {
    setError('');
    setSubmitting(true);
    try {
      if (!api.acceptExistingInvitation) throw new Error('La aceptación de invitaciones no está disponible.');
      await api.acceptExistingInvitation(token);
      success('Invitación aceptada', 'Tu acceso al espacio quedó activado.');
      window.location.assign('/panel');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos activar el acceso.';
      setError(message);
      toastError('No se pudo aceptar la invitación', message);
    } finally {
      setSubmitting(false);
    }
  };

  const acceptForCurrentBusiness = async () => {
    setError('');
    setSubmitting(true);
    try {
      if (!api.acceptManufacturerBusinessInvite) throw new Error('La vinculación de carteles no está disponible.');
      const result = await api.acceptManufacturerBusinessInvite(token);
      success('Cartel vinculado', `El nuevo cartel de ${result.manufacturerName} ya está en tu comercio.`);
      window.location.assign('/carteles');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Intentá nuevamente.';
      setError(message);
      toastError('No se pudo vincular el cartel', message);
    } finally {
      setSubmitting(false);
    }
  };

  const acceptInvitation = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setError('Ingresá los seis números que recibiste.');
      return;
    }
    setSubmitting(true);
    try {
      await verifyEmailCode(email.trim().toLowerCase(), code, token);
      success(
        isManufacturerCartelInvite ? '¡Comercio vinculado!' : 'Invitación aceptada',
        isManufacturerCartelInvite
          ? 'Tu comercio quedó vinculado y el cartel ya está en tu panel.'
          : `Ya tenés acceso a ${invitation?.tenantName || 'este espacio'}.`,
      );
      navigate('/panel', { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Revisá el código o pedí uno nuevo.';
      setError(message);
      toastError('No pudimos aceptar la invitación', message);
    } finally {
      setSubmitting(false);
    }
  };

  const resendCode = async () => {
    setError('');
    setSubmitting(true);
    try {
      const result = await requestEmailCode(email.trim().toLowerCase(), {
        invitationToken: token,
        name: name.trim(),
        ...(isManufacturerCartelInvite ? { businessName: businessName.trim() } : {}),
      });
      success('Código reenviado', result.message || 'Te enviamos un código nuevo.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No pudimos reenviar el código.';
      setError(message);
      toastError('No pudimos reenviar el código', message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <section className="bx" aria-labelledby="invitation-title">
        <div>
          <h1 id="invitation-title">{isManufacturerCartelInvite ? 'Activá tu comercio' : 'Aceptá tu invitación'}</h1>
          <p className="sb">{isManufacturerCartelInvite
            ? 'Completá tus datos y verificá tu correo para crear tu cuenta y vincular tu comercio con este fabricante.'
            : 'Verificá tu correo para sumarte al espacio de trabajo con el rol indicado en esta invitación.'}</p>
        </div>
        {loadingInvitation ? <p className="hp">Verificando enlace…</p> : invitation ? <>
          <div className="auth-notice">
            <small>{invitation.tenantType === 'manufacturer' ? 'Fabricante' : 'Comercio'}</small>
            <h2 className="font-semibold mt-1">{invitation.tenantName}</h2>
            <p className="hp mt-1">{invitation.roleLabel}</p>
            <p className="hp mt-2">Este enlace se puede utilizar una sola vez.</p>
          </div>
          {error && <div className="auth-error" role="alert">{error}</div>}
          {isAuthenticated && user?.role === 'business_owner' && tenant?.type === 'business' && isManufacturerCartelInvite ? (
            <div className="form">
              <p className="hp">Vas a sumar un cartel de <b>{invitation.tenantName}</b> a <b>{tenant.name}</b>. No se crea otra cuenta ni otro comercio.</p>
              <button className="btn p" type="button" disabled={submitting} onClick={acceptForCurrentBusiness}>
                {submitting ? 'Vinculando cartel…' : <>Vincular cartel a mi comercio <ArrowRight size={17}/></>}
              </button>
            </div>
          ) : isAuthenticated && invitation.role !== 'business_owner' ? (
            <div className="form">
              <p className="hp">Vas a sumar tu cuenta al espacio <b>{invitation.tenantName}</b> con el rol <b>{invitation.roleLabel}</b>.</p>
              <button className="btn p" type="button" disabled={submitting} onClick={acceptForCurrentAccount}>
                {submitting ? 'Aceptando invitación…' : <>Aceptar invitación <ArrowRight size={17}/></>}
              </button>
            </div>
          ) : isAuthenticated && isManufacturerCartelInvite && user?.role !== 'business_owner' ? (
            <div className="form">
              <p className="hp">Para vincular este cartel, ingresá con la cuenta titular de tu comercio.</p>
              <Link className="btn p" to="/ingresar">Cambiar de cuenta <ArrowRight size={17}/></Link>
            </div>
          ) : !codeSent ? (
            <form onSubmit={sendCode} className="field">
              <div><label htmlFor="invite-name">Tu nombre y apellido</label><input id="invite-name" value={name} onChange={e=>setName(e.target.value)} autoComplete="name" required placeholder="Tu nombre"/></div>
              {isManufacturerCartelInvite && <div><label htmlFor="invite-business-name">Nombre de tu comercio</label><input id="invite-business-name" value={businessName} onChange={e=>setBusinessName(e.target.value)} autoComplete="organization" required minLength={2} maxLength={120} placeholder="Cómo se llama tu negocio"/></div>}
              <div><label htmlFor="invite-email">Correo electrónico</label><input id="invite-email" value={email} onChange={e=>setEmail(e.target.value)} type="email" autoComplete="email" required placeholder="vos@correo.com"/></div>
              <button className="btn p" type="submit" disabled={submitting}>{submitting ? 'Enviando código…' : <>Continuar con mi correo <ArrowRight size={17}/></>}</button>
            </form>
          ) : (
            <form onSubmit={acceptInvitation} className="field">
              <div><label htmlFor="invite-code">Código de 6 dígitos</label><input id="invite-code" className="m otp-input" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required placeholder="000000"/><p className="hp">Código enviado a {email}. Vence en 10 minutos.</p></div>
              <button className="btn p" type="submit" disabled={submitting || code.length!==6}>{submitting ? 'Verificando…' : <>Verificar y vincular <ArrowRight size={17}/></>}</button>
              <div className="acts auth-actions-between">
                <button className="btn s" type="button" disabled={submitting} onClick={()=>{setCodeSent(false);setCode('');}}>Cambiar datos</button>
                <button className="btn s" type="button" disabled={submitting} onClick={resendCode}><RefreshCw size={14}/> Reenviar código</button>
              </div>
            </form>
          )}
        </> : (
          <div className="form">
            <div className="auth-error" role="alert">{error || 'Este enlace venció, ya se utilizó o fue revocado.'}</div>
            <Link className="btn s" to="/ingresar">Ir a ingresar</Link>
          </div>
        )}
        <p className="hp auth-centered">Tábora Reviews · Vinculación segura por correo</p>
      </section>
    </AuthShell>
  );
};

export default InvitationAcceptView;
