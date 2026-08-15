/**
 * Midea AC Card — card de climă animat pentru Home Assistant
 *
 * Entitățile auxiliare se declară explicit în configurație; nu se ghicesc din
 * numele entității de climă. Modurile, vitezele de ventilator, preseturile și
 * swing-ul se citesc din atributele entității, deci apar exact opțiunile pe
 * care aparatul le suportă.
 */

const VERSION = '2.1.0';

/* Fiecare mod isi aduce culoarea si comportamentul particulelor. */
const MODES = {
  cool:     { label: 'Rece',   icon: 'mdi:snowflake',     rgb: [56, 142, 214],  flow: 'down' },
  heat:     { label: 'Cald',   icon: 'mdi:fire',          rgb: [224, 122, 60],  flow: 'up'   },
  dry:      { label: 'Uscare', icon: 'mdi:water-percent', rgb: [72, 168, 168],  flow: 'drip' },
  fan_only: { label: 'Ventil', icon: 'mdi:fan',           rgb: [132, 146, 178], flow: 'down' },
  auto:     { label: 'Auto',   icon: 'mdi:autorenew',     rgb: [86, 168, 116],  flow: 'down' },
  off:      { label: 'Oprit',  icon: 'mdi:power',         rgb: [142, 148, 160], flow: null   },
};

const FAN = {
  silent: { label: 'Silențios', icon: 'mdi:volume-off',  speed: 0.40 },
  low:    { label: 'Mic',       icon: 'mdi:fan-speed-1', speed: 0.62 },
  medium: { label: 'Mediu',     icon: 'mdi:fan-speed-2', speed: 0.88 },
  high:   { label: 'Mare',      icon: 'mdi:fan-speed-3', speed: 1.18 },
  full:   { label: 'Maxim',     icon: 'mdi:fan-plus',    speed: 1.55 },
  auto:   { label: 'Auto',      icon: 'mdi:fan-auto',    speed: 0.90 },
};

const PRESETS = {
  none:    { label: 'Normal',  icon: 'mdi:circle-outline' },
  comfort: { label: 'Comfort', icon: 'mdi:sofa-single' },
  eco:     { label: 'Eco',     icon: 'mdi:leaf' },
  boost:   { label: 'Boost',   icon: 'mdi:rocket-launch' },
  sleep:   { label: 'Sleep',   icon: 'mdi:sleep' },
  away:    { label: 'Plecat',  icon: 'mdi:home-export-outline' },
};

const SWING = {
  off:        { label: 'Fix',    icon: 'mdi:minus' },
  vertical:   { label: 'Sus-jos', icon: 'mdi:arrow-up-down' },
  horizontal: { label: 'Stânga-dreapta', icon: 'mdi:arrow-left-right' },
  both:       { label: 'Ambele', icon: 'mdi:arrow-all' },
};

const EXTRA_SWITCHES = [
  ['eco',        'ECO',        'mdi:leaf'],
  ['turbo',      'Turbo',      'mdi:fan-plus'],
  ['sleep',      'Sleep',      'mdi:sleep'],
  ['comfort',    'Comfort',    'mdi:sofa-single'],
  ['breezeless', 'Breezeless', 'mdi:weather-windy'],
  ['dry',        'Uscare',     'mdi:water-percent'],
  ['display',    'Display',    'mdi:television-ambient-light'],
  ['bip',        'Bip',        'mdi:volume-high'],
  ['self_clean', 'Curățare',   'mdi:spray-bottle'],
  ['aux_heat',   'Încălz. aux', 'mdi:radiator'],
];

const STATS = [
  ['indoor',        'Interior',  1],
  ['outdoor',       'Exterior',  1],
  ['power',         'Putere',    0],
  ['energy_now',    'Sesiune',   2],
  ['cost_hour',     'Cost/oră',  2],
  ['energy_total',  'Total',     1],
  ['cost_total',    'Cost total', 2],
];

const R = 84;               // raza discului
const CIRC = 2 * Math.PI * R;
const ARC = 0.72;           // portiunea de cerc folosita (restul e golul de jos)

class MideaAcCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._built = false;
    this._parts = [];
    this._raf = null;
    this._t = 0;
    this._visible = true;
    this._dragging = false;
    this._pendingTemp = null;
  }

  setConfig(config) {
    if (!config || !config.entity || !config.entity.startsWith('climate.')) {
      throw new Error('Trebuie o entitate climate. Exemplu: entity: climate.aer_conditionat');
    }
    this._config = { name: null, area: null, sensors: {}, switches: {}, ...config };
    this._built = false;
  }

  getCardSize() { return 12; }
  static getStubConfig() { return { type: 'custom:midea-ac-card', entity: 'climate.aer_conditionat' }; }

  connectedCallback() {
    this._io = new IntersectionObserver((e) => {
      this._visible = e[0].isIntersecting;
      this._pump();
    }, { threshold: 0.01 });
    this._io.observe(this);
  }

  disconnectedCallback() {
    if (this._io) this._io.disconnect();
    this._stop();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) this._build();
    this._update();
  }

  /* ---------- utilitare ---------- */

  _st(id) { return id && this._hass ? this._hass.states[id] : undefined; }

  _num(id, d = 1) {
    const s = this._st(id);
    if (!s || s.state === 'unknown' || s.state === 'unavailable') return null;
    const v = Number(s.state);
    return Number.isFinite(v) ? v.toFixed(d) : null;
  }

  _unit(id) {
    const s = this._st(id);
    return (s && s.attributes.unit_of_measurement) || '';
  }

  _call(domain, service, data) {
    this._hass.callService(domain, service, data);
    if (navigator.vibrate) navigator.vibrate(8);
  }

  get _reduced() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ---------- structura ---------- */

  _build() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }

        ha-card {
          --rgb: 142,148,160;
          --fan: 0s;
          position: relative;
          overflow: hidden;
          padding: 0;
        }

        .hero {
          position: relative;
          padding: 16px 16px 4px;
          background:
            radial-gradient(130% 100% at 50% 0%, rgba(var(--rgb), 0.22), transparent 65%);
          transition: background 600ms ease;
        }

        canvas.flow {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
          opacity: 0;
          transition: opacity 700ms ease;
        }
        ha-card.on canvas.flow { opacity: 1; }

        /* ---- antet ---- */

        header { position: relative; display: flex; align-items: center; gap: 12px; }

        .titles { flex: 1; min-width: 0; }
        .title {
          font-size: 1.06rem; font-weight: 600; color: var(--primary-text-color);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .sub {
          font-size: 0.76rem; color: var(--secondary-text-color);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }

        .pill {
          font-size: 0.64rem; letter-spacing: 0.09em; text-transform: uppercase;
          padding: 3px 9px; border-radius: 999px;
          background: rgba(var(--rgb), 0.18); color: rgb(var(--rgb));
          white-space: nowrap;
        }

        button.power {
          width: 42px; height: 42px; flex: none;
          border: none; border-radius: 50%;
          background: var(--secondary-background-color);
          color: var(--secondary-text-color);
          cursor: pointer; display: grid; place-items: center;
          transition: background 240ms ease, color 240ms ease, box-shadow 240ms ease;
        }
        button.power:hover { background: rgba(var(--rgb), 0.2); }
        ha-card.on button.power {
          background: rgb(var(--rgb)); color: #fff;
          box-shadow: 0 0 0 6px rgba(var(--rgb), 0.16);
        }

        /* ---- unitatea de AC ---- */

        .unit {
          position: relative;
          width: min(220px, 68%);
          height: 46px;
          margin: 10px auto 0;
          border-radius: 10px 10px 14px 14px;
          background: linear-gradient(180deg,
            var(--card-background-color), var(--secondary-background-color));
          border: 1px solid var(--divider-color);
          box-shadow: 0 6px 16px -10px rgba(0,0,0,0.5);
        }
        .unit .led {
          position: absolute; top: 8px; right: 12px;
          width: 6px; height: 6px; border-radius: 50%;
          background: var(--disabled-text-color);
          transition: background 400ms ease, box-shadow 400ms ease;
        }
        ha-card.on .unit .led {
          background: rgb(var(--rgb));
          box-shadow: 0 0 8px 1px rgba(var(--rgb), 0.9);
        }
        .louver {
          position: absolute; left: 10px; right: 10px; bottom: 6px;
          height: 8px; border-radius: 3px;
          background: var(--divider-color);
          transform-origin: 50% 0%;
        }
        ha-card.swing-v .louver { animation: louver 3.4s ease-in-out infinite; }
        @keyframes louver {
          0%, 100% { transform: rotateX(0deg); }
          50%      { transform: rotateX(58deg); }
        }
        .louver::after {
          content: ''; position: absolute; inset: 2px 6px;
          border-radius: 2px;
          background: rgba(var(--rgb), 0.35);
          opacity: 0; transition: opacity 500ms ease;
        }
        ha-card.on .louver::after { opacity: 1; }

        /* ---- discul de temperatura ---- */

        .dialwrap {
          position: relative;
          display: grid; place-items: center;
          margin-top: 2px;
          touch-action: none;
        }
        svg.dial { display: block; overflow: visible; cursor: grab; }
        svg.dial:active { cursor: grabbing; }
        .track { fill: none; stroke: var(--divider-color); stroke-linecap: round; }
        .prog  { fill: none; stroke: rgb(var(--rgb)); stroke-linecap: round;
                 transition: stroke-dashoffset 320ms ease, stroke 500ms ease; }
        .knob  { fill: rgb(var(--rgb)); transition: fill 500ms ease; }
        .tick  { stroke: var(--secondary-text-color); opacity: 0.32; }

        .center {
          position: absolute; inset: 0;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          pointer-events: none;
        }
        .target {
          font-size: 3.15rem; font-weight: 300; line-height: 1;
          letter-spacing: -0.03em; color: var(--primary-text-color);
          font-variant-numeric: tabular-nums;
        }
        .target sup { font-size: 1.2rem; font-weight: 400; opacity: 0.5; }
        .room {
          margin-top: 5px; font-size: 0.8rem; color: var(--secondary-text-color);
          font-variant-numeric: tabular-nums;
        }

        .nudge {
          position: absolute; top: 50%; transform: translateY(-50%);
          width: 40px; height: 40px; border: none; border-radius: 50%;
          background: var(--secondary-background-color);
          color: var(--primary-text-color);
          font-size: 1.35rem; line-height: 1; cursor: pointer;
          display: grid; place-items: center;
        }
        .nudge.minus { left: 2px; }
        .nudge.plus  { right: 2px; }
        .nudge:active:not(:disabled) { transform: translateY(-50%) scale(0.9); }
        .nudge:disabled { opacity: 0.3; cursor: default; }

        /* ---- randuri de control ---- */

        .body { padding: 4px 16px 16px; }

        .lbl {
          margin: 14px 0 6px;
          font-size: 0.65rem; letter-spacing: 0.11em; text-transform: uppercase;
          color: var(--secondary-text-color); opacity: 0.72;
        }

        .row { display: flex; flex-wrap: wrap; gap: 6px; }

        .chip {
          flex: 1 1 auto; min-width: 58px;
          border: none; border-radius: 11px; padding: 9px 6px 7px;
          background: var(--secondary-background-color);
          color: var(--secondary-text-color);
          cursor: pointer;
          display: flex; flex-direction: column; align-items: center; gap: 3px;
          font-size: 0.65rem;
          transition: background 200ms ease, color 200ms ease;
        }
        .chip ha-icon { --mdc-icon-size: 20px; }
        .chip:hover { background: rgba(var(--rgb), 0.15); }
        .chip.on { background: rgb(var(--rgb)); color: #fff; }
        .chip span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .chip.on ha-icon.spin { animation: spin var(--fan) linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }

        button:focus-visible, summary:focus-visible {
          outline: 2px solid rgb(var(--rgb)); outline-offset: 2px;
        }

        /* ---- senzori ---- */

        .stats {
          display: grid; grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
          gap: 10px 6px; margin-top: 16px; padding-top: 14px;
          border-top: 1px solid var(--divider-color);
        }
        .stat { text-align: center; min-width: 0; cursor: pointer; }
        .sv {
          font-size: 1rem; font-weight: 600; color: var(--primary-text-color);
          font-variant-numeric: tabular-nums;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .sv i { font-size: 0.66rem; font-weight: 400; font-style: normal; opacity: 0.6; }
        .sl {
          margin-top: 2px; font-size: 0.63rem; color: var(--secondary-text-color);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }

        /* ---- sectiune pliabila ---- */

        details { margin-top: 14px; }
        summary {
          list-style: none; cursor: pointer;
          font-size: 0.65rem; letter-spacing: 0.11em; text-transform: uppercase;
          color: var(--secondary-text-color); opacity: 0.72;
          display: flex; align-items: center; gap: 4px;
        }
        summary::-webkit-details-marker { display: none; }
        summary ha-icon { --mdc-icon-size: 15px; transition: transform 220ms ease; }
        details[open] summary ha-icon { transform: rotate(180deg); }
        details .row { margin-top: 8px; }

        .hide { display: none !important; }
        .err { padding: 16px; color: var(--error-color, #db4437); }

        @media (prefers-reduced-motion: reduce) {
          .louver, .chip ha-icon.spin { animation: none !important; }
          .hero, .prog, .knob, canvas.flow { transition: none !important; }
        }
      </style>

      <ha-card>
        <div class="hero">
          <canvas class="flow"></canvas>
          <header>
            <div class="titles">
              <div class="title"></div>
              <div class="sub"></div>
            </div>
            <span class="pill"></span>
            <button class="power" title="Pornire / oprire">
              <ha-icon icon="mdi:power"></ha-icon>
            </button>
          </header>

          <div class="unit">
            <span class="led"></span>
            <div class="louver"></div>
          </div>

          <div class="dialwrap">
            <button class="nudge minus" title="Scade">−</button>
            <svg class="dial" width="220" height="200" viewBox="-110 -100 220 200">
              <g class="ticks"></g>
              <circle class="track" cx="0" cy="0" r="${R}" stroke-width="12"></circle>
              <circle class="prog"  cx="0" cy="0" r="${R}" stroke-width="12"></circle>
              <circle class="knob"  r="8"></circle>
            </svg>
            <div class="center">
              <div class="target"></div>
              <div class="room"></div>
            </div>
            <button class="nudge plus" title="Crește">+</button>
          </div>
        </div>

        <div class="body">
          <div class="lbl l-mode">Mod</div>
          <div class="row r-mode"></div>

          <div class="lbl l-fan">Ventilator</div>
          <div class="row r-fan"></div>

          <div class="lbl l-preset">Preset</div>
          <div class="row r-preset"></div>

          <div class="lbl l-swing">Oscilație</div>
          <div class="row r-swing"></div>

          <div class="stats"></div>

          <details>
            <summary><ha-icon icon="mdi:chevron-down"></ha-icon> Mai multe</summary>
            <div class="row r-extra"></div>
          </details>
        </div>
      </ha-card>
    `;

    const $ = (s) => this.shadowRoot.querySelector(s);
    this._el = {
      card: $('ha-card'), hero: $('.hero'), canvas: $('canvas.flow'),
      title: $('.title'), sub: $('.sub'), pill: $('.pill'), power: $('.power'),
      dial: $('svg.dial'), prog: $('.prog'), knob: $('.knob'), ticks: $('.ticks'),
      target: $('.target'), room: $('.room'),
      minus: $('.nudge.minus'), plus: $('.nudge.plus'),
      rows: {
        mode: $('.r-mode'), fan: $('.r-fan'), preset: $('.r-preset'),
        swing: $('.r-swing'), extra: $('.r-extra'),
      },
      lbls: {
        mode: $('.l-mode'), fan: $('.l-fan'), preset: $('.l-preset'), swing: $('.l-swing'),
      },
      stats: $('.stats'),
      details: $('details'),
    };

    this._ctx = this._el.canvas.getContext('2d');

    // gradatii pe arc
    let ticks = '';
    for (let i = 0; i <= 20; i++) {
      const frac = i / 20;
      const ang = (-90 - ARC * 180) + frac * ARC * 360;
      const rad = (ang * Math.PI) / 180;
      const big = i % 5 === 0;
      const r1 = R + 10, r2 = R + (big ? 17 : 14);
      ticks += `<line class="tick" x1="${(Math.cos(rad) * r1).toFixed(1)}" y1="${(Math.sin(rad) * r1).toFixed(1)}" ` +
               `x2="${(Math.cos(rad) * r2).toFixed(1)}" y2="${(Math.sin(rad) * r2).toFixed(1)}" ` +
               `stroke-width="${big ? 2 : 1}"></line>`;
    }
    this._el.ticks.innerHTML = ticks;

    this._el.prog.setAttribute('transform', `rotate(${-90 - ARC * 180})`);
    const track = this.shadowRoot.querySelector('.track');
    track.setAttribute('transform', `rotate(${-90 - ARC * 180})`);
    track.style.strokeDasharray = `${CIRC * ARC} ${CIRC}`;
    this._el.prog.style.strokeDasharray = `${CIRC * ARC} ${CIRC}`;

    this._el.power.addEventListener('click', () => {
      const s = this._st(this._config.entity);
      if (!s) return;
      this._call('climate', s.state === 'off' ? 'turn_on' : 'turn_off', { entity_id: this._config.entity });
    });
    this._el.minus.addEventListener('click', () => this._nudge(-1));
    this._el.plus.addEventListener('click', () => this._nudge(1));
    this._bindDial();

    this._ro = new ResizeObserver(() => this._resize());
    this._ro.observe(this._el.hero);

    this._built = true;
    this._resize();
  }

  /* ---------- disc: tragere cu degetul ---------- */

  _bindDial() {
    const svg = this._el.dial;
    const pick = (ev) => {
      const r = svg.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.5;
      let deg = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI;
      // aduc unghiul in intervalul arcului
      let rel = deg - (-90 - ARC * 180);
      while (rel < 0) rel += 360;
      while (rel > 360) rel -= 360;
      const span = ARC * 360;
      if (rel > span) return null;
      return rel / span;
    };

    const apply = (ev) => {
      const f = pick(ev);
      if (f == null) return;
      const s = this._st(this._config.entity);
      if (!s) return;
      const min = s.attributes.min_temp ?? 16;
      const max = s.attributes.max_temp ?? 30;
      const step = s.attributes.target_temp_step || 0.5;
      const raw = min + f * (max - min);
      const val = Math.round(raw / step) * step;
      this._pendingTemp = Math.min(max, Math.max(min, val));
      this._paintDial(this._pendingTemp, s);
    };

    svg.addEventListener('pointerdown', (ev) => {
      const s = this._st(this._config.entity);
      if (!s || s.state === 'off') return;
      this._dragging = true;
      svg.setPointerCapture(ev.pointerId);
      apply(ev);
    });
    svg.addEventListener('pointermove', (ev) => { if (this._dragging) apply(ev); });
    const end = () => {
      if (!this._dragging) return;
      this._dragging = false;
      if (this._pendingTemp != null) {
        this._call('climate', 'set_temperature',
          { entity_id: this._config.entity, temperature: this._pendingTemp });
        this._pendingTemp = null;
      }
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
  }

  _nudge(dir) {
    const s = this._st(this._config.entity);
    if (!s || s.attributes.temperature == null) return;
    const step = s.attributes.target_temp_step || 1;
    const min = s.attributes.min_temp ?? 16;
    const max = s.attributes.max_temp ?? 30;
    const next = Math.min(max, Math.max(min, Number(s.attributes.temperature) + dir * step));
    this._call('climate', 'set_temperature', { entity_id: this._config.entity, temperature: next });
  }

  _paintDial(temp, s) {
    const min = s.attributes.min_temp ?? 16;
    const max = s.attributes.max_temp ?? 30;
    const f = temp == null ? 0 : Math.min(1, Math.max(0, (temp - min) / (max - min)));

    this._el.prog.style.strokeDashoffset = `${CIRC * ARC * (1 - f)}`;

    const ang = ((-90 - ARC * 180) + f * ARC * 360) * Math.PI / 180;
    this._el.knob.setAttribute('cx', (Math.cos(ang) * R).toFixed(2));
    this._el.knob.setAttribute('cy', (Math.sin(ang) * R).toFixed(2));

    this._el.target.innerHTML = temp == null
      ? '<sup>—</sup>'
      : `${Number(temp).toFixed(Number.isInteger(temp) ? 0 : 1)}<sup>°</sup>`;
  }

  /* ---------- actualizare ---------- */

  _update() {
    const cfg = this._config;
    const s = this._st(cfg.entity);
    const el = this._el;

    if (!s) {
      this.shadowRoot.querySelector('.body').innerHTML =
        `<div class="err">Entitatea <b>${cfg.entity}</b> nu există.</div>`;
      return;
    }

    const a = s.attributes;
    const mode = MODES[s.state] || MODES.off;
    const on = s.state !== 'off' && s.state !== 'unavailable';

    el.card.style.setProperty('--rgb', mode.rgb.join(','));
    el.card.classList.toggle('on', on);

    const fanCfg = FAN[a.fan_mode] || FAN.auto;
    el.card.style.setProperty('--fan', `${(2.4 / fanCfg.speed).toFixed(2)}s`);

    const swingOn = on && a.swing_mode && a.swing_mode !== 'off';
    el.card.classList.toggle('swing-v', !!swingOn);

    el.title.textContent = cfg.name || a.friendly_name || 'Aer condiționat';
    el.sub.textContent = cfg.area || '';
    el.sub.classList.toggle('hide', !cfg.area);
    el.pill.textContent = mode.label;

    const temp = this._dragging && this._pendingTemp != null ? this._pendingTemp : a.temperature;
    this._paintDial(temp, s);

    el.room.textContent = a.current_temperature != null
      ? `în cameră ${Number(a.current_temperature).toFixed(1)}°C` : '';

    const min = a.min_temp ?? 16, max = a.max_temp ?? 30;
    el.minus.disabled = a.temperature == null || a.temperature <= min;
    el.plus.disabled = a.temperature == null || a.temperature >= max;

    this._chips('mode', a.hvac_modes || [], s.state, MODES,
      (m) => this._call('climate', 'set_hvac_mode', { entity_id: cfg.entity, hvac_mode: m }));

    this._chips('fan', on ? (a.fan_modes || []) : [], a.fan_mode, FAN,
      (m) => this._call('climate', 'set_fan_mode', { entity_id: cfg.entity, fan_mode: m }), true);

    this._chips('preset', on ? (a.preset_modes || []) : [], a.preset_mode, PRESETS,
      (m) => this._call('climate', 'set_preset_mode', { entity_id: cfg.entity, preset_mode: m }));

    this._chips('swing', on ? (a.swing_modes || []) : [], a.swing_mode, SWING,
      (m) => this._call('climate', 'set_swing_mode', { entity_id: cfg.entity, swing_mode: m }));

    this._extras();
    this._stats();
    this._pump();
  }

  _chips(key, list, active, dict, onClick, spin = false) {
    const row = this._el.rows[key];
    const lbl = this._el.lbls[key];
    const show = list.length > 0;
    lbl.classList.toggle('hide', !show);
    row.classList.toggle('hide', !show);
    if (!show) { row.innerHTML = ''; return; }

    const sig = list.join('|') + '::' + active;
    if (row.dataset.sig === sig) return;
    row.dataset.sig = sig;
    row.innerHTML = '';

    list.forEach((m) => {
      const d = dict[m] || { label: m, icon: 'mdi:help-circle' };
      const b = document.createElement('button');
      b.className = 'chip' + (active === m ? ' on' : '');
      b.innerHTML = `<ha-icon class="${spin ? 'spin' : ''}" icon="${d.icon}"></ha-icon><span>${d.label}</span>`;
      b.addEventListener('click', () => onClick(m));
      row.appendChild(b);
    });
  }

  _extras() {
    const sw = this._config.switches || {};
    const defs = EXTRA_SWITCHES.filter(([k]) => sw[k] && this._st(sw[k]));
    const row = this._el.rows.extra;
    this._el.details.classList.toggle('hide', !defs.length);
    row.innerHTML = '';
    defs.forEach(([k, label, icon]) => {
      const id = sw[k];
      const isOn = this._st(id).state === 'on';
      const b = document.createElement('button');
      b.className = 'chip' + (isOn ? ' on' : '');
      b.innerHTML = `<ha-icon icon="${icon}"></ha-icon><span>${label}</span>`;
      b.addEventListener('click', () =>
        this._call('switch', isOn ? 'turn_off' : 'turn_on', { entity_id: id }));
      row.appendChild(b);
    });
  }

  _stats() {
    const sn = this._config.sensors || {};
    const defs = STATS.filter(([k]) => sn[k] && this._st(sn[k]));
    const wrap = this._el.stats;
    wrap.classList.toggle('hide', !defs.length);
    wrap.innerHTML = '';
    defs.forEach(([k, label, d]) => {
      const id = sn[k];
      const v = this._num(id, d);
      const div = document.createElement('div');
      div.className = 'stat';
      div.innerHTML = `<div class="sv">${v ?? '—'}<i>${v == null ? '' : this._unit(id)}</i></div>` +
                      `<div class="sl">${label}</div>`;
      div.addEventListener('click', () => this.dispatchEvent(new CustomEvent('hass-more-info', {
        detail: { entityId: id }, bubbles: true, composed: true,
      })));
      wrap.appendChild(div);
    });
  }

  /* ---------- animatia fluxului de aer ---------- */

  _resize() {
    const c = this._el.canvas;
    const r = this._el.hero.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.max(1, Math.floor(r.width * dpr));
    c.height = Math.max(1, Math.floor(r.height * dpr));
    this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._w = r.width;
    this._h = r.height;

    // Masor unde e jaluzeaua ca sa stiu de unde pornesc particulele. Altfel
    // orice schimbare de inaltime a antetului le porneste din locul gresit.
    const unit = this.shadowRoot.querySelector('.unit');
    if (unit) {
      const u = unit.getBoundingClientRect();
      this._ventY = u.bottom - r.top - 4;
      this._ventX = u.left - r.left + u.width / 2;
      this._ventHalf = u.width / 2 - 10;
    } else {
      this._ventY = 108;
      this._ventX = this._w / 2;
      this._ventHalf = Math.min(220, this._w * 0.68) / 2;
    }
  }

  _pump() {
    const s = this._st(this._config.entity);
    const on = s && s.state !== 'off' && s.state !== 'unavailable';
    const want = on && this._visible && !this._reduced;
    if (want && !this._raf) this._loop();
    if (!want && this._raf) this._stop();
    if (!want) this._clear();
  }

  _stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  _clear() {
    if (this._ctx && this._w) this._ctx.clearRect(0, 0, this._w, this._h);
    this._parts.length = 0;
  }

  _spawn(mode, speed) {
    const half = this._ventHalf || 90;
    return {
      x: (this._ventX || this._w / 2) + (Math.random() * 2 - 1) * half,
      y: (this._ventY || 108) + Math.random() * 4,
      vy: (mode.flow === 'up' ? -1 : 1) * (0.5 + Math.random() * 0.9) * speed,
      vx: (Math.random() * 2 - 1) * 0.3 * speed,
      r: mode.flow === 'drip' ? 1.6 + Math.random() * 1.4 : 1.6 + Math.random() * 2.4,
      life: 0,
      max: 80 + Math.random() * 60,
      sway: Math.random() * Math.PI * 2,
    };
  }

  _loop() {
    this._raf = requestAnimationFrame(() => this._loop());
    const s = this._st(this._config.entity);
    if (!s || !this._ctx || !this._w) return;

    const mode = MODES[s.state] || MODES.off;
    if (!mode.flow) return;
    const speed = (FAN[s.attributes.fan_mode] || FAN.auto).speed;

    this._t += 1;
    const target = Math.round(60 * speed);
    if (this._parts.length < target) {
      this._parts.push(this._spawn(mode, speed));
      if (speed > 1 && this._parts.length < target) this._parts.push(this._spawn(mode, speed));
    }

    const ctx = this._ctx;
    ctx.clearRect(0, 0, this._w, this._h);
    const [r, g, b] = mode.rgb;
    ctx.lineCap = 'round';
    ctx.shadowColor = `rgba(${r},${g},${b},0.55)`;

    for (let i = this._parts.length - 1; i >= 0; i--) {
      const p = this._parts[i];
      p.life++;
      p.sway += 0.05;
      p.x += p.vx + Math.sin(p.sway) * 0.4;
      p.y += p.vy;
      if (mode.flow === 'drip') p.vy += 0.012;

      const t = p.life / p.max;
      if (t >= 1 || p.y > this._h + 10 || p.y < -10) { this._parts.splice(i, 1); continue; }

      const alpha = Math.sin(Math.PI * t) * 0.85;
      ctx.shadowBlur = p.r * 2.5;

      if (mode.flow === 'drip') {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.r * 0.65, p.r * 1.7, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.fill();
      } else {
        // dara in urma particulei; lungimea urmeaza viteza, deci treapta de ventilator
        const len = Math.min(16, Math.abs(p.vy) * 7 + 3);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 3, p.y - Math.sign(p.vy) * len);
        ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.lineWidth = p.r;
        ctx.stroke();
      }
    }
    ctx.shadowBlur = 0;
  }
}

customElements.define('midea-ac-card', MideaAcCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'midea-ac-card',
  name: 'Midea AC Card',
  description: 'Card de climă animat, cu entități auxiliare configurabile explicit',
  preview: true,
});

console.info(`%c MIDEA-AC-CARD %c v${VERSION} `,
  'color:#fff;background:#388ed6;font-weight:700',
  'color:#388ed6;background:#eef4fa');
