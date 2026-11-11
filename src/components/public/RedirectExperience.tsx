import React from 'react';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import '../../styles/redirect-experience.css';

type RedirectExperienceProps = {
  cartelName?: string;
  targetUrl?: string;
  compact?: boolean;
  actionLabel?: string;
  onAction?: () => void;
};

function AnimatedScanLoader({ size = 48 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2">
        <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>
        <path d="M7 12h10M12 7v10" strokeDasharray="3 3"/>
      </g>
    </svg>
  );
}

export const RedirectExperience: React.FC<RedirectExperienceProps> = ({
  cartelName,
  targetUrl,
  compact = false,
  actionLabel,
  onAction,
}) => (
  <div className={compact ? 'tr-redirect tr-redirect-compact' : 'tr-redirect tr-redirect-full'}>
    {!compact && <div className="tr-redirect-glow" aria-hidden="true"/>}
    <div className="tr-redirect-card">
      <div className="tr-redirect-brand">
        <strong>Tábora Reviews</strong>
        <span>Carteles inteligentes y reseñas en Google</span>
      </div>
      <div className="tr-redirect-loader"><AnimatedScanLoader size={compact ? 42 : 48}/></div>
      <div className="tr-redirect-copy">
        <h1>Abriendo Google Reseñas</h1>
        <p>{cartelName ? `${cartelName} · Redirigiendo...` : 'Redirigiendo a la ficha oficial...'}</p>
      </div>
      <div className="tr-redirect-progress"><i/></div>
      {targetUrl && !onAction && <a className="tr-redirect-action" href={targetUrl}><span>Ir a reseñas ahora</span><ExternalLink size={14}/></a>}
      {onAction && <button className="tr-redirect-action" type="button" onClick={onAction}>{actionLabel || 'Continuar'} <ExternalLink size={14}/></button>}
      <div className="tr-redirect-foot"><ShieldCheck size={14}/><span>Redirección segura de Tábora Reviews</span></div>
    </div>
  </div>
);

export default RedirectExperience;
