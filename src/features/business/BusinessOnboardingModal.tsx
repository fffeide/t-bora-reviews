/**
 * Tábora Reviews — Configuración inicial del comercio.
 * No inventa datos, no reclama carteles automáticamente y solo confirma
 * el onboarding cuando los cambios fueron guardados por el backend.
 */
import React, { useEffect, useState } from 'react';
import { useAuth } from '../../lib/authContext';
import { Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { StepperWizard } from '../../components/ui/StepperWizard';
import { BrandLogo } from '../../components/ui/Avatar';
import { validateGoogleReviewUrl } from '../../lib/urlValidator';
import { api, Tenant } from '../../api';
import { useToast } from '../../components/ui/Toast';
import {
  ExternalLink,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';

interface BusinessOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenant: Tenant | null;
  onComplete?: () => void;
}

export const BusinessOnboardingModal: React.FC<BusinessOnboardingModalProps> = ({
  isOpen,
  onClose,
  tenant,
  onComplete,
}) => {
  const { success, error: toastError } = useToast();
  const { user, markUserOnboarded, updateTenantState } = useAuth();
  const [currentStep, setCurrentStep] = useState(0);
  const [bizName, setBizName] = useState(tenant?.name || '');
  const [bizAddress, setBizAddress] = useState(tenant?.address || '');
  const [bizCategory, setBizCategory] = useState(tenant?.category || '');
  const [reviewUrl, setReviewUrl] = useState(tenant?.reviewUrl || '');
  const [hasOpenedLink, setHasOpenedLink] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const urlValidation = validateGoogleReviewUrl(reviewUrl);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentStep(0);
    setBizName(tenant?.name || '');
    setBizAddress(tenant?.address || '');
    setBizCategory(tenant?.category || '');
    setReviewUrl(tenant?.reviewUrl || '');
    setHasOpenedLink(false);
  }, [isOpen, tenant?.id]);

  const steps = [
    { id: 'welcome', title: 'Bienvenida', description: 'Tu espacio en Tábora' },
    { id: 'data', title: 'Datos', description: 'Información del comercio' },
    { id: 'link', title: 'Enlace', description: 'Destino de tus carteles' },
  ];

  const handleTestReviewLink = () => {
    if (!urlValidation.isValid || !urlValidation.sanitizedUrl) return;
    const opened = window.open(urlValidation.sanitizedUrl, '_blank');
    if (opened) opened.opener = null;
    if (!opened) {
      toastError('El navegador bloqueó la pestaña', 'Permití las ventanas emergentes o copiá el enlace para probarlo manualmente.');
      return;
    }
    setHasOpenedLink(true);
    success('Enlace abierto', 'Comprobá que la ficha corresponda a tu comercio. Abrirla no verifica por sí solo que sea la ficha correcta.');
  };

  const handleFinish = async () => {
    if (!tenant?.id) {
      toastError('No encontramos tu comercio', 'Cerrá esta ventana y volvé a ingresar al panel.');
      return;
    }
    if (!bizName.trim()) {
      setCurrentStep(1);
      toastError('Falta el nombre del comercio', 'Ingresá el nombre para continuar.');
      return;
    }
    if (!urlValidation.isValid || !urlValidation.sanitizedUrl) {
      setCurrentStep(2);
      toastError('Falta un enlace válido', urlValidation.error || 'Ingresá el enlace de reseñas de Google.');
      return;
    }
    if (!user?.id) {
      toastError('No encontramos tu sesión', 'Volvé a iniciar sesión antes de guardar la configuración.');
      return;
    }

    setIsSaving(true);
    try {
      const patch = {
        name: bizName.trim(),
        address: bizAddress.trim(),
        category: bizCategory.trim(),
        reviewUrl: urlValidation.sanitizedUrl,
      };
      const updatedTenant = await api.updateTenant(tenant.id, patch);
      updateTenantState({
        name: updatedTenant.name,
        address: updatedTenant.address,
        category: updatedTenant.category,
        reviewUrl: updatedTenant.reviewUrl,
      });
      await markUserOnboarded(user.id);
      success('Configuración guardada', 'Los datos de tu comercio quedaron actualizados.');
      onComplete?.();
      onClose();
    } catch (err) {
      toastError('No se pudo completar la configuración', err instanceof Error ? err.message : 'Error inesperado. Tus datos no se marcaron como configurados.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onClose={isSaving ? () => undefined : onClose} title="" size="lg">
      <div className="space-y-6">
        <div className="pt-2">
          <StepperWizard steps={steps} currentStepIndex={currentStep} />
        </div>

        {currentStep === 0 && (
          <div className="space-y-6 text-center py-4">
            <div className="inline-flex p-4 rounded-2xl bg-black/5 dark:bg-white/5 border border-[var(--border-subtle)]">
              <BrandLogo name={tenant?.name || 'Tu comercio'} logoUrl={tenant?.brandLogo} size="lg" showToqueBadge />
            </div>
            <div className="max-w-md mx-auto space-y-2">
              <h2 className="font-display text-title-2 font-bold text-[var(--text-main)]">Prepará tu comercio en Tábora</h2>
              <p className="text-small text-[var(--text-muted)] leading-relaxed">
                Confirmá los datos del local y configurá el enlace al que llegarán tus clientes desde los carteles QR y NFC.
              </p>
              <p className="text-small text-[var(--text-muted)] leading-relaxed">
                {tenant?.manufacturerId && !['independent', 'direct'].includes(tenant.manufacturerId)
                  ? `Tu comercio está vinculado a ${tenant.assignedManufacturerName || 'un fabricante'}.`
                  : 'Tu comercio funciona en modo independiente y puede administrar sus propios carteles.'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[var(--ultramar)]/5 border border-[var(--ultramar)]/20 max-w-md mx-auto text-left flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[var(--brand)] shrink-0 mt-0.5" />
              <div className="text-micro text-[var(--text-main)] leading-relaxed">
                <span className="font-semibold">Transparencia:</span> Tábora registra interacciones con tus carteles. No puede asegurar que cada visita termine en una reseña publicada.
              </div>
            </div>
          </div>
        )}

        {currentStep === 1 && (
          <div className="space-y-4 max-w-md mx-auto py-2">
            <div>
              <h3 className="font-display text-title-3 font-semibold text-[var(--text-main)]">Confirmá los datos de tu comercio</h3>
              <p className="text-small text-[var(--text-muted)] mt-1">Se usarán en tu panel y en los reportes.</p>
            </div>
            <Input label="Nombre del comercio" value={bizName} onChange={(e) => setBizName(e.target.value)} placeholder="Ej. Café del Centro" required />
            <Input label="Dirección o sucursal (opcional)" value={bizAddress} onChange={(e) => setBizAddress(e.target.value)} placeholder="Ej. Av. Santa Fe 2100, CABA" />
            <Input label="Rubro o actividad (opcional)" value={bizCategory} onChange={(e) => setBizCategory(e.target.value)} placeholder="Ej. Gastronomía, indumentaria, servicios" />
          </div>
        )}

        {currentStep === 2 && (
          <div className="space-y-5 max-w-md mx-auto py-2">
            <div>
              <h3 className="font-display text-title-3 font-semibold text-[var(--text-main)]">Configurá el enlace de reseñas</h3>
              <p className="text-small text-[var(--text-muted)] mt-1">Usá el enlace público de Google Maps o de reseñas de tu propio comercio.</p>
            </div>
            <Input
              label="Enlace de Google"
              value={reviewUrl}
              onChange={(e) => { setReviewUrl(e.target.value); setHasOpenedLink(false); }}
              placeholder="https://g.page/r/... o https://maps.app.goo.gl/..."
              error={reviewUrl.trim() && !urlValidation.isValid ? urlValidation.error : undefined}
              helperText="Aceptamos enlaces oficiales de Google Maps y Google Reviews."
            />
            <Button variant="secondary" onClick={handleTestReviewLink} disabled={!urlValidation.isValid} icon={<ExternalLink className="w-4 h-4" />} className="w-full justify-center">
              Abrir enlace para comprobarlo
            </Button>
            {hasOpenedLink && (
              <div className="p-3 rounded-xl bg-[var(--menta)]/10 border border-[var(--menta)]/30 text-micro text-[var(--text-main)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--menta)] shrink-0" />
                <span>Se abrió el enlace. Confirmá que sea la ficha correcta antes de guardar.</span>
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between">
          {currentStep > 0 ? (
            <Button variant="secondary" disabled={isSaving} onClick={() => setCurrentStep((prev) => prev - 1)} icon={<ChevronLeft className="w-4 h-4" />}>Anterior</Button>
          ) : <div />}
          {currentStep < steps.length - 1 ? (
            <Button variant="primary" disabled={currentStep === 1 && !bizName.trim()} onClick={() => setCurrentStep((prev) => prev + 1)} className="gap-2">
              <span>Continuar</span><ChevronRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button variant="primary" onClick={handleFinish} isLoading={isSaving} disabled={isSaving || !bizName.trim() || !urlValidation.isValid} className="gap-2">
              <Sparkles className="w-4 h-4 text-[var(--estrella)]" /><span>{isSaving ? 'Guardando...' : 'Guardar y entrar al panel'}</span>
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
};
