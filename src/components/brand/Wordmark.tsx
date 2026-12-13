import React from 'react';
import '../../styles/wordmark.css';

/** El sello de Tábora: anillo punteado con un punto. Toma el color del texto. */
export const StampMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 20 20" className={className} aria-hidden="true" focusable="false">
    <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth={2.6} strokeDasharray="3.5 2.6" />
    <circle cx="10" cy="10" r={3.2} fill="currentColor" />
  </svg>
);

/** El mismo logo que el panel de Tábora ("tábora" en cursiva con el sello), con "reviews" al lado. */
export const Wordmark: React.FC<{ className?: string; product?: boolean }> = ({ className = '', product = true }) => (
  <span className={`tw ${className}`} role="img" aria-label={product ? 'tábora reviews' : 'tábora'}>
    <span aria-hidden="true">t<span className="tw-a">a<StampMark className="tw-stamp" /></span>bora</span>
    {product && <span className="tw-sub" aria-hidden="true">reviews</span>}
  </span>
);
