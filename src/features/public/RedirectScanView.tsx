/**
 * Tábora Reviews — Redireccionador de escaneos de Escaneo y Telemetría (/r/:shortCode)
 * - Captura la mayor cantidad de datos en <40ms sin demorar la experiencia del cliente:
 *   dispositivo, sistema operativo, resolución, conexión, idioma, timezone, referrer, touch.
 * - Registra la telemetría en el sistema.
 * - Redirige automáticamente a la ficha de reseñas de Google Maps.
 */

import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api, Cartel, ScanTelemetry } from '../../api';
import { RedirectExperience } from '../../components/public/RedirectExperience';

export const RedirectScanView: React.FC = () => {
  const { shortCode } = useParams<{ shortCode: string }>();
  const [searchParams] = useSearchParams();
  const [cartel, setCartel] = useState<Cartel | null>(null);
  const [targetUrl, setTargetUrl] = useState<string>('');
  const [status, setStatus] = useState<'collecting' | 'redirecting' | 'error'>('collecting');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!shortCode) {
      setStatus('error');
      setErrorMessage('Código de cartel inválido');
      return;
    }

    const processScanAndRedirect = async () => {
      try {
        // 1. Recolección exhaustiva de datos del cliente en microsegundos
        const ua = navigator.userAgent || '';
        const isIOS = /iPhone|iPad|iPod/i.test(ua);
        const isAndroid = /Android/i.test(ua);
        const userAgentDevice = isIOS ? 'ios' : isAndroid ? 'android' : 'other';

        // Detección de navegador
        let browser = 'Other';
        if (/Chrome/i.test(ua) && !/Edg/i.test(ua)) browser = 'Chrome';
        else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
        else if (/Firefox/i.test(ua)) browser = 'Firefox';
        else if (/Edg/i.test(ua)) browser = 'Edge';
        else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';

        // Conexión de red si está soportada
        const connection = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
        const connectionType = connection ? `${connection.effectiveType || ''} (${connection.downlink || ''}Mbps)` : undefined;

        // Resolución de pantalla y orientación
        const screenRes = typeof window !== 'undefined'
          ? `${window.screen?.width || 0}x${window.screen?.height || 0} (${window.devicePixelRatio || 1}dpr)`
          : undefined;

        // Canal (por query param ?ch=nfc o ?ch=qr, por defecto qr)
        const channelParam = searchParams.get('ch');
        const channel = channelParam === 'nfc' ? 'nfc' : 'qr';

        // Touch support
        const touchSupported = 'ontouchstart' in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);

        // Telemetría compilada
        const telemetry: ScanTelemetry = {
          channel,
          userAgentDevice,
          browser,
          platform: navigator.platform || (navigator as any).userAgentData?.platform || 'Unknown',
          screenResolution: screenRes,
          language: navigator.language || (navigator.languages ? navigator.languages[0] : 'es'),
          connectionType,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          referrer: document.referrer || 'Direct Scan / Native Camera',
          touchSupported: !!touchSupported,
        };

        // 2. Registro inmediato en base de datos
        const result = await api.recordScan(shortCode, telemetry);
        setCartel(result.cartel);
        setTargetUrl(result.targetUrl);
        setStatus('redirecting');

        // 3. Pausa breve para permitir ver Tábora Reviews y la animación de recolección de datos
        await new Promise((resolve) => setTimeout(resolve, 850));

        if (result.targetUrl) {
          window.location.replace(result.targetUrl);
        }
      } catch (err: any) {
        setStatus('error');
        setErrorMessage(err?.message || 'Cartel no encontrado o fuera de servicio.');
      }
    };

    processScanAndRedirect();
  }, [shortCode, searchParams]);

  if (status === 'error') {
    return (
      <div className="min-h-screen bg-[#06101e] text-white flex items-center justify-center p-4">
        <div className="max-w-md w-full p-8 rounded-3xl bg-white/10 border border-white/20 backdrop-blur-xl text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/20 text-rose-300 flex items-center justify-center border border-rose-400/30">
            <span className="text-2xl font-bold">!</span>
          </div>
          <h1 className="font-headline text-xl font-bold text-white">Cartel no disponible</h1>
          <p className="text-xs text-white/70 leading-relaxed">
            {errorMessage || 'Este código de cartel no existe o fue retirado temporalmente por el local.'}
          </p>
          <div className="pt-2">
            <a
              href="/"
              className="inline-block px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-xs text-white font-medium transition"
            >
              Volver al inicio
            </a>
          </div>
        </div>
      </div>
    );
  }

  return <RedirectExperience cartelName={cartel?.name} targetUrl={targetUrl}/>;
};

export default RedirectScanView;
