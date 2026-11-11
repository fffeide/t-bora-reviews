import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BarChart3, Check, ChevronDown, ExternalLink, LockKeyhole, MapPin, QrCode, Radio, RefreshCw, ScanLine, ShieldCheck, Sparkles, Star, Store, Zap } from 'lucide-react';
import { RedirectExperience } from '../../components/public/RedirectExperience';
import '../../styles/landing-tabora.css';

const FAQ = [
  ['¿El cliente tiene que bajar una app?', 'No. Escanea el QR con la cámara o acerca el celular al cartel NFC. Tábora reconoce el cartel y lo redirige a la ficha de Google.'],
  ['¿Puedo cambiar el enlace de Google?', 'Sí. El cartel usa un enlace dinámico. Actualizás el destino desde tu panel sin reimprimirlo.'],
  ['¿Puedo ver cuántas veces lo escanearon?', 'Sí. Podés consultar los escaneos y el canal usado. Un escaneo no significa que se haya publicado una reseña.'],
  ['¿Se pueden filtrar las reseñas negativas?', 'No. Todos llegan al mismo destino de Google, sin seleccionar personas según su opinión.'],
  ['¿Cómo empiezo?', 'Creás tu cuenta, vinculás tu comercio, cargás el enlace de Google y activás tus carteles.'],
];

const BENEFITS = [
  { icon: QrCode, title: 'QR + NFC', text: 'Dos formas de llegar al mismo lugar. Sin bajar nada.' },
  { icon: BarChart3, title: 'Estadísticas claras', text: 'Mirá cuántos escanean y qué cartel rinde más. Sin adivinar.' },
  { icon: RefreshCw, title: 'Enlace editable', text: 'Si cambia tu link de Google, lo actualizás en el panel. No hay que reimprimir.' },
  { icon: ShieldCheck, title: 'Sin filtrar opiniones', text: 'Todos van a Google, piensen lo que piensen. Es la regla de Google y la nuestra.' },
];

