/**
 * Tábora Reviews — Vista previa y exportación imprimible de QR.
 */

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';
import { Button } from './Button';

export interface QRPreviewProps {
  url: string;
  shortCode?: string;
  cartelName?: string;
  size?: number;
  plan?: 'free' | 'pro';
}

export const QRPreview: React.FC<QRPreviewProps> = ({
  url,
  shortCode = '',
  cartelName,
  size = 200,
  plan = 'free',
}) => {
  const isPro = plan === 'pro';
  const [qrColor, setQrColor] = useState('#000000');
  const [backgroundColor, setBackgroundColor] = useState('#ffffff');
  const [transparentBackground, setTransparentBackground] = useState(true);
  const [resolution, setResolution] = useState(1200);
  const [dataUrl, setDataUrl] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [generationError, setGenerationError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setDataUrl('');
    setIsLoading(true);
    setGenerationError('');

    QRCode.toDataURL(url, {
      type: 'image/png',
      width: isPro ? resolution : 800,
      margin: 4,
      errorCorrectionLevel: 'Q',
      color: {
        dark: isPro ? qrColor : '#000000',
        light: isPro ? (transparentBackground ? '#00000000' : backgroundColor) : '#00000000',
      },
    })
      .then((generatedUrl) => {
        if (!active) return;
        setDataUrl(generatedUrl);
        setIsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setGenerationError('No pudimos generar el QR. Volvé a intentarlo.');
        setIsLoading(false);
      });

    return () => { active = false; };
  }, [url, retryKey, isPro, qrColor, backgroundColor, transparentBackground, resolution]);

  const handleDownload = () => {
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `tabora-qr-${shortCode || 'cartel'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-col items-center p-4 bg-white rounded-2xl border border-[var(--border-subtle)] shadow-xs text-center text-slate-900" aria-busy={isLoading}>
      <div className="relative p-2 bg-white rounded-xl">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`Código QR para el cartel ${cartelName || shortCode}`}
            width={size}
            height={size}
            className="rounded-lg object-contain"
          />
        ) : (
          <svg
            width={size}
            height={size}
            viewBox="0 0 200 200"
            className="rounded-lg bg-slate-100"
            role="img"
            aria-label="Preparando código QR"
          >
            <rect width="200" height="200" fill="#f1f5f9" rx="12" />
            <g fill="#94a3b8">
              <path d="M24 24h48v48H24z M32 32v32h32V32z M40 40h16v16H40z M128 24h48v48h-48z M136 32v32h32V32z M144 40h16v16h-16z M24 128h48v48H24z M32 136v32h32v-32z M40 144h16v16H40z" fillRule="evenodd" />
              <path d="M88 24h12v12H88z M104 40h12v12h-12z M88 56h12v12H88z M104 72h12v12h-12z M128 88h12v12h-12z M152 96h12v12h-12z M88 104h12v12H88z M104 120h12v12h-12z M120 136h12v12h-12z M144 144h12v12h-12z M168 128h12v12h-12z M88 160h12v12H88z M104 176h12v12h-12z M128 168h12v12h-12z M160 168h12v12h-12z" />
            </g>
          </svg>
        )}
      </div>

      <div className="mt-3">
        <span className="text-micro text-slate-500 block">Código del cartel</span>
        <span className="font-mono text-small font-bold text-slate-900 tracking-wider">{shortCode}</span>
      </div>

      {isPro ? (
        <div className="mt-4 w-full space-y-3 text-left">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-600">Color del QR
              <input className="mt-1 block h-9 w-full rounded-lg border border-slate-200 bg-white p-1" type="color" value={qrColor} onChange={e=>setQrColor(e.target.value)} />
            </label>
            <label className="text-xs font-semibold text-slate-600">Fondo
              <input className="mt-1 block h-9 w-full rounded-lg border border-slate-200 bg-white p-1" type="color" value={backgroundColor} disabled={transparentBackground} onChange={e=>setBackgroundColor(e.target.value)} />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={transparentBackground} onChange={e=>setTransparentBackground(e.target.checked)} /> Fondo transparente</label>
          <label className="block text-xs font-semibold text-slate-600">Resolución de descarga
            <select className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" value={resolution} onChange={e=>setResolution(Number(e.target.value))}>
              <option value={800}>800 px</option><option value={1200}>1200 px</option><option value={2000}>2000 px</option><option value={3000}>3000 px</option>
            </select>
          </label>
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-slate-500">QR negro · fondo transparente · 800 px.</p>
      )}

      <div className="mt-3 w-full">
        {generationError ? (
          <div className="space-y-2">
            <p className="text-xs text-red-700" role="alert">{generationError}</p>
            <Button variant="secondary" size="sm" onClick={() => setRetryKey(value => value + 1)} className="w-full text-xs">Reintentar generación</Button>
          </div>
        ) : (
          <Button variant="secondary" size="sm" onClick={handleDownload} disabled={isLoading || !dataUrl} leftIcon={<Download className="w-3.5 h-3.5" />} className="w-full text-xs">
            {isLoading ? 'Preparando QR…' : 'Descargar PNG para imprimir'}
          </Button>
        )}
      </div>
    </div>
  );
};
