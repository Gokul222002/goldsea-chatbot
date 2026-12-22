/**
 * GoldSea AI — 10 Original Animated SVG/CSS Voice Avatars
 * All use CSS theme tokens (--voice-accent / --accent), transform/opacity-only
 * animations, zero external images, zero copyrighted characters.
 */
(function () {
  'use strict';

  const AVATAR_CATALOG = [
    { id: 'spider',   name: 'Spider',       desc: 'Cute jumping spider mascot' },
    { id: 'orb',      name: 'Plain Orb',    desc: 'Minimal glowing sphere' },
    { id: 'waveform', name: 'Waveform',     desc: 'Clean audio bars' },
    { id: 'ring',     name: 'Minimal Ring', desc: 'Professional pulsing ring' },
    { id: 'blob',     name: 'Blob',         desc: 'Soft morphing buddy' },
    { id: 'robot',    name: 'Robot',        desc: 'Friendly visor bot' },
    { id: 'cat',      name: 'Cat',          desc: 'Cute blinking kitty' },
    { id: 'bear',     name: 'Bear',         desc: 'Cozy round panda-style bear' },
    { id: 'cloud',    name: 'Cloud',        desc: 'Gentle floating puff' },
    { id: 'planet',   name: 'Planet',       desc: 'Orbiting galaxy rings' },
  ];

  function spiderSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg" role="img" aria-label="Spider voice avatar">
        <defs>
          <radialGradient id="avSpiderGrad" cx="42%" cy="30%" r="68%">
            <stop offset="0%" style="stop-color: var(--voice-accent); stop-opacity: 0.96"/>
            <stop offset="58%" style="stop-color: color-mix(in srgb, var(--voice-accent) 56%, #0d1216)"/>
            <stop offset="100%" style="stop-color: color-mix(in srgb, var(--voice-accent) 16%, #050709)"/>
          </radialGradient>
          <clipPath id="spL"><circle cx="74" cy="100" r="21"/></clipPath>
          <clipPath id="spR"><circle cx="126" cy="100" r="21"/></clipPath>
        </defs>
        <g class="mascot-think-dots">
          <circle cx="136" cy="34" r="5" fill="var(--text)" opacity="0.85"/>
          <circle cx="152" cy="24" r="6.5" fill="var(--voice-accent)" opacity="0.8"/>
          <circle cx="168" cy="16" r="4.5" fill="var(--voice-accent)"/>
        </g>
        <ellipse cx="34" cy="122" rx="14" ry="10" fill="color-mix(in srgb, var(--voice-accent) 32%, #0a0f12)" stroke="var(--voice-accent)" stroke-opacity="0.4" stroke-width="2" transform="rotate(-28 34 122)"/>
        <ellipse cx="166" cy="122" rx="14" ry="10" fill="color-mix(in srgb, var(--voice-accent) 32%, #0a0f12)" stroke="var(--voice-accent)" stroke-opacity="0.4" stroke-width="2" transform="rotate(28 166 122)"/>
        <ellipse cx="66" cy="164" rx="13" ry="9" fill="color-mix(in srgb, var(--voice-accent) 26%, #090d10)"/>
        <ellipse cx="134" cy="164" rx="13" ry="9" fill="color-mix(in srgb, var(--voice-accent) 26%, #090d10)"/>
        <g class="mascot-ear-left">
          <path d="M62 62 Q48 30 64 26 Q77 24 79 54 Z" fill="color-mix(in srgb, var(--voice-accent) 34%, #0a0f12)" stroke="var(--voice-accent)" stroke-opacity="0.55" stroke-width="2"/>
          <circle cx="64" cy="30" r="4" fill="var(--voice-accent)" opacity="0.85"/>
        </g>
        <g class="mascot-ear-right">
          <path d="M138 62 Q152 30 136 26 Q123 24 121 54 Z" fill="color-mix(in srgb, var(--voice-accent) 34%, #0a0f12)" stroke="var(--voice-accent)" stroke-opacity="0.55" stroke-width="2"/>
          <circle cx="136" cy="30" r="4" fill="var(--voice-accent)" opacity="0.85"/>
        </g>
        <ellipse cx="100" cy="108" rx="66" ry="60" fill="url(#avSpiderGrad)" stroke="var(--voice-accent)" stroke-opacity="0.5" stroke-width="3"/>
        <circle cx="43" cy="94" r="8" fill="#070a0d"/>
        <circle cx="40.5" cy="91.5" r="2.6" fill="#fff"/>
        <circle cx="157" cy="94" r="8" fill="#070a0d"/>
        <circle cx="154.5" cy="91.5" r="2.6" fill="#fff"/>
        <circle cx="74" cy="100" r="21" fill="#06090c" stroke="rgba(255,255,255,0.2)" stroke-width="1.5"/>
        <circle cx="126" cy="100" r="21" fill="#06090c" stroke="rgba(255,255,255,0.2)" stroke-width="1.5"/>
        <g class="mascot-pupils">
          <circle cx="74" cy="100" r="11" fill="color-mix(in srgb, var(--voice-accent) 25%, #070a0d)"/>
          <circle cx="67" cy="92" r="6.8" fill="#ffffff"/>
          <circle cx="81" cy="108" r="2.9" fill="var(--voice-accent)"/>
          <circle cx="126" cy="100" r="11" fill="color-mix(in srgb, var(--voice-accent) 25%, #070a0d)"/>
          <circle cx="119" cy="92" r="6.8" fill="#ffffff"/>
          <circle cx="133" cy="108" r="2.9" fill="var(--voice-accent)"/>
        </g>
        <rect class="mascot-eyelid" x="52" y="78" width="44" height="44" fill="color-mix(in srgb, var(--voice-accent) 36%, #0c1216)" clip-path="url(#spL)"/>
        <rect class="mascot-eyelid" x="104" y="78" width="44" height="44" fill="color-mix(in srgb, var(--voice-accent) 36%, #0c1216)" clip-path="url(#spR)"/>
        <ellipse class="mascot-cheek" cx="53" cy="124" rx="10" ry="6" fill="#ffffff" opacity="0.28"/>
        <ellipse class="mascot-cheek" cx="147" cy="124" rx="10" ry="6" fill="#ffffff" opacity="0.28"/>
        <g id="mascot-mouth" class="mascot-mouth">
          <path d="M84 128 Q100 142 116 128" fill="none" stroke="#06090c" stroke-width="4.5" stroke-linecap="round"/>
        </g>
        ${sleepBadge()}
      </svg>`;
  }

  function sleepBadge() {
    return `
      <g class="mascot-sleep-badge" transform="translate(132, 134)">
        <circle cx="20" cy="20" r="18" fill="#dc2626" stroke="var(--bg)" stroke-width="3"/>
        <path d="M13 13 L27 27 M20 11 A4 4 0 0 1 24 15 V20 M16 19 A4 4 0 0 0 23 22 M13 20 A7 7 0 0 0 25 25 M20 27 V30" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
      </g>`;
  }

  function orbSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-orb" role="img" aria-label="Plain Orb avatar">
        <defs>
          <radialGradient id="avOrbGrad" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.72"/>
            <stop offset="35%" style="stop-color: var(--voice-accent); stop-opacity: 0.95"/>
            <stop offset="100%" style="stop-color: color-mix(in srgb, var(--voice-accent) 42%, #080b10)"/>
          </radialGradient>
        </defs>
        <circle cx="100" cy="100" r="64" fill="url(#avOrbGrad)" stroke="var(--voice-accent)" stroke-opacity="0.35" stroke-width="2"/>
        <ellipse cx="82" cy="72" rx="22" ry="12" fill="#fff" opacity="0.22" transform="rotate(-22 82 72)"/>
        ${sleepBadge()}
      </svg>`;
  }

  function waveformSvg() {
    return `
      <div class="av-waveform" role="img" aria-label="Waveform voice avatar">
        <span class="av-wave-bar" data-idx="0"></span>
        <span class="av-wave-bar" data-idx="1"></span>
        <span class="av-wave-bar" data-idx="2"></span>
        <span class="av-wave-bar" data-idx="3"></span>
        <span class="av-wave-bar" data-idx="4"></span>
        <span class="av-wave-bar" data-idx="5"></span>
        <span class="av-wave-bar" data-idx="6"></span>
      </div>`;
  }

  function ringSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-ring" role="img" aria-label="Minimal Ring avatar">
        <circle cx="100" cy="100" r="68" fill="none" stroke="var(--voice-accent)" stroke-opacity="0.22" stroke-width="3"/>
        <circle class="av-ring-pulse" cx="100" cy="100" r="56" fill="none" stroke="var(--voice-accent)" stroke-width="4.5" stroke-linecap="round"/>
        <circle cx="100" cy="100" r="14" fill="var(--voice-accent)" opacity="0.9"/>
        ${sleepBadge()}
      </svg>`;
  }

  function blobSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-blob" role="img" aria-label="Blob voice avatar">
        <defs>
          <radialGradient id="avBlobGrad" cx="40%" cy="30%" r="70%">
            <stop offset="0%" style="stop-color: color-mix(in srgb, var(--voice-accent) 75%, #fff)"/>
            <stop offset="65%" style="stop-color: var(--voice-accent)"/>
            <stop offset="100%" style="stop-color: color-mix(in srgb, var(--voice-accent) 45%, #090c10)"/>
          </radialGradient>
        </defs>
        <path class="av-blob-body" d="M100 34 C140 32, 172 60, 168 102 C164 146, 138 170, 98 168 C56 166, 30 140, 32 98 C34 58, 60 36, 100 34 Z" fill="url(#avBlobGrad)"/>
        <g class="mascot-pupils">
          <ellipse cx="78" cy="96" rx="9" ry="12" fill="#0c1015"/>
          <ellipse cx="122" cy="96" rx="9" ry="12" fill="#0c1015"/>
          <circle cx="75" cy="91" r="3.5" fill="#fff"/>
          <circle cx="119" cy="91" r="3.5" fill="#fff"/>
        </g>
        <g id="mascot-mouth" class="mascot-mouth">
          <path d="M88 122 Q100 132 112 122" fill="none" stroke="#0c1015" stroke-width="4" stroke-linecap="round"/>
        </g>
        ${sleepBadge()}
      </svg>`;
  }

  function robotSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-robot" role="img" aria-label="Robot voice avatar">
        <line x1="100" y1="24" x2="100" y2="52" stroke="var(--voice-accent)" stroke-width="5" stroke-linecap="round"/>
        <circle cx="100" cy="22" r="8" fill="var(--voice-accent)"/>
        <rect x="28" y="88" width="16" height="36" rx="8" fill="color-mix(in srgb, var(--voice-accent) 45%, #11151b)"/>
        <rect x="156" y="88" width="16" height="36" rx="8" fill="color-mix(in srgb, var(--voice-accent) 45%, #11151b)"/>
        <rect x="40" y="52" width="120" height="106" rx="34" fill="color-mix(in srgb, var(--surface-2) 88%, var(--voice-accent))" stroke="var(--voice-accent)" stroke-width="3.5"/>
        <rect x="56" y="74" width="88" height="46" rx="18" fill="#080c12"/>
        <g class="mascot-pupils">
          <rect x="70" y="88" width="18" height="18" rx="6" fill="var(--voice-accent)"/>
          <rect x="112" y="88" width="18" height="18" rx="6" fill="var(--voice-accent)"/>
        </g>
        <g id="mascot-mouth" class="mascot-mouth">
          <rect x="82" y="132" width="36" height="8" rx="4" fill="var(--voice-accent)"/>
        </g>
        ${sleepBadge()}
      </svg>`;
  }

  function catSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-cat" role="img" aria-label="Cat voice avatar">
        <defs><clipPath id="ctL"><circle cx="76" cy="106" r="14"/></clipPath><clipPath id="ctR"><circle cx="124" cy="106" r="14"/></clipPath></defs>
        <g class="mascot-ear-left">
          <path d="M46 86 L54 34 L90 66 Z" fill="color-mix(in srgb, var(--voice-accent) 55%, #14171c)" stroke="var(--voice-accent)" stroke-width="2.5" stroke-linejoin="round"/>
          <path d="M56 76 L60 48 L80 66 Z" fill="#f9a8d4" opacity="0.65"/>
        </g>
        <g class="mascot-ear-right">
          <path d="M154 86 L146 34 L110 66 Z" fill="color-mix(in srgb, var(--voice-accent) 55%, #14171c)" stroke="var(--voice-accent)" stroke-width="2.5" stroke-linejoin="round"/>
          <path d="M144 76 L140 48 L120 66 Z" fill="#f9a8d4" opacity="0.65"/>
        </g>
        <ellipse cx="100" cy="112" rx="64" ry="54" fill="color-mix(in srgb, var(--voice-accent) 62%, #11161d)" stroke="var(--voice-accent)" stroke-width="3"/>
        <g class="mascot-pupils">
          <circle cx="76" cy="106" r="13" fill="#070a0e"/>
          <circle cx="72" cy="101" r="4.5" fill="#fff"/>
          <circle cx="124" cy="106" r="13" fill="#070a0e"/>
          <circle cx="120" cy="101" r="4.5" fill="#fff"/>
        </g>
        <rect class="mascot-eyelid" x="62" y="92" width="28" height="28" fill="color-mix(in srgb, var(--voice-accent) 58%, #11161d)" clip-path="url(#ctL)"/>
        <rect class="mascot-eyelid" x="110" y="92" width="28" height="28" fill="color-mix(in srgb, var(--voice-accent) 58%, #11161d)" clip-path="url(#ctR)"/>
        <path d="M94 120 L106 120 L100 127 Z" fill="#f472b6"/>
        <g id="mascot-mouth" class="mascot-mouth">
          <path d="M84 129 Q92 138 100 128 Q108 138 116 129" fill="none" stroke="#070a0e" stroke-width="3.5" stroke-linecap="round"/>
        </g>
        <path d="M30 112 L58 116 M30 124 L58 122 M170 112 L142 116 M170 124 L142 122" stroke="rgba(255,255,255,0.45)" stroke-width="2.2" stroke-linecap="round"/>
        ${sleepBadge()}
      </svg>`;
  }

  function bearSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-bear" role="img" aria-label="Bear voice avatar">
        <g class="mascot-ear-left">
          <circle cx="54" cy="58" r="22" fill="#181c22" stroke="var(--voice-accent)" stroke-opacity="0.45" stroke-width="2.5"/>
          <circle cx="54" cy="58" r="10" fill="var(--voice-accent)" opacity="0.35"/>
        </g>
        <g class="mascot-ear-right">
          <circle cx="146" cy="58" r="22" fill="#181c22" stroke="var(--voice-accent)" stroke-opacity="0.45" stroke-width="2.5"/>
          <circle cx="146" cy="58" r="10" fill="var(--voice-accent)" opacity="0.35"/>
        </g>
        <ellipse cx="100" cy="112" rx="66" ry="58" fill="#f4f6f8" stroke="var(--voice-accent)" stroke-width="3.5"/>
        <ellipse cx="70" cy="102" rx="18" ry="16" fill="#1b2028" transform="rotate(-14 70 102)"/>
        <ellipse cx="130" cy="102" rx="18" ry="16" fill="#1b2028" transform="rotate(14 130 102)"/>
        <g class="mascot-pupils">
          <circle cx="72" cy="102" r="7.5" fill="#fff"/>
          <circle cx="72" cy="102" r="4" fill="#0c1015"/>
          <circle cx="128" cy="102" r="7.5" fill="#fff"/>
          <circle cx="128" cy="102" r="4" fill="#0c1015"/>
        </g>
        <ellipse cx="100" cy="126" rx="18" ry="13" fill="var(--voice-accent)" opacity="0.16"/>
        <ellipse cx="100" cy="121" rx="8" ry="5.5" fill="#181c22"/>
        <g id="mascot-mouth" class="mascot-mouth">
          <path d="M90 132 Q100 140 110 132" fill="none" stroke="#181c22" stroke-width="3.5" stroke-linecap="round"/>
        </g>
        ${sleepBadge()}
      </svg>`;
  }

  function cloudSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-cloud" role="img" aria-label="Cloud voice avatar">
        <path d="M52 146 H148 A30 30 0 0 0 152 86 A34 34 0 0 0 90 66 A28 28 0 0 0 46 94 A26 26 0 0 0 52 146 Z"
              fill="color-mix(in srgb, var(--voice-accent) 28%, #f1f5f9)" stroke="var(--voice-accent)" stroke-width="3"/>
        <g class="mascot-pupils">
          <circle cx="80" cy="108" r="7" fill="#111827"/>
          <circle cx="78" cy="105" r="2.4" fill="#fff"/>
          <circle cx="120" cy="108" r="7" fill="#111827"/>
          <circle cx="118" cy="105" r="2.4" fill="#fff"/>
        </g>
        <ellipse class="mascot-cheek" cx="65" cy="120" rx="8" ry="4.5" fill="var(--voice-accent)" opacity="0.45"/>
        <ellipse class="mascot-cheek" cx="135" cy="120" rx="8" ry="4.5" fill="var(--voice-accent)" opacity="0.45"/>
        <g id="mascot-mouth" class="mascot-mouth">
          <path d="M91 122 Q100 130 109 122" fill="none" stroke="#111827" stroke-width="3.5" stroke-linecap="round"/>
        </g>
        ${sleepBadge()}
      </svg>`;
  }

  function planetSvg() {
    return `
      <svg viewBox="0 0 200 200" class="spider-mascot-svg av-planet" role="img" aria-label="Planet voice avatar">
        <defs>
          <radialGradient id="avPlanetGrad" cx="36%" cy="32%" r="66%">
            <stop offset="0%" style="stop-color: color-mix(in srgb, var(--voice-accent) 65%, #fff)"/>
            <stop offset="55%" style="stop-color: var(--voice-accent)"/>
            <stop offset="100%" style="stop-color: color-mix(in srgb, var(--voice-accent) 28%, #070914)"/>
          </radialGradient>
        </defs>
        <g class="av-planet-orbit" transform="rotate(-18 100 100)">
          <ellipse cx="100" cy="100" rx="84" ry="22" fill="none" stroke="var(--voice-accent)" stroke-width="4.5" stroke-opacity="0.55" stroke-dasharray="220 300"/>
        </g>
        <circle cx="100" cy="100" r="46" fill="url(#avPlanetGrad)"/>
        <g class="av-planet-orbit-front" transform="rotate(-18 100 100)">
          <path d="M16 100 A84 22 0 0 0 184 100" fill="none" stroke="var(--voice-accent)" stroke-width="5" stroke-linecap="round"/>
          <circle cx="182" cy="96" r="6" fill="#fff"/>
        </g>
        <circle cx="38" cy="48" r="3" fill="#fff" opacity="0.75"/>
        <circle cx="164" cy="42" r="2.5" fill="#fff" opacity="0.6"/>
        <circle cx="152" cy="158" r="3" fill="var(--voice-accent)" opacity="0.9"/>
        ${sleepBadge()}
      </svg>`;
  }

  const RENDERERS = {
    spider: spiderSvg,
    orb: orbSvg,
    waveform: waveformSvg,
    ring: ringSvg,
    blob: blobSvg,
    robot: robotSvg,
    cat: catSvg,
    bear: bearSvg,
    cloud: cloudSvg,
    planet: planetSvg,
  };

  function render(avatarId, containerEl) {
    if (!containerEl) return;
    const id = RENDERERS[avatarId] ? avatarId : 'spider';
    containerEl.dataset.avatar = id;
    containerEl.innerHTML = RENDERERS[id]();
  }

  function renderMiniPreview(avatarId) {
    return RENDERERS[avatarId] ? RENDERERS[avatarId]() : spiderSvg();
  }

  window.GoldSeaVoiceAvatars = {
    AVATAR_CATALOG,
    render,
    renderMiniPreview,
  };
})();
