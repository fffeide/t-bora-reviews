import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Lock, Sparkles } from 'lucide-react';
import { useAuth } from '../../lib/authContext';

export const ProPlanRoute: React.FC = () => {
  const { tenant } = useAuth();
  if (tenant?.plan === 'pro') return <Outlet />;
  return (
    <section className="mx-auto max-w-2xl rounded-3xl border border-[var(--line-2)] bg-[var(--surface)] p-7 sm:p-9 text-[var(--fg)]">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[var(--star)]/15 text-[var(--star)]"><Lock size={21} /></div>
      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[var(--star)]">Función del plan Pro</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight">Tu equipo, mejor organizado.</h1>
      <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">La administración de colaboradores está disponible en el plan Pro. Tus estadísticas básicas y carteles siguen funcionando con el plan gratuito.</p>
      <Link to="/precios" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--star)] px-4 py-3 text-xs font-extrabold text-[var(--star-ink)]"><Sparkles size={15} /> Conocer el plan Pro</Link>
    </section>
  );
};
