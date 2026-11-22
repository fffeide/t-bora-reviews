import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import '../../styles/auth-shell.css';

export const RatingStars: React.FC<{ className?: string; label?: string }> = ({ className = '', label = 'Calificación' }) => {
  const [selected, setSelected] = useState(0);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resetTimer.current) clearTimeout(resetTimer.current); }, []);
  const choose = (rating: number) => {
    setSelected(rating);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setSelected(0), 2800);
  };
  return <div className={`st tb-rating-stars ${className}`} role="group" aria-label={label}>
    {[1,2,3,4,5].map(rating => <button key={rating} type="button" aria-label={`${rating} de 5 estrellas`} aria-pressed={selected === rating} className={selected >= rating ? 'is-selected' : ''} onClick={() => choose(rating)}>
      <Star strokeWidth={0} />
    </button>)}
  </div>;
};

export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="approved-auth">
    <div className="au">
      <aside className="brand">
        <Link to="/" className="logo" aria-label="Tábora Reviews, inicio">
          <i aria-hidden="true" />tábora <span className="brand-mark-sub">reviews</span>
        </Link>
        <div>
          <RatingStars label="Probá seleccionar una calificación"/>
          <h2>Tus clientes salen contentos. <em>Que lo cuenten en Google.</em></h2>
          <p>Un cartel en tu mostrador, un toque, y tu cliente cae directo a tu ficha de reseñas. Vos ves los números en vivo.</p>
        </div>
        <small className="brand-footer">Hecho en Argentina · Ingreso sin contraseñas</small>
        <i className="wv" aria-hidden="true" />
      </aside>
      <main className="fm">{children}</main>
    </div>
  </div>
);
