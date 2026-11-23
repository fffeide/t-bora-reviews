import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Factory, Store, ArrowRight, Check } from 'lucide-react';

const commercePlans = [
  {
    name: 'Starter',
    price: '$0',
    period: 'para siempre',
    description: 'Lo esencial para empezar a recibir reseñas.',
    posters: '10 carteles por mes',
    features: [
      'QR estándar en negro',
      'Fondo transparente',
      'Exportación en resolución básica',
      'Enlace dinámico a Google',
      'Estadísticas esenciales',
    ],
    action: 'Empezar gratis',
    featured: false,
  },
  {
    name: 'Pro',
    price: '$24.999',
    period: 'por mes',
    description: 'Más control sobre tu marca y tu operación.',
    posters: '100 carteles por mes',
    features: [
      'Todo lo incluido en Starter',
      '7 días de prueba',
      'Carteles con colores y logo personalizados',
      'Fondos y formatos configurables',
      'Exportación en alta resolución',
      'Alertas de comercios en riesgo',
      'Administración de equipo',
      '10 carteles extra por $999',
    ],
    action: 'Elegir Pro',
    featured: true,
  },
  {
    name: 'Business',
    price: '$34.999',
    period: 'por mes',
    description: 'Capacidad sin límites para una operación en crecimiento.',
    posters: 'Carteles ilimitados',
    features: [
      'Todo lo incluido en Pro',
      'Sin límite mensual de carteles',
    ],
    action: 'Elegir Business',
    featured: false,
  },
];

export const PricingView: React.FC = () => {
  const [target, setTarget] = useState<'business' | 'manufacturer'>('business');
  const isManufacturer = target === 'manufacturer';

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)] flex flex-col">
      <header className="w-full border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="font-display text-2xl tracking-tight">tábora <em className="text-[var(--muted)]">reviews</em></Link>
          <div className="flex items-center gap-4 text-xs">
            <Link to="/" className="text-[var(--muted)] hover:text-[var(--fg)]">Inicio</Link>
            <Link to="/ingresar" className="text-[var(--muted)] hover:text-[var(--fg)]">Ingresar</Link>
            <Link to="/registro" className="rounded-full bg-[var(--star)] text-[var(--star-ink)] px-4 py-2 font-semibold">Crear cuenta</Link>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <div className="max-w-2xl mx-auto text-center space-y-4">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--star)]">Planes de Tábora</span>
          <h1 className="font-display text-4xl sm:text-5xl tracking-tight">Empezá simple. Crecé a tu ritmo.</h1>
          <p className="text-sm sm:text-base text-[var(--muted)] leading-relaxed">Elegí el nivel de herramientas y capacidad que necesita tu comercio. Los precios publicados son la propuesta comercial; la contratación y los cobros todavía no están habilitados.</p>
        </div>

        <div className="mt-10 flex justify-center">
          <div className="inline-flex gap-1 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1">
            <button type="button" onClick={() => setTarget('business')} className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2 ${!isManufacturer ? 'bg-[var(--surface-3)] text-[var(--fg)]' : 'text-[var(--muted)]'}`}><Store size={16}/> Comercio</button>
            <button type="button" onClick={() => setTarget('manufacturer')} className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2 ${isManufacturer ? 'bg-[var(--surface-3)] text-[var(--fg)]' : 'text-[var(--muted)]'}`}><Factory size={16}/> Fabricante</button>
          </div>
        </div>

        {isManufacturer ? (
          <section className="mt-6 max-w-2xl mx-auto rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-7 sm:p-10 text-center">
            <Factory size={30} className="mx-auto text-[var(--muted)]"/>
            <h2 className="mt-4 font-display text-3xl">Planes para fabricantes</h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">Los planes de taller se van a definir por separado, según la cantidad de comercios vinculados, el volumen de carteles y las herramientas de gestión.</p>
            <p className="mt-5 text-xs text-[var(--faint)]">No hay suscripciones ni cobros automáticos activos.</p>
            <Link to="/registro?tipo=fabricante" className="mt-7 inline-flex items-center gap-2 rounded-full bg-[var(--star)] text-[var(--star-ink)] px-5 py-3 text-sm font-semibold">Crear cuenta de fabricante <ArrowRight size={16}/></Link>
          </section>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
            {commercePlans.map(plan => (
              <article key={plan.name} className={`relative flex flex-col rounded-3xl border p-6 sm:p-7 ${plan.featured ? 'border-[var(--star)] bg-[var(--surface-2)]' : 'border-[var(--line)] bg-[var(--surface)]'}`}>
                {plan.featured && <span className="absolute -top-3 left-6 rounded-full bg-[var(--star)] text-[var(--star-ink)] px-3 py-1 text-[10px] font-bold uppercase tracking-wider">Más elegido</span>}
                <div>
                  <h2 className="font-display text-3xl">{plan.name}</h2>
                  <p className="mt-2 min-h-10 text-sm text-[var(--muted)]">{plan.description}</p>
                  <div className="mt-6 flex items-baseline gap-2">
                    <strong className="font-display text-4xl tracking-tight">{plan.price}</strong>
                    <span className="text-xs text-[var(--muted)]">{plan.period}</span>
                  </div>
                  <p className="mt-4 rounded-xl bg-[var(--surface-3)] px-3 py-3 text-sm font-semibold">{plan.posters}</p>
                </div>
                <ul className="mt-6 flex-1 space-y-3">
                  {plan.features.map(feature => <li key={feature} className="flex items-start gap-2 text-sm text-[var(--muted)]"><Check size={16} className="mt-0.5 shrink-0 text-[var(--ok)]"/><span>{feature}</span></li>)}
                </ul>
                {plan.name === 'Starter' ? <Link to="/registro?tipo=negocio" className="mt-8 inline-flex items-center justify-center gap-2 rounded-full bg-[var(--star)] text-[var(--star-ink)] px-5 py-3 text-sm font-semibold">Crear cuenta gratis <ArrowRight size={15}/></Link> : <button type="button" disabled className="mt-8 inline-flex items-center justify-center gap-2 rounded-full border border-[var(--line)] text-[var(--muted)] px-5 py-3 text-sm font-semibold opacity-60 cursor-not-allowed">Próximamente</button>}
              </article>
            ))}
          </div>
        )}

        <p className="mt-8 text-center text-xs text-[var(--faint)]">Los importes están expresados en pesos argentinos. Starter tiene un límite de 10 carteles nuevos por mes. Pro está definido con 100 carteles y personalización QR, pero su contratación, prueba de 7 días y adicionales todavía no están habilitados. Business ilimitado es una propuesta y aún no está disponible. No hay cobros automáticos activos.</p>
      </main>

      <footer className="border-t border-[var(--line)] py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-wrap justify-center gap-5 text-xs text-[var(--muted)]">
          <Link to="/terms">Términos</Link>
          <Link to="/privacy">Privacidad</Link>
          <Link to="/arrepentimiento">Botón de arrepentimiento</Link>
          <Link to="/status">Estado del sistema</Link>
        </div>
      </footer>
    </div>
  );
};

export default PricingView;
