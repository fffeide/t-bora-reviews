import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Layers, QrCode, ScanLine, Smartphone } from 'lucide-react';
import type { StatsSummary } from '../../api';

export type KpiTint = 'violet' | 'cyan' | 'green' | 'amber';

interface KpiTileProps {
  label: string;
  value: React.ReactNode;
  hint: string;
  icon: LucideIcon;
  tint: KpiTint;
}

export const KpiTile: React.FC<KpiTileProps> = ({ label, value, hint, icon: Icon, tint }) => (
  <article className={`pm-kpi pm-kpi--${tint}`}>
    <span className="pm-kpi-icon"><Icon aria-hidden="true" /></span>
    <span className="pm-kpi-label">{label}</span>
    <strong className="pm-kpi-value">{value}</strong>
    <small className="pm-kpi-hint">{hint}</small>
  </article>
);

export const ReviewsKpiRow: React.FC<{ summary: StatsSummary }> = ({ summary }) => (
  <section className="pm-kpi-grid" aria-label="Métricas básicas de carteles">
    <KpiTile label="Escaneos totales" value={summary.totalScans} hint="Últimos 30 días" icon={ScanLine} tint="violet" />
    <KpiTile label="Escaneos QR" value={summary.qrScans} hint="Últimos 30 días" icon={QrCode} tint="cyan" />
    <KpiTile label="Escaneos NFC" value={summary.nfcScans} hint="Últimos 30 días" icon={Smartphone} tint="green" />
    <KpiTile label="Carteles activos" value={summary.activeCartelesCount} hint="En tu comercio" icon={Layers} tint="amber" />
  </section>
);
