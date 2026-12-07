import { preferencia, vibrar } from './multimodal.mjs';
/* ==========================================
   VOLUNTURNO — RETROALIMENTACIÓN GLOBAL
   Sonidos, iconos y notificaciones
   ========================================== */

const sonidos = {
  pulsacion: [
    [440, 0, 0.055, 0.025]
  ],

  exito: [
    [523.25, 0, 0.15, 0.095],
    [659.25, 0.12, 0.15, 0.09],
    [783.99, 0.24, 0.25, 0.075]
  ],

  error: [
    [349.23, 0, 0.18, 0.085],
    [261.63, 0.21, 0.24, 0.085]
  ],

  advertencia: [
    [392, 0, 0.14, 0.07],
    [440, 0.20, 0.18, 0.06]
  ],

  informacion: [
    [587.33, 0, 0.18, 0.07],
    [659.25, 0.14, 0.20, 0.06]
  ],

  cancelacion: [
    [440, 0, 0.12, 0.06],
    [329.63, 0.14, 0.18, 0.05]
  ]
};

const iconos = {
  exito: `
    <path d="M9 18l5 5 11-12"/>
    <path d="M26 9c-1-4-5-6-9-5
      1 4 4 6 9 5z"
      fill="currentColor" stroke="none"/>
  `,

  error: `
    <path d="M10 10l12 12M22 10L10 22"/>
    <path d="M25 3v5M22.5 5.5h5"
      stroke-width="1.5"/>
  `,

  advertencia: `
    <path d="M16 8v10M16 23h.01"/>
  `,

  informacion: `
    <path d="M16 14v10M16 8h.01"/>
  `,

  cancelacion: `
    <path d="M10 16h12"/>
  `
};

const clavesAviso = {"exito": "dashboardLive.stateIdeal", "error": "dialogos.error", "advertencia": "dialogos.warning", "informacion": "dialogos.info", "cancelacion": "shiftLive.cancelled", "cerrar": "dashboardLive.closeNotice"};
const textosAviso = {
  "es": {
    "exito": "Información actualizada",
    "error": "No se pudo completar",
    "advertencia": "Revisa antes de continuar",
    "informacion": "Información",
    "cancelacion": "Operación cancelada.",
    "cerrar": "Cerrar notificación"
  },
  "en": {
    "exito": "Information up to date",
    "error": "Could not complete",
    "advertencia": "Review before continuing",
    "informacion": "Information",
    "cancelacion": "Operation cancelled.",
    "cerrar": "Dismiss notification"
  },
  "qu": {
    "exito": "Willakuy musuqyachisqa",
    "error": "Mana rurayta atikunchu",
    "advertencia": "Manaraq qatichkaspa qhaway",
    "informacion": "Willakuy",
    "cancelacion": "Ruray saqisqa.",
    "cerrar": "Willakuyta wichqay"
  }
};
function textosActuales(){return textosAviso[document.documentElement.lang.split("-")[0]] || textosAviso.es;}

let contextoAudio = null;
let inicializado = false;
let ultimoClic = 0;

let siguienteSonido = 0;
const osciladoresActivos = new Set();

/* Consultar la preferencia existente */

export function sonidoHabilitado() { return preferencia('sonido'); }

/* Preparar el contexto de audio */

async function prepararAudio() {
  if (!sonidoHabilitado()) return null;

  try {
    const Audio = window.AudioContext ||
      window.webkitAudioContext;

    if (!Audio) return null;

    if (!contextoAudio) {
      contextoAudio = new Audio();
    }

    if (contextoAudio.state === 'suspended') {
      await contextoAudio.resume();
    }

    return contextoAudio;
  } catch {
    return null;
  }
}

/* Reproducir una firma sonora */

