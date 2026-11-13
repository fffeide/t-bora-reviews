import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, ExternalLink, Layers,
  QrCode, ScanLine, Smartphone, Sparkles, Star
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { api, StatsSummary, Cartel, Alert, GoogleReviewsProfile } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../lib/formatters';
import { KpiTile } from '../../components/ui/KpiTile';
import { BusinessOnboardingModal } from './BusinessOnboardingModal';
import { CartelDetailModal } from './CartelDetailModal';

export const BusinessDashboard: React.FC = () => {
  const { tenant, user } = useAuth();
  const { success, error: toastError } = useToast();
  const businessId = tenant?.type === 'business' ? tenant.id : 'biz-esquina';
  const isProPlan = tenant?.plan === 'pro';

  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [cartelToInspect, setCartelToInspect] = useState<Cartel | null>(null);
  const [calibrationInput, setCalibrationInput] = useState('');
  const [calibrationFactor, setCalibrationFactor] = useState<number>(() => {
    const saved = localStorage.getItem('toque_calibration_' + businessId);
    return saved ? parseFloat(saved) : 10;
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1' || (user && user.hasSeenOnboarding === false)) {
      setIsOnboardingOpen(true);
    }
  }, [user]);

  const {
    data: stats,
    isLoading: isLoadingStats,
    isError: isErrorStats,
    error: errorStats,
    refetch: refetchStats,
  } = useDataQuery<StatsSummary>({
    queryFn: () => api.getStats(businessId, 30),
  });

  const { data: carteles, refetch: refetchCarteles } = useDataQuery<Cartel[]>({
    queryFn: () => api.listCarteles(businessId),
  });

  const { data: googleProfile } = useDataQuery<GoogleReviewsProfile>({
    queryFn: () => isProPlan ? api.getGoogleReviewsProfile(businessId) : Promise.resolve({ isConnected: false }),
  });

  const { data: alerts } = useDataQuery<Alert[]>({
    queryFn: () => isProPlan ? api.listAlerts(tenant?.id || businessId) : Promise.resolve([]),
  });

  const prominentAlert = useMemo(
    () => alerts?.find((alert) => !alert.read) || null,
    [alerts]
  );

  const handleClaimCartel = async (inputValue: string) => {
    if (!inputValue.trim()) return;
    try {
      const result = await api.claimCartelesByGoogleMapsUrl(tenant?.id || businessId, inputValue.trim());
      if (result.claimedCount > 0) {
        success('¡Cartel vinculado con éxito!', 'Ya podés ver sus toques desde este panel.');
        await Promise.all([refetchCarteles(), refetchStats()]);
      } else {
        toastError('No encontramos carteles pendientes', 'El enlace recibido no coincide con un cartel pendiente de vinculación.');
      }
    } catch (err) {
      toastError('Error al vincular', err instanceof Error ? err.message : 'Error inesperado');
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const claimToken = params.get('claim') || params.get('codigo') || params.get('link');
    if (claimToken && tenant?.id) void handleClaimCartel(claimToken);
  }, [tenant?.id]);

  const handleSaveCalibration = (event: React.FormEvent) => {
    event.preventDefault();
    const reviews = Number.parseInt(calibrationInput, 10);
    if (!Number.isFinite(reviews) || reviews <= 0 || !stats) return;
    const weeklyScans = (stats.scansByDay || []).slice(-7).reduce((sum, day) => sum + day.total, 0);
    const nextFactor = weeklyScans > 0 ? Math.max(3, Math.round(weeklyScans / reviews)) : 10;
    setCalibrationFactor(nextFactor);
    localStorage.setItem('toque_calibration_' + businessId, String(nextFactor));
    success('Estimación calibrada', 'La referencia se ajustó a aproximadamente 1 reseña cada ' + nextFactor + ' toques.');
    setCalibrationInput('');
  };

  if (isLoadingStats) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 rounded-xl bg-[#111113] animate-pulse" />
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-36 rounded-[22px] bg-[#111113]" />)}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <Skeleton className="h-64 rounded-[22px] bg-[#111113]" />
          <Skeleton className="h-64 rounded-[22px] bg-[#111113]" />
        </div>
      </div>
    );
  }

  if (isErrorStats || !stats) {
    return (
      <div className="py-10">
        <ErrorState title="No pudimos cargar tus estadísticas" message={errorStats?.message} onRetry={refetchStats} />
      </div>
    );
  }

  if (stats.totalScans === 0 && (!carteles || carteles.length === 0)) {
    return (
      <EmptyState
        icon={<Smartphone className="w-8 h-8 text-[#bec8ff]" />}
        title="Todavía no tenés carteles activos"
        description="Cuando vincules tu primer cartel QR o NFC, acá vas a ver los toques y el rendimiento de tu comercio."
        actionLabel="Ver mis carteles"
        onAction={() => window.location.assign('/carteles')}
      />
    );
  }

  const days = (stats.scansByDay || []).slice(-7);
  const maxScans = Math.max(1, ...days.map((day) => day.total));
  const qrShare = stats.totalScans > 0 ? Math.round((stats.qrScans / stats.totalScans) * 100) : 0;
  const nfcShare = stats.totalScans > 0 ? Math.max(0, 100 - qrShare) : 0;
  const topCarteles = stats.topCarteles || [];
  const topCartelesMax = Math.max(1, ...topCarteles.map((cartel) => cartel.scans));
  const activeCarteles = (carteles || []).filter((cartel) => cartel.status === 'active');
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'bienvenido';
  const estimatedReviews = Math.max(0, Math.round(days.reduce((sum, day) => sum + day.total, 0) / Math.max(1, calibrationFactor)));

  return (
    <div className="pm-dashboard space-y-4 sm:space-y-5">
      <div className="pm-page-heading">
        <div>
          <p className="pm-eyebrow">TÁBORA REVIEWS</p>
          <h1>¡Buenas, {firstName}!</h1>
          <p>Así viene <strong>{tenant?.name || 'tu comercio'}</strong> hoy.</p>
        </div>
        <span className="pm-period-label">Últimos 30 días</span>
      </div>

      <section className="pm-kpi-grid" aria-label="Indicadores de los últimos 30 días">
        <KpiTile label="Toques al cartel" value={formatNumber(stats.totalScans)} hint="Escaneos QR y NFC" icon={ScanLine} tint="violet" />
        <KpiTile label="Escaneos QR" value={formatNumber(stats.qrScans)} hint="Últimos 30 días" icon={QrCode} tint="cyan" />
        <KpiTile label="Escaneos NFC" value={formatNumber(stats.nfcScans)} hint="Últimos 30 días" icon={Smartphone} tint="green" />
        <KpiTile label="Carteles activos" value={formatNumber(stats.activeCartelesCount)} hint="En tu comercio" icon={Layers} tint="amber" />
      </section>

      {prominentAlert && (
        <section className="pm-alert" role="alert">
          <span className="pm-alert-icon"><AlertTriangle /></span>
          <div className="min-w-0 flex-1">
            <strong>{prominentAlert.title}</strong>
            <p>{prominentAlert.message}</p>
          </div>
          <button type="button" onClick={() => { void api.markAlertRead(prominentAlert.id); }} className="pm-text-action">Marcar leída</button>
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-3">
        <section className="pm-card">
          <div className="pm-card-heading">
            <div>
              <h2>Toques por día</h2>
              <p>Actividad registrada en tus carteles durante los últimos siete días.</p>
            </div>
            <span className="pm-live-dot">Datos reales</span>
          </div>
          <div className="pm-chart-svg-wrap">
            <svg className="pm-chart-svg" viewBox="0 0 700 150" preserveAspectRatio="none" role="img" aria-label="Escaneos por día">
              {days.map((day, index) => {
                const slot = 700 / Math.max(1, days.length);
                const height = Math.max(3, (day.total / maxScans) * 118);
                return <rect key={day.date + '-' + index} x={slot * index + slot * 0.2} y={132 - height} width={slot * 0.6} height={height} rx="5" className="pm-chart-bar" />;
              })}
            </svg>
          </div>
          <div className="pm-chart-labels">{days.map((day, index) => <small key={day.date + '-label-' + index}>{day.date}</small>)}</div>
        </section>

        <section className="pm-card">
          <div className="pm-card-heading">
            <div>
              <h2>Cómo llegan</h2>
              <p>Distribución de los escaneos por tecnología.</p>
            </div>
          </div>
          <div className="pm-donut-wrap">
            <svg className="pm-donut-svg" viewBox="0 0 160 160" role="img" aria-label={'QR ' + qrShare + ' por ciento; NFC ' + nfcShare + ' por ciento'}>
              <circle cx="80" cy="80" r="54" fill="none" stroke={stats.totalScans > 0 ? "#5ed3e6" : "#343438"} strokeWidth="18" />
              {stats.totalScans > 0 && <circle cx="80" cy="80" r="54" fill="none" stroke="#bec8ff" strokeWidth="18" strokeLinecap="butt" strokeDasharray={(qrShare / 100) * 339.292 + ' 339.292'} transform="rotate(-90 80 80)" />}
              <text x="80" y="87" textAnchor="middle" className="pm-donut-label">{qrShare}%</text>
            </svg>
            <div className="pm-legend">
              <div><i className="pm-legend-qr" /><span>QR</span><strong>{formatNumber(stats.qrScans)} · {qrShare}%</strong></div>
              <div><i className="pm-legend-nfc" /><span>NFC</span><strong>{formatNumber(stats.nfcScans)} · {nfcShare}%</strong></div>
            </div>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <section className="pm-card">
          <div className="pm-card-heading">
            <div>
              <h2>Rendimiento por cartel</h2>
              <p>Qué carteles recibieron más escaneos en el período.</p>
            </div>
            <Link to="/carteles" className="pm-text-action">Ver todos <ArrowUpRight /></Link>
          </div>
          {topCarteles.length === 0 ? (
            <p className="pm-empty-note">Todavía no hay escaneos registrados.</p>
          ) : (
            <div className="pm-performance-list">
              {topCarteles.slice(0, 5).map((cartel, index) => (
                <div className="pm-performance-item" key={cartel.cartelId}>
                  <div className="pm-performance-title">
                    <span>{cartel.name}</span>
                    <strong>{formatNumber(cartel.scans)}</strong>
                  </div>
                  <svg className="pm-progress" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
                    <rect x="0" y="0" width="100" height="8" rx="4" className="pm-progress-track" />
                    <rect x="0" y="0" width={(cartel.scans / topCartelesMax) * 100} height="8" rx="4" className={'pm-progress-fill pm-progress-fill-' + (index % 5)} />
                  </svg>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="pm-card">
          <div className="pm-card-heading">
            <div>
              <h2>Tus carteles</h2>
              <p>{activeCarteles.length} activos de {(carteles || []).length} en total.</p>
            </div>
            <Link to="/carteles" className="pm-text-action">Administrar <ArrowUpRight /></Link>
          </div>
          {(carteles || []).length === 0 ? (
            <p className="pm-empty-note">Todavía no tenés carteles vinculados.</p>
          ) : (
            <div className="pm-list">
              {(carteles || []).slice(0, 4).map((cartel) => (
                <button type="button" className="pm-list-row" key={cartel.id} onClick={() => setCartelToInspect(cartel)}>
                  <span className="pm-list-icon"><QrCode /></span>
                  <span className="pm-list-copy"><strong>{cartel.name}</strong><small>{cartel.locationDescription || 'Ubicación sin especificar'}</small></span>
                  <span className={'pm-status ' + (cartel.status === 'active' ? 'is-active' : 'is-inactive')}>{cartel.status === 'active' ? 'Activo' : cartel.status === 'inactive' ? 'Pausado' : cartel.status === 'replaced' ? 'Reemplazado' : 'En papelera'}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <section className="pm-card">
          <div className="pm-card-heading">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-[#f5b942]" />
              <h2>Google Business Profile</h2>
            </div>
            {!isProPlan ? <span className="pm-status is-locked">Plan Pro</span> : googleProfile?.isConnected ? <span className="pm-status is-active">Conectado</span> : <span className="pm-status is-inactive">Sin conectar</span>}
          </div>
          {!isProPlan ? (
            <div className="pm-feature-copy">
              <p>Conectá tu ficha de Google y consultá la evolución de tu reputación con el plan Pro.</p>
              <Link to="/precios" className="pm-primary-link">Conocer el plan Pro <ArrowUpRight /></Link>
            </div>
          ) : googleProfile?.isConnected ? (
            <div className="pm-google-summary">
              <strong>{googleProfile.rating != null ? googleProfile.rating.toFixed(1) : '—'}</strong>
              <div>
                <div className="flex items-center gap-1 text-[#f5b942]">{[1, 2, 3, 4, 5].map((star) => <Star key={star} className="w-3.5 h-3.5 fill-current" />)}</div>
                <small>{googleProfile.reviewCount != null ? formatNumber(googleProfile.reviewCount) + ' opiniones' : 'Cantidad no disponible'}</small>
              </div>
              {googleProfile.businessName && <p>Ficha: {googleProfile.businessName}</p>}
            </div>
          ) : (
            <div className="pm-feature-copy">
              <p>Vinculá tu ficha para consultar la calificación y la cantidad de opiniones de Google.</p>
              <Button
                variant="primary"
                onClick={() => {
                  void (async () => {
                    try {
                      if (!api.startGoogleBusinessOAuth) throw new Error('La conexión con Google no está disponible.');
                      const result = await api.startGoogleBusinessOAuth();
                      if (!result.authorizationUrl) throw new Error('Google no devolvió una dirección de autorización.');
                      window.location.assign(result.authorizationUrl);
                    } catch (err) {
                      toastError('No se pudo iniciar la conexión', err instanceof Error ? err.message : 'Error inesperado');
                    }
                  })();
                }}
                icon={<ExternalLink className="w-4 h-4" />}
              >
                Conectar Google
              </Button>
            </div>
          )}
        </section>

        <section className="pm-card">
          <div className="pm-card-heading">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#bec8ff]" />
              <h2>Estimación orientativa</h2>
            </div>
            <span className="pm-status is-neutral">No es un dato de Google</span>
          </div>
          <p className="pm-card-description">Podés ajustar la referencia con la cantidad de reseñas que realmente sumaste. No representa reseñas verificadas ni publicadas por Google.</p>
          <form onSubmit={handleSaveCalibration} className="pm-calibration-form">
            <label htmlFor="pm-calibration">¿Cuántas reseñas sumaste esta semana?</label>
            <div className="flex gap-2">
              <Input id="pm-calibration" type="number" min="1" max="500" value={calibrationInput} onChange={(event) => setCalibrationInput(event.target.value)} placeholder="Ej. 8" />
              <Button type="submit" variant="secondary" size="sm" disabled={!calibrationInput}>Ajustar</Button>
            </div>
            <small>Referencia actual: aproximadamente 1 cada {calibrationFactor} toques · {estimatedReviews} estimadas esta semana.</small>
          </form>
        </section>
      </div>

      {cartelToInspect && (
        <CartelDetailModal
          isOpen={!!cartelToInspect}
          onClose={() => setCartelToInspect(null)}
          cartel={cartelToInspect}
          onCartelUpdated={() => { void refetchCarteles(); void refetchStats(); }}
        />
      )}

      <BusinessOnboardingModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        tenant={tenant}
      />
    </div>
  );
};

export default BusinessDashboard;
