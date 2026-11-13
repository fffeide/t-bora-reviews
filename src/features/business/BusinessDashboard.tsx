/**
 * Toque — Panel del Negocio (BusinessDashboard)
 * Rediseñado con la estética fiel Aurora Liquid Glass:
 * - Centro neurálgico con gran métrica editorial ("18 Escaneos hoy").
 * - Curva de onda SVG interactiva (Spline wave) con selector de días y desglose NFC vs QR.
 * - Tarjetas Liquid Glass laterales (Google Reviews real, Calibrador, Carteles en salón).
 * - Una sola alerta destacada en vidrio ámbar.
 * - 4 estados (cargando con esqueletos, vacío, error, éxito) + modo sin conexión.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../lib/authContext';
import { api, StatsSummary, Cartel, Alert, GoogleReviewsProfile } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { EmptyState } from '../../components/ui/EmptyState';
import { Dialog } from '../../components/ui/Dialog';
import { Input } from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';
import { formatNumber } from '../../lib/formatters';
import { BusinessOnboardingModal } from './BusinessOnboardingModal';
import { CartelDetailModal } from './CartelDetailModal';
import {
  Smartphone,
  QrCode,
  Sparkles,
  Layers,
  ArrowUpRight,
  AlertTriangle,
  SlidersHorizontal,
  ExternalLink,
  Star,
  CheckCircle2,
  HelpCircle,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Clock,
  TrendingUp,
  Radio,
  MapPin,
  Flame,
} from 'lucide-react';
import { Link } from 'react-router-dom';

interface CardConfig {
  id: 'scans_today' | 'scans_week' | 'active_carteles';
  label: string;
  visible: boolean;
}

const DEFAULT_CARDS: CardConfig[] = [
  { id: 'scans_today', label: 'Escaneos hoy', visible: true },
  { id: 'scans_week', label: 'Escaneos esta semana', visible: true },
  { id: 'active_carteles', label: 'Carteles activos', visible: true },
];

export const BusinessDashboard: React.FC = () => {
  const { tenant, user } = useAuth();
  const { success, error: toastError } = useToast();
  const businessId = tenant?.type === 'business' ? tenant.id : 'biz-esquina';

  // Modales
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isCustomizingCards, setIsCustomizingCards] = useState(false);
  const [cartelToInspect, setCartelToInspect] = useState<Cartel | null>(null);

  // Alerta descartada en sesión
  const [isAlertDismissed, setIsAlertDismissed] = useState(false);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(() => {
    return localStorage.getItem(`toque_onboarded_${businessId}`) === 'true';
  });

  // Disparar onboarding automático en bienvenida o primer acceso del usuario
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1' || (user && user.hasSeenOnboarding === false)) {
      setIsOnboardingOpen(true);
    }
  }, [user]);

  // Día activo seleccionado en el gráfico de ondas (0 a 6)
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6); // Último día (hoy)

  // Calibración de reseñas
  const [calibrationInput, setCalibrationInput] = useState('');
  const [calibrationFactor, setCalibrationFactor] = useState<number>(() => {
    const saved = localStorage.getItem(`toque_calibration_${businessId}`);
    return saved ? parseFloat(saved) : 10;
  });

  // Configuración de tarjetas
  const [cardsConfig, setCardsConfig] = useState<CardConfig[]>(() => {
    const saved = localStorage.getItem(`toque_cards_order_${businessId}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as CardConfig[];
        return parsed.map((card) => String(card.id) === 'potential_reviews' ? { ...card, id: 'scans_week', label: 'Escaneos esta semana' } : card);
      } catch {
        // fallback
      }
    }
    return DEFAULT_CARDS;
  });

  const handleSaveCardsConfig = (newConfig: CardConfig[]) => {
    setCardsConfig(newConfig);
    localStorage.setItem(`toque_cards_order_${businessId}`, JSON.stringify(newConfig));
  };

  const handleToggleCardVisibility = (id: string) => {
    const updated = cardsConfig.map((c) =>
      c.id === id ? { ...c, visible: !c.visible } : c
    );
    handleSaveCardsConfig(updated);
  };

  const handleMoveCard = (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= cardsConfig.length) return;
    const clone = [...cardsConfig];
    const [moved] = clone.splice(index, 1);
    clone.splice(newIndex, 0, moved);
    handleSaveCardsConfig(clone);
  };

  // 1. Estadísticas
  const {
    data: stats,
    isLoading: isLoadingStats,
    isError: isErrorStats,
    error: errorStats,
    refetch: refetchStats,
  } = useDataQuery<StatsSummary>({
    queryFn: () => api.getStats(businessId, 30),
  });

  // 2. Carteles
  const {
    data: carteles,
    refetch: refetchCarteles,
  } = useDataQuery<Cartel[]>({
    queryFn: () => api.listCarteles(businessId),
  });

  // 3. Ficha de Google
  const {
    data: googleProfile,
    refetch: refetchGoogle,
  } = useDataQuery<GoogleReviewsProfile>({
    queryFn: () => api.getGoogleReviewsProfile(businessId),
  });

  // 4. Alertas
  const {
    data: alerts,
  } = useDataQuery<Alert[]>({
    queryFn: () => api.listAlerts(tenant?.id || businessId),
  });

  const prominentAlert = useMemo(() => {
    if (isAlertDismissed || !alerts || alerts.length === 0) return null;
    return alerts.find(a => !a.read) || null;
  }, [alerts, isAlertDismissed]);

  const handleSaveCalibration = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(calibrationInput, 10);
    if (!isNaN(val) && val > 0 && stats) {
      const weeklyScans = stats.scansByDay.slice(-7).reduce((acc, d) => acc + d.total, 0);
      const newFactor = weeklyScans > 0 ? Math.max(3, Math.round(weeklyScans / val)) : 10;
      setCalibrationFactor(newFactor);
      localStorage.setItem(`toque_calibration_${businessId}`, newFactor.toString());
      success(
        'Estimación calibrada',
        `Ajustamos la fórmula a 1 reseña cada ~${newFactor} escaneos para tu negocio.`
      );
      setCalibrationInput('');
    }
  };

  // Vincular cartel por código corto o enlace de Google Maps
  const handleClaimCartel = async (inputVal: string) => {
    if (!inputVal.trim()) return;
    try {
      const res = await api.claimCartelesByGoogleMapsUrl(tenant?.id || businessId, inputVal.trim());
      if (res.claimedCount > 0) {
        success(
          '¡Cartel vinculado con éxito!',
          `Se asociaron ${res.claimedCount} cartel(es) a tu panel. Ya podés ver tus toques en tiempo real.`
        );
        refetchCarteles();
        refetchStats();
      } else {
        toastError(
          'No encontramos carteles pendientes',
          'Verificá que el código o el link de Google Maps coincida con el generado por el fabricante.'
        );
      }
    } catch (err) {
      toastError('Error al vincular', err instanceof Error ? err.message : 'Error inesperado');
    }
  };

  // Detección automática si ingresa con ?claim=TQ-xxxx o ?link=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const claimCode = params.get('claim') || params.get('codigo') || params.get('link');
    if (claimCode && (tenant?.id || businessId)) {
      handleClaimCartel(claimCode);
    }
  }, [tenant?.id, businessId]);

  if (isLoadingStats) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="w-48 h-8 rounded-xl bg-white/10" />
          <Skeleton className="w-32 h-10 rounded-full bg-white/10" />
        </div>
        <Skeleton className="h-96 rounded-3xl bg-white/10" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-44 rounded-3xl bg-white/10" />
          <Skeleton className="h-44 rounded-3xl bg-white/10" />
          <Skeleton className="h-44 rounded-3xl bg-white/10" />
        </div>
      </div>
    );
  }

  if (isErrorStats || !stats) {
    return (
      <div className="p-8">
        <ErrorState
          title="No pudimos cargar tus estadísticas"
          message={errorStats?.message}
          onRetry={refetchStats}
        />
      </div>
    );
  }

  if (stats.totalScans === 0 && (!carteles || carteles.length === 0)) {
    return (
      <EmptyState
        icon={<Smartphone className="w-8 h-8 text-white" />}
        title="Todavía no tenés carteles activos"
        description="Agregá tu primer cartel con NFC y QR para empezar a medir cuántos clientes llegan a tus reseñas en Google Maps."
        actionLabel="Crear mi primer cartel"
        onAction={() => window.location.assign('/carteles?crear=1')}
      />
    );
  }

  // Métricas
  const last7Days = (stats.scansByDay || []).slice(-7);
  const todayScans = last7Days[last7Days.length - 1]?.total || 0;
  const yesterdayScans = last7Days[last7Days.length - 2]?.total || 0;
  const todayTrend = yesterdayScans > 0
    ? `${todayScans >= yesterdayScans ? '+' : ''}${Math.round(((todayScans - yesterdayScans) / yesterdayScans) * 100)}% vs ayer`
    : todayScans > 0 ? 'Sin base de comparación' : 'Sin actividad hoy';

  const last7DaysScans = last7Days.reduce((acc, d) => acc + d.total, 0);
  const potentialReviewsThisWeek = Math.max(1, Math.round(last7DaysScans / calibrationFactor));
  const activeCartelesCount = stats.activeCartelesCount;
  const totalCartelesCount = carteles?.length || activeCartelesCount;

  // Curva de onda SVG interactiva (7 días)
  const maxDayVal = Math.max(...last7Days.map(d => d.total), 20);
  const wavePoints = last7Days.map((d, i) => {
    const x = 50 + (i * (700 / (last7Days.length - 1)));
    const y = 180 - ((d.total / maxDayVal) * 120);
    return { x, y, data: d, index: i };
  });

  // Generamos el path SVG cúbico suave
  const generateSmoothPath = (pts: typeof wavePoints) => {
    if (pts.length === 0) return '';
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cp1x = p0.x + (p1.x - p0.x) / 2;
      const cp1y = p0.y;
      const cp2x = p0.x + (p1.x - p0.x) / 2;
      const cp2y = p1.y;
      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p1.x} ${p1.y}`;
    }
    return d;
  };

  const smoothLinePath = generateSmoothPath(wavePoints);
  const smoothAreaPath = `${smoothLinePath} L ${wavePoints[wavePoints.length - 1]?.x || 750} 220 L 50 220 Z`;


  const activeDayData = last7Days[selectedDayIdx] || last7Days[last7Days.length - 1];
  const businessName = tenant?.name || 'tu comercio';
  const firstName = user?.name?.trim().split(/\s+/)[0];
  const chartMax = Math.max(...last7Days.map((day) => day.total), 1);

  return (
    <div className="tr-dashboard">
      <header className="tr-page-heading">
        <div>
          <p className="tr-eyebrow">TÁBORA REVIEWS</p>
          <h2>{firstName ? `¡Buenas, ${firstName}!` : '¡Bienvenido a tu panel!'}</h2>
          <p>Así viene <strong>{businessName}</strong> hoy.</p>
        </div>
        <div className="tr-heading-meta">
          <span className="tr-live-dot">Datos reales</span>
          <span>{activeCartelesCount} de {totalCartelesCount} carteles activos</span>
        </div>
      </header>

      {prominentAlert && (
        <section className="tr-alert" role="alert">
          <div><strong>{prominentAlert.title}</strong><p>{prominentAlert.message}</p></div>
          <div className="tr-inline-actions">
            {carteles?.[0] && <button type="button" className="tr-button" onClick={() => setCartelToInspect(carteles[0])}>Revisar cartel</button>}
            <button type="button" className="tr-button tr-button-quiet" onClick={() => { setIsAlertDismissed(true); void api.markAlertRead(prominentAlert.id); }}>Descartar</button>
          </div>
        </section>
      )}

      <section className="tr-hero-card">
        <div className="tr-hero-top">
          <div>
            <span className="tr-muted-label">Escaneos registrados hoy · {businessName}</span>
            <div className="tr-hero-number-row">
              <strong>{formatNumber(todayScans)}</strong>
              <span className="tr-trend">{todayTrend}</span>
            </div>
            <p>Toques registrados en tus carteles</p>
          </div>
          <div className="tr-hero-pills">
            <span>{googleProfile?.isConnected ? `Google · ${googleProfile.rating != null ? googleProfile.rating.toFixed(1) : 'Conectado'}` : 'Google sin conectar'}</span>
            <span>{last7DaysScans} toques en 7 días</span>
          </div>
        </div>
        <div className="tr-chart-heading"><div><h3>Toques por día</h3><p>Últimos siete días registrados.</p></div></div>
        <div className="tr-bar-chart" role="group" aria-label="Toques registrados durante los últimos siete días">
          {last7Days.map((day, index) => (
            <div className={index === selectedDayIdx ? 'tr-chart-day is-selected' : 'tr-chart-day'} key={day.date || index} onClick={() => setSelectedDayIdx(index)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelectedDayIdx(index); }}>
              <span className="tr-chart-value">{formatNumber(day.total)}</span>
              <i className={`tr-chart-bar tr-chart-bar-${Math.min(100, Math.max(5, Math.round((day.total / chartMax) * 20) * 5))}`} />
              <small>{day.date}</small>
            </div>
          ))}
        </div>
        {activeDayData && <p className="tr-chart-footnote">Día seleccionado: <strong>{activeDayData.date}</strong> · {formatNumber(activeDayData.total)} toques · QR {formatNumber(activeDayData.qr)} · NFC {formatNumber(activeDayData.nfc)}</p>}
      </section>

      <section className="tr-metric-grid" aria-label="Resumen de métricas de los últimos 30 días">
        <article className="tr-metric-card metric-indigo"><span>Escaneos · 30 días</span><strong>{formatNumber(stats.totalScans)}</strong><small>Todos tus carteles</small></article>
        <article className="tr-metric-card metric-cyan"><span>Escaneos por QR</span><strong>{formatNumber(stats.qrScans)}</strong><small>Últimos 30 días</small></article>
        <article className="tr-metric-card metric-green"><span>Escaneos por NFC</span><strong>{formatNumber(stats.nfcScans)}</strong><small>Últimos 30 días</small></article>
        <article className="tr-metric-card metric-amber"><span>Cartel más activo</span><strong className="tr-metric-name">{stats.topCarteles?.[0]?.name || 'Sin actividad'}</strong><small>{stats.topCarteles?.[0] ? `${formatNumber(stats.topCarteles[0].scans)} escaneos` : 'Cuando reciba toques, aparece acá'}</small></article>
      </section>

      <section className="tr-dashboard-grid">
        <article className="tr-panel-card">
          <div className="tr-panel-heading"><div><h3>Google Maps oficial</h3><p>Estado de la ficha vinculada.</p></div><span className={googleProfile?.isConnected ? 'tr-status is-ok' : 'tr-status'}>{googleProfile?.isConnected ? 'Conectada' : 'Sin conectar'}</span></div>
          {googleProfile?.isConnected ? (
            <div className="tr-google-rating"><strong>{googleProfile.rating != null ? googleProfile.rating.toFixed(1) : '—'}</strong><span>{googleProfile.reviewCount != null ? `${formatNumber(googleProfile.reviewCount)} opiniones` : 'Cantidad no disponible'}</span><p>{googleProfile.businessName}</p></div>
          ) : (
            <div className="tr-panel-empty"><p>Conectá tu ficha para consultar la calificación y cantidad de opiniones que informa Google.</p><button type="button" className="tr-button tr-button-primary" onClick={() => { void (async () => { try { if (!api.startGoogleBusinessOAuth) throw new Error('La conexión con Google no está disponible.'); const result = await api.startGoogleBusinessOAuth(); if (!result.authorizationUrl) throw new Error('Google no devolvió una dirección de autorización.'); window.location.assign(result.authorizationUrl); } catch (err) { toastError('No se pudo iniciar la conexión', err instanceof Error ? err.message : 'Error inesperado'); } })(); }}>Conectar ficha de Google <ExternalLink size={14} /></button></div>
          )}
        </article>

        <article className="tr-panel-card">
          <div className="tr-panel-heading"><div><h3>Rendimiento por cartel</h3><p>Actividad registrada en cada ubicación.</p></div><Link to="/carteles">Ver todos</Link></div>
          {carteles?.length ? carteles.slice(0, 4).map((cartel, index) => {
            const total = stats.topCarteles?.find((item) => item.name === cartel.name)?.scans ?? 0;
            return <button type="button" className="tr-cartel-row" key={cartel.id} onClick={() => setCartelToInspect(cartel)}><span className="tr-cartel-index">{index + 1}</span><span className="tr-cartel-info"><strong>{cartel.name}</strong><small>{cartel.locationDescription || 'Ubicación sin especificar'}</small></span><b>{formatNumber(total)}</b></button>;
          }) : <p className="tr-empty-copy">Todavía no hay carteles vinculados.</p>}
        </article>

        <article className="tr-panel-card">
          <div className="tr-panel-heading"><div><h3>Calibrar estimación</h3><p>Una referencia orientativa, no reseñas confirmadas.</p></div><Sparkles size={17} /></div>
          <form onSubmit={handleSaveCalibration} className="tr-calibration-form">
            <label htmlFor="tr-calibration">¿Cuántas reseñas reales sumaste esta semana?</label>
            <input id="tr-calibration" type="number" min="1" max="500" value={calibrationInput} onChange={(event) => setCalibrationInput(event.target.value)} placeholder="Ej. 14" />
            <small>Fórmula actual: {last7DaysScans} toques ÷ ~{calibrationFactor} = {potentialReviewsThisWeek} estimadas.</small>
            <button type="submit" className="tr-button" disabled={!calibrationInput}>Actualizar estimación</button>
          </form>
        </article>
      </section>

      {cartelToInspect && <CartelDetailModal isOpen={!!cartelToInspect} onClose={() => setCartelToInspect(null)} cartel={cartelToInspect} onCartelUpdated={() => { refetchCarteles(); refetchStats(); }} />}
      <BusinessOnboardingModal isOpen={isOnboardingOpen} onClose={() => setIsOnboardingOpen(false)} tenant={tenant} />
    </div>
  );
};
