import { api } from '../db/api.js';
import { showToast } from '../core/app.js';

const $ = (id) => document.getElementById(id);

// Igual que los getters del backend (getAgendaConfig / getAutopublishConfig):
// ningún campo numérico puede escribir un valor fuera de rango. Antes `num()`
// devolvía 0 para un campo vacío (`Number('') === 0`), el backend reclampaba en
// silencio y el usuario veía cómo su guardado "no tomaba". Este helper es el
// único lugar donde se decide qué se guarda, así que los rangos van anotados
// junto a cada campo.
function limite(valor, def, min, max) {
  const n = Number(valor);
  if (valor === '' || !Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}

// Los tiempos tienen decimales (3.2 s, 1.5 s), así que no pueden pasar por
// `limite`, que redondea a entero. Un campo vacío cae al valor de siempre.
function limiteDecimal(valor, def, min, max) {
  if (valor === '') return def;
  const n = Number(valor);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

const checked = (id) => !!$(id)?.checked;

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

// Para valores dentro de `value="..."`/`placeholder="..."`. La comilla simple
// también se escapa porque el atributo puede viajar por HTML generado.
function escAttr(s) {
  return esc(s).replace(/'/g, '&#39;');
}

// Copia de backend/lib/groupPublisher/tiempos.js (TIEMPOS_UI). La vista no
// puede importar el backend, así que este literal debe mantenerse sincronizado.
// El backend vuelve a validar todo al guardar; esto solo guía los campos.
const TIEMPOS_UI = {
  defaults: {
    composer_s: 3.2,
    aviso_s: 2.2,
    vaciado_s: 30,
    confirmacion_s: 120,
    muestras_vacio: 6,
    colchon_red_s: 1.5,
  },
  limites: {
    composer_s: { min: 1.5, max: 5 },
    aviso_s: { min: 1, max: 6 },
    vaciado_s: { min: 10, max: 60 },
    confirmacion_s: { min: 30, max: 120 },
    muestras_vacio: { min: 3, max: 10, entero: true },
    colchon_red_s: { min: 0.5, max: 5 },
  },
  perfiles: {
    seguro: {
      composer_s: 3.2, aviso_s: 2.2, vaciado_s: 30, confirmacion_s: 120,
      muestras_vacio: 6, colchon_red_s: 1.5, confirm_red: false,
    },
    rapido: {
      composer_s: 2.5, aviso_s: 1.5, vaciado_s: 15, confirmacion_s: 60,
      muestras_vacio: 4, colchon_red_s: 1, confirm_red: true,
    },
  },
};

const TIEMPOS_CAMPOS = [
  { clave: 'composer_s', grupo: 'Compositor', titulo: 'Espera por intento (s)',
    ayuda: 'Cuánto espera tras cada intento de abrir el compositor (hasta 6 intentos).', paso: 0.1 },
  { clave: 'aviso_s', grupo: 'Después de publicar', titulo: 'Ventana del aviso «Publicando…» (s)',
    ayuda: 'Tras pulsar Publicar, cuánto se busca el aviso de confirmación.', paso: 0.1 },
  { clave: 'vaciado_s', grupo: 'Después de publicar', titulo: 'Tope para que el compositor se vacíe (s)',
    ayuda: 'Si el texto sigue ahí pasado este tiempo, se avisa y se sigue.', paso: 1 },
  { clave: 'confirmacion_s', grupo: 'Después de publicar', titulo: 'Tope para confirmar el envío (s)',
    ayuda: 'Sin confirmación en este tiempo se cierra igual y se anota «no se pudo confirmar».', paso: 1 },
  { clave: 'muestras_vacio', grupo: 'Cierre de la pestaña', titulo: 'Lecturas seguidas con el compositor vacío',
    ayuda: 'Cada lectura es de ~1 s. Menos lecturas cierra antes, con menos certeza.', paso: 1 },
  { clave: 'colchon_red_s', grupo: 'Cierre de la pestaña', titulo: 'Colchón de red quieta (s)',
    ayuda: 'Silencio de red exigido antes de cerrar. Solo cuenta con la confirmación rápida.', paso: 0.1 },
];
const TIEMPOS_CLAVES = TIEMPOS_CAMPOS.map((c) => c.clave);
const PERFILES_OK = ['seguro', 'rapido', 'personalizado'];
const METODOS_OK = ['teclado', 'insertText', 'ctrlv', 'pasteEvent'];
const ORDENES_COMPOSITOR_OK = ['imagenes-grupos-texto', 'texto-imagenes-grupos'];

export async function render(container) {
  container.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text-secondary)">Cargando ajustes...</div>';

  let settings = {};
  let status = {};
  let backups = [];
  try {
    [settings, status, backups] = await Promise.all([api.getSettings(), api.getStatus(), api.getBackups()]);
  } catch (err) {
    container.innerHTML = `<div class="page"><p style="color:var(--danger)">No se pudieron cargar los ajustes: ${esc(err.message)}</p></div>`;
    return;
  }

  const pc = settings.publish_config || {};
  const ag = pc.agenda || {};
  const ap = pc.autopublish || {};
  const ms = pc.master || {};
  const cuentaA = pc.cuentas && pc.cuentas.A && typeof pc.cuentas.A === 'object' ? pc.cuentas.A : {};

  // Secretos: el GET jamás manda los valores reales, solo la máscara y una
  // bandera. Si un servidor anterior no envía la bandera, reconocemos la máscara
  // para no pintarla como si fuera la clave: guardarla sería el bug de 2026-10-03.
  const ai = pc.ai && typeof pc.ai === 'object' ? pc.ai : {};
  const fb = pc.facebook && typeof pc.facebook === 'object' ? pc.facebook : {};
  const MASCARA_UI = '•'.repeat(8);
  const aiSet = ai._api_key_set === true || ai.api_key === MASCARA_UI;
  const fbSet = fb._access_token_set === true || fb.access_token === MASCARA_UI;

  // Pintar los valores EFECTIVOS que informa /status (base → entorno → default)
  // cuando el campo no está guardado. Si se pintara vacío, el primer "Guardar"
  // congelaría en la BD lo que hoy viene del entorno. El proxy es la excepción:
  // un string vacío guardado es "sin proxy" explícito y gana al entorno.
  const efectivas = Array.isArray(status.cuentas) ? status.cuentas : [];
  const efA = efectivas.find((c) => c && c.id === 'A') || {};
  const portGuardado = Number(cuentaA.debugPort);
  const portOk = Number.isFinite(portGuardado) && portGuardado >= 1024 && portGuardado <= 65535;
  const cuenta = {
    profileDir: efA.profileDir || (typeof cuentaA.profileDir === 'string' ? cuentaA.profileDir.trim() : ''),
    debugPort: portOk ? portGuardado : (efA.debugPort || 9222),
    proxy: typeof cuentaA.proxy === 'string' ? cuentaA.proxy.trim() : (efA.proxy || ''),
    fbProfile: (typeof cuentaA.fbProfile === 'string' && cuentaA.fbProfile.trim())
      ? cuentaA.fbProfile.trim() : (efA.fbProfile || ''),
  };

  // Cuenta B y modo A/B. Igual criterio que A: lo guardado manda, y si falta se
  // pintan los valores efectivos de /status para no congelar los del entorno.
  const cuentaBGuardada = pc.cuentas && pc.cuentas.B && typeof pc.cuentas.B === 'object' ? pc.cuentas.B : {};
  const efB = efectivas.find((c) => c && c.id === 'B') || {};
  const puertoBGuardado = Number(cuentaBGuardada.debugPort);
  const puertoBOk = Number.isFinite(puertoBGuardado) && puertoBGuardado >= 1024 && puertoBGuardado <= 65535;
  const cuentaB = {
    profileDir: efB.profileDir || (typeof cuentaBGuardada.profileDir === 'string' ? cuentaBGuardada.profileDir.trim() : ''),
    debugPort: puertoBOk ? puertoBGuardado : (efB.debugPort || 9223),
    proxy: typeof cuentaBGuardada.proxy === 'string' ? cuentaBGuardada.proxy.trim() : (efB.proxy || ''),
    fbProfile: (typeof cuentaBGuardada.fbProfile === 'string' && cuentaBGuardada.fbProfile.trim())
      ? cuentaBGuardada.fbProfile.trim() : (efB.fbProfile || ''),
  };
  const modoRaw = String((pc.cuentas && pc.cuentas.modo) || '').toLowerCase();
  const MODOS_OK = ['alternado', 'a', 'b'];
  const modoGuardado = MODOS_OK.includes(modoRaw)
    ? (modoRaw === 'a' ? 'A' : modoRaw === 'b' ? 'B' : 'alternado')
    : 'alternado';
  const modoEfectivo = String(status.modo || '').toUpperCase();
  const modoForzado = (modoEfectivo === 'A' || modoEfectivo === 'B') && modoEfectivo !== modoGuardado;

  // Defaults del backend (DEFAULT_AGENDA / DEFAULT_AUTO_PUBLISH / DEFAULT_MASTER)
  const AG = {
    auto: true, tick_min: 1, catchup_hours: 24, grupos_por_post: 9,
    min_gap_min: 5, gap_modo: 'fijo', gap_max_min: 5, max_per_hour: 12,
    dedupe_hours: 6, breaker_failures: 3, breaker_cooldown_min: 60,
    auto_retry: true, retry_max: 2, retry_delay_min: 15, lote_retry: false,
  };
  const AP = {
    enabled: false, mode: 'publish', daily_cap: 6, hours_from: 8, hours_to: 21,
    min_gap_min: 45, worker_batch: 3, tick_min: 5,
  };
  const v = (obj, key) => (obj[key] === undefined ? AG[key] : obj[key]);
  const va = (obj, key) => (obj[key] === undefined ? AP[key] : obj[key]);
  const masterOn = ms.on !== false;

  // Estado vivo del publicador (solo lectura). Viene en /api/status; con un
  // servidor anterior a este cambio simplemente no se muestra, no rompe la vista.
  const est = status.estado && typeof status.estado === 'object' ? status.estado : {};
  const brk = est.breaker && typeof est.breaker === 'object' ? est.breaker : {};
  const ultimo = est.ultimo_intento && typeof est.ultimo_intento === 'object' ? est.ultimo_intento : null;
  const fmtHora = (s) => {
    if (typeof s !== 'string' || !s) return '(sin registro)';
    const iso = s.includes('T') ? s : s.replace(' ', 'T');
    const d = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : iso + 'Z');
    return Number.isNaN(d.getTime()) ? s : d.toLocaleString();
  };
  const brkPausa = brk.en_pausa === true;
  const brkTexto = brkPausa
    ? `Corte activo por ${brk.fallos_seguidos || brk.ultimos_fallos || 0} fallos seguidos — se reanuda en ${brk.reanuda_en_min} min`
    : (Number(brk.fallos_seguidos) > 0
      ? `${brk.fallos_seguidos} fallo(s) seguido(s) registrado(s), sin corte activo`
      : 'Sin cortes registrados');
  const ultimoTexto = ultimo
    ? `${fmtHora(ultimo.at)}${ultimo.hace_min === null ? '' : ` (hace ${ultimo.hace_min} min)`}`
    : '(sin registro)';
  const gapTexto = ultimo && Number(ultimo.gap_ms) > 0
    ? `${Math.round((ultimo.gap_ms / 60000) * 10) / 10} min (sorteado para ese post)`
    : 'Fijo / sin sorteo';
  const loteTexto = est.lote_desde ? esc(est.lote_desde) : '(desde el principio)';

  // Técnica de texto: cualquier valor raro cae a 'teclado', igual que el backend.
  const metodo = METODOS_OK.includes(pc.metodo_texto) ? pc.metodo_texto : 'teclado';
  const ordenCompositor = ORDENES_COMPOSITOR_OK.includes(pc.orden_compositor)
    ? pc.orden_compositor : 'imagenes-grupos-texto';
  const agregarGruposCompositor = pc.agregar_grupos_compositor !== false;

  // Tiempos: mismo criterio que resolverTiempos() del backend. Sin `tiempos`
  // guardado, quien ya tenía la confirmación rápida activada queda en
  // "personalizado" para no ver cambiar nada.
  const tg = pc.tiempos && typeof pc.tiempos === 'object' ? pc.tiempos : null;
  const perfil = tg && PERFILES_OK.includes(tg.perfil)
    ? tg.perfil : (pc.confirm_red === true ? 'personalizado' : 'seguro');
  const confirmRed = tg ? tg.confirm_red === true : pc.confirm_red === true;
  const valoresGuardados = (tg && tg.valores && typeof tg.valores === 'object') ? tg.valores : {};
  const valoresIniciales = { ...TIEMPOS_UI.defaults };
  for (const c of TIEMPOS_CAMPOS) {
    const lim = TIEMPOS_UI.limites[c.clave];
    const raw = valoresGuardados[c.clave];
    if (raw === undefined || raw === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    valoresIniciales[c.clave] = lim.entero
      ? Math.max(lim.min, Math.min(lim.max, Math.round(n)))
      : Math.min(lim.max, Math.max(lim.min, Math.round(n * 10) / 10));
  }
  const TIEMPOS_INICIAL = perfil === 'personalizado' ? valoresIniciales : TIEMPOS_UI.perfiles[perfil];

  const camposTiempoHTML = TIEMPOS_CAMPOS.map((c) => {
    const lim = TIEMPOS_UI.limites[c.clave];
    return `<div class="form-group" style="margin-bottom:8px">
      <label style="display:block">${c.titulo}
        <span style="color:var(--text-secondary);font-size:.78rem">(de siempre: ${TIEMPOS_UI.defaults[c.clave]}; permitido ${lim.min}–${lim.max})</span>
      </label>
      <input class="form-control" type="number" id="ti_${c.clave}" step="${c.paso}"
        min="${lim.min}" max="${lim.max}" value="${TIEMPOS_INICIAL[c.clave]}" />
      <small style="color:var(--text-secondary)">${c.ayuda}</small>
    </div>`;
  }).join('');

  container.innerHTML = `
    <div class="page">
      <div class="page-header">
        <div>
          <h1>Ajustes del publicador</h1>
          <p>Cuenta única (${esc(status.account || 'A')}) · ${esc(status.label || 'Cuenta A')}</p>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn btn--secondary" id="btn-recargar">Recargar</button>
          <button class="btn btn--primary" id="btn-guardar">Guardar todo</button>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;border-left:4px solid ${masterOn ? 'var(--success)' : 'var(--danger)'}">
        <div class="card-header"><h2>Interruptor maestro</h2></div>
        <div class="card-body">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="ms_on" ${masterOn ? 'checked' : ''} style="width:18px;height:18px" />
            <span>${masterOn ? 'Publicador ENCENDIDO' : 'Publicador APAGADO — no sale nada'}</span>
          </label>
          <p style="margin-top:8px;font-size:.82rem;color:var(--text-secondary)">
            Apagado, se frenan los tres caminos: disparador por fecha, worker y botones manuales.
          </p>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;border-left:4px solid ${brkPausa ? 'var(--danger)' : 'var(--text-secondary)'}">
        <div class="card-header"><h2>Estado del publicador (solo lectura)</h2></div>
        <div class="card-body">
          <table style="width:100%;border-collapse:collapse;font-size:.85rem">
            <tr>
              <td style="padding:5px 10px 5px 0;color:var(--text-secondary);width:190px">Corte automático</td>
              <td style="padding:5px 0">${esc(brkTexto)}</td>
            </tr>
            ${brk.razon ? `<tr><td style="padding:5px 10px 5px 0;color:var(--text-secondary)">Motivo del último corte</td><td style="padding:5px 0">${esc(brk.razon)}</td></tr>` : ''}
            ${brk.at ? `<tr><td style="padding:5px 10px 5px 0;color:var(--text-secondary)">Fecha del corte</td><td style="padding:5px 0">${esc(fmtHora(brk.at))}</td></tr>` : ''}
            <tr>
              <td style="padding:5px 10px 5px 0;color:var(--text-secondary)">Último intento</td>
              <td style="padding:5px 0">${esc(ultimoTexto)}</td>
            </tr>
            <tr>
              <td style="padding:5px 10px 5px 0;color:var(--text-secondary)">Gap de ese post</td>
              <td style="padding:5px 0">${esc(gapTexto)}</td>
            </tr>
            <tr>
              <td style="padding:5px 10px 5px 0;color:var(--text-secondary)">Cursor del lote</td>
              <td style="padding:5px 0">${loteTexto}</td>
            </tr>
          </table>
          <p style="margin-top:10px;font-size:.8rem;color:var(--text-secondary)">
            Estos valores los escribe el publicador mientras corre. No se editan acá: se actualizan al recargar.
            El corte automático se reinicia solo cuando pasa el enfriamiento configurado abajo.
          </p>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Disparador por fecha (calendario)</h2></div>
        <div class="card-body">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:12px">
            <input type="checkbox" id="ag_auto" ${ag.auto === false ? '' : 'checked'} style="width:18px;height:18px" />
            <span>Publicar automáticamente a la hora agendada</span>
          </label>
          <div class="form-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px">
            <div class="form-group"><label>Tick (min)</label><input class="form-control" type="number" id="ag_tick" min="1" max="15" value="${v(ag, 'tick_min')}" /></div>
            <div class="form-group"><label>Recuperar vencidos hasta (h)</label><input class="form-control" type="number" id="ag_catchup" min="0" max="168" value="${v(ag, 'catchup_hours')}" /></div>
            <div class="form-group"><label>Grupos por post (lote)</label><input class="form-control" type="number" id="ag_grupos" min="1" max="30" value="${v(ag, 'grupos_por_post')}" /></div>
            <div class="form-group"><label>Separación mínima (min)</label><input class="form-control" type="number" id="ag_gap" min="1" max="1440" value="${v(ag, 'min_gap_min')}" /></div>
            <div class="form-group"><label>Modo de separación</label>
              <select class="form-control" id="ag_gap_modo">
                <option value="fijo" ${v(ag, 'gap_modo') === 'fijo' ? 'selected' : ''}>Fijo</option>
                <option value="rango" ${v(ag, 'gap_modo') === 'rango' ? 'selected' : ''}>Aleatorio en rango</option>
              </select>
            </div>
            <div class="form-group"><label>Separación máxima (min)</label><input class="form-control" type="number" id="ag_gap_max" min="1" max="1440" value="${Math.max(Number(v(ag, 'min_gap_min')) || 1, Number(v(ag, 'gap_max_min')) || 1)}" />
              <small style="color:var(--text-secondary);font-size:.72rem">En modo rango, el máximo nunca baja del mínimo.</small>
            </div>
            <div class="form-group"><label>Tope por hora</label><input class="form-control" type="number" id="ag_max_hora" min="1" max="60" value="${v(ag, 'max_per_hour')}" /></div>
            <div class="form-group"><label>Anti-duplicado (horas)</label><input class="form-control" type="number" id="ag_dedupe" min="0" max="168" value="${v(ag, 'dedupe_hours')}" /></div>
            <div class="form-group"><label>Cortar tras N fallos</label><input class="form-control" type="number" id="ag_breaker" min="1" max="20" value="${v(ag, 'breaker_failures')}" /></div>
            <div class="form-group"><label>Enfriamiento tras corte (min)</label><input class="form-control" type="number" id="ag_cooldown" min="5" max="1440" value="${v(ag, 'breaker_cooldown_min')}" /></div>
            <div class="form-group"><label>Reintentos adicionales (0 = desactivar)</label><input class="form-control" type="number" id="ag_retry_max" min="0" max="10" value="${v(ag, 'retry_max')}" />
              <small style="color:var(--text-secondary);font-size:.72rem">Solo fallos de red/timeout; los demás van a error.</small>
            </div>
            <div class="form-group"><label>Espera antes de cada reintento (min)</label><input class="form-control" type="number" id="ag_retry_delay" min="1" max="1440" value="${v(ag, 'retry_delay_min')}" />
              <small style="color:var(--text-secondary);font-size:.72rem">Recomendado: 15 min o más. Reintentar rápido empeora el bloqueo de Facebook.</small>
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-top:12px">
            <input type="checkbox" id="ag_retry" ${v(ag, 'auto_retry') ? 'checked' : ''} style="width:18px;height:18px" />
            <span>Reintentar fallos automáticamente</span>
          </label>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-top:8px">
            <input type="checkbox" id="ag_lote_retry" ${v(ag, 'lote_retry') ? 'checked' : ''} style="width:18px;height:18px" />
            <span>Reintentar lotes fallidos al final del día (solo A+B; acá queda apagado)</span>
          </label>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Worker con límites ("Correr vencidos")</h2></div>
        <div class="card-body">
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:12px">
            <input type="checkbox" id="ap_enabled" ${va(ap, 'enabled') ? 'checked' : ''} style="width:18px;height:18px" />
            <span>Worker habilitado</span>
          </label>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px">
            <div class="form-group"><label>Modo</label>
              <select class="form-control" id="ap_mode">
                <option value="publish" ${va(ap, 'mode') === 'publish' ? 'selected' : ''}>Publicar de verdad</option>
                <option value="prepare" ${va(ap, 'mode') === 'prepare' ? 'selected' : ''}>Solo preparar (sin enviar)</option>
              </select>
            </div>
            <div class="form-group"><label>Tope diario</label><input class="form-control" type="number" id="ap_cap" min="1" max="100" value="${va(ap, 'daily_cap')}" /></div>
            <div class="form-group"><label>Desde hora</label><input class="form-control" type="number" id="ap_from" min="0" max="23" value="${va(ap, 'hours_from')}" /></div>
            <div class="form-group"><label>Hasta hora</label><input class="form-control" type="number" id="ap_to" min="0" max="24" value="${va(ap, 'hours_to')}" /></div>
            <div class="form-group"><label>Separación mínima (min)</label><input class="form-control" type="number" id="ap_gap" min="5" max="240" value="${va(ap, 'min_gap_min')}" /></div>
            <div class="form-group"><label>Lote por tick</label><input class="form-control" type="number" id="ap_batch" min="1" max="20" value="${va(ap, 'worker_batch')}" /></div>
            <div class="form-group"><label>Tick (min)</label><input class="form-control" type="number" id="ap_tick" min="1" max="120" value="${va(ap, 'tick_min')}" /></div>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Cuenta de Facebook (A)</h2></div>
        <div class="card-body">
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
            <div class="form-group"><label>Perfil de Chrome</label><input class="form-control" id="cu_profile" value="${esc(cuenta.profileDir)}" placeholder="%LOCALAPPDATA%/PublisherFbWeb/chrome-profiles/account-a" /></div>
            <div class="form-group"><label>Puerto de depuración</label><input class="form-control" type="number" id="cu_port" min="1024" max="65535" value="${esc(cuenta.debugPort)}" /></div>
            <div class="form-group"><label>Proxy (opcional)</label><input class="form-control" id="cu_proxy" value="${esc(cuenta.proxy)}" placeholder="http://usuario:clave@host:puerto" /></div>
            <div class="form-group"><label>Perfil de Facebook esperado</label><input class="form-control" id="cu_fb" value="${esc(cuenta.fbProfile)}" placeholder="https://www.facebook.com/tu.perfil" /></div>
          </div>
          <p style="margin:0 0 8px;font-size:.8rem;color:var(--text-secondary)">
            Si otro proyecto usa el puerto 9222, cambia este valor por uno libre (por ejemplo, 9224) y guarda los ajustes antes de abrir Chrome.
          </p>
          <p style="margin:0 0 8px;font-size:.8rem;color:var(--text-secondary)">
            El perfil se guarda en una carpeta dedicada a este publicador. Inicia sesión en Facebook una vez; no compartas esta carpeta con el Chrome normal ni con otro proyecto.
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <button class="btn btn--secondary" id="btn-abrir-chrome">Abrir Chrome de la cuenta A</button>
            <button class="btn btn--ghost" id="btn-ver-perfil">Ver perfil logueado</button>
          </div>
          <pre id="cu-resultado" style="display:none;margin-top:12px;padding:10px;background:var(--bg-secondary);border-radius:6px;font-size:.78rem;white-space:pre-wrap"></pre>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Cuenta B y modo A+B</h2></div>
        <div class="card-body">
          <div class="form-group" style="margin-bottom:12px">
            <label>Modo de publicación</label>
            <select class="form-control" id="cu_modo">
              <option value="alternado" ${modoGuardado === 'alternado' ? 'selected' : ''}>Alternado — A, B, A, B… (una cuenta por corrida)</option>
              <option value="A" ${modoGuardado === 'A' ? 'selected' : ''}>Solo A</option>
              <option value="B" ${modoGuardado === 'B' ? 'selected' : ''}>Solo B</option>
            </select>
            ${modoForzado ? `<p style="margin-top:6px;font-size:.8rem;color:var(--warning,#e8a300)">El entorno está forzando la cuenta ${esc(modoEfectivo)}. Para que el modo elegido tome efecto, comentá <code>FB_FORCE_ACCOUNT</code> en el <code>.env</code> y reiniciá.</p>` : ''}
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px">
            <div class="form-group"><label>Perfil de Chrome (B)</label><input class="form-control" id="cuB_profile" value="${esc(cuentaB.profileDir)}" placeholder="%LOCALAPPDATA%/PublisherFbWeb/chrome-profiles/account-b" /></div>
            <div class="form-group"><label>Puerto de depuración (B)</label><input class="form-control" type="number" id="cuB_port" min="1024" max="65535" value="${esc(cuentaB.debugPort)}" /></div>
            <div class="form-group"><label>Proxy de B (opcional)</label><input class="form-control" id="cuB_proxy" value="${esc(cuentaB.proxy)}" placeholder="http://usuario:clave@host:puerto" /></div>
            <div class="form-group"><label>Perfil de Facebook esperado (B)</label><input class="form-control" id="cuB_fb" value="${esc(cuentaB.fbProfile)}" placeholder="https://www.facebook.com/profile.php?id=..." /></div>
          </div>
          <p style="margin:0 0 8px;font-size:.8rem;color:var(--text-secondary)">
            Cada cuenta debe usar un puerto libre distinto; guarda los ajustes antes de abrir Chrome.
          </p>
          <p style="margin:0 0 8px;font-size:.8rem;color:var(--text-secondary)">
            B también usa un perfil exclusivo y requiere iniciar sesión una vez.
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <button class="btn btn--secondary" id="btn-abrir-chrome-b">Abrir Chrome de la cuenta B</button>
            <button class="btn btn--ghost" id="btn-ver-perfil-b">Ver perfil logueado (B)</button>
          </div>
          <pre id="cuB-resultado" style="display:none;margin-top:12px;padding:10px;background:var(--bg-secondary);border-radius:6px;font-size:.78rem;white-space:pre-wrap"></pre>
          <p style="margin-top:10px;font-size:.8rem;color:var(--text-secondary)">
            Alternar no duplica destinos: cada corrida usa un solo Chrome y un solo perfil. El turno en
            memoria arranca en A. Para dos procesos distintos hace falta además <code>COORD_URL</code> y
            <code>COORD_TOKEN</code>; este panel los deja como estaban.
          </p>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Secretos guardados</h2></div>
        <div class="card-body">
          <p style="margin:0;font-size:.82rem;color:var(--text-secondary)">
            Estos dos valores <strong>no intervienen en la publicación a grupos</strong>: se muestran para
            poder reemplazarlos o borrarlos sin perder el resto de la configuración. El servidor nunca
            los devuelve en claro. Si están configurados, el campo queda vacío y un guardado sin cambios
            los conserva.
          </p>
          <details style="margin-top:12px" ${aiSet || fbSet ? 'open' : ''}>
            <summary style="cursor:pointer;font-weight:600;font-size:.9rem">API key y token</summary>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:12px">
              <div class="form-group">
                <label>API key de IA</label>
                <input type="password" id="sec_ai_key" class="form-control" autocomplete="off"
                  value="" placeholder="${escAttr(aiSet ? 'Configurada — dejá vacío para conservar' : 'sk-or-v1-... / AIza...')}"
                  style="${aiSet ? 'border-color:var(--success)' : ''}" />
                ${aiSet ? `<label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:.78rem;color:var(--text-secondary)"><input type="checkbox" id="sec_ai_remove" value="1" /> Quitar la API key de la base</label>` : ''}
              </div>
              <div class="form-group">
                <label>Token de Facebook (Graph API)</label>
                <input type="password" id="sec_fb_token" class="form-control" autocomplete="off"
                  value="" placeholder="${escAttr(fbSet ? 'Configurado — dejá vacío para conservar' : 'EAAC...')}"
                  style="${fbSet ? 'border-color:var(--success)' : ''}" />
                ${fbSet ? `<label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:.78rem;color:var(--text-secondary)"><input type="checkbox" id="sec_fb_remove" value="1" /> Eliminar token guardado</label>` : ''}
              </div>
            </div>
            <p style="margin-top:10px;font-size:.8rem;color:var(--text-secondary)">
              Solo se guarda lo que escribas: vacío, la máscara o caracteres fuera de ASCII se ignoran y
              se conserva el valor anterior. La casilla de quitar gana siempre.
            </p>
            <p style="margin-top:6px;font-size:.8rem;color:var(--warning,#e8a300)">
              La API key tiene una copia de seguridad en el <code>.env</code>: si la quitás de la base,
              vuelve al reiniciar. Para borrarla del todo, eliminá <code>DANIMARVIS_AI_KEY</code> de ese archivo.
            </p>
          </details>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Tiempos del poster</h2></div>
        <div class="card-body">
          <div class="form-group">
            <label>Perfil de esperas</label>
            <select class="form-control" id="ti_perfil">
              <option value="seguro" ${perfil === 'seguro' ? 'selected' : ''}>Seguro — los valores de siempre</option>
              <option value="rapido" ${perfil === 'rapido' ? 'selected' : ''}>Rápido — esperas más cortas</option>
              <option value="personalizado" ${perfil === 'personalizado' ? 'selected' : ''}>Personalizado — tú eliges cada tiempo</option>
            </select>
          </div>
          <div style="margin-top:12px">${camposTiempoHTML}</div>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-top:8px">
            <input type="checkbox" id="ti_confirm_red" ${confirmRed ? 'checked' : ''} style="width:18px;height:18px" />
            <span>Confirmación rápida por red</span>
          </label>
          <p style="margin-top:8px;font-size:.82rem;color:var(--text-secondary)">
            Apagada, el publicador solo anota en el log cuándo habría podido cerrar la pestaña. Un tiempo
            demasiado corto puede cerrarla mientras Facebook todavía envía: el post se pierde y queda
            registrado como publicado. Con internet lento los tiempos se multiplican solos (hasta 3×).
          </p>
          <p style="margin-top:8px;font-size:.82rem;color:var(--text-secondary)">
            La separación entre publicaciones (gap) se ajusta en «Disparador por fecha» y es independiente del perfil.
          </p>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Técnica para poner el texto</h2></div>
        <div class="card-body">
          <p style="margin:0 0 12px;font-size:.82rem;color:var(--text-secondary)">
            Cómo se escribe el texto en el compositor. Si la técnica elegida falla, el publicador cae solo
            al <strong>teclado</strong> y lo deja anotado en el log.
          </p>
          <div class="form-group">
            <label>Técnica</label>
            <select class="form-control" id="mt_metodo">
              <option value="teclado" ${metodo === 'teclado' ? 'selected' : ''}>Teclado — carácter a carácter, probado pero lento</option>
              <option value="insertText" ${metodo === 'insertText' ? 'selected' : ''}>Inserción directa (Input.insertText) — rápido</option>
              <option value="ctrlv" ${metodo === 'ctrlv' ? 'selected' : ''}>Portapapeles + Ctrl+V — pisa tu portapapeles</option>
              <option value="pasteEvent" ${metodo === 'pasteEvent' ? 'selected' : ''}>Pegado sintético — como Ctrl+V sin usar el portapapeles</option>
            </select>
          </div>
          <p id="mt-aviso" style="display:none;margin-top:8px;font-size:.8rem;color:var(--warning,#e8a300)">
            Ojo con Ctrl+V: escribe el portapapeles del sistema en cada post. Si copiás algo mientras corre,
            el pegado puede tomar ese texto ajeno (hay una guarda, pero no es infalible).
          </p>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Orden del compositor</h2></div>
        <div class="card-body">
          <p style="margin:0 0 12px;font-size:.82rem;color:var(--text-secondary)">
            Elige en qué orden se preparan las imágenes, los grupos y el texto al publicar.
          </p>
          <div class="form-group">
            <label>Orden de preparación</label>
            <select class="form-control" id="pc_orden_compositor">
              <option value="imagenes-grupos-texto" ${ordenCompositor === 'imagenes-grupos-texto' ? 'selected' : ''}>Adjuntar imágenes → Añadir grupos → Pegar texto</option>
              <option value="texto-imagenes-grupos" ${ordenCompositor === 'texto-imagenes-grupos' ? 'selected' : ''}>Pegar texto → Adjuntar imágenes → Añadir grupos</option>
            </select>
          </div>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-top:12px">
            <input type="checkbox" id="pc_agregar_grupos_compositor" ${agregarGruposCompositor ? 'checked' : ''} style="width:18px;height:18px" />
            <span>Pasar por la fase «Añadir grupos»</span>
          </label>
          <p style="margin:8px 0 0;font-size:.82rem;color:var(--text-secondary)">
            Si se desmarca, se omite la selección de grupos adicionales; el post se publica en el grupo de destino.
          </p>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Respaldos de la base de datos</h2></div>
        <div class="card-body">
          <p style="margin:0 0 12px;font-size:.82rem;color:var(--text-secondary)">
            Se crea un respaldo diario a las 03:00 y uno semanal los domingos. Se conservan 7 diarios y 4 semanales.
            Los archivos incluyen toda la base y deben mantenerse protegidos.
          </p>
          <button class="btn btn--secondary btn--sm" id="btn-backup-now">Crear respaldo ahora</button>
          <div id="backup-list" style="margin-top:12px">
            ${backups.length
              ? backups.slice(0, 8).map(item => `
                <div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--border)">
                  <span>${esc(item.name)}</span>
                  <a href="/api/backups/${encodeURIComponent(item.name)}/download" download>Descargar</a>
                </div>`).join('')
              : '<span style="font-size:.82rem;color:var(--text-secondary)">Aún no hay respaldos.</span>'}
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-header"><h2>Seguridad de la cuenta</h2></div>
        <div class="card-body">
          <div class="form-row">
            <div class="form-group">
              <label for="auth-current-password">Contraseña actual</label>
              <input class="form-control" id="auth-current-password" type="password" autocomplete="current-password">
            </div>
            <div class="form-group">
              <label for="auth-new-password">Nueva contraseña (mínimo 12 caracteres)</label>
              <input class="form-control" id="auth-new-password" type="password" minlength="12" maxlength="256" autocomplete="new-password">
            </div>
            <div class="form-group">
              <label for="auth-confirm-password">Confirmar nueva contraseña</label>
              <input class="form-control" id="auth-confirm-password" type="password" minlength="12" maxlength="256" autocomplete="new-password">
            </div>
          </div>
          <button class="btn btn--secondary btn--sm" id="btn-change-password" style="margin-top:12px">Cambiar contraseña</button>
        </div>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:40px">
        <button class="btn btn--primary" id="btn-guardar-2">Guardar todo</button>
      </div>
    </div>
  `;

  // Los valores finos solo son editables en el perfil personalizado; en los
  // perfiles fijos se muestran los valores del perfil y se bloquean. Al salir de
  // "personalizado" se conservan los valores editados para no perderlos.
  const tiInput = (k) => $('ti_' + k);
  let personal = { ...valoresIniciales };
  let redPersonal = confirmRed;
  let perfilActual = $('ti_perfil').value;

  const leerValores = () => {
    const out = {};
    for (const k of TIEMPOS_CLAVES) {
      const lim = TIEMPOS_UI.limites[k];
      out[k] = lim.entero
        ? limite(tiInput(k).value, TIEMPOS_UI.defaults[k], lim.min, lim.max)
        : limiteDecimal(tiInput(k).value, TIEMPOS_UI.defaults[k], lim.min, lim.max);
    }
    return out;
  };
  const pintarTiempos = () => {
    const esPers = $('ti_perfil').value === 'personalizado';
    const base = esPers ? personal : TIEMPOS_UI.perfiles[$('ti_perfil').value];
    for (const k of TIEMPOS_CLAVES) { tiInput(k).value = base[k]; tiInput(k).disabled = !esPers; }
    $('ti_confirm_red').checked = esPers ? redPersonal : base.confirm_red === true;
    $('ti_confirm_red').disabled = !esPers;
  };
  $('ti_perfil').addEventListener('change', () => {
    if (perfilActual === 'personalizado') { personal = leerValores(); redPersonal = checked('ti_confirm_red'); }
    perfilActual = $('ti_perfil').value;
    pintarTiempos();
  });
  pintarTiempos();

  const pintarAvisoMetodo = () => {
    $('mt-aviso').style.display = $('mt_metodo').value === 'ctrlv' ? 'block' : 'none';
  };
  $('mt_metodo').addEventListener('change', pintarAvisoMetodo);
  pintarAvisoMetodo();

  const guardar = async () => {
    const gapModo = $('ag_gap_modo').value === 'rango' ? 'rango' : 'fijo';
    const gapMin = limite($('ag_gap').value, 5, 1, 1440);
    const gapMaxTxt = $('ag_gap_max').value.trim();
    // El backend hace exactamente esto: el máximo nunca baja del mínimo.
    const gapMax = gapMaxTxt === '' ? gapMin : Math.max(gapMin, limite(gapMaxTxt, gapMin, 1, 1440));
    const puertoTxt = $('cu_port').value.trim();

    // Secretos: se envía un campo SOLAMENTE si el usuario escribió uno nuevo o
    // marcó eliminarlo. Que el input esté vacío no significa "borrar": el merge
    // del servidor conserva lo vigente. Nunca mandamos la máscara que vino del GET.
    const secreto = {};
    const aiKey = $('sec_ai_key')?.value ?? '';
    const fbToken = $('sec_fb_token')?.value ?? '';
    if (checked('sec_ai_remove')) secreto.ai = { remove_ai_key: true };
    else if (aiKey !== '') secreto.ai = { api_key: aiKey };
    if (checked('sec_fb_remove')) secreto.facebook = { remove_fb_token: true };
    else if (fbToken !== '') secreto.facebook = { access_token: fbToken };

    const payload = {
      publish_config: {
        master: { on: checked('ms_on') },
        agenda: {
          auto: checked('ag_auto'),
          tick_min: limite($('ag_tick').value, 1, 1, 15),
          catchup_hours: limite($('ag_catchup').value, 24, 0, 168),
          grupos_por_post: limite($('ag_grupos').value, 9, 1, 30),
          min_gap_min: gapMin,
          gap_modo: gapModo,
          gap_max_min: gapMax,
          max_per_hour: limite($('ag_max_hora').value, 12, 1, 60),
          dedupe_hours: limite($('ag_dedupe').value, 6, 0, 168),
          breaker_failures: limite($('ag_breaker').value, 3, 1, 20),
          breaker_cooldown_min: limite($('ag_cooldown').value, 60, 5, 1440),
          auto_retry: checked('ag_retry'),
          retry_max: limite($('ag_retry_max').value, 2, 0, 10),
          retry_delay_min: limite($('ag_retry_delay').value, 15, 1, 1440),
          lote_retry: checked('ag_lote_retry'),
        },
        autopublish: {
          enabled: checked('ap_enabled'),
          mode: $('ap_mode').value === 'prepare' ? 'prepare' : 'publish',
          daily_cap: limite($('ap_cap').value, 6, 1, 100),
          hours_from: limite($('ap_from').value, 8, 0, 23),
          hours_to: limite($('ap_to').value, 21, 0, 24),
          min_gap_min: limite($('ap_gap').value, 45, 5, 240),
          worker_batch: limite($('ap_batch').value, 3, 1, 20),
          tick_min: limite($('ap_tick').value, 5, 1, 120),
        },
        cuentas: {
          A: {
            profileDir: $('cu_profile').value.trim(),
            // Puerto vacío = "usar el default": 0 hace que el backend lo descarte.
            debugPort: puertoTxt === '' ? 0 : limite(puertoTxt, 0, 1024, 65535),
            proxy: $('cu_proxy').value.trim(),
            fbProfile: $('cu_fb').value.trim(),
          },
          B: {
            profileDir: $('cuB_profile').value.trim(),
            debugPort: $('cuB_port').value.trim() === '' ? 0 : limite($('cuB_port').value, 0, 1024, 65535),
            proxy: $('cuB_proxy').value.trim(),
            fbProfile: $('cuB_fb').value.trim(),
          },
          // El merge solo escribe `modo` si llega como string válido; `ultima` es
          // del publicador y no se manda desde acá.
          modo: MODOS_OK.includes($('cu_modo').value.toLowerCase())
            ? ($('cu_modo').value.toLowerCase() === 'a' ? 'A'
              : $('cu_modo').value.toLowerCase() === 'b' ? 'B' : 'alternado')
            : 'alternado',
        },
        metodo_texto: METODOS_OK.includes($('mt_metodo').value) ? $('mt_metodo').value : 'teclado',
        orden_compositor: ORDENES_COMPOSITOR_OK.includes($('pc_orden_compositor').value)
          ? $('pc_orden_compositor').value : 'imagenes-grupos-texto',
        agregar_grupos_compositor: checked('pc_agregar_grupos_compositor'),
        tiempos: {
          perfil: PERFILES_OK.includes($('ti_perfil').value) ? $('ti_perfil').value : 'seguro',
          // Los valores personales se conservan aunque se guarde desde otro perfil.
          valores: personal,
          confirm_red: redPersonal,
        },
        ...secreto,
      },
    };
    if (payload.publish_config.tiempos.perfil === 'personalizado') {
      payload.publish_config.tiempos.valores = leerValores();
      payload.publish_config.tiempos.confirm_red = checked('ti_confirm_red');
    }
    try {
      await api.updateSettings(payload);
      showToast('Ajustes guardados', 'success');
      await render(container);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const verResultado = (txt) => {
    const pre = $('cu-resultado');
    pre.style.display = 'block';
    pre.textContent = typeof txt === 'string' ? txt : JSON.stringify(txt, null, 2);
  };

  const verResultadoB = (txt) => {
    const pre = $('cuB-resultado');
    pre.style.display = 'block';
    pre.textContent = typeof txt === 'string' ? txt : JSON.stringify(txt, null, 2);
  };

  $('btn-guardar').addEventListener('click', guardar);
  $('btn-guardar-2').addEventListener('click', guardar);
  $('btn-recargar').addEventListener('click', () => render(container));
  $('btn-backup-now').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const backup = await api.createBackup();
      showToast(`Respaldo creado: ${backup.name}`, 'success');
      await render(container);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      button.disabled = false;
    }
  });
  $('btn-change-password').addEventListener('click', async (event) => {
    const currentPassword = $('auth-current-password').value;
    const newPassword = $('auth-new-password').value;
    const confirmPassword = $('auth-confirm-password').value;
    if (newPassword !== confirmPassword) {
      showToast('Las contraseñas nuevas no coinciden', 'error');
      return;
    }
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const result = await api.changePassword({ currentPassword, newPassword });
      showToast(result.message, 'success');
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      showToast(err.message, 'error');
      button.disabled = false;
    }
  });

  $('btn-abrir-chrome').addEventListener('click', async () => {
    try {
      verResultado('Abriendo Chrome...');
      const r = await api.openAccountLogin('A', { url: 'https://www.facebook.com/', detect: true });
      verResultado(r);
    } catch (err) { verResultado('Error: ' + err.message); }
  });

  $('btn-ver-perfil').addEventListener('click', async () => {
    try {
      const r = await api.getAccountProfile('A');
      verResultado(r);
    } catch (err) { verResultado('Error: ' + err.message); }
  });

  $('btn-abrir-chrome-b').addEventListener('click', async () => {
    try {
      verResultadoB('Abriendo Chrome de B...');
      const r = await api.openAccountLogin('B', { url: 'https://www.facebook.com/', detect: true });
      verResultadoB(r);
    } catch (err) { verResultadoB('Error: ' + err.message); }
  });

  $('btn-ver-perfil-b').addEventListener('click', async () => {
    try {
      const r = await api.getAccountProfile('B');
      verResultadoB(r);
    } catch (err) { verResultadoB('Error: ' + err.message); }
  });
}
