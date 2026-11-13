import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/authContext';
import { api, StatsSummary, Cartel, Alert, GoogleReviewsProfile, WeeklyReportPreview, Scan } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Dialog } from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { formatNumber } from '../../lib/formatters';
import { useToast } from '../../components/ui/Toast';
import { hasProAccess } from '../../lib/planAccess';
import {
  Activity, ArrowUpRight, CheckCircle2, Circle, Clock, ExternalLink,
  QrCode, Radio, Sparkles, Star, Store, Zap,
} from 'lucide-react';

export const BusinessDashboard: React.FC = () => {
  const { tenant, user } = useAuth();
  const { success, error: toastError } = useToast();
  const businessId = tenant?.type === 'business' ? tenant.id : 'biz-esquina';
  const isPaidPlan = hasProAccess(tenant);
  const [range, setRange] = useState<7 | 30>(7);
  const [calibrationInput, setCalibrationInput] = useState('');
  const [calibrationFactor, setCalibrationFactor] = useState<number>(() => {
    if (typeof window === 'undefined') return 10;
    const saved = localStorage.getItem(`toque_calibration_${businessId}`);
    const parsed = Number(saved);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
  });
  const [activationCartel, setActivationCartel] = useState<Cartel | null>(null);
  const [activationName, setActivationName] = useState('');
  const [activationLocation, setActivationLocation] = useState('');
  const [isSavingActivation, setIsSavingActivation] = useState(false);

  const { data: stats, isLoading: loadingStats, isError: statsError, error: statsErrorInfo, refetch: refetchStats } =
    useDataQuery<StatsSummary>({ queryFn: () => api.getStats(businessId, range) });

  const { data: carteles, isLoading: loadingCarteles, refetch: refetchCarteles } =
    useDataQuery<Cartel[]>({ queryFn: () => api.listCarteles(businessId) });

  const { data: recentScans, isLoading: loadingActivity } = useDataQuery<Scan[]>({
    queryFn: () => api.listRecentScans(businessId, 8),
    enabled: isPaidPlan,
  });

  const { data: alerts, refetch: refetchAlerts } = useDataQuery<Alert[]>({
    queryFn: () => api.listAlerts(businessId),
    enabled: isPaidPlan,
  });

  const { data: googleProfile } = useDataQuery<GoogleReviewsProfile>({
    queryFn: () => api.getGoogleReviewsProfile(businessId),
    enabled: isPaidPlan,
  });

  const { data: weeklyPreview } = useDataQuery<WeeklyReportPreview>({
    queryFn: () => api.getWeeklyReportPreview(businessId),
    enabled: isPaidPlan,
  });

  const sourceDays = stats?.scansByDay || [];
  const chartDays = Array.from({ length: range }, (_, index) => {
    const date = new Date(Date.now() - (range - 1 - index) * 86400000).toISOString().slice(0, 10);
    const total = sourceDays.find((day) => day.date === date)?.total || 0;
    return { date, total, label: new Date(`${date}T00:00:00Z`).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' }) };
  });
  const maxScans = Math.max(1, ...chartDays.map((day) => day.total));
  const todayScans = chartDays[chartDays.length - 1]?.total || 0;
  const last7DaysScans = chartDays.slice(-7).reduce((total, day) => total + day.total, 0);
  const potentialReviewsThisWeek = Math.round(last7DaysScans / calibrationFactor);
  const previousScans = chartDays[chartDays.length - 2]?.total || 0;
  const trend = previousScans > 0 ? Math.round(((todayScans - previousScans) / previousScans) * 100) : null;
  const qrPercent = stats && stats.totalScans > 0 ? Math.round((stats.qrScans / stats.totalScans) * 100) : 0;
  const lifetimeScans = carteles?.reduce((total, cartel) => total + Number(cartel.scansCount || 0), 0) || 0;
  const firstName = (user?.name || 'bienvenido').trim().split(/\s+/)[0];

  const recentActivity = useMemo(() => {
    if (!recentScans || !carteles) return [];
    return recentScans.map((scan) => ({
      ...scan,
      cartelName: carteles.find((cartel) => cartel.id === scan.cartelId)?.name || 'Cartel',
    }));
  }, [recentScans, carteles]);

  const prominentAlert = isPaidPlan ? alerts?.find((alert) => !alert.read && alert.type !== 'first_scan') : undefined;

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('activation') !== '1' || !carteles) return;
    const pending = carteles.find((cartel) => cartel.name === 'Nuevo cartel') || carteles.find((cartel) => !cartel.name?.trim() || !cartel.locationDescription?.trim());
    if (!pending) {
      window.history.replaceState(null, '', window.location.pathname);
      return;
    }
    setActivationCartel(pending);
    setActivationName(pending.name === 'Nuevo cartel' ? '' : pending.name);
    setActivationLocation(pending.locationDescription || '');
  }, [carteles]);

  const handleSaveCalibration = (event: React.FormEvent) => {
    event.preventDefault();
    const realReviews = Number.parseInt(calibrationInput, 10);
    if (!Number.isFinite(realReviews) || realReviews <= 0) return;
    const weeklyScans = chartDays.slice(-7).reduce((total, day) => total + day.total, 0);
    const nextFactor = weeklyScans > 0 ? Math.max(3, Math.round(weeklyScans / realReviews)) : 10;
    setCalibrationFactor(nextFactor);
    localStorage.setItem(`toque_calibration_${businessId}`, String(nextFactor));
    success('Estimación calibrada', `Ajustamos la referencia a 1 reseña cada ~${nextFactor} toques.`);
    setCalibrationInput('');
  };

  const saveActivationDetails = async () => {
    if (!activationCartel || !activationName.trim() || !activationLocation.trim()) return;
    setIsSavingActivation(true);
    try {
      await api.updateCartel(activationCartel.id, {
        name: activationName.trim(),
        locationDescription: activationLocation.trim(),
      });
      success('Cartel activado', 'El cartel ya quedó identificado y vinculado a tu negocio.');
      setActivationCartel(null);
      window.history.replaceState(null, '', window.location.pathname);
      await refetchCarteles();
    } catch (err) {
      toastError('No pudimos guardar los datos', err instanceof Error ? err.message : 'Intentá nuevamente.');
    } finally {
      setIsSavingActivation(false);
    }
  };

  const connectGoogle = async () => {
    try {
      if (!api.startGoogleBusinessOAuth) throw new Error('La conexión con Google no está disponible.');
      const result = await api.startGoogleBusinessOAuth();
      if (!result.authorizationUrl) throw new Error('Google no devolvió una dirección de autorización.');
      window.location.assign(result.authorizationUrl);
    } catch (err) {
      toastError('No se pudo conectar Google', err instanceof Error ? err.message : 'Intentá nuevamente.');
    }
  };

  if (loadingStats) {
    return <div className="prototype-dashboard space-y-4">
      <Skeleton className="h-20 rounded-2xl" />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">{[1,2,3,4].map((item) => <Skeleton key={item} className="h-36 rounded-2xl" />)}</div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>;
  }

  if (statsError || !stats) {
    return <ErrorState title="No pudimos cargar tus estadísticas" message={statsErrorInfo?.message} onRetry={refetchStats} />;
  }

  const milestones = [
    { threshold: 1, title: 'Tu primer toque', detail: 'La primera interacción de tu cartel.' },
    { threshold: 100, title: '100 toques', detail: 'Cien interacciones registradas.' },
    { threshold: 500, title: '500 toques', detail: 'Tu negocio ya suma medio millar.' },
    { threshold: 1000, title: '1.000 toques', detail: 'Mil oportunidades de conectar.' },
  ];

  return (
    <div className="prototype-dashboard space-y-4">
      <div className="prototype-page-heading">
        <div>
          <p className="prototype-eyebrow">TÁBORA REVIEWS · PANEL DE NEGOCIO</p>
          <h1>¡Buenas, {firstName}!</h1>
          <p>Así viene {tenant?.name || 'tu comercio'} en los últimos {range} días.</p>
        </div>
        <div className="prototype-heading-actions">
          <span className="prototype-live-dot"><span /> Datos reales</span>
          <Link to="/carteles" className="prototype-primary-link"><QrCode className="w-4 h-4" /> Mis carteles</Link>
        </div>
      </div>

      {prominentAlert && (
        <div className="prototype-alert" role="status">
          <div><strong>{prominentAlert.title}</strong><p>{prominentAlert.message}</p></div>
          <button type="button" onClick={() => void api.markAlertRead(prominentAlert.id).then(refetchAlerts)}>Entendido</button>
        </div>
      )}

      <section className="prototype-kpi-grid" aria-label="Indicadores principales">
        <div className="prototype-kpi" style={{'--metric-color':'#bec8ff'} as React.CSSProperties}>
          <span className="prototype-kpi-icon"><Zap className="w-4 h-4" /></span>
          <span>Toques al cartel</span>
          <strong>{formatNumber(stats.totalScans)}</strong>
          <small>Últimos {range} días</small>
        </div>
        <div className="prototype-kpi" style={{'--metric-color':'#f5b942'} as React.CSSProperties}>
          <span className="prototype-kpi-icon"><Star className="w-4 h-4" /></span>
          <span>Aperturas a Google</span>
          <strong>{formatNumber(stats.totalScans)}</strong>
          <small>Aperturas hacia Google</small>
        </div>
        <div className="prototype-kpi" style={{'--metric-color':'#2fb36a'} as React.CSSProperties}>
          <span className="prototype-kpi-icon"><Radio className="w-4 h-4" /></span>
          <span>Carteles activos</span>
          <strong>{formatNumber(stats.activeCartelesCount)}</strong>
          <small>De {formatNumber(carteles?.length || 0)} carteles registrados</small>
        </div>
        <div className="prototype-kpi" style={{'--metric-color':'#5ed3e6'} as React.CSSProperties}>
          <span className="prototype-kpi-icon"><Activity className="w-4 h-4" /></span>
          <span>Actividad de hoy</span>
          <strong>{formatNumber(todayScans)}</strong>
          <small>{trend === null ? 'Sin comparación previa' : `${trend > 0 ? '+' : ''}${trend}% vs. día anterior`}</small>
        </div>
      </section>

      <div className="prototype-range-tabs" aria-label="Período de estadísticas">
        {[7, 30].map((value) => <button key={value} type="button" className={range === value ? 'is-active' : ''} onClick={() => setRange(value as 7 | 30)}>Últimos {value} días</button>)}
      </div>

      <div className="prototype-dashboard-grid">
        <Card className="prototype-panel prototype-chart-panel">
          <div className="prototype-panel-heading"><div><h2>Toques por día</h2><p>Interacciones reales registradas en tus carteles.</p></div><span className="prototype-live-dot"><span /> En vivo</span></div>
          <div className="prototype-bars" role="img" aria-label={`Gráfico de ${days.length} días de actividad`}>
            {chartDays.map((day, index) => <div className="prototype-bar-column" key={`${day.date}-${index}`} title={`${day.date}: ${day.total} toques`}>
              <strong>{day.total > 0 ? formatNumber(day.total) : ''}</strong>
              <i style={{height:`${Math.max(day.total > 0 ? 5 : 1, day.total / maxScans * 100)}%`}} />
              <small>{range === 7 || index % 5 === 0 ? day.label : ''}</small>
            </div>)}
          </div>
        </Card>

        <Card className="prototype-panel prototype-channel-panel">
          <div className="prototype-panel-heading"><div><h2>Cómo llegan</h2><p>Distribución por canal de acceso.</p></div></div>
          <div className="prototype-donut" style={{background:`conic-gradient(#bec8ff 0 ${qrPercent}%, #5ed3e6 ${qrPercent}% 100%)`}}>
            <span>{stats.totalScans ? `${qrPercent}%` : '—'}</span>
          </div>
          <div className="prototype-legend">
            <div><i className="prototype-legend-qr" /> QR <strong>{formatNumber(stats.qrScans)}</strong></div>
            <div><i className="prototype-legend-nfc" /> NFC <strong>{formatNumber(stats.nfcScans)}</strong></div>
          </div>
          <p className="prototype-note">Un toque no confirma que se haya publicado una reseña. Medimos aperturas hacia la ficha de Google.</p>
        </Card>
      </div>

      <div className="prototype-dashboard-grid">
        <Card className="prototype-panel">
          <div className="prototype-panel-heading"><div><h2>Rendimiento por cartel</h2><p>Los carteles que más interacciones recibieron.</p></div><Link to="/carteles">Ver todos <ArrowUpRight className="w-3.5 h-3.5" /></Link></div>
          {loadingCarteles ? <Skeleton className="h-36 rounded-xl" /> : stats.topCarteles.length === 0 ? <div className="prototype-empty"><QrCode className="w-7 h-7" /><strong>Todavía no hay actividad</strong><p>Cuando tus carteles reciban toques, vas a ver el rendimiento acá.</p></div> : <div className="prototype-ranking">
            {stats.topCarteles.slice(0,5).map((cartel,index) => {
              const percent = Math.round((cartel.scans / Math.max(1,stats.topCarteles[0].scans)) * 100);
              return <div className="prototype-rank-row" key={cartel.cartelId}>
                <span className="prototype-rank-number">{index+1}</span>
                <div className="prototype-rank-content"><div><strong>{cartel.name}</strong><small>{formatNumber(cartel.scans)} toques · QR {formatNumber(cartel.qr)} · NFC {formatNumber(cartel.nfc)}</small></div><div className="prototype-progress"><i style={{width:`${percent}%`}} /></div></div>
              </div>;
            })}
          </div>}
        </Card>

        <Card className="prototype-panel">
          <div className="prototype-panel-heading"><div><h2>Logros</h2><p>Hitos acumulados con actividad real de tus carteles.</p></div><Sparkles className="w-4 h-4 text-[#bec8ff]" /></div>
          <div className="prototype-milestones">
            {milestones.map((milestone) => {
              const unlocked = lifetimeScans >= milestone.threshold;
              const progress = Math.min(100, Math.round(lifetimeScans / milestone.threshold * 100));
              return <div className={`prototype-milestone ${unlocked ? 'is-unlocked' : ''}`} key={milestone.threshold}>
                {unlocked ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                <div><strong>{milestone.title}</strong><small>{unlocked ? 'Desbloqueado' : milestone.detail}</small>{!unlocked && <div className="prototype-progress"><i style={{width:`${progress}%`}} /></div>}</div>
              </div>;
            })}
          </div>
          <p className="prototype-note">Los hitos no otorgan descuentos automáticos. Los beneficios se anunciarán cuando sus condiciones estén definidas.</p>
        </Card>
      </div>

      {isPaidPlan && (
        <>
          <div className="prototype-dashboard-grid">
            <Card className="prototype-panel">
              <div className="prototype-panel-heading"><div><h2>Actividad reciente</h2><p>Últimas interacciones registradas.</p></div><span className="prototype-live-dot"><span /> En vivo</span></div>
              {loadingActivity ? <Skeleton className="h-32 rounded-xl" /> : recentActivity.length === 0 ? <div className="prototype-empty"><Clock className="w-6 h-6" /><strong>Sin actividad reciente</strong></div> : <div className="prototype-activity-list">
                {recentActivity.map((scan) => <div className="prototype-activity-row" key={scan.id}><span className="prototype-activity-dot" /><div><strong>{scan.cartelName}</strong><small>{scan.channel.toUpperCase()} · {new Date(scan.timestamp).toLocaleString('es-AR')}</small></div></div>)}
              </div>}
            </Card>
            <Card className="prototype-panel">
              <div className="prototype-panel-heading"><div><h2>Resumen semanal</h2><p>{weeklyPreview?.period || 'Últimos 7 días'}</p></div><Sparkles className="w-4 h-4 text-[#bec8ff]" /></div>
              {weeklyPreview ? <div className="prototype-weekly-summary"><p>{weeklyPreview.line1}</p><p>{weeklyPreview.line2}</p><p>{weeklyPreview.line3}</p><div><strong>Una idea para esta semana</strong><span>{weeklyPreview.suggestedAction}</span></div></div> : <Skeleton className="h-32 rounded-xl" />}
            </Card>
          </div>
          <Card className="prototype-panel prototype-calibration-card">
            <div className="prototype-panel-heading">
              <div><h2><Sparkles className="inline w-4 h-4 mr-2 text-[#bec8ff]" />Calibrar estimación</h2><p>Una referencia orientativa, no un conteo de reseñas confirmadas</p></div>
              <span className="prototype-live-dot"><span />Ajustable</span>
            </div>
            <p className="text-xs text-white/70 leading-relaxed">Ingresá cuántas opiniones reales sumaste esta semana para ajustar la relación entre toques y reseñas.</p>
            <form onSubmit={handleSaveCalibration} className="mt-4 flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1"><Input label="Reseñas reales de esta semana" type="number" min="1" max="500" value={calibrationInput} onChange={(event) => setCalibrationInput(event.target.value)} placeholder="Ej. 14" helperText={`Fórmula: ${last7DaysScans} toques ÷ ~${calibrationFactor} = ${potentialReviewsThisWeek} estimadas`} /></div>
              <Button type="submit" variant="secondary" size="sm" disabled={!calibrationInput}>Calibrar fórmula</Button>
            </form>
            <p className="prototype-note"><strong>Transparencia:</strong> Tábora mide aperturas del enlace. No confirma si una persona publicó una reseña.</p>
          </Card>
          <Card className="prototype-panel prototype-google-panel">
            <div><span className="prototype-eyebrow">INTEGRACIÓN PRO</span><h2>Perfil de Empresa en Google</h2><p>{googleProfile?.isConnected ? `${googleProfile.businessName || tenant?.name} · ${googleProfile.rating != null ? googleProfile.rating.toFixed(1) + ' estrellas' : 'Conectado'} · ${googleProfile.reviewCount ?? '—'} reseñas` : 'Conectá tu ficha para consultar la calificación y el total de reseñas desde Tábora.'}</p></div>
            {!googleProfile?.isConnected && <Button onClick={() => void connectGoogle()} variant="primary" icon={<ExternalLink className="w-4 h-4" />}>Conectar Google</Button>}
          </Card>
        </>
      )}

      {!isPaidPlan && (
        <div className="prototype-plan-note"><div><strong>Tu panel gratuito está activo.</strong><p>Las estadísticas principales y los carteles siguen funcionando. El equipo, la actividad, los resúmenes y la integración con Google forman parte del plan Pro.</p></div><Link to="/precios">Conocer el plan Pro <ArrowUpRight className="w-3.5 h-3.5" /></Link></div>
      )}

      {(!carteles || carteles.length === 0) && (
        <Card className="prototype-panel prototype-first-cartel">
          <div><h2>Tu primer cartel está en camino</h2><p>Cuando el fabricante te envíe el enlace de activación, el cartel va a quedar asociado a esta cuenta y aparecerá acá.</p></div>
          <Store className="w-8 h-8" />
        </Card>
      )}
      <Dialog
        isOpen={!!activationCartel}
        onClose={() => setActivationCartel(null)}
        title="Terminá de activar tu cartel"
        description="El fabricante ya lo vinculó a tu cuenta. Solo falta identificarlo."
        size="sm"
      >
        <div className="space-y-4 pt-2">
          <label className="block space-y-1.5 text-xs font-semibold text-white">
            Nombre del cartel
            <input value={activationName} onChange={(event) => setActivationName(event.target.value)} maxLength={100} required placeholder="Ej. Mostrador, Mesa 4, Caja" className="w-full rounded-xl bg-black border border-white/20 px-3.5 py-3 text-white placeholder-white/35" />
          </label>
          <label className="block space-y-1.5 text-xs font-semibold text-white">
            ¿Dónde está ubicado?
            <input value={activationLocation} onChange={(event) => setActivationLocation(event.target.value)} maxLength={160} required placeholder="Ej. En la entrada, junto a la caja" className="w-full rounded-xl bg-black border border-white/20 px-3.5 py-3 text-white placeholder-white/35" />
          </label>
          <Button className="w-full" onClick={() => void saveActivationDetails()} disabled={!activationName.trim() || !activationLocation.trim() || isSavingActivation} isLoading={isSavingActivation}>Guardar y activar</Button>
        </div>
      </Dialog>
    </div>
  );
};