export async function reproducirSonido(
  tipo = 'pulsacion'
) {
  if (!sonidoHabilitado()) return;

  if (tipo === 'pulsacion') {
    const ahora = Date.now();

    if (ahora - ultimoClic < 80) return;

    ultimoClic = ahora;
  }

  const audio = await prepararAudio();

  if (!audio || !sonidoHabilitado()) return;

  const firma = sonidos[tipo] ||
    sonidos.informacion;

  // Evitar superponer demasiados sonidos.

  if (
    tipo === 'pulsacion' &&
    siguienteSonido > audio.currentTime
  ) return;

  const inicio = Math.max(
    audio.currentTime + 0.015,
    siguienteSonido
  );

  try {
    for (const [
      frecuencia,
      retraso,
      duracion,
      volumen
    ] of firma) {

      const oscilador = audio.createOscillator();
      const ganancia = audio.createGain();

      const tiempo = inicio + retraso;

      oscilador.type =
        tipo === 'error' ? 'triangle' : 'sine';

      oscilador.frequency.value = frecuencia;

      ganancia.gain.setValueAtTime(
        0.0001, tiempo
      );

      ganancia.gain.exponentialRampToValueAtTime(
        volumen, tiempo + 0.012
      );

      ganancia.gain.exponentialRampToValueAtTime(
        0.0001, tiempo + duracion
      );

      oscilador.connect(ganancia);
      ganancia.connect(audio.destination);

      osciladoresActivos.add(oscilador);
      oscilador.start(tiempo);
      oscilador.stop(tiempo + duracion);

      oscilador.onended = () => {
        osciladoresActivos.delete(oscilador);
        oscilador.disconnect();
        ganancia.disconnect();
      };
    }

    siguienteSonido = inicio + Math.max(
      ...firma.map(nota => nota[1] + nota[2])
    );
  } catch {
    // Un fallo de audio no interrumpe el sistema.
  }
}

/* Generar iconos SVG personalizados */

export function obtenerIcono(tipo) {
  return `
    <svg
      viewBox="0 0 32 32"
      width="32"
      height="32"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle
        cx="16"
        cy="16"
        r="13.5"
        stroke-width="1.5"
        opacity="0.45"
      />

      ${iconos[tipo] || iconos.informacion}
    </svg>
  `;
}

/* Contenedor global de notificaciones */

function obtenerContenedor() {
  let contenedor = document.getElementById(
    'vt-notificaciones-globales'
  );

  if (!contenedor) {
    contenedor = document.createElement('div');

    contenedor.id = 'vt-notificaciones-globales';
    contenedor.className = 'vt-toast-contenedor';

    document.body.appendChild(contenedor);
  }

  return contenedor;
}

// Duración de avisos temporales; los errores requieren cierre explícito o un error más reciente.
const duracionesAviso = {
  exito: 5000,
  informacion: 5000,
  cancelacion: 5000,
  advertencia: 8000,
  error: Infinity
};

const cierresAviso = new WeakMap();

// Pausar mientras se lee con el puntero o se navega con el teclado.
function programarCierre(aviso, tipo) {
  let restante = duracionesAviso[tipo] ?? 5000;
  const focoOrigen = document.activeElement;
  let temporizador = null;
  let inicio = 0;
  let punteroDentro = aviso.matches(':hover');
  let focoDentro = aviso.contains(document.activeElement);
  let cerrado = false;

  function pausar() {
    if (temporizador === null) return;
    window.clearTimeout(temporizador);
    temporizador = null;
    restante = Math.max(0, restante - (performance.now() - inicio));
  }

  function cerrar() {
    if (cerrado) return;
    cerrado = true;
    pausar();
    cierresAviso.delete(aviso);
    const teniaFoco = aviso.contains(document.activeElement);
    aviso.remove();
    if(teniaFoco && !document.querySelector("dialog[open]")){
      if(focoOrigen instanceof HTMLElement && focoOrigen.isConnected && !focoOrigen.closest("[hidden],[inert]") && !focoOrigen.matches(":disabled")) focoOrigen.focus({preventScroll:true});
      else document.getElementById("contenido-principal")?.focus({preventScroll:true});
    }
  }

  function continuar() {
    if (cerrado || temporizador !== null || punteroDentro || focoDentro || !Number.isFinite(restante)) return;
    if (restante <= 0) { cerrar(); return; }
    inicio = performance.now();
    temporizador = window.setTimeout(cerrar, restante);
  }

  aviso.addEventListener('pointerenter', () => {
    punteroDentro = true;
    pausar();
  });
  aviso.addEventListener('pointerleave', () => {
    punteroDentro = false;
    continuar();
  });
  aviso.addEventListener('focusin', () => {
    focoDentro = true;
    pausar();
  });
  aviso.addEventListener('focusout', evento => {
    focoDentro = evento.relatedTarget instanceof Node && aviso.contains(evento.relatedTarget);
    continuar();
  });
  aviso.querySelector('button').addEventListener('click', cerrar);
  cierresAviso.set(aviso, cerrar);
  continuar();
}

