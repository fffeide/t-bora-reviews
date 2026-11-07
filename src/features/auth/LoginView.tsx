/**
 * Toque — Pantalla de Ingreso (LoginView)
 * Características:
 * - Título claro: Iniciar sesión (para usuarios registrados)
 * - Enlace directo a "Crear cuenta nueva / Registrarse" (/registro)
 * - Redirección según rol:
 *     platform_admin -> /admin
 *     manufacturer_admin -> /fabricante
 *     business_owner / business_staff -> /resumen
 * - Accesos rápidos para probar cada rol con 1 toque.
 */

import React, { useState, useEffect } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../lib/authContext';
import { BrandLogo } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import {
  Mail,
  Lock,
  ArrowRight,
  Store,
  Factory,
  Shield,
  UserPlus,
} from 'lucide-react';
import { useToast } from '../../components/ui/Toast';

export const LoginView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isRegistered = searchParams.get('registered') === '1';

  const { user, isAuthenticated, verifyToken, loginWithCredentials, loginWithMagicLink } = useAuth();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  // No consumimos el enlace al abrirlo: algunos proveedores de correo lo previsualizan automáticamente.
  const [verificationToken, setVerificationToken] = useState<string | null>(() => searchParams.get('token'));
  useEffect(() => {
    const token = searchParams.get('token');
    if (token) {
      setVerificationToken(token);
      // Keep the token in component state, not in browser history or subsequent request referrers.
      navigate('/login', { replace: true });
    }
  }, [searchParams, navigate]);

  // Nunca conservar credenciales ni datos personales de registro en la URL.
  useEffect(() => {
    if (searchParams.has('pass') || searchParams.has('email')) {
      navigate('/login?registered=1', { replace: true });
    }
  }, [searchParams, navigate]);

  const handleVerifyEmail = async () => {
    if (!verificationToken) return;
    setIsSubmitting(true);
    try {
      await verifyToken(verificationToken);
      setVerificationToken(null);
      navigate('/panel', { replace: true });
    } catch (err) {
      toastError('Enlace inválido o vencido', err instanceof Error ? err.message : 'Solicitá uno nuevo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Redirección si ya está autenticado
  useEffect(() => {
    if (isAuthenticated && user && !isSubmitting && !verificationToken) {
      const from = searchParams.get('from');
      if (from) {
        navigate(from, { replace: true });
        return;
      }
      const welcomeSuffix = isRegistered ? '?welcome=1' : '';
      if (user.role === 'platform_admin') {
        navigate('/admin', { replace: true });
      } else if (user.role === 'manufacturer_admin') {
        navigate(`/fabricante${welcomeSuffix}`, { replace: true });
      } else {
        navigate(`/resumen${welcomeSuffix}`, { replace: true });
      }
    }
  }, [isAuthenticated, user, isSubmitting, navigate, searchParams, isRegistered, verificationToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = identifier.trim();
    const cleanPass = password;

    if (!cleanId || !cleanPass) {
      toastError('Datos incompletos', 'Ingresá tu correo electrónico y tu contraseña.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginWithCredentials(cleanId, cleanPass);
      success('Acceso correcto', `Hola, ${res.user.name}`);
      const welcomeSuffix = isRegistered ? '?welcome=1' : '';
      if (res.user.role === 'platform_admin') {
        navigate('/admin');
      } else if (res.user.role === 'manufacturer_admin') {
        navigate(`/fabricante${welcomeSuffix}`);
      } else {
        navigate(`/resumen${welcomeSuffix}`);
      }
    } catch (err) {
      toastError('No pudimos iniciar sesión', err instanceof Error ? err.message : 'Verificá los datos ingresados');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMagicLink = async () => {
    const email = identifier.trim();
    if (!email) {
      toastError('Falta el correo', 'Ingresá tu correo electrónico para enviarte un enlace de acceso.');
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await loginWithMagicLink(email);
      success('Revisá tu correo', result.message || 'Si el correo corresponde a una cuenta activa, recibirás un enlace de acceso.');
    } catch (err) {
      toastError('No pudimos enviar el enlace', err instanceof Error ? err.message : 'Intentá más tarde.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="aurora-stage min-h-screen flex items-center justify-center p-4 selection:bg-white/20 selection:text-white">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center mb-3">
            <Link to="/" className="p-3 rounded-2xl bg-white/10 border border-white/20 hover:bg-white/15 transition group">
              <BrandLogo showToqueBadge={false} />
            </Link>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Iniciar sesión en Tábora Reviews
          </h1>
          <p className="text-xs text-white/70 max-w-sm mx-auto">
            Ingresá a tu cuenta registrada para gestionar carteles, métricas y reseñas.
          </p>
        </div>

        <Card className="p-6 sm:p-7 space-y-5 border-white/20 bg-[rgba(10,20,36,0.96)] backdrop-blur-2xl shadow-2xl">
          {verificationToken && (
            <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-100 space-y-3">
              <div>
                <strong className="block text-white">Confirmá tu correo</strong>
                <span className="text-xs text-emerald-100/80">El enlace está listo. Tocá el botón para verificar tu cuenta e ingresar.</span>
              </div>
              <Button type="button" onClick={handleVerifyEmail} disabled={isSubmitting} className="w-full">
                {isSubmitting ? 'Verificando…' : 'Confirmar correo y entrar'}
              </Button>
            </div>
          )}
          {isRegistered && (
            <div className="p-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs text-emerald-200 flex items-start gap-2.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 mt-1 shrink-0 animate-pulse" />
              <div>
                <strong className="text-white block font-semibold">¡Registro exitoso!</strong>
                <span>Te enviamos un enlace para confirmar tu correo y activar la cuenta.</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-white/90 mb-1.5">
                Correo electrónico
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-white/50">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ejemplo@minegocio.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/40 border border-white/20 text-white placeholder-white/30 text-sm focus:outline-none focus:border-white focus:ring-1 focus:ring-white/50 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-white/90 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-white/50">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black/40 border border-white/20 text-white placeholder-white/30 text-sm focus:outline-none focus:border-white focus:ring-1 focus:ring-white/50 transition"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleMagicLink}
              disabled={isSubmitting}
              className="w-full text-xs text-white/70 hover:text-white underline underline-offset-4 disabled:opacity-50"
            >
              Enviarme un enlace de acceso por correo
            </button>

            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              className="w-full justify-center bg-white text-slate-900 hover:bg-slate-100 font-semibold mt-4"
              rightIcon={<ArrowRight className="w-4 h-4 text-slate-900" />}
            >
              Iniciar sesión
            </Button>
          </form>

          {/* Enlace claro para registrarse si es nuevo */}
          <div className="pt-3 border-t border-white/10 text-center space-y-2">
            <p className="text-xs text-white/60">
              ¿Todavía no tenés una cuenta en Tábora Reviews?
            </p>
            <Link
              to="/registro"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-semibold text-white transition"
            >
              <UserPlus className="w-3.5 h-3.5 text-emerald-400" />
              <span>Registrate aquí gratis</span>
            </Link>
          </div>

        </Card>

        <p className="text-center text-xs text-white/50">
          Tábora Reviews • Más opiniones reales para tu negocio.
        </p>
      </div>
    </div>
  );
};
