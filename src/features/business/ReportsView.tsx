/**
 * Toque — Reportes Semanales y Mensuales (ReportsView)
 * Características:
 * - Historial consolidado mensual
 * - Descarga y vista imprimible en PDF
 */

import React, { useState } from 'react';
import { useAuth } from '../../lib/authContext';
import { api, Report } from '../../api';
import { useDataQuery } from '../../hooks/useDataQuery';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ErrorState } from '../../components/ui/ErrorState';
import { EmptyState } from '../../components/ui/EmptyState';
import { Dialog } from '../../components/ui/Dialog';
import { Input } from '../../components/ui/Input';
import { formatNumber } from '../../lib/formatters';
import { useToast } from '../../components/ui/Toast';
import {
  FileText,
  Download,
  Printer,
  Sparkles,
  Smartphone,
  QrCode,
  Calendar,
  Settings,
} from 'lucide-react';

export const ReportsView: React.FC = () => {
  const { tenant } = useAuth();
  const { success, error: toastError } = useToast();
  const businessId = tenant?.type === 'business' ? tenant.id : 'biz-esquina';

  const [selectedReportForPdf, setSelectedReportForPdf] = useState<Report | null>(null);

  // Configuración de reportes

  // 2. Historial de reportes mensuales
  const {
    data: reports,
    isLoading: isLoadingReports,
    isError: isErrorReports,
    error: errorReports,
    refetch: refetchReports,
  } = useDataQuery<Report[]>({
    queryFn: () => api.listReports(businessId),
  });

  const monthNames: Record<string, string> = {
    '2026-09': 'Septiembre 2026',
    '2026-08': 'Agosto 2026',
    '2026-07': 'Julio 2026',
  };

  if (isErrorReports) {
    return (
      <div className="py-12">
        <ErrorState
          title="No pudimos cargar los reportes"
          message={errorReports?.message}
          onRetry={refetchReports}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabecera y botón de configuración */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-headline font-bold text-white tracking-tight">
            Reportes
          </h1>
          <p className="text-xs text-white/70 mt-0.5">
            Historial de rendimiento mensual de tus carteles.
          </p>
        </div>
      </div>

      {/* Historial de reportes mensuales */}
      <div className="space-y-4">
        <h3 className="font-headline text-lg font-semibold text-white">
          Historial Mensual Consolidado
        </h3>

        {isLoadingReports ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 rounded-2xl" />
            ))}
          </div>
        ) : !reports || reports.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-8 h-8" />}
            title="Aún no hay reportes mensuales"
            description="El primer reporte se consolidará al cierre del ciclo del mes corriente."
          />
        ) : (
          <div className="space-y-3">
            {reports.map((report) => (
              <Card key={report.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[var(--brand)]" />
                    <h4 className="font-display text-body font-semibold text-[var(--text-main)]">
                      {monthNames[report.month] || report.month}
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-micro text-[var(--text-muted)]">
                    <span>Total: <strong className="text-[var(--text-main)]">{formatNumber(report.totalScans)}</strong> toques</span>
                    <span>•</span>
                    <span>NFC: <strong className="text-[var(--text-main)]">{formatNumber(report.nfcScans)}</strong></span>
                    <span>•</span>
                    <span>QR: <strong className="text-[var(--text-main)]">{formatNumber(report.qrScans)}</strong></span>
                    <span>•</span>
                    <span>Reseñas estimadas: <strong className="text-[var(--menta)]">~{report.estimatedReviews}</strong></span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedReportForPdf(report)}
                    icon={<Download className="w-3.5 h-3.5" />}
                  >
                    Descargar PDF
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Vista previa imprimible del reporte mensual */}
      {selectedReportForPdf && (
        <Dialog
          isOpen={!!selectedReportForPdf}
          onClose={() => setSelectedReportForPdf(null)}
          title={`Reporte de ${monthNames[selectedReportForPdf.month] || selectedReportForPdf.month}`}
          size="md"
        >
          <div className="space-y-6 pt-2">
            {/* Hoja de reporte formateada estilo documento */}
            <div className="printable-sheet p-6 rounded-2xl bg-white text-slate-900 border border-slate-200 shadow-sm space-y-6">
              <div className="flex items-center justify-between border-b pb-4 border-slate-200">
                <div>
                  <h2 className="font-display text-title-2 font-bold text-slate-900">
                    Toque — Informe Mensual
                  </h2>
                  <p className="text-small text-slate-600 mt-0.5">
                    {tenant?.name || 'Café & Bistro La Esquina'}
                  </p>
                </div>
                <div className="text-right text-micro text-slate-500 font-mono">
                  {monthNames[selectedReportForPdf.month] || selectedReportForPdf.month}
                </div>
              </div>

              {/* Métricas clave */}
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <p className="text-micro text-slate-500 uppercase font-semibold">Total Toques</p>
                  <p className="font-display text-title-2 font-bold text-slate-900 mt-1">
                    {formatNumber(selectedReportForPdf.totalScans)}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <p className="text-micro text-slate-500 uppercase font-semibold">NFC vs QR</p>
                  <p className="font-display text-body font-bold text-slate-900 mt-1">
                    {Math.round((selectedReportForPdf.nfcScans / selectedReportForPdf.totalScans) * 100)}% NFC
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {Math.round((selectedReportForPdf.qrScans / selectedReportForPdf.totalScans) * 100)}% QR
                  </p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <p className="text-micro text-slate-500 uppercase font-semibold">Reseñas Est.</p>
                  <p className="font-display text-title-2 font-bold text-emerald-600 mt-1">
                    ~{selectedReportForPdf.estimatedReviews}
                  </p>
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-small text-slate-700 space-y-2">
                <p className="font-semibold text-slate-900">Conclusión del período:</p>
                <p className="text-micro leading-relaxed text-slate-600">
                  Durante este mes se canalizaron {selectedReportForPdf.totalScans} aperturas directas a la ficha oficial de Google Maps sin fricción. La tecnología NFC continúa siendo el canal preferido por los comensales.
                </p>
              </div>

              <div className="text-micro text-slate-400 text-center border-t pt-3 border-slate-100">
                Generado por Toque SaaS • "Tu cartel, con datos."
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="primary"
                onClick={() => {
                  window.print();
                  success('Impresión preparada', 'Guardá como PDF o enviá a tu impresora.');
                }}
                icon={<Printer className="w-4 h-4" />}
              >
                Imprimir o Guardar PDF
              </Button>
              <Button variant="ghost" onClick={() => setSelectedReportForPdf(null)}>
                Cerrar
              </Button>
            </div>
          </div>
        </Dialog>
      )}

    </div>
  );
};