export const LandingView: React.FC = () => {
  const [demoStep, setDemoStep] = useState<'camera' | 'redirect' | 'google'>('camera');
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [scans, setScans] = useState(0);
  const [opens, setOpens] = useState(0);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const els = root.current?.querySelectorAll('.tb-rv');
    if (!els) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('tb-in'); io.unobserve(e.target); } }), { threshold: 0.2 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  const conv = scans ? Math.round((opens / scans) * 100) : 0;

  return (
    <main className="tb" ref={root}>
      <nav className="tb-nav"><div className="tb-wrap tb-nav-inner">
        <Link className="tb-brand" to="/" aria-label="Tábora Reviews, inicio"><span className="tb-brand-mark"><Star size={18} fill="currentColor"/></span><span>tábora<span className="tb-brand-light"> reviews</span></span></Link>
        <div className="tb-nav-links"><a href="#como-funciona">Cómo funciona</a><a href="#demo">Demo</a><a href="#preguntas">Preguntas</a><Link to="/ingresar">Ingresar</Link></div>
        <Link className="tb-button tb-button-primary tb-nav-cta" to="/registro">Crear cuenta <ArrowUpRight size={16}/></Link>
      </div></nav>

      <header className="tb-hero"><div className="tb-orb tb-orb-one"/><div className="tb-orb tb-orb-two"/>
        <div className="tb-wrap tb-hero-grid">
          <div className="tb-hero-copy">
            <div className="tb-eyebrow"><span className="tb-pulse"/> Hecho en Argentina · Cartel QR + NFC</div>
            <h1>Tus clientes salen contentos. <span>Que lo cuenten en Google.</span></h1>
            <p className="tb-lead">Un cartel en tu mostrador: apoyan el celu o escanean el QR y caen directo a tu ficha de reseñas. Vos ves cuántos lo usan, en un panel clarito.</p>
            <div className="tb-hero-actions"><Link className="tb-button tb-button-primary" to="/registro">Empezar con Tábora <ArrowRight size={17}/></Link><a className="tb-button tb-button-glass" href="#demo"><ScanLine size={17}/> Probar la demo</a></div>
            <div className="tb-trust-row"><span><Check size={15}/> Sin bajar nada</span><span><Check size={15}/> QR + NFC</span><span><Check size={15}/> Datos claros</span></div>
          </div>
          <div className="tb-hero-art" aria-label="Vista ilustrativa de un cartel QR y NFC">
            <div className="tb-float-note tb-note-top"><span className="tb-note-icon violet"><Zap size={16}/></span><span><b>Un solo toque</b><small>Y empieza el recorrido</small></span></div>
            <div className="tb-acrylic"><div className="tb-acrylic-shine"/>
              <div className="tb-acrylic-brand"><span className="tb-brand-mark"><Star size={15} fill="currentColor"/></span><b>TÁBORA</b><small>REVIEWS</small></div>
              <div className="tb-acrylic-stars">★★★★★</div><strong>Tu opinión<br/>nos ayuda a crecer</strong>
              <div className="tb-nfc-symbol"><Radio size={30}/></div><span className="tb-acrylic-caption">APOYÁ O ESCANEÁ</span><div className="tb-qr-art"><QrCode size={36}/></div>
            </div>
            <div className="tb-float-note tb-note-bottom"><span className="tb-note-icon orange"><BarChart3 size={16}/></span><span><b>Todo medido</b><small>Desde tu panel</small></span></div>
          </div>
        </div>
      </header>
      <div className="tb-marquee" aria-hidden="true"><div>{[0,1].map((k)=><React.Fragment key={k}>{['Cafés','Peluquerías','Talleres','Kioscos','Gimnasios','Veterinarias','Panaderías','Heladerías','Librerías'].map((r)=><span key={r+k}>★ {r}</span>)}</React.Fragment>)}</div></div>

      <section className="tb-section tb-problem"><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">EL PROBLEMA</span><h2>El que se enoja, escribe. El que la pasó bien, se va.</h2><p>Tu local labura bien, pero en Google parece que no. Casi nadie se acuerda de dejar su reseña cuando ya salió por la puerta.</p></div>
        <div className="tb-vs">
          <article className="tb-stat tb-rv"><small>HOY</small><strong>Buscar, encontrar, escribir…</strong><p>Para opinar tienen que encontrar tu perfil y adivinar dónde. Muchos lo dejan para después, y ese después no llega.</p><div className="tb-bar"><i style={{ '--w': '14%' } as React.CSSProperties}/></div></article>
          <article className="tb-stat tb-stat-hi tb-rv"><small>CON TÁBORA</small><strong>Un toque y estás en tu ficha</strong><p>El cartel está justo donde pagan. Sin buscar nada y sin instalar apps: el camino ya está servido.</p><div className="tb-bar"><i style={{ '--w': '82%' } as React.CSSProperties}/></div></article>
        </div><p className="tb-ilus">Gráfico ilustrativo. No son datos de clientes reales.</p>
      </div></section>

      <section className="tb-section tb-demo-section" id="demo"><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">PROBALO VOS</span><h2>Así funciona cuando escanean tu cartel.</h2><p>La pantalla del teléfono replica el flujo actual de Tábora Reviews. El comercio es un ejemplo ilustrativo, no un cliente real.</p></div>
        <div className="tb-demo-grid">
          <div className="tb-demo-phone-wrap">
            <div className="tb-demo-label"><span className="tb-demo-dot"/> DEMO INTERACTIVA · NO REGISTRA ESCANEOS REALES</div>
            <div className="tb-phone">
              <div className="tb-phone-status"><span>9:41</span><span>●●●　▰</span></div>
              {demoStep === 'camera' ? <div className="tb-camera-screen">
                <div className="tb-camera-top"><span>Cámara</span><span>●　◉　⚙</span></div>
                <div className="tb-camera-view tb-camera-view-tortoni">
                  <div className="tb-camera-focus">
                    <img className="tb-tortoni-logo tb-tortoni-logo-camera" src="https://copperbridge.org/wp-content/uploads/2019/10/logo-rectangular-01.jpg" alt="Logotipo de Café Tortoni" onError={(event)=>{event.currentTarget.style.display='none';}}/>
                    <b>Gran Café Tortoni</b><small>Mostrador · Cartel QR + NFC</small>
                  </div>
                  <div className="tb-camera-corners"/>
                  <div className="tb-camera-scanline"/>
                </div>
                <div className="tb-camera-detected"><QrCode size={18}/><span><b>QR detectado</b><small>reviews.tabora.ar/r/•••••</small></span></div>
                <button className="tb-phone-demo-button" onClick={()=>{setScans((n)=>n+1);setDemoStep('redirect');}} type="button">Abrir enlace <ArrowRight size={15}/></button>
                <p className="tb-camera-note">Con NFC, el enlace se abre directamente.</p>
              </div> : demoStep === 'redirect' ? <RedirectExperience compact cartelName="Mostrador" actionLabel="Ir a reseñas ahora" onAction={()=>{setOpens((n)=>n+1);setDemoStep('google');}}/> : <div className="tb-google-screen">
                <div className="tb-google-top"><span className="tb-google-g">G</span><b>Google Maps</b><span>⋮</span></div>
                <div className="tb-google-map-art"><MapPin size={30}/><span>Av. de Mayo</span></div>
                <div className="tb-google-place">
                  <img className="tb-tortoni-logo" src="https://copperbridge.org/wp-content/uploads/2019/10/logo-rectangular-01.jpg" alt="Logotipo de Café Tortoni" onError={(event)=>{event.currentTarget.style.display='none';}}/>
                  <div><h3>Gran Café Tortoni</h3><p>Av. de Mayo 825 · Buenos Aires</p><small>Cafetería · Sitio histórico de Buenos Aires</small></div>
                </div>
                <div className="tb-google-actions"><span>Cómo llegar</span><span>Guardar</span><span>Compartir</span></div>
                <a className="tb-google-open" href="https://www.google.com/maps/search/Lunch%2Bat%2BCaf%C3%A9+Tortoni%2C%2BBuenos+Aires%2C%2BArgentina" target="_blank" rel="noreferrer">Ver ficha en Google Maps <ExternalLink size={13}/></a>
                <button className="tb-google-retry" onClick={()=>setDemoStep('camera')} type="button">Volver a probar</button>
              </div>}
            </div>
            <p className="tb-phone-caption">Tocá el botón para recorrer el escaneo, la redirección y el destino.</p>
            <p className="tb-real-business-note">Ejemplo con un comercio real. Tábora no está afiliada a Café Tortoni.</p>
          </div>
          <div className="tb-demo-explain">
            <div className="tb-demo-step"><span>01</span><div><b>Escaneás el QR</b><p>La cámara detecta el enlace único del cartel. Con NFC, el celular abre ese enlace directamente.</p></div></div>
            <div className="tb-demo-step"><span>02</span><div><b>Tábora procesa el cartel</b><p>Registra el escaneo y prepara la redirección al destino configurado por el comercio.</p></div></div>
            <div className="tb-demo-step"><span>03</span><div><b>Llegás a Google Maps</b><p>El cliente termina en la ficha del comercio para consultar o dejar su reseña.</p></div></div>
            <div className="tb-live" aria-live="polite"><div className="tb-live-head"><b>Así lo ve el dueño</b><span><i/> en vivo · ejemplo</span></div>
              <div className="tb-live-grid"><div key={`s${scans}`} className="tb-bump"><small>Toques al cartel</small><strong>{scans}</strong></div><div key={`o${opens}`} className="tb-bump"><small>Fueron a reseñar</small><strong>{opens}</strong></div><div><small>Conversión</small><strong>{conv}%</strong></div></div>
              <p>Recorré la demo del celu y mirá cómo se mueven los números.</p></div>
            <div className="tb-demo-disclaimer"><LockKeyhole size={17}/><span>Esta demo es ilustrativa: no consulta la base de datos ni suma escaneos reales.</span></div>
          </div>
        </div>
      </div></section>

      <section className="tb-section" id="como-funciona"><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">HECHO PARA EL DÍA A DÍA</span><h2>Fácil para tu cliente. Útil para vos.</h2></div>
        <div className="tb-benefit-grid">{BENEFITS.map(({icon:Icon,title,text})=><article className="tb-benefit" key={title}><span className="tb-benefit-icon"><Icon size={22}/></span><h3>{title}</h3><p>{text}</p></article>)}</div>
      </div></section>

      <section className="tb-section tb-steps-section"><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">ARRANCÁS EN TRES PASOS</span><h2>Tu comercio, conectado.</h2></div>
        <div className="tb-steps"><article><span>01</span><div><Store size={22}/><h3>Registrá tu comercio</h3><p>Creá tu cuenta y vinculá tu ficha de Google.</p></div></article><article><span>02</span><div><QrCode size={22}/><h3>Activá tus carteles</h3><p>Vinculá cada cartel al comercio y elegí dónde ubicarlo.</p></div></article><article><span>03</span><div><BarChart3 size={22}/><h3>Seguí la actividad</h3><p>Consultá los escaneos y el rendimiento desde tu panel.</p></div></article></div>
      </div></section>

      <section className="tb-section tb-faq-section" id="preguntas"><div className="tb-wrap tb-faq-wrap">
        <div><span className="tb-kicker">PREGUNTAS FRECUENTES</span><h2>Lo que está bueno saber.</h2><p className="tb-section-copy">Sin vueltas ni letra chica.</p></div>
        <div className="tb-faq-list">{FAQ.map(([q,a],i)=><div className="tb-faq-item" key={q}><button type="button" aria-expanded={faqOpen===i} onClick={()=>setFaqOpen(faqOpen===i?null:i)}><span>{q}</span><ChevronDown size={19}/></button>{faqOpen===i&&<p>{a}</p>}</div>)}</div>
      </div></section>

      <section className="tb-final-section"><div className="tb-wrap tb-final-card"><div className="tb-final-icon"><Sparkles size={25}/></div><span className="tb-kicker">TÁBORA REVIEWS</span><h2>Hacé que sea fácil dejar una reseña.</h2><p>Creá tu cuenta y empezá a conectar tus carteles con tu comercio.</p><Link className="tb-button tb-button-primary" to="/registro">Crear mi cuenta <ArrowRight size={17}/></Link></div></section>

      <footer className="tb-footer"><div className="tb-wrap tb-footer-inner">
        <Link className="tb-brand" to="/"><span className="tb-brand-mark"><Star size={17} fill="currentColor"/></span><span>tábora<span className="tb-brand-light"> reviews</span></span></Link>
        <span>© {new Date().getFullYear()} Tábora Reviews · Argentina</span>
        <div><Link to="/privacidad">Privacidad</Link><Link to="/terminos">Términos</Link><Link to="/arrepentimiento">Arrepentimiento</Link></div>
      </div></footer>
    </main>
  );
};
export default LandingView;
