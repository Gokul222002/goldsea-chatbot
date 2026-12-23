/**
 * GoldSea AI — Appearance & Customization UI Controller
 * Live-preview modal / full-screen sheet for themes, accents, mode, plain mode,
 * backgrounds, typography/layout, and voice assistant avatar/background/accent.
 */
(function () {
  'use strict';

  let activeFilter = 'all'; // 'all' | 'dark' | 'light' | 'colorful' | 'minimal'
  let activeSectionTab = 'themes'; // 'themes' | 'accent' | 'background' | 'layout'
  let searchQuery = '';

  function switchSectionTab(tabName) {
    activeSectionTab = tabName || 'themes';
    document.querySelectorAll('#appearance-section-tabs [data-section-tab]').forEach((btn) => {
      const active = btn.dataset.sectionTab === activeSectionTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('#appearance-modal [data-section-panel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.sectionPanel !== activeSectionTab);
    });
  }

  function qs(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function openAppearanceModal() {
    const modal = qs('appearance-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    renderAll();
    if (window.lucide) window.lucide.createIcons();
  }

  function closeAppearanceModal() {
    const modal = qs('appearance-modal');
    if (modal) modal.classList.add('hidden');
  }

  function renderThemeGrid() {
    const grid = qs('appearance-theme-grid');
    if (!grid || !window.GoldSeaThemes) return;
    const { THEMES, ACCENTS, getPrefs } = window.GoldSeaThemes;
    const prefs = getPrefs();
    const q = searchQuery.trim().toLowerCase();

    const filtered = THEMES.filter((th) => {
      if (activeFilter !== 'all') {
        if (activeFilter === 'dark' && th.mode !== 'dark') return false;
        if (activeFilter === 'light' && th.mode !== 'light') return false;
        if (activeFilter === 'colorful' && !th.tags.includes('colorful')) return false;
        if (activeFilter === 'minimal' && !th.tags.includes('minimal')) return false;
      }
      if (q && !`${th.name} ${th.group} ${th.mode}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!filtered.length) {
      grid.innerHTML = `<div class="col-span-full text-center text-xs py-6" style="color: var(--text-muted)">No themes match "${escapeHtml(searchQuery)}".</div>`;
      return;
    }

    const groups = [];
    const seen = new Set();
    filtered.forEach((th) => {
      if (!seen.has(th.group)) {
        seen.add(th.group);
        groups.push(th.group);
      }
    });

    grid.innerHTML = groups.map((group) => {
      const items = filtered.filter((t) => t.group === group);
      return `
        <div class="col-span-full text-[10px] font-bold uppercase tracking-wider pt-2 pb-0.5" style="color: var(--text-subtle)">${escapeHtml(group)}</div>
        ${items.map((th) => {
          const active = prefs.theme === th.id;
          const accObj = ACCENTS.find((a) => a.id === th.defaultAccent) || ACCENTS[0];
          const t = th.tokens;
          return `
            <button type="button" class="theme-preview-card ${active ? 'is-selected' : ''}" data-theme-id="${th.id}" aria-pressed="${active}">
              <div class="theme-card-swatch" style="background:${t.bg};border-color:${t.border}">
                <div class="flex items-center justify-between gap-1 px-1.5 py-1" style="background:${t.bgElevated};border-bottom:1px solid ${t.border}">
                  <span class="w-1.5 h-1.5 rounded-full" style="background:${accObj.hex}"></span>
                  <span class="h-1 flex-1 rounded-full" style="background:${t.borderStrong};opacity:0.6"></span>
                </div>
                <div class="p-1.5 flex flex-col gap-1">
                  <div class="h-2 w-3/4 rounded-full self-end" style="background:${t.bubbleUser};border:1px solid ${t.border}"></div>
                  <div class="h-2.5 w-4/5 rounded-full" style="background:${t.bubbleAi};border:1px solid ${t.border}"></div>
                  <div class="mt-0.5 flex items-center gap-1">
                    <span class="h-1.5 flex-1 rounded-full" style="background:${t.surface2}"></span>
                    <span class="w-2.5 h-2.5 rounded-full" style="background:${accObj.hex}"></span>
                  </div>
                </div>
              </div>
              <div class="flex items-center justify-between gap-1 mt-1.5 px-0.5">
                <span class="text-[11px] font-semibold truncate" style="color: var(--text)">${escapeHtml(th.name)}</span>
                <span class="theme-mode-badge">${th.mode === 'light' ? 'Light' : 'Dark'}</span>
              </div>
            </button>
          `;
        }).join('')}
      `;
    }).join('');

    grid.querySelectorAll('.theme-preview-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.GoldSeaThemes.update({ theme: btn.dataset.themeId });
      });
    });
  }

  function renderAccentSwatches() {
    const wrap = qs('appearance-accent-swatches');
    if (!wrap || !window.GoldSeaThemes) return;
    const { ACCENTS, getPrefs } = window.GoldSeaThemes;
    const prefs = getPrefs();

    wrap.innerHTML = ACCENTS.map((a) => {
      const active = prefs.accent === a.id;
      const ink = window.GoldSeaThemes.pickReadableOn(a.hex);
      return `
        <button type="button" class="accent-swatch-btn ${active ? 'is-selected' : ''}" data-accent-id="${a.id}"
                title="${escapeHtml(a.name)}" aria-label="${escapeHtml(a.name)} accent" aria-pressed="${active}"
                style="background:${a.hex};color:${ink}">
          ${active ? '<i data-lucide="check" class="w-4 h-4"></i>' : ''}
        </button>
      `;
    }).join('');

    wrap.querySelectorAll('.accent-swatch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.GoldSeaThemes.update({ accent: btn.dataset.accentId });
      });
    });

    const picker = qs('appearance-custom-accent-picker');
    const hexInp = qs('appearance-custom-accent-hex');
    const activeHex = window.GoldSeaThemes.getAccentHex();
    if (picker) picker.value = activeHex;
    if (hexInp) hexInp.value = activeHex;
  }

  function renderVoiceAvatarGrid() {
    const grid = qs('appearance-voice-avatars');
    if (!grid || !window.GoldSeaVoiceAvatars || !window.GoldSeaThemes) return;
    const { AVATAR_CATALOG, renderMiniPreview } = window.GoldSeaVoiceAvatars;
    const prefs = window.GoldSeaThemes.getPrefs();

    grid.innerHTML = AVATAR_CATALOG.map((av) => {
      const active = prefs.voiceAvatar === av.id;
      return `
        <button type="button" class="voice-avatar-card ${active ? 'is-selected' : ''}" data-avatar-id="${av.id}" aria-pressed="${active}">
          <div class="voice-avatar-thumb">${renderMiniPreview(av.id)}</div>
          <span class="text-[11px] font-semibold truncate w-full text-center" style="color: var(--text)">${escapeHtml(av.name)}</span>
          <span class="text-[9px] truncate w-full text-center" style="color: var(--text-muted)">${escapeHtml(av.desc)}</span>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.voice-avatar-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.GoldSeaThemes.update({ voiceAvatar: btn.dataset.avatarId, voiceAvatarManual: true });
      });
    });

    const liveBox = qs('appearance-voice-live-preview');
    if (liveBox) {
      window.GoldSeaVoiceAvatars.render(prefs.voiceAvatar, liveBox);
    }
  }

  function syncSegmentedControls() {
    if (!window.GoldSeaThemes) return;
    const prefs = window.GoldSeaThemes.getPrefs();

    document.querySelectorAll('#appearance-modal [data-pref-key]').forEach((btn) => {
      const k = btn.dataset.prefKey;
      const v = btn.dataset.prefVal;
      const active = String(prefs[k]) === String(v);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const plainToggle = qs('appearance-plain-toggle');
    if (plainToggle) {
      plainToggle.checked = Boolean(prefs.plainMode);
    }

    const bgSlider = qs('appearance-bg-intensity');
    const bgVal = qs('appearance-bg-intensity-val');
    if (bgSlider) bgSlider.value = String(prefs.backgroundIntensity ?? 45);
    if (bgVal) bgVal.textContent = `${prefs.backgroundIntensity ?? 45}%`;

    const voiceCustomWrap = qs('appearance-voice-custom-accent-wrap');
    const voiceCustomPicker = qs('appearance-voice-custom-accent-picker');
    if (voiceCustomWrap) voiceCustomWrap.classList.toggle('hidden', prefs.voiceAccentMode !== 'custom');
    if (voiceCustomPicker && /^#[0-9a-fA-F]{6}$/.test(prefs.voiceCustomAccent || '')) {
      voiceCustomPicker.value = prefs.voiceCustomAccent;
    }

    document.querySelectorAll('#appearance-filter-tabs [data-filter]').forEach((tab) => {
      const active = tab.dataset.filter === activeFilter;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
  }

  function renderAll() {
    switchSectionTab(activeSectionTab);
    syncSegmentedControls();
    renderThemeGrid();
    renderAccentSwatches();
    if (window.lucide) window.lucide.createIcons();
  }

  function bindControls() {
    // Open triggers (Appearance stays strictly in Sidebar/Settings, NOT inside Voice page)
    ['sidebar-appearance-btn', 'settings-appearance-btn'].forEach((id) => {
      const el = qs(id);
      if (!el) return;
      el.addEventListener('click', () => {
        const dd = qs('user-menu-dropdown');
        if (dd) dd.classList.add('hidden');
        const settingsModal = qs('account-settings-modal');
        if (settingsModal && id === 'settings-appearance-btn') settingsModal.classList.add('hidden');
        openAppearanceModal();
      });
    });

    // Top section tabs: Themes | Accent Color | Background | Text & Layout
    document.querySelectorAll('#appearance-section-tabs [data-section-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        switchSectionTab(tab.dataset.sectionTab);
      });
    });

    const closeBtn = qs('close-appearance-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeAppearanceModal);

    const modal = qs('appearance-modal');
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeAppearanceModal();
      });
    }

    // Filter tabs
    document.querySelectorAll('#appearance-filter-tabs [data-filter]').forEach((tab) => {
      tab.addEventListener('click', () => {
        activeFilter = tab.dataset.filter;
        syncSegmentedControls();
        renderThemeGrid();
      });
    });

    // Search
    const searchInp = qs('appearance-theme-search');
    if (searchInp) {
      searchInp.addEventListener('input', (e) => {
        searchQuery = e.target.value || '';
        renderThemeGrid();
      });
    }

    // Custom Accent Picker & Hex Input
    const customPicker = qs('appearance-custom-accent-picker');
    const customHex = qs('appearance-custom-accent-hex');
    if (customPicker) {
      customPicker.addEventListener('input', (e) => {
        const hex = e.target.value;
        if (customHex) customHex.value = hex;
        window.GoldSeaThemes.update({ accent: 'custom', customAccent: hex }, { transition: false });
      });
    }
    if (customHex) {
      customHex.addEventListener('input', (e) => {
        const v = e.target.value.trim();
        if (/^#[0-9a-fA-F]{6}$/.test(v)) {
          if (customPicker) customPicker.value = v;
          window.GoldSeaThemes.update({ accent: 'custom', customAccent: v });
        }
      });
    }

    // Plain Mode Toggle
    const plainToggle = qs('appearance-plain-toggle');
    if (plainToggle) {
      plainToggle.addEventListener('change', (e) => {
        window.GoldSeaThemes.update({ plainMode: e.target.checked });
      });
    }

    // Background intensity slider
    const bgSlider = qs('appearance-bg-intensity');
    if (bgSlider) {
      bgSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10) || 0;
        const lbl = qs('appearance-bg-intensity-val');
        if (lbl) lbl.textContent = `${val}%`;
        window.GoldSeaThemes.update({ backgroundIntensity: val }, { transition: false });
      });
    }

    // Voice custom accent picker
    const vCustomPicker = qs('appearance-voice-custom-accent-picker');
    if (vCustomPicker) {
      vCustomPicker.addEventListener('input', (e) => {
        window.GoldSeaThemes.update({ voiceAccentMode: 'custom', voiceCustomAccent: e.target.value }, { transition: false });
      });
    }

    // All segmented preference buttons
    document.querySelectorAll('#appearance-modal [data-pref-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.prefKey;
        const val = btn.dataset.prefVal;
        window.GoldSeaThemes.update({ [key]: val });
      });
    });

    // Reset & Randomize
    const resetBtn = qs('appearance-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        await window.GoldSeaThemes.reset();
        renderAll();
      });
    }
    const randBtn = qs('appearance-randomize-btn');
    if (randBtn) {
      randBtn.addEventListener('click', () => {
        window.GoldSeaThemes.randomize();
        renderAll();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
        closeAppearanceModal();
      }
    });

    // Live refresh whenever theme changes
    window.addEventListener('goldsea:appearance-changed', () => {
      if (modal && !modal.classList.contains('hidden')) {
        renderAll();
      }
    });
  }

  window.GoldSeaAppearanceUI = {
    open: openAppearanceModal,
    close: closeAppearanceModal,
    refresh: renderAll,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindControls);
  } else {
    bindControls();
  }
})();
