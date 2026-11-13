import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Lock, Sparkles } from 'lucide-react';
import { useAuth } from '../../lib/authContext';

export const ProPlanRoute: React.FC = () => {
  const { tenant } = useAuth();
  if (tenant?.plan === 'pro') return <Outlet />;
  return (
    <section className="mx-auto max-w-2xl rounded-3xl border border-[#343438] bg-[#111113] p-7 sm:p-9 text-[#f1f1ee]">
      <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#bec8ff]/15 text-[#bec8ff]"><Lock size={21} /></div>
      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#bec8ff]">Función del plan Pro</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight">Tu equipo, mejor organizado.</h1>
      <p className="mt-2 text-sm leading-relaxed text-[#9c9c98]">La administración de colaboradores está disponible en el plan Pro. Tus estadísticas básicas y carteles siguen funcionando con el plan gratuito.</p>
      <Link to="/precios" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#bec8ff] px-4 py-3 text-xs font-extrabold text-[#0c0c0c]"><Sparkles size={15} /> Conocer el plan Pro</Link>
    </section>
  );
};