/* Mostrar notificaciones personalizadas */

export function notificar(
  tipo,
  mensaje,
  titulo
) {
  if (!Object.hasOwn(iconos, tipo)) {
    tipo = 'informacion';
  }

  const contenedor = obtenerContenedor();

  const aviso = document.createElement('div');

  aviso.className = `vt-toast vt-toast--${tipo}`;

  aviso.setAttribute(
    'role',
    tipo === 'error' ? 'alert' : 'status'
  );

  aviso.setAttribute('aria-atomic', 'true');

  aviso.innerHTML = `
    <div class="vt-toast-icono">
      ${obtenerIcono(tipo)}
    </div>

    <div class="vt-toast-contenido">
      <strong></strong>
      <p></p>
    </div>

    <button
      type="button"
      class="vt-toast-cerrar"
      data-i18n-aria-label="dashboardLive.closeNotice"
      data-vt-no-sound
    >
      ×
    </button>
  `;

  const encabezado = aviso.querySelector('strong');
  encabezado.textContent = titulo || textosActuales()[tipo];
  if(!titulo) encabezado.dataset.i18n = clavesAviso[tipo];
  aviso.querySelector('button').setAttribute('aria-label', textosActuales().cerrar);

  aviso.querySelector('p').textContent =
    String(mensaje || '');

  // Mantener un máximo de tres avisos visibles y limpiar sus temporizadores.
  while (contenedor.children.length >= 3) {
    const candidatos = Array.from(contenedor.children).filter(nodo => !nodo.contains(document.activeElement));
    const anterior = candidatos.find(nodo => !nodo.classList.contains('vt-toast--error')) || (tipo === 'error' ? candidatos[0] : null);
    if(!anterior){ retroalimentar(tipo); return; }
    const cerrarAnterior = cierresAviso.get(anterior);
    if (cerrarAnterior) cerrarAnterior();
    else anterior.remove();
  }

  contenedor.appendChild(aviso);
  programarCierre(aviso, tipo);

  retroalimentar(tipo);
}

export function retroalimentar(tipo) {
  void reproducirSonido(tipo);
  vibrar(tipo);
}

/* Inicialización global de botones */

export function iniciarFeedback() {
  if (inicializado) return;

  inicializado = true;
  document.addEventListener('volunturno:sonido-cambiado', () => {
    if (!sonidoHabilitado()) {
      for (const o of osciladoresActivos) try { o.stop(); } catch {}
      osciladoresActivos.clear(); siguienteSonido = 0;
    } else { void prepararAudio(); }
  });

  document.addEventListener(
    'pointerdown',
    () => {
      void prepararAudio();
    },
    true
  );

  document.addEventListener(
    'keydown',
    evento => {
      if (
        evento.key === 'Enter' ||
        evento.key === ' '
      ) {
        void prepararAudio();
      }
    },
    true
  );

  document.addEventListener(
    'click',
    evento => {
      if (!(evento.target instanceof Element)) {
        return;
      }

      const boton = evento.target.closest(
        'button, a[href], [role="button"], ' +
        'input[type="submit"], input[type="button"]'
      );

      if (!boton) return;

      if (
        boton.matches(':disabled') ||
        boton.getAttribute('aria-disabled') === 'true'
      ) return;

      // Un único sonido de pulsación para los controles habilitados.

      if (
        boton.closest(
          '[data-vt-no-sound], [inert]'
        )
      ) return;

      void reproducirSonido('pulsacion');
    },
    true
  );

  // Disponible para los demás módulos del sistema.

  window.VolunTurnoFeedback = {
    notificar,
    reproducirSonido,
    obtenerIcono,
    sonidoHabilitado
  };
}
