/**
 * Toque — Canales (ChannelsView)
 * Muestra los canales reales de escaneo correspondientes a los carteles físicos y enlaces del negocio.
 * Sin QRs inexistentes ni estadísticas falsas.
 */

import React, { useState } from 'react';
import { useAuth } from '../../lib/authContext';
import { api, Cartel } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { EmptyState } from '../../components/ui/EmptyState';
import { OneTimeInfoModal } from '../../components/ui/OneTimeInfoModal';
import { formatNumber } from '../../lib/formatters';
import { useToast } from '../../components/ui/Toast';
import { getShortUrl, getShortUrlDisplay } from '../../lib/urls';
import { QRPreview } from '../../components/ui/QRPreview';
import { useNavigate, Link } from 'react-router-dom';
import {
  MessageSquare,
  Receipt,
  Instagram,
  QrCode,
  Copy,
  Check,
  TrendingUp,
  Share2,
  ExternalLink,
  Layers,
  Sparkles,
} from 'lucide-react';

export const ChannelsView: React.FC = () => {
  const { tenant } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();
  const businessId = tenant?.type === 'business' ? tenant.id : 'biz-esquina';
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrModalCartel, setQrModalCartel] = useState<Cartel | null>(null);

  // Consulta los carteles REALES del negocio
  const {
    data: carteles,
    isLoading,
    isError,
    error,
    refetch,
  } = useDataQuery<Cartel[]>({
    queryFn: () => api.listCarteles(businessId, false),
  });

  const handleCopyLink = (cartel: Cartel) => {
    const url = getShortUrl(cartel.shortCode);
    navigator.clipboard.writeText(url);
    setCopiedId(cartel.id);
    setTimeout(() => setCopiedId(null), 2000);
    success('Enlace copiado al portapapeles', url);
  };

  if (isError) {
    return (
      <div className="py-12">
        <ErrorState
          title="No pudimos cargar los canales"
          message={error?.message}
          onRetry={refetch}
        />
      </div>
    );
  }

  if (isLoading || !carteles) {
    return (
      <div className="space-y-6">
        <Skeleton className="w-64 h-8" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      </div>
    );
  }

  const activeCarteles = carteles.filter((c) => c.status === 'active');
  const totalScans = carteles.reduce((acc, c) => acc + (c.scansCount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Encabezado Principal */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-headline font-bold text-white tracking-tight">
            Canales
          </h1>
          <p className="text-xs text-white/70 mt-0.5">
            Canales de derivación física a Google Reviews activos en tu comercio.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => navigate('/carteles')}
          icon={<QrCode className="w-3.5 h-3.5 text-cyan-300" />}
          className="bg-white/10 hover:bg-white/20 border-white/20 text-xs self-start sm:self-auto"
        >
          Administrar carteles
        </Button>
      </div>

      {/* Modal Popup Informativo (Aparece una sola vez) */}
      <OneTimeInfoModal
        id="channels_guide_info"
        title="Canales de captación de reseñas"
        icon={<Share2 className="w-5 h-5 text-cyan-400" />}
      >
        <p className="text-xs text-white/80 leading-relaxed">
          Cada cartel físico (en mesa, barra, caja o vidriera) funciona como un canal independiente con su propio código de redirección. Esto te permite identificar con precisión qué sector de tu local genera mayor conversión.
        </p>
      </OneTimeInfoModal>

      {/* Si no hay carteles reales, estado vacío honesto */}
      {carteles.length === 0 ? (
        <EmptyState
          icon={<Layers className="w-8 h-8 text-white" />}
          title="No tenés canales ni carteles activos todavía"
          description="Vinculá o solicitá tu primer cartel para ver sus estadísticas de toques en esta sección."
          actionLabel="Ir a Mis Carteles"
          onAction={() => navigate('/carteles')}
        />
      ) : (
        <>
          {/* Tarjetas de Canales basadas en carteles reales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {carteles.map((cartel) => {
              const scans = cartel.scansCount || 0;
              const sharePercentage = totalScans > 0 ? Math.round((scans / totalScans) * 100) : 0;
              const shortUrl = getShortUrl(cartel.shortCode);

              return (
                <Card key={cartel.id} className="p-5 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-white/10 text-white flex items-center justify-center border border-white/15">
                        <QrCode className="w-4 h-4 text-cyan-300" />
                      </div>

                      <span className="text-xs font-mono bg-white/10 text-white/80 px-2 py-0.5 rounded font-semibold">
                        {totalScans > 0 ? `${sharePercentage}% del total` : 'Sin toques aún'}
                      </span>
                    </div>

                    <h3 className="font-headline text-base font-semibold text-white truncate">
                      {cartel.name}
                    </h3>
                    <p className="text-micro text-white/60 font-mono mt-0.5">
                      {getShortUrlDisplay(cartel.shortCode)}
                    </p>
                    <p className="text-xs text-white/50 truncate mt-1">
                      {cartel.locationDescription || 'Ubicación activa en salón'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <div className="flex items-baseline justify-between">
                      <span className="text-micro text-white/60">Toques registrados</span>
                      <span className="font-display text-lg font-bold text-white">
                        {formatNumber(scans)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full justify-center text-xs"
                        onClick={() => handleCopyLink(cartel)}
                        icon={copiedId === cartel.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      >
                        {copiedId === cartel.id ? 'Copiado' : 'Copiar'}
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full justify-center text-xs"
                        onClick={() => setQrModalCartel(cartel)}
                        icon={<QrCode className="w-3.5 h-3.5 text-cyan-300" />}
                      >
                        Ver QR
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Comparativa de rendimiento real */}
          <Card className="p-6">
            <h3 className="font-display text-sm font-semibold text-white mb-2">
              Rendimiento por Canal Físico
            </h3>
            <p className="text-xs text-white/60 mb-4">
              Distribución de toques reales de clientes según el punto de contacto.
            </p>

            {totalScans === 0 ? (
              <div className="p-6 rounded-2xl bg-white/5 border border-white/10 text-center space-y-2">
                <p className="text-xs text-white/70">
                  Aún no se registraron toques en tus carteles físicos.
                </p>
                <p className="text-[11px] text-white/50">
                  Apoyá un celular con NFC o escaneá el QR con tu cámara para ver reflejado el primer toque en vivo.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {carteles.map((cartel) => {
                  const scans = cartel.scansCount || 0;
                  const pct = totalScans > 0 ? (scans / totalScans) * 100 : 0;
                  return (
                    <div key={cartel.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white truncate max-w-[200px]">
                          {cartel.name}
                        </span>
                        <span className="text-white/60 font-mono">
                          {formatNumber(scans)} toques ({Math.round(pct)}%)
                        </span>
                      </div>
                      <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="h-2.5 w-full rounded-full overflow-hidden" aria-label={`${Math.round(pct)} por ciento de interacciones`}>
                        <rect width="100" height="10" rx="5" fill="rgba(255,255,255,0.1)" />
                        <rect width={Math.max(4, pct)} height="10" rx="5" fill="var(--star)" />
                      </svg>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}

      {/* Modal para ver QR de un cartel real */}
      {qrModalCartel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div className="bg-[#141b29] border border-white/20 rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl text-center">
            <h3 className="font-headline text-base font-bold text-white">
              QR de {qrModalCartel.name}
            </h3>
            <p className="text-xs text-white/70 font-mono">
              {getShortUrlDisplay(qrModalCartel.shortCode)}
            </p>

            <div className="bg-white p-4 rounded-2xl mx-auto w-fit shadow-md">
              <QRPreview url={getShortUrl(qrModalCartel.shortCode)} size={200} plan={tenant?.plan==='pro'?'pro':'free'} />
            </div>

            <p className="text-[11px] text-white/60">
              Apunta con la cámara de cualquier teléfono para abrir Google Maps.
            </p>

            <Button
              variant="primary"
              size="sm"
              onClick={() => setQrModalCartel(null)}
              className="w-full bg-white text-slate-900 font-semibold"
            >
              Cerrar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
