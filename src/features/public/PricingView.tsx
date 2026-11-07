/**
 * Toque — Página Dedicada de Precios y Planes (PricingView)
 * Tarifas transparentes en pesos argentinos (ARS).
 * Plan Comercio Pro actualizado a $7.899/mes ($78.990/año).
 * Prueba beta de 30 días de uso completo.
 * Transiciones fluidas entre planes y períodos.
 */

import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Check,
  Store,
  Factory,
  ArrowRight,
  Sparkles,
  Shield,
  HelpCircle,
  Clock,
  ChevronRight,
  Zap,
} from 'lucide-react';

export const PricingView: React.FC = () => {
  const navigate = useNavigate();
  const [pricingTarget, setPricingTarget] = useState<'business' | 'manufacturer'>('business');
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'yearly'>('monthly');

  return (
    <div className="min-h-screen bg-[#070d18] text-white flex flex-col relative overflow-x-hidden selection:bg-white/20 selection:text-white">
      {/* Luces y Resplandores Atmosféricos de Fondo */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[900px] h-[550px] bg-gradient-to-b from-blue-600/20 via-cyan-500/10 to-transparent blur-3xl opacity-70" />
        <div className="absolute top-[35%] right-[-10%] w-[600px] h-[450px] bg-gradient-to-l from-indigo-600/15 to-transparent blur-3xl opacity-50" />
        <div className="absolute bottom-[-5%] left-[-10%] w-[600px] h-[450px] bg-gradient-to-r from-blue-700/15 to-transparent blur-3xl opacity-40" />
      </div>

      {/* Navegación Superior */}
      <header className="relative z-10 w-full border-b border-white/10 bg-black/30 backdrop-blur-xl sticky top-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 group-hover:bg-white/20 transition shadow-inner">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                <path d="M2 12c2.5-3 5-3 7.5 0s5 3 7.5 0 5-3 7.5 0" />
                <path d="M2 17c2.5-3 5-3 7.5 0s5 3 7.5 0 5-3 7.5 0" opacity="0.6" />
              </svg>
            </div>
            <div>
              <span className="font-display font-bold text-white text-base tracking-tight block">
                Toque
              </span>
              <span className="text-[10px] text-white/60 block -mt-0.5">
                Planes y Tarifas
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-xs text-white/70 hover:text-white transition px-3 py-1.5 rounded-lg hover:bg-white/5"
            >
              Inicio
            </Link>
            <Link
              to="/login"
              className="text-xs text-white/80 hover:text-white transition px-3 py-1.5 rounded-lg hover:bg-white/5"
            >
              Iniciar sesión
            </Link>
            <Link
              to="/registro"
              className="text-xs font-semibold bg-white text-slate-950 px-4 py-2 rounded-full hover:bg-slate-100 transition shadow-sm"
            >
              Probar 30 días gratis
            </Link>
          </div>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-12 md:py-16 space-y-12">
        {/* Encabezado Principal de Precios */}
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Tarifas transparentes en pesos argentinos (ARS)</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-display font-bold text-white tracking-tight">
            Planes adaptados a tu actividad
          </h1>

          <p className="text-sm sm:text-base text-white/70 leading-relaxed max-w-2xl mx-auto">
            Todos los planes para comercios cuentan con <strong className="text-white font-semibold">30 días de prueba beta gratuita completa</strong>. Luego del período de prueba, abonás mensualmente para mantener el servicio activo.
          </p>

          {/* Toggle de Rol: Comercio vs Fabricante con transición fluida */}
          <div className="pt-2 flex justify-center">
            <div className="relative p-1 bg-white/10 rounded-2xl border border-white/15 backdrop-blur-md flex items-center gap-1 shadow-inner max-w-md w-full">
              <button
                type="button"
                onClick={() => setPricingTarget('business')}
                className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all duration-300 cursor-pointer flex items-center justify-center gap-2 ${
                  pricingTarget === 'business'
                    ? 'bg-white text-slate-950 shadow-lg scale-[1.02]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <Store className="w-4 h-4" />
                <span>Soy Comercio / Local</span>
              </button>

              <button
                type="button"
                onClick={() => setPricingTarget('manufacturer')}
                className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all duration-300 cursor-pointer flex items-center justify-center gap-2 ${
                  pricingTarget === 'manufacturer'
                    ? 'bg-white text-slate-950 shadow-lg scale-[1.02]'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                <Factory className="w-4 h-4" />
                <span>Soy Fabricante / Taller</span>
              </button>
            </div>
          </div>

          {/* Selector de Período Mensual vs Anual con transición suave */}
          <div className="inline-flex items-center p-1 rounded-full bg-white/10 border border-white/15 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setBillingPeriod('monthly')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-300 cursor-pointer ${
                billingPeriod === 'monthly'
                  ? 'bg-white text-slate-950 shadow-md scale-[1.02]'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              Facturación Mensual
            </button>
            <button
              type="button"
              onClick={() => setBillingPeriod('yearly')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-300 flex items-center gap-1.5 cursor-pointer ${
                billingPeriod === 'yearly'
                  ? 'bg-white text-slate-950 shadow-md scale-[1.02]'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              <span>Anual</span>
              <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                2 meses gratis
              </span>
            </button>
          </div>
        </div>

        {/* Tablas de Planes con Transición Fluida */}
        <div className="transition-all duration-500 ease-out">
          {pricingTarget === 'business' ? (
            /* TABLA DE PLANES PARA COMERCIOS */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
              {/* Plan Inicial */}
              <div className="p-7 sm:p-8 rounded-3xl bg-white/5 border border-white/15 backdrop-blur-xl flex flex-col justify-between hover:border-white/30 transition-all duration-300 group shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                      Plan Inicial
                    </span>
                    <span className="text-[10px] font-semibold text-white/60 bg-white/10 px-2.5 py-1 rounded-full">
                      Para comenzar
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1 my-4">
                    <span className="text-3xl sm:text-4xl font-headline font-bold text-white tracking-tight">
                      $0
                    </span>
                    <span className="text-xs text-white/60 font-mono">/mes para siempre</span>
                  </div>

                  <p className="text-xs text-white/70 mb-6 leading-relaxed">
                    Para locales que recién inician y quieren medir el impacto directo del cartel físico en sus mesas.
                  </p>

                  <ul className="space-y-3.5 text-xs text-white/80 mb-8">
                    <li className="flex items-center gap-2.5 font-semibold text-white">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Hasta 3 carteles activos</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Redirección rápida a Google Reviews (&lt;45ms)</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Fabricante oficial asignado: Toque™ SaaS</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Sin comisiones ni costos sorpresa</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/registro?plan=gratis&tipo=negocio')}
                  className="w-full py-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition-all duration-200 cursor-pointer"
                >
                  Elegir Plan Inicial
                </button>
              </div>

              {/* Plan Comercio Pro (Precio $7.899) */}
              <div className="p-7 sm:p-8 rounded-3xl bg-gradient-to-b from-blue-950/60 to-slate-900/80 border-2 border-cyan-400/50 backdrop-blur-2xl relative flex flex-col justify-between shadow-2xl hover:border-cyan-400/80 transition-all duration-300 group">
                {/* Badge Destacado */}
                <div className="absolute -top-3.5 right-6">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 px-3 py-1 rounded-full shadow-md flex items-center gap-1 font-sans">
                    <Zap className="w-3 h-3 fill-current" />
                    Recomendado
                  </span>
                </div>

                <div>
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                      Comercio Pro
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                      30 días de prueba beta
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1 my-4">
                    <span className="text-3xl sm:text-4xl font-headline font-bold text-white tracking-tight">
                      {billingPeriod === 'monthly' ? '$7.899' : '$78.990'}
                    </span>
                    <span className="text-xs text-white/60 font-mono">
                      {billingPeriod === 'monthly' ? '/mes' : '/año'}
                    </span>
                  </div>

                  <p className="text-xs text-white/70 mb-6 leading-relaxed">
                    Para restaurantes, cafeterías y negocios consolidados que quieren potenciar sus reseñas y fidelizar clientes.
                  </p>

                  <ul className="space-y-3.5 text-xs text-white/80 mb-8">
                    <li className="flex items-center gap-2.5 font-bold text-white">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>30 días de prueba beta gratuita completa</span>
                    </li>
                    <li className="flex items-center gap-2.5 font-bold text-white">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Carteles físicos ilimitados</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Múltiples canales de escaneo (Mesa, Barra, Mostrador)</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Acceso completo a Equipo y Reto del Mes</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Reportes detallados y análisis de picos horarios</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <div className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                      <span>Soporte prioritario por WhatsApp</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/registro?plan=comercio_pro&tipo=negocio')}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 text-xs font-bold shadow-lg shadow-cyan-500/20 transition-all duration-200 cursor-pointer"
                >
                  Comenzar 30 días de prueba gratis
                </button>
              </div>
            </div>
          ) : (
            /* TABLA DE PLANES PARA FABRICANTES */
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Plan Arranque */}
              <div className="p-7 rounded-3xl bg-white/5 border border-white/15 backdrop-blur-xl flex flex-col justify-between hover:border-white/30 transition-all duration-300 shadow-lg">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-white/60">
                    Arranque
                  </span>
                  <div className="flex items-baseline gap-1 my-4">
                    <span className="text-3xl font-headline font-bold text-white tracking-tight">
                      {billingPeriod === 'monthly' ? '$11.899' : '$118.990'}
                    </span>
                    <span className="text-xs text-white/60 font-mono">
                      {billingPeriod === 'monthly' ? '/mes' : '/año'}
                    </span>
                  </div>
                  <p className="text-xs text-white/70 mb-6 leading-relaxed">
                    Para talleres iniciales con hasta 15 carteles activos.
                  </p>

                  <ul className="space-y-3 text-xs text-white/80 mb-6">
                    <li className="flex items-center gap-2 font-semibold text-white">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Hasta 15 carteles activos</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Kit de impresión y CSV para chips NFC</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Gestión de clientes en tiempo real</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Cambio de URL en vivo sin reimprimir</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/registro?plan=arranque&tipo=fabricante')}
                  className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold transition cursor-pointer"
                >
                  Elegir Arranque
                </button>
              </div>

              {/* Plan Taller */}
              <div className="p-7 rounded-3xl bg-gradient-to-b from-blue-950/60 to-slate-900/80 border-2 border-blue-400/50 backdrop-blur-2xl relative flex flex-col justify-between shadow-2xl">
                <div className="absolute -top-3 right-6">
                  <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-500 text-white px-2.5 py-0.5 rounded-full shadow-sm">
                    Más elegido
                  </span>
                </div>

                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-300">
                    Taller
                  </span>
                  <div className="flex items-baseline gap-1 my-4">
                    <span className="text-3xl font-headline font-bold text-white tracking-tight">
                      {billingPeriod === 'monthly' ? '$24.899' : '$248.990'}
                    </span>
                    <span className="text-xs text-white/60 font-mono">
                      {billingPeriod === 'monthly' ? '/mes' : '/año'}
                    </span>
                  </div>
                  <p className="text-xs text-white/70 mb-6 leading-relaxed">
                    Para imprentas y talleres en crecimiento con clientes recurrentes.
                  </p>

                  <ul className="space-y-3 text-xs text-white/80 mb-6">
                    <li className="flex items-center gap-2 font-semibold text-white">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Hasta 50 carteles activos</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Publicación en la Red Oficial de Fabricantes</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Alertas automáticas de clientes silenciosos</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Módulo de equipo y reportes consolidados</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/registro?plan=taller&tipo=fabricante')}
                  className="w-full py-2.5 rounded-2xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold shadow-md transition cursor-pointer"
                >
                  Elegir Taller
                </button>
              </div>

              {/* Plan Fábrica */}
              <div className="p-7 rounded-3xl bg-white/5 border border-white/15 backdrop-blur-xl flex flex-col justify-between hover:border-white/30 transition-all duration-300 shadow-lg">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-white/60">
                    Fábrica
                  </span>
                  <div className="flex items-baseline gap-1 my-4">
                    <span className="text-3xl font-headline font-bold text-white tracking-tight">
                      {billingPeriod === 'monthly' ? '$44.899' : '$448.990'}
                    </span>
                    <span className="text-xs text-white/60 font-mono">
                      {billingPeriod === 'monthly' ? '/mes' : '/año'}
                    </span>
                  </div>
                  <p className="text-xs text-white/70 mb-6 leading-relaxed">
                    Producción masiva y distribuidores con red nacional de puntos de venta.
                  </p>

                  <ul className="space-y-3 text-xs text-white/80 mb-6">
                    <li className="flex items-center gap-2 font-semibold text-white">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Hasta 150 carteles activos</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Presencia destacada en la Red de Fabricantes</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Importación masiva por lotes CSV</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Soporte prioritario 24/7 vía WhatsApp</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/registro?plan=fabrica&tipo=fabricante')}
                  className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold transition cursor-pointer"
                >
                  Elegir Fábrica
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Tarjeta de Garantía y Prueba Beta de 30 Días */}
        <div className="p-6 sm:p-8 rounded-3xl bg-white/5 border border-white/15 backdrop-blur-xl flex flex-col sm:flex-row items-center gap-6 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-500/30 to-cyan-500/20 text-emerald-300 flex items-center justify-center shrink-0 border border-emerald-400/30">
            <Clock className="w-7 h-7" />
          </div>
          <div className="flex-1 space-y-1 text-center sm:text-left">
            <h3 className="text-base sm:text-lg font-headline font-bold text-white">
              Tiempo de prueba beta: 30 días garantizados sin tarjeta
            </h3>
            <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
              Durante los primeros 30 días, tu comercio accede a todas las funciones sin cargo. Finalizados los 30 días, el negocio abona el plan elegido para mantener el panel analítico y los reportes continuos. Tus carteles físicos nunca dejan de redirigir a Google Maps.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/registro?tipo=negocio')}
            className="px-5 py-3 rounded-full bg-white text-slate-950 font-bold text-xs hover:bg-slate-100 transition shadow-md shrink-0 cursor-pointer"
          >
            Comenzar prueba
          </button>
        </div>

        {/* Preguntas Frecuentes sobre Tarifas y Facturación */}
        <div className="pt-6 space-y-6 max-w-3xl mx-auto">
          <div className="text-center space-y-1">
            <h2 className="text-2xl font-headline font-bold text-white tracking-tight">
              Preguntas frecuentes sobre precios y planes
            </h2>
            <p className="text-xs text-white/70">
              Respuestas directas sobre la suscripción, facturación y prueba beta.
            </p>
          </div>

          <div className="space-y-3">
            {[
              {
                q: '¿Cómo funciona la prueba beta de 30 días para comercios?',
                a: 'Al registrar tu local obtenés acceso inmediato por 30 días sin costo y sin necesidad de ingresar tarjeta de crédito. Podés vincular tus carteles físicos, medir escaneos en tiempo real y probar los reportes. Luego de los 30 días, el negocio debe suscribirse al plan de pago para continuar con la analítica.',
              },
              {
                q: '¿Qué pasa si se vence el período o decido no renovar?',
                a: 'Tus carteles físicos activos NUNCA dejan de redirigir a los clientes a Google Reviews. Lo único que se pausa es el acceso analítico al panel administrativo y las alertas.',
              },
              {
                q: '¿Los precios están en pesos argentinos y son finales?',
                a: 'Sí, todas las tarifas están expresadas en pesos argentinos (ARS). Emitimos factura conforme a las normas fiscales de la República Argentina.',
              },
              {
                q: '¿Puedo cambiar de plan mensual a anual más adelante?',
                a: 'Sí, podés cambiar o cancelar la modalidad en cualquier momento desde tu sección "Mi Cuenta" con 1 solo clic.',
              },
            ].map((faq, i) => (
              <div key={i} className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-2">
                <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-cyan-300 shrink-0" />
                  <span>{faq.q}</span>
                </h4>
                <p className="text-xs text-white/70 leading-relaxed pl-6">
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </main>

      {/* Pie de Página */}
      <footer className="relative z-10 border-t border-white/10 bg-black/40 backdrop-blur-md py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/60">
          <div className="flex items-center gap-2">
            <span className="font-display font-bold text-white">Toque</span>
            <span>· Plataforma SaaS de cartelería inteligente</span>
          </div>

          <div className="flex items-center gap-4">
            <Link to="/terminos" className="hover:text-white transition">Términos</Link>
            <Link to="/privacidad" className="hover:text-white transition">Privacidad</Link>
            <Link to="/arrepentimiento" className="hover:text-white transition">Botón de Arrepentimiento</Link>
            <Link to="/status" className="hover:text-white transition">Estado del Sistema</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
