/**
 * MHL AC Card — card de climă pentru Home Assistant
 *
 * Spre deosebire de alte carduri de AC, entitățile auxiliare (senzori,
 * switch-uri) se configurează explicit. Nu se ghicesc din numele entității
 * de climă, deci merge cu orice schemă de denumire.
 */

const VERSION = '1.0.0';

const MODES = {
  cool:     { label: 'Rece',    icon: 'mdi:snowflake',        accent: '56, 142, 214' },
  heat:     { label: 'Cald',    icon: 'mdi:fire',             accent: '224, 122, 60'  },
  dry:      { label: 'Uscare',  icon: 'mdi:water-percent',    accent: '72, 168, 168' },
  fan_only: { label: 'Ventil',  icon: 'mdi:fan',              accent: '132, 146, 178' },
  auto:     { label: 'Auto',    icon: 'mdi:autorenew',        accent: '86, 168, 116' },
  off:      { label: 'Oprit',   icon: 'mdi:power',            accent: '142, 148, 160' },
};

const FAN_ICONS = {
  silent: 'mdi:volume-off',
  low:    'mdi:fan-speed-1',
  medium: 'mdi:fan-speed-2',
  high:   'mdi:fan-speed-3',
  full:   'mdi:fan-plus',
  auto:   'mdi:fan-auto',
};

const FAN_LABELS = {
  silent: 'Silențios', low: 'Mic', medium: 'Mediu',
  high: 'Mare', full: 'Maxim', auto: 'Auto',
};

class MhlAcCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._built = false;
    this._lastKey = null;
  }

  setConfig(config) {
    if (!config || !config.entity || !config.entity.startsWith('climate.')) {
      throw new Error('Trebuie o entitate climate. Exemplu: entity: climate.aer_conditionat');
    }
    this._config = {
      name: null,
      area: null,
      sensors: {},
      switches: {},
      ...config,
    };
    this._built = false;
    this._lastKey = null;
  }

  getCardSize() { return 8; }

  static getStubConfig() {
    return { type: 'custom:mhl-ac-card', entity: 'climate.aer_conditionat' };
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) this._build();
    this._update();
  }

  /* ---------- helpers ---------- */

  _st(id) { return id && this._hass ? this._hass.states[id] : undefined; }

  _num(id, digits = 1) {
    const s = this._st(id);
    if (!s || s.state === 'unknown' || s.state === 'unavailable') return null;
    const v = Number(s.state);
    return Number.isFinite(v) ? v.toFixed(digits) : null;
  }

  _unit(id) {
    const s = this._st(id);
    return (s && s.attributes.unit_of_measurement) || '';
  }

  _call(domain, service, data) {
    this._hass.callService(domain, service, data);
    if (window.navigator.vibrate) window.navigator.vibrate(8);
  }

  /* ---------- build ---------- */

  _build() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }

        ha-card {
          position: relative;
          overflow: hidden;
          padding: 0;
          --accent: 142, 148, 160;
        }

        /* Fundalul reactioneaza la modul de functionare */
        .glow {
          position: absolute;
          inset: 0;
          background:
            radial-gradient(120% 90% at 50% -20%, rgba(var(--accent), 0.30), transparent 62%),
            radial-gradient(90% 70% at 50% 118%, rgba(var(--accent), 0.14), transparent 60%);
          opacity: 0;
          transition: opacity 520ms ease;
          pointer-events: none;
        }
        ha-card.running .glow { opacity: 1; }

        .inner { position: relative; padding: 18px 18px 14px; }

        header {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 14px;
        }

        .badge {
          width: 42px; height: 42px;
          flex: 0 0 auto;
          display: grid; place-items: center;
          border-radius: 12px;
          background: rgba(var(--accent), 0.16);
          color: rgb(var(--accent));
          transition: background 400ms ease, color 400ms ease;
        }
        .badge ha-icon { --mdc-icon-size: 24px; }

        ha-card.running .badge ha-icon { animation: breathe 2.6s ease-in-out infinite; }
        @keyframes breathe { 0%,100% { transform: scale(1); } 50% { transform: scale(1.13); } }

        .titles { min-width: 0; flex: 1; }
        .title {
          font-size: 1.05rem; font-weight: 600;
          color: var(--primary-text-color);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .subtitle {
          font-size: 0.78rem;
          color: var(--secondary-text-color);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }

        .power {
          flex: 0 0 auto;
          width: 40px; height: 40px;
          border: none; border-radius: 50%;
          background: var(--secondary-background-color);
          color: var(--secondary-text-color);
          cursor: pointer;
          display: grid; place-items: center;
          transition: background 220ms ease, color 220ms ease;
        }
        .power:hover { background: rgba(var(--accent), 0.20); }
        .power.on { background: rgb(var(--accent)); color: #fff; }
        .power:focus-visible { outline: 2px solid rgb(var(--accent)); outline-offset: 2px; }

        /* ---- temperatura ---- */

        .dial {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 22px;
          padding: 6px 0 14px;
        }

        .step {
          width: 46px; height: 46px;
          border: none; border-radius: 50%;
          background: var(--secondary-background-color);
          color: var(--primary-text-color);
          font-size: 1.5rem; line-height: 1;
          cursor: pointer;
          display: grid; place-items: center;
          transition: transform 120ms ease, background 200ms ease;
        }
        .step:hover:not(:disabled) { background: rgba(var(--accent), 0.22); }
        .step:active:not(:disabled) { transform: scale(0.92); }
        .step:disabled { opacity: 0.35; cursor: default; }
        .step:focus-visible { outline: 2px solid rgb(var(--accent)); outline-offset: 2px; }

        .readout { text-align: center; min-width: 132px; }
        .target {
          font-size: 3.1rem; font-weight: 300; line-height: 1;
          color: var(--primary-text-color);
          font-variant-numeric: tabular-nums;
          letter-spacing: -0.02em;
        }
        .target .deg { font-size: 1.4rem; vertical-align: super; opacity: 0.55; }
        .current {
          margin-top: 6px;
          font-size: 0.82rem;
          color: var(--secondary-text-color);
          font-variant-numeric: tabular-nums;
        }
        .mode-tag {
          display: inline-block;
          margin-top: 8px;
          padding: 2px 10px;
          border-radius: 999px;
          font-size: 0.7rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          background: rgba(var(--accent), 0.16);
          color: rgb(var(--accent));
        }

        /* ---- randuri de butoane ---- */

        .row {
          display: flex;
          gap: 6px;
          margin-top: 10px;
        }
        .row.wrap { flex-wrap: wrap; }

        .chip {
          flex: 1 1 0;
          min-width: 0;
          border: none;
          border-radius: 10px;
          padding: 9px 4px 7px;
          background: var(--secondary-background-color);
          color: var(--secondary-text-color);
          cursor: pointer;
          display: flex; flex-direction: column; align-items: center; gap: 3px;
          font-size: 0.66rem;
          transition: background 200ms ease, color 200ms ease;
        }
        .chip ha-icon { --mdc-icon-size: 20px; }
        .chip:hover { background: rgba(var(--accent), 0.16); }
        .chip.active { background: rgb(var(--accent)); color: #fff; }
        .chip:focus-visible { outline: 2px solid rgb(var(--accent)); outline-offset: 2px; }
        .chip span {
          max-width: 100%;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }

        .label {
          margin: 16px 0 2px;
          font-size: 0.68rem;
          letter-spacing: 0.1em;
          text-transform: uppercase;
          color: var(--secondary-text-color);
          opacity: 0.75;
        }

        /* ---- senzori ---- */

        .stats {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(74px, 1fr));
          gap: 8px;
          margin-top: 16px;
          padding-top: 14px;
          border-top: 1px solid var(--divider-color);
        }
        .stat { text-align: center; min-width: 0; }
        .stat-val {
          font-size: 1.02rem; font-weight: 600;
          color: var(--primary-text-color);
          font-variant-numeric: tabular-nums;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .stat-val .u { font-size: 0.68rem; font-weight: 400; opacity: 0.6; margin-left: 1px; }
        .stat-lbl {
          margin-top: 2px;
          font-size: 0.64rem;
          color: var(--secondary-text-color);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }

        .hidden { display: none !important; }

        .err {
          padding: 16px;
          color: var(--error-color, #db4437);
          font-size: 0.9rem;
        }

        @media (prefers-reduced-motion: reduce) {
          .badge ha-icon { animation: none !important; }
          .glow, .badge, .power, .chip, .step { transition: none !important; }
        }
      </style>

      <ha-card>
        <div class="glow"></div>
        <div class="inner">
          <header>
            <div class="badge"><ha-icon></ha-icon></div>
            <div class="titles">
              <div class="title"></div>
              <div class="subtitle"></div>
            </div>
            <button class="power" title="Pornire / oprire"><ha-icon icon="mdi:power"></ha-icon></button>
          </header>

          <div class="dial">
            <button class="step down" title="Scade temperatura">−</button>
            <div class="readout">
              <div class="target"></div>
              <div class="current"></div>
              <div class="mode-tag"></div>
            </div>
            <button class="step up" title="Crește temperatura">+</button>
          </div>

          <div class="label modes-label">Mod</div>
          <div class="row wrap modes"></div>

          <div class="label fans-label">Ventilator</div>
          <div class="row wrap fans"></div>

          <div class="label extras-label">Rapid</div>
          <div class="row wrap extras"></div>

          <div class="stats"></div>
        </div>
      </ha-card>
    `;

    const $ = (s) => this.shadowRoot.querySelector(s);
    this._el = {
      card:    $('ha-card'),
      badge:   $('.badge ha-icon'),
      title:   $('.title'),
      sub:     $('.subtitle'),
      power:   $('.power'),
      target:  $('.target'),
      current: $('.current'),
      tag:     $('.mode-tag'),
      up:      $('.step.up'),
      down:    $('.step.down'),
      modes:   $('.modes'),
      modesL:  $('.modes-label'),
      fans:    $('.fans'),
      fansL:   $('.fans-label'),
      extras:  $('.extras'),
      extrasL: $('.extras-label'),
      stats:   $('.stats'),
    };

    this._el.power.addEventListener('click', () => {
      const s = this._st(this._config.entity);
      if (!s) return;
      this._call('climate', s.state === 'off' ? 'turn_on' : 'turn_off', { entity_id: this._config.entity });
    });
    this._el.up.addEventListener('click', () => this._nudge(+1));
    this._el.down.addEventListener('click', () => this._nudge(-1));

    this._built = true;
  }

  _nudge(dir) {
    const s = this._st(this._config.entity);
    if (!s || s.attributes.temperature == null) return;
    const stepAttr = s.attributes.target_temp_step || 1;
    const min = s.attributes.min_temp ?? 16;
    const max = s.attributes.max_temp ?? 30;
    const next = Math.min(max, Math.max(min, Number(s.attributes.temperature) + dir * stepAttr));
    this._call('climate', 'set_temperature', { entity_id: this._config.entity, temperature: next });
  }

  /* ---------- update ---------- */

  _update() {
    const cfg = this._config;
    const s = this._st(cfg.entity);
    const el = this._el;

    if (!s) {
      this.shadowRoot.querySelector('.inner').innerHTML =
        `<div class="err">Entitatea <b>${cfg.entity}</b> nu există.</div>`;
      return;
    }

    const a = s.attributes;
    const mode = MODES[s.state] || MODES.off;
    const running = s.state !== 'off' && s.state !== 'unavailable';

    // Cheia evita re-desenarea inutila a listelor de butoane
    const key = [s.state, a.fan_mode, a.temperature, a.current_temperature,
      (a.hvac_modes || []).join(), (a.fan_modes || []).join()].join('|');

    el.card.style.setProperty('--accent', mode.accent);
    el.card.classList.toggle('running', running);

    el.badge.setAttribute('icon', mode.icon);
    el.title.textContent = cfg.name || a.friendly_name || 'Aer condiționat';
    el.sub.textContent = cfg.area || '';
    el.sub.classList.toggle('hidden', !cfg.area);
    el.power.classList.toggle('on', running);

    const t = a.temperature;
    el.target.innerHTML = t != null
      ? `${Number(t).toFixed(0)}<span class="deg">°</span>`
      : '<span class="deg">—</span>';

    const cur = a.current_temperature;
    el.current.textContent = cur != null ? `în cameră ${Number(cur).toFixed(1)}°C` : '';
    el.tag.textContent = mode.label;

    const min = a.min_temp ?? 16, max = a.max_temp ?? 30;
    el.up.disabled = t == null || t >= max;
    el.down.disabled = t == null || t <= min;

    if (key !== this._lastKey) {
      this._renderModes(s);
      this._renderFans(s);
      this._lastKey = key;
    }
    this._renderExtras();
    this._renderStats();
  }

  _renderModes(s) {
    const list = s.attributes.hvac_modes || [];
    this._el.modesL.classList.toggle('hidden', !list.length);
    this._el.modes.innerHTML = '';
    list.forEach((m) => {
      const cfgM = MODES[m] || { label: m, icon: 'mdi:help-circle' };
      const b = document.createElement('button');
      b.className = 'chip' + (s.state === m ? ' active' : '');
      b.innerHTML = `<ha-icon icon="${cfgM.icon}"></ha-icon><span>${cfgM.label}</span>`;
      b.addEventListener('click', () =>
        this._call('climate', 'set_hvac_mode', { entity_id: this._config.entity, hvac_mode: m }));
      this._el.modes.appendChild(b);
    });
  }

  _renderFans(s) {
    const list = s.attributes.fan_modes || [];
    const show = list.length && s.state !== 'off';
    this._el.fansL.classList.toggle('hidden', !show);
    this._el.fans.classList.toggle('hidden', !show);
    this._el.fans.innerHTML = '';
    if (!show) return;
    list.forEach((f) => {
      const b = document.createElement('button');
      b.className = 'chip' + (s.attributes.fan_mode === f ? ' active' : '');
      b.innerHTML = `<ha-icon icon="${FAN_ICONS[f] || 'mdi:fan'}"></ha-icon><span>${FAN_LABELS[f] || f}</span>`;
      b.addEventListener('click', () =>
        this._call('climate', 'set_fan_mode', { entity_id: this._config.entity, fan_mode: f }));
      this._el.fans.appendChild(b);
    });
  }

  _renderExtras() {
    const sw = this._config.switches || {};
    const defs = [
      ['eco',     'ECO',       'mdi:leaf'],
      ['turbo',   'Turbo',     'mdi:fan-plus'],
      ['sleep',   'Sleep',     'mdi:sleep'],
      ['comfort', 'Comfort',   'mdi:sofa-single'],
      ['swing_v', 'Swing ↕',   'mdi:arrow-up-down'],
      ['swing_h', 'Swing ↔',   'mdi:arrow-left-right'],
      ['display', 'Display',   'mdi:television-ambient-light'],
      ['bip',     'Bip',       'mdi:volume-high'],
    ].filter(([k]) => sw[k] && this._st(sw[k]));

    this._el.extrasL.classList.toggle('hidden', !defs.length);
    this._el.extras.classList.toggle('hidden', !defs.length);
    this._el.extras.innerHTML = '';

    defs.forEach(([k, label, icon]) => {
      const id = sw[k];
      const on = this._st(id).state === 'on';
      const b = document.createElement('button');
      b.className = 'chip' + (on ? ' active' : '');
      b.innerHTML = `<ha-icon icon="${icon}"></ha-icon><span>${label}</span>`;
      b.addEventListener('click', () =>
        this._call('switch', on ? 'turn_off' : 'turn_on', { entity_id: id }));
      this._el.extras.appendChild(b);
    });
  }

  _renderStats() {
    const sn = this._config.sensors || {};
    const defs = [
      ['indoor',       'Interior',  1],
      ['outdoor',      'Exterior',  1],
      ['power',        'Putere',    0],
      ['cost_hour',    'Cost/oră',  2],
      ['energy_total', 'Total',     2],
    ].filter(([k]) => sn[k] && this._st(sn[k]));

    this._el.stats.classList.toggle('hidden', !defs.length);
    this._el.stats.innerHTML = '';

    defs.forEach(([k, label, digits]) => {
      const id = sn[k];
      const v = this._num(id, digits);
      const d = document.createElement('div');
      d.className = 'stat';
      d.innerHTML =
        `<div class="stat-val">${v ?? '—'}<span class="u">${v == null ? '' : this._unit(id)}</span></div>` +
        `<div class="stat-lbl">${label}</div>`;
      d.style.cursor = 'pointer';
      d.addEventListener('click', () => {
        this.dispatchEvent(new CustomEvent('hass-more-info', {
          detail: { entityId: id }, bubbles: true, composed: true,
        }));
      });
      this._el.stats.appendChild(d);
    });
  }
}

customElements.define('mhl-ac-card', MhlAcCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'mhl-ac-card',
  name: 'MHL AC Card',
  description: 'Card de climă cu entități auxiliare configurabile explicit',
  preview: true,
});

console.info(`%c MHL-AC-CARD %c v${VERSION} `,
  'color:#fff;background:#388ed6;font-weight:700',
  'color:#388ed6;background:#eef4fa');
