/**
 * GoldSea AI — Realtime Live Voice Mode (Gemini Live Bidirectional Audio)
 * Uses authenticated server-side WebSocket proxy (never exposes API keys to the browser).
 */
(function () {
  'use strict';

  const STATE_LABELS = {
    idle: 'Ready',
    connecting: 'Connecting...',
    listening: 'Listening',
    thinking: 'Thinking...',
    speaking: 'Speaking',
    muted: 'Muted',
    reconnecting: 'Reconnecting...',
    error: 'Connection issue',
  };

  const STATE_SUBTEXTS = {
    idle: 'Tap to start talking',
    connecting: 'Waking up GoldSea...',
    listening: "I'm listening — speak naturally",
    thinking: 'Just a moment...',
    speaking: 'Go ahead, interrupt me anytime',
    muted: 'Microphone muted — tap mic to resume',
    reconnecting: 'Getting you back on the line...',
    error: 'Tap close or reopen Voice to try again',
  };

  const VOICE_ACCENTS = {
    Kore: '#22c55e',   // Maya — Warm emerald
    Aoede: '#14b8a6',  // Aria — Calm teal
    Leda: '#84cc16',   // Nila — Energetic lime
    Orus: '#10b981',   // John — Deep jade
    Puck: '#06b6d4',   // Henry — Friendly cyan
  };

  function hexToRgba(hex, alpha = 0.24) {
    const clean = (hex || '#22c55e').replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 34;
    const g = parseInt(clean.slice(2, 4), 16) || 197;
    const b = parseInt(clean.slice(4, 6), 16) || 94;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function haptic(ms = 14) {
    try {
      if (navigator.vibrate) navigator.vibrate(ms);
    } catch (_) {}
  }

  let emotionResetTimer = null;
  let isMinimized = false;
  let totalDailySeconds = 1800;
  let isUnlimited = true;
  let isFallbackMode = false;
  let fallbackRecognition = null;
  let fallbackSpeaking = false;
  let fallbackBusy = false;

  let voiceConfig = null;
  let selectedVoiceId = 'Kore';
  let selectedLanguage = 'auto';
  let captionsEnabled = true;

  let ws = null;
  let audioCtx = null;
  let micStream = null;
  let micSource = null;
  let workletNode = null;
  let scriptProcessorNode = null;
  let aiAnalyser = null;
  let activeSources = [];
  let nextPlayTime = 0;
  let levelRafId = null;

  let isOpen = false;
  let isMuted = false;
  let currentState = 'idle';
  let activeConversationId = null;
  let remainingSeconds = 1800;
  let maxSessionSeconds = 600;
  let sessionTimerInterval = null;
  let sessionStartTs = 0;
  let userEnergy = 0;
  let aiEnergy = 0;
  let bargeInFrames = 0;
  let lastActivitySentTs = 0;
  let reconnectAttempts = 0;
  let userEndedCall = false;
  let sampleAudioEl = null;

  let liveUserCaption = '';
  let liveAiCaption = '';

  function getCsrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)goldsea_csrf=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }

  async function apiFetch(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.method && options.method !== 'GET' && options.method !== 'HEAD') {
      const csrf = getCsrfToken();
      if (csrf) headers.set('X-CSRF-Token', csrf);
    }
    return fetch(url, { ...options, headers, credentials: 'include' });
  }

  function qs(id) {
    return document.getElementById(id);
  }

  function formatMinutesSeconds(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem < 10 ? '0' : ''}${rem}`;
  }

  function applyVoiceAccent(voiceId) {
    const overlay = qs('voice-mode-overlay');
    const prefs = window.GoldSeaThemes ? window.GoldSeaThemes.getPrefs() : {};
    let accent = window.GoldSeaThemes ? window.GoldSeaThemes.getAccentHex() : '#22c55e';
    if (prefs.voiceAccentMode === 'per-voice') {
      accent = VOICE_ACCENTS[voiceId] || accent;
    } else if (prefs.voiceAccentMode === 'custom' && /^#[0-9a-fA-F]{6}$/.test(prefs.voiceCustomAccent || '')) {
      accent = prefs.voiceCustomAccent;
    }
    if (overlay) {
      overlay.style.setProperty('--voice-accent', accent);
      overlay.style.setProperty('--voice-accent-soft', hexToRgba(accent, 0.26));
      overlay.dataset.voiceBg = prefs.plainMode ? 'solid' : (prefs.voiceBg || 'theme');
    }
    const mini = qs('voice-mini-bar');
    if (mini) {
      mini.style.borderColor = hexToRgba(accent, 0.55);
    }
  }

  function renderActiveAvatar() {
    const wrap = qs('voice-mascot-wrap');
    if (!wrap || !window.GoldSeaVoiceAvatars) return;
    const prefs = window.GoldSeaThemes ? window.GoldSeaThemes.getPrefs() : {};
    const avatarId = prefs.voiceAvatar || 'spider';
    window.GoldSeaVoiceAvatars.render(avatarId, wrap);
  }

  function triggerMascotEmotion(text) {
    const wrap = qs('voice-mascot-wrap');
    if (!wrap || !text) return;
    let emotion = null;
    if (/\b(thank|thanks|haha|hehe|lol|awesome|great|amazing|love it|yay|nice|cool|wonderful)\b|😊|😄|😂|🎉/i.test(text)) {
      emotion = 'happy';
    } else if (/\b(sad|sorry|tired|stressed|worried|anxious|hurt|cry|lonely|bad day|rough day)\b|😔|😢/i.test(text)) {
      emotion = 'caring';
    } else if (/\b(wow|whoa|really\?|no way|seriously\?|oh nice)\b|😮|😲/i.test(text)) {
      emotion = 'surprised';
    }
    if (!emotion) return;
    wrap.dataset.emotion = emotion;
    if (emotionResetTimer) clearTimeout(emotionResetTimer);
    emotionResetTimer = setTimeout(() => {
      if (wrap) wrap.dataset.emotion = 'neutral';
    }, 3200);
  }

  function setStatus(state, customLabel, customSubtext) {
    currentState = state;
    const overlay = qs('voice-mode-overlay');
    const label = qs('voice-state-label');
    const subtext = qs('voice-state-subtext');
    const connDot = qs('voice-conn-dot');
    if (overlay) {
      overlay.dataset.voiceState = state;
    }
    if (label) {
      label.textContent = customLabel || STATE_LABELS[state] || state;
    }
    if (subtext) {
      subtext.textContent = customSubtext || STATE_SUBTEXTS[state] || '';
    }
    if (connDot) {
      connDot.className = `w-2 h-2 rounded-full shrink-0 ${
        state === 'error'
          ? 'bg-red-400'
          : state === 'muted'
          ? 'bg-slate-400'
          : state === 'speaking'
          ? 'bg-teal-300 animate-pulse'
          : state === 'connecting' || state === 'reconnecting'
          ? 'bg-amber-400 animate-pulse'
          : 'bg-spider-400 animate-pulse'
      }`;
    }
  }

  function showErrorBanner(msg, iconName) {
    const el = qs('voice-error-banner');
    const textEl = qs('voice-error-text');
    const iconWrap = qs('voice-error-illustration');
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      if (textEl) textEl.textContent = '';
      return;
    }
    if (textEl) {
      textEl.textContent = msg;
    } else {
      el.textContent = msg;
    }
    if (iconWrap) {
      let chosen = iconName || 'alert-circle';
      if (!iconName) {
        const lower = msg.toLowerCase();
        if (lower.includes('mic') || lower.includes('permission')) chosen = 'mic-off';
        else if (lower.includes('internet') || lower.includes('network') || lower.includes('dropped')) chosen = 'wifi-off';
        else if (lower.includes('minute') || lower.includes('limit') || lower.includes('tomorrow')) chosen = 'clock';
      }
      iconWrap.innerHTML = `<i data-lucide="${chosen}" class="w-5 h-5"></i>`;
      if (window.lucide) window.lucide.createIcons();
    }
    el.classList.remove('hidden');
  }

  function updateRemainingDisplay() {
    const el = qs('voice-remaining-label');
    const ring = qs('voice-progress-ring');
    if (isUnlimited || remainingSeconds === null) {
      if (el) {
        el.textContent = isFallbackMode ? 'Backup · ∞' : 'Unlimited';
      }
      if (ring) {
        ring.style.strokeDashoffset = '0';
      }
      return;
    }
    const elapsed = sessionStartTs ? Math.floor((Date.now() - sessionStartTs) / 1000) : 0;
    const remToday = Math.max(0, remainingSeconds - elapsed);
    const minsLeft = Math.ceil(remToday / 60);
    if (el) {
      el.textContent = remToday <= 120 ? `${formatMinutesSeconds(remToday)} left` : `${minsLeft} min left`;
    }
    if (ring) {
      const circumference = 56.55;
      const denom = Math.max(60, totalDailySeconds || 1800);
      const ratio = Math.max(0, Math.min(1, remToday / denom));
      ring.style.strokeDashoffset = String((circumference * (1 - ratio)).toFixed(2));
    }
  }

  function updateCaptionsUI() {
    const wrap = qs('voice-captions-container');
    const userEl = qs('voice-caption-user');
    const aiEl = qs('voice-caption-ai');
    if (wrap) {
      wrap.classList.toggle('hidden', !captionsEnabled);
    }
    if (userEl) {
      userEl.textContent = liveUserCaption ? liveUserCaption.trim() : '';
      userEl.classList.toggle('hidden', !liveUserCaption.trim());
    }
    if (aiEl) {
      aiEl.textContent = liveAiCaption ? liveAiCaption.trim() : '';
      aiEl.classList.toggle('hidden', !liveAiCaption.trim());
    }
  }

  function updateMuteUI() {
    const btn = qs('voice-mute-btn');
    const miniBtn = qs('voice-mini-mute-btn');
    const iconName = isMuted ? 'mic-off' : 'mic';
    if (btn) {
      btn.classList.toggle('bg-red-500/25', isMuted);
      btn.classList.toggle('border-red-400/50', isMuted);
      btn.classList.toggle('text-red-200', isMuted);
      btn.setAttribute('aria-pressed', String(isMuted));
      btn.title = isMuted ? 'Unmute microphone' : 'Mute microphone';
      btn.innerHTML = `<i data-lucide="${iconName}" class="w-5 h-5"></i>`;
    }
    if (miniBtn) {
      miniBtn.classList.toggle('bg-red-500/30', isMuted);
      miniBtn.classList.toggle('text-red-200', isMuted);
      miniBtn.innerHTML = `<i data-lucide="${iconName}" class="w-4 h-4"></i>`;
    }
    if (window.lucide) window.lucide.createIcons();
  }

  function updateCaptionsToggleUI() {
    const btn = qs('voice-captions-toggle-btn');
    if (!btn) return;
    btn.classList.toggle('is-active', captionsEnabled);
    btn.setAttribute('aria-pressed', String(captionsEnabled));
  }

  function updateLanguageChipsUI() {
    const chipWrap = qs('voice-lang-chips');
    if (!chipWrap) return;
    chipWrap.querySelectorAll('.voice-lang-chip').forEach((chip) => {
      const active = chip.dataset.lang === selectedLanguage;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  function populateSelectors() {
    if (!voiceConfig) return;
    const voiceSel = qs('voice-picker-list');
    const langSel = qs('voice-language-select');

    if (langSel) {
      langSel.innerHTML = (voiceConfig.languages || [])
        .map(
          (l) =>
            `<option value="${l.id}" ${l.id === selectedLanguage ? 'selected' : ''}>${l.native} (${l.label})</option>`
        )
        .join('');
    }
    updateLanguageChipsUI();
    applyVoiceAccent(selectedVoiceId);

    if (voiceSel) {
      voiceSel.innerHTML = (voiceConfig.voices || [])
        .map((v) => {
          const active = v.id === selectedVoiceId;
          const accent = VOICE_ACCENTS[v.id] || '#22c55e';
          return `
            <div class="voice-card ${active ? 'voice-card-selected' : ''}" data-voice-id="${v.id}" style="--voice-accent:${accent}">
              <div class="voice-card-avatar" aria-hidden="true">${v.name.charAt(0)}</div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="text-xs font-bold text-white">${v.name}</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded-full bg-white/8 text-slate-300 capitalize">${v.gender}</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded-full text-white/95 font-semibold" style="background:${hexToRgba(accent, 0.25)};border:1px solid ${hexToRgba(accent, 0.45)}">${v.tone}</span>
                </div>
                <p class="text-[11px] text-slate-400 truncate mt-0.5">${v.description}</p>
              </div>
              <button type="button" class="voice-sample-btn" data-sample-voice="${v.id}" title="Play ${v.name} sample" aria-label="Play sample for ${v.name}">
                <i data-lucide="play" class="w-4 h-4"></i>
              </button>
            </div>
          `;
        })
        .join('');

      voiceSel.querySelectorAll('.voice-card').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('.voice-sample-btn')) return;
          const vid = card.dataset.voiceId;
          if (!vid || vid === selectedVoiceId) return;
          selectedVoiceId = vid;
          haptic(12);
          populateSelectors();
          persistSettings();
          if (ws && ws.readyState === WebSocket.OPEN) {
            restartSessionForPreferenceChange();
          }
        });
      });

      voiceSel.querySelectorAll('.voice-sample-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          playVoiceSample(btn.dataset.sampleVoice, btn);
        });
      });

      if (window.lucide) window.lucide.createIcons();
    }

    const activeVoice = (voiceConfig.voices || []).find((v) => v.id === selectedVoiceId);
    const badge = qs('voice-active-name');
    const miniLabel = qs('voice-mini-label');
    if (badge && activeVoice) {
      badge.textContent = `${activeVoice.name} · ${activeVoice.tone}`;
    }
    if (miniLabel && activeVoice) {
      miniLabel.textContent = `${activeVoice.name} · Live`;
    }
  }

  async function persistSettings() {
    try {
      await apiFetch('/api/voice/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voice_id: selectedVoiceId,
          language: selectedLanguage,
          captions_enabled: captionsEnabled,
        }),
      });
    } catch (_) {}
  }

  async function playVoiceSample(voiceId, btnEl) {
    try {
      if (sampleAudioEl) {
        sampleAudioEl.pause();
        sampleAudioEl = null;
      }
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i>';
        if (window.lucide) window.lucide.createIcons();
      }
      const lang = selectedLanguage === 'auto' ? 'en' : selectedLanguage;
      const res = await apiFetch(`/api/voice/sample?voice_id=${encodeURIComponent(voiceId)}&language=${encodeURIComponent(lang)}`);
      if (!res.ok) throw new Error('Sample unavailable');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      sampleAudioEl = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (btnEl) {
          btnEl.disabled = false;
          btnEl.innerHTML = '<i data-lucide="play" class="w-4 h-4"></i>';
          if (window.lucide) window.lucide.createIcons();
        }
      };
      audio.onerror = audio.onended;
      await audio.play();
    } catch (err) {
      showErrorBanner('Could not play voice sample right now.');
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = '<i data-lucide="play" class="w-4 h-4"></i>';
        if (window.lucide) window.lucide.createIcons();
      }
    }
  }

  async function fetchConfig() {
    const res = await apiFetch('/api/voice/config');
    if (res.status === 401 || res.status === 403) {
      showErrorBanner('Please sign in and verify your email (or continue as guest) to use Live Voice.');
      return false;
    }
    if (!res.ok) {
      showErrorBanner('Could not load voice settings. Please try again.');
      return false;
    }
    voiceConfig = await res.json();
    selectedVoiceId = voiceConfig.settings?.voice_id || 'Kore';
    selectedLanguage = voiceConfig.settings?.language || 'auto';
    captionsEnabled = voiceConfig.settings?.captions_enabled !== false;
    isUnlimited = Boolean(voiceConfig.limits?.unlimited) || voiceConfig.limits?.remaining_seconds_today === null;
    remainingSeconds = isUnlimited ? null : (voiceConfig.limits?.remaining_seconds_today ?? 1800);
    totalDailySeconds = (voiceConfig.limits?.minutes_per_day || 30) * 60;
    maxSessionSeconds = voiceConfig.limits?.max_session_seconds ?? 3600;
    populateSelectors();
    updateCaptionsToggleUI();
    updateCaptionsUI();
    updateRemainingDisplay();

    if (!voiceConfig.enabled) {
      showErrorBanner('Voice mode needs at least one AI provider key configured on the server.');
      return false;
    }
    return true;
  }

  async function ensureAudioContext() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC({ latencyHint: 'interactive' });
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
    if (!aiAnalyser) {
      aiAnalyser = audioCtx.createAnalyser();
      aiAnalyser.fftSize = 256;
      aiAnalyser.connect(audioCtx.destination);
    }
  }

  function stopPlaybackImmediately() {
    for (const src of activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch (_) {}
    }
    activeSources = [];
    if (audioCtx) {
      nextPlayTime = audioCtx.currentTime;
    } else {
      nextPlayTime = 0;
    }
    aiEnergy = 0;
  }

  function enqueuePcm24k(base64Data, sampleRate = 24000) {
    if (!audioCtx || !aiAnalyser) return;
    const binary = atob(base64Data);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const view = new DataView(bytes.buffer);
    const sampleCount = Math.floor(len / 2);
    if (sampleCount <= 0) return;

    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      float32[i] = view.getInt16(i * 2, true) / 32768;
    }

    const buffer = audioCtx.createBuffer(1, sampleCount, sampleRate);
    buffer.copyToChannel(float32, 0);

    const src = audioCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(aiAnalyser);

    const now = audioCtx.currentTime;
    if (nextPlayTime < now + 0.02) {
      nextPlayTime = now + 0.04; // slight jitter cushion for gapless playback
    }
    src.start(nextPlayTime);
    nextPlayTime += buffer.duration;
    activeSources.push(src);

    if (currentState !== 'speaking') {
      setStatus('speaking');
    }

    src.onended = () => {
      activeSources = activeSources.filter((s) => s !== src);
      if (activeSources.length === 0 && currentState === 'speaking' && !isMuted) {
        setStatus('listening');
      }
    };
  }

  function handleMicChunk(pcmBuffer, rms) {
    userEnergy = Math.min(1, rms * 6.5);

    // Client-side instant barge-in: if user speaks clearly while AI is talking, cut AI audio immediately (<150ms)
    if (!isMuted && activeSources.length > 0 && rms > 0.045) {
      bargeInFrames += 1;
      if (bargeInFrames >= 2) {
        stopPlaybackImmediately();
        setStatus('listening');
        bargeInFrames = 0;
      }
    } else if (rms < 0.025) {
      bargeInFrames = 0;
    }

    // Notify server of speech activity for idle timeout reset (throttled)
    if (!isMuted && rms > 0.02 && ws && ws.readyState === WebSocket.OPEN) {
      const now = Date.now();
      if (now - lastActivitySentTs > 1500) {
        lastActivitySentTs = now;
        try {
          ws.send(JSON.stringify({ type: 'speech_activity' }));
        } catch (_) {}
      }
    }

    if (!isMuted && ws && ws.readyState === WebSocket.OPEN && pcmBuffer) {
      try {
        ws.send(pcmBuffer);
      } catch (_) {}
    }
  }

  async function startMicrophone() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('NO_MIC_API');
    }
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    await ensureAudioContext();
    micSource = audioCtx.createMediaStreamSource(micStream);

    // Prefer AudioWorklet (low latency off-main-thread processing)
    if (audioCtx.audioWorklet) {
      try {
        await audioCtx.audioWorklet.addModule('/static/js/voice-worklet.js');
        workletNode = new AudioWorkletNode(audioCtx, 'goldsea-mic-processor');
        workletNode.port.onmessage = (event) => {
          const d = event.data;
          if (!d) return;
          if (d.type === 'audio') {
            handleMicChunk(d.pcm, d.rms || 0);
          } else if (d.type === 'level') {
            userEnergy = 0;
          }
        };
        micSource.connect(workletNode);
        // Connect to a silent gain node so iOS Safari keeps processing
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        workletNode.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        return;
      } catch (_) {
        // Fallback below for older WebViews
      }
    }

    // Fallback: ScriptProcessorNode downsampler
    const bufferSize = 2048;
    scriptProcessorNode = audioCtx.createScriptProcessor(bufferSize, 1, 1);
    scriptProcessorNode.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
      const rms = Math.sqrt(sumSq / input.length);
      if (isMuted) {
        userEnergy = 0;
        return;
      }
      const ratio = audioCtx.sampleRate / 16000;
      const outLen = Math.floor(input.length / ratio);
      const out = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const s = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      handleMicChunk(out.buffer, rms);
    };
    micSource.connect(scriptProcessorNode);
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;
    scriptProcessorNode.connect(silentGain);
    silentGain.connect(audioCtx.destination);
  }

  function stopMicrophone() {
    if (workletNode) {
      try {
        workletNode.disconnect();
      } catch (_) {}
      workletNode = null;
    }
    if (scriptProcessorNode) {
      try {
        scriptProcessorNode.disconnect();
      } catch (_) {}
      scriptProcessorNode = null;
    }
    if (micSource) {
      try {
        micSource.disconnect();
      } catch (_) {}
      micSource = null;
    }
    if (micStream) {
      micStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch (_) {}
      });
      micStream = null;
    }
    userEnergy = 0;
  }

  function startOrbAnimationLoop() {
    const mascotWrap = qs('voice-mascot-wrap');
    const mouth = qs('mascot-mouth');
    const ringOuter = qs('voice-orb-ring-outer');
    const ringInner = qs('voice-mascot-ring');
    const freqData = aiAnalyser ? new Uint8Array(aiAnalyser.frequencyBinCount) : null;

    function tick() {
      if (!isOpen) return;
      if (aiAnalyser && freqData && activeSources.length > 0) {
        aiAnalyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i++) sum += freqData[i];
        aiEnergy = Math.min(1, (sum / freqData.length) / 85);
      } else {
        aiEnergy *= 0.85;
      }

      const activeEnergy = Math.max(
        currentState === 'speaking' ? aiEnergy : 0,
        !isMuted ? userEnergy : 0
      );

      if (ringOuter) {
        ringOuter.style.transform = `scale(${(1 + activeEnergy * 0.42).toFixed(3)})`;
        ringOuter.style.opacity = String((0.28 + activeEnergy * 0.62).toFixed(2));
      }
      if (ringInner) {
        ringInner.style.transform = `scale(${(1 + activeEnergy * 0.28).toFixed(3)})`;
        ringInner.style.opacity = String((0.18 + activeEnergy * 0.5).toFixed(2));
      }
      if (mascotWrap && activeEnergy > 0.04) {
        const bounce = currentState === 'speaking' ? -activeEnergy * 7 : -activeEnergy * 3;
        const scale = 1 + activeEnergy * 0.07;
        mascotWrap.style.transform = `translateY(${bounce.toFixed(1)}px) scale(${scale.toFixed(3)})`;
      } else if (mascotWrap) {
        mascotWrap.style.transform = '';
      }
      if (mouth) {
        if (currentState === 'speaking' && aiEnergy > 0.05) {
          const sy = 1 + aiEnergy * 1.15;
          const sx = 1 + aiEnergy * 0.22;
          mouth.style.transform = `scale(${sx.toFixed(2)}, ${sy.toFixed(2)})`;
        } else {
          mouth.style.transform = 'scale(1, 1)';
        }
      }
      // Also animate Waveform avatar bars if active
      const avBars = document.querySelectorAll('.av-wave-bar');
      if (avBars.length) {
        const now = Date.now();
        avBars.forEach((bar, i) => {
          const wave = Math.sin(now * 0.009 + i * 0.85) * 0.35 + 0.65;
          const sy = currentState === 'muted' ? 0.25 : (0.35 + activeEnergy * 2.1 * wave);
          bar.style.transform = `scaleY(${sy.toFixed(2)})`;
        });
      }

      levelRafId = requestAnimationFrame(tick);
    }
    if (levelRafId) cancelAnimationFrame(levelRafId);
    levelRafId = requestAnimationFrame(tick);
  }

  // --- Backup Voice Pipeline (Browser STT -> Groq/OpenRouter/Gemini -> SpeechSynthesis TTS) ---
  function getSpeechLangTag() {
    if (selectedLanguage === 'ta') return 'ta-IN';
    if (selectedLanguage === 'hi') return 'hi-IN';
    return 'en-IN';
  }

  function stopFallbackSpeech() {
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_) {}
    fallbackSpeaking = false;
    aiEnergy = 0;
  }

  function stopFallbackVoiceMode() {
    isFallbackMode = false;
    fallbackBusy = false;
    stopFallbackSpeech();
    if (fallbackRecognition) {
      try { fallbackRecognition.onend = null; fallbackRecognition.stop(); } catch (_) {}
      fallbackRecognition = null;
    }
  }

  function speakFallbackReply(text) {
    if (!text || !window.speechSynthesis || !isOpen) {
      setStatus(isMuted ? 'muted' : 'listening', undefined, 'Backup voice active');
      return;
    }
    stopFallbackSpeech();
    const utter = new SpeechSynthesisUtterance(text);
    const targetLang = getSpeechLangTag();
    utter.lang = targetLang;
    utter.rate = 1.02;
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      const langMatch = voices.find(v => (v.lang || '').toLowerCase().startsWith(targetLang.split('-')[0].toLowerCase()));
      if (langMatch) utter.voice = langMatch;
    } catch (_) {}
    utter.onstart = () => {
      fallbackSpeaking = true;
      aiEnergy = 0.55;
      setStatus('speaking', 'Speaking', 'Backup voice · speak to interrupt');
    };
    utter.onboundary = () => {
      aiEnergy = 0.35 + Math.random() * 0.45;
    };
    utter.onend = () => {
      fallbackSpeaking = false;
      aiEnergy = 0;
      if (isOpen && isFallbackMode && !isMuted) {
        setStatus('listening', 'Listening', 'Backup voice · Groq / OpenRouter');
      }
    };
    utter.onerror = utter.onend;
    window.speechSynthesis.speak(utter);
  }

  async function sendFallbackTurn(userText) {
    if (!userText || !userText.trim() || fallbackBusy || !isOpen) return;
    fallbackBusy = true;
    liveUserCaption = userText.trim();
    liveAiCaption = '';
    triggerMascotEmotion(liveUserCaption);
    updateCaptionsUI();
    setStatus('thinking', 'Thinking...', 'Backup voice · Groq / OpenRouter');
    try {
      const fd = new FormData();
      fd.append('text', userText.trim());
      fd.append('language', selectedLanguage || 'auto');
      fd.append('user_timezone', Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
      if (activeConversationId) fd.append('conversation_id', activeConversationId);
      const res = await apiFetch('/api/voice/fallback-turn', { method: 'POST', body: fd });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.conversation_id) activeConversationId = data.conversation_id;
      liveAiCaption = data.ai_text || '';
      triggerMascotEmotion(liveAiCaption);
      updateCaptionsUI();
      speakFallbackReply(data.speech_text || data.ai_text || '');
    } catch (_) {
      showErrorBanner('Backup voice could not reach AI providers right now. Try again shortly.', 'wifi-off');
      setStatus('listening', 'Listening', 'Backup voice active');
    } finally {
      fallbackBusy = false;
    }
  }

  function startFallbackVoiceMode(reasonMsg) {
    if (isFallbackMode || !isOpen) return;
    if (ws) {
      try { ws.close(); } catch (_) {}
      ws = null;
    }
    stopPlaybackImmediately();
    isFallbackMode = true;
    updateRemainingDisplay();
    showErrorBanner(reasonMsg || 'Switched to backup voice (Groq / OpenRouter) so you can keep talking.', 'sparkles');
    setStatus(isMuted ? 'muted' : 'listening', isMuted ? 'Muted' : 'Listening', 'Backup voice active');

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showErrorBanner('Backup voice listening needs Chrome/Edge/Safari Speech Recognition support.', 'mic-off');
      return;
    }
    try {
      fallbackRecognition = new SR();
      fallbackRecognition.continuous = true;
      fallbackRecognition.interimResults = true;
      fallbackRecognition.lang = getSpeechLangTag();
      fallbackRecognition.onresult = (event) => {
        if (isMuted || !isOpen || !isFallbackMode) return;
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const txt = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += txt;
          else interim += txt;
        }
        if ((interim || finalText) && fallbackSpeaking) {
          stopFallbackSpeech(); // instant barge-in!
        }
        if (interim) {
          liveUserCaption = interim;
          updateCaptionsUI();
        }
        if (finalText.trim()) {
          sendFallbackTurn(finalText.trim());
        }
      };
      fallbackRecognition.onerror = () => {};
      fallbackRecognition.onend = () => {
        if (isOpen && isFallbackMode && !userEndedCall) {
          try { fallbackRecognition.start(); } catch (_) {}
        }
      };
      fallbackRecognition.start();
    } catch (_) {}
  }

  async function connectLiveWebSocket() {
    setStatus('connecting');
    showErrorBanner('');

    if (voiceConfig && voiceConfig.mode === 'fallback') {
      startFallbackVoiceMode('Live voice unavailable — using backup voice (Groq / OpenRouter).');
      return;
    }

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const res = await apiFetch('/api/voice/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversation_id: activeConversationId,
        voice_id: selectedVoiceId,
        language: selectedLanguage,
        user_timezone: timezone,
      }),
    });

    if (!res.ok) {
      if (voiceConfig && voiceConfig.fallback_enabled) {
        startFallbackVoiceMode('Gemini Live busy — automatically switched to backup voice (Groq / OpenRouter).');
        return;
      }
      const errData = await res.json().catch(() => ({}));
      setStatus('error', 'Unavailable');
      showErrorBanner(errData.detail || 'Could not start voice call.');
      return;
    }

    const sessionData = await res.json();
    activeConversationId = sessionData.conversation_id;
    isUnlimited = Boolean(sessionData.limits?.unlimited) || sessionData.limits?.remaining_seconds_today === null;
    remainingSeconds = isUnlimited ? null : (sessionData.limits?.remaining_seconds_today ?? remainingSeconds);

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}${sessionData.ws_path}?ticket=${encodeURIComponent(sessionData.ticket)}`;

    ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';

    ws.onopen = () => {
      reconnectAttempts = 0;
      sessionStartTs = Date.now();
      if (sessionTimerInterval) clearInterval(sessionTimerInterval);
      sessionTimerInterval = setInterval(updateRemainingDisplay, 1000);
      updateRemainingDisplay();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ready') {
          if (msg.remaining_seconds === null) isUnlimited = true;
          remainingSeconds = isUnlimited ? null : (msg.remaining_seconds ?? remainingSeconds);
          maxSessionSeconds = msg.max_session_seconds ?? maxSessionSeconds;
          updateRemainingDisplay();
          haptic(18);
          setStatus(isMuted ? 'muted' : 'listening');
        } else if (msg.type === 'state') {
          if (msg.state === 'listening' && isMuted) {
            setStatus('muted');
          } else if (msg.state === 'listening' && activeSources.length > 0) {
            setStatus('speaking');
          } else {
            setStatus(msg.state);
          }
        } else if (msg.type === 'audio' && msg.data) {
          enqueuePcm24k(msg.data, msg.sampleRate || 24000);
        } else if (msg.type === 'interrupted') {
          stopPlaybackImmediately();
          liveAiCaption = '';
          updateCaptionsUI();
          setStatus(isMuted ? 'muted' : 'listening');
        } else if (msg.type === 'user_transcript') {
          if (msg.final) {
            liveUserCaption = msg.text || '';
          } else {
            liveUserCaption += msg.text || '';
          }
          if (liveAiCaption && !activeSources.length) {
            liveAiCaption = '';
          }
          triggerMascotEmotion(liveUserCaption);
          updateCaptionsUI();
        } else if (msg.type === 'ai_transcript') {
          liveAiCaption += msg.text || '';
          triggerMascotEmotion(msg.text || '');
          updateCaptionsUI();
        } else if (msg.type === 'turn_complete') {
          // Keep captions visible until next utterance begins
        } else if (msg.type === 'warning') {
          showErrorBanner(msg.message);
        } else if (msg.type === 'idle_timeout' || msg.type === 'session_limit') {
          showErrorBanner(msg.message);
          closeVoiceMode(false);
        } else if (msg.type === 'error') {
          if (voiceConfig && voiceConfig.fallback_enabled) {
            startFallbackVoiceMode('Gemini Live reached a limit — switched to backup voice (Groq / OpenRouter).');
            return;
          }
          showErrorBanner(msg.message || 'Voice call encountered an error.');
          setStatus('error');
        } else if (msg.type === 'session_ended') {
          if (msg.remaining_seconds === null) isUnlimited = true;
          remainingSeconds = isUnlimited ? null : (msg.remaining_seconds ?? remainingSeconds);
          updateRemainingDisplay();
        }
      } catch (_) {}
    };

    ws.onerror = () => {
      if (!userEndedCall && !isFallbackMode) {
        showErrorBanner('Network issue with voice connection.');
      }
    };

    ws.onclose = () => {
      if (userEndedCall || !isOpen || isFallbackMode) return;
      if (reconnectAttempts < 2) {
        reconnectAttempts += 1;
        setStatus('reconnecting', `Reconnecting (${reconnectAttempts}/2)...`);
        setTimeout(() => {
          if (isOpen && !userEndedCall && !isFallbackMode) {
            connectLiveWebSocket().catch(() => {});
          }
        }, 1200);
      } else if (voiceConfig && voiceConfig.fallback_enabled) {
        startFallbackVoiceMode('Gemini Live unavailable — switched to backup voice (Groq / OpenRouter).');
      } else {
        setStatus('error', 'Disconnected');
        showErrorBanner('Voice connection dropped. Tap the orb or reopen Voice to try again.');
      }
    };
  }

  async function restartSessionForPreferenceChange() {
    userEndedCall = true;
    stopPlaybackImmediately();
    if (ws) {
      try {
        ws.send(JSON.stringify({ type: 'end_call' }));
        ws.close();
      } catch (_) {}
      ws = null;
    }
    userEndedCall = false;
    liveUserCaption = '';
    liveAiCaption = '';
    updateCaptionsUI();
    await connectLiveWebSocket();
  }

  async function openVoiceMode() {
    if (isOpen) return;
    isOpen = true;
    userEndedCall = false;
    isMuted = false;
    liveUserCaption = '';
    liveAiCaption = '';
    reconnectAttempts = 0;

    const overlay = qs('voice-mode-overlay');
    if (overlay) overlay.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');

    showErrorBanner('');
    renderActiveAvatar();
    applyVoiceAccent(selectedVoiceId);
    setStatus('connecting');
    updateMuteUI();
    updateCaptionsUI();
    startOrbAnimationLoop();

    // Unlock audio inside user gesture immediately (required on iOS Safari)
    try {
      await ensureAudioContext();
    } catch (_) {}

    const ok = await fetchConfig();
    if (!ok || !isOpen) {
      setStatus('error');
      return;
    }

    try {
      await startMicrophone();
    } catch (err) {
      let msg = 'Could not access your microphone.';
      if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        msg = 'Microphone permission denied. Please allow mic access in your browser settings and try again.';
      } else if (err && err.name === 'NotFoundError') {
        msg = 'No microphone detected on this device.';
      } else if (err && err.message === 'NO_MIC_API') {
        msg = 'This browser does not support live microphone streaming (requires HTTPS).';
      }
      setStatus('error', 'Mic required');
      showErrorBanner(msg);
      return;
    }

    try {
      await connectLiveWebSocket();
    } catch (_) {
      setStatus('error');
      showErrorBanner('Could not connect to live voice. Check your internet and try again.');
    }
  }

  function minimizeVoiceMode() {
    if (!isOpen) return;
    isMinimized = true;
    const overlay = qs('voice-mode-overlay');
    const mini = qs('voice-mini-bar');
    if (overlay) overlay.classList.add('hidden');
    if (mini) mini.classList.remove('hidden');
    document.body.classList.remove('overflow-hidden');
    haptic(10);
  }

  function expandVoiceMode() {
    if (!isOpen) return;
    isMinimized = false;
    const overlay = qs('voice-mode-overlay');
    const mini = qs('voice-mini-bar');
    if (mini) mini.classList.add('hidden');
    if (overlay) overlay.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    haptic(10);
  }

  function closeVoiceMode(hideOverlay = true) {
    userEndedCall = true;
    isOpen = false;
    isMinimized = false;
    haptic(20);
    const mini = qs('voice-mini-bar');
    if (mini) mini.classList.add('hidden');
    if (levelRafId) {
      cancelAnimationFrame(levelRafId);
      levelRafId = null;
    }
    if (sessionTimerInterval) {
      clearInterval(sessionTimerInterval);
      sessionTimerInterval = null;
    }
    if (sampleAudioEl) {
      try {
        sampleAudioEl.pause();
      } catch (_) {}
      sampleAudioEl = null;
    }
    stopFallbackVoiceMode();
    stopPlaybackImmediately();
    stopMicrophone();
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'end_call' }));
        }
        ws.close();
      } catch (_) {}
      ws = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
      aiAnalyser = null;
    }
    if (hideOverlay) {
      const overlay = qs('voice-mode-overlay');
      if (overlay) overlay.classList.add('hidden');
      document.body.classList.remove('overflow-hidden');
    }

    // Refresh sidebar conversation list so saved voice transcript appears immediately
    if (activeConversationId && typeof window.goldseaRefreshConversations === 'function') {
      window.goldseaRefreshConversations(activeConversationId);
    }
    activeConversationId = null;
  }

  function toggleMute() {
    isMuted = !isMuted;
    haptic(12);
    if (workletNode) {
      workletNode.port.postMessage({ type: 'mute', muted: isMuted });
    }
    updateMuteUI();
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'mute', muted: isMuted }));
      } catch (_) {}
    }
    if (isMuted) {
      setStatus('muted');
    } else if (activeSources.length > 0) {
      setStatus('speaking');
    } else {
      setStatus('listening');
    }
  }

  function toggleCaptions() {
    captionsEnabled = !captionsEnabled;
    updateCaptionsToggleUI();
    updateCaptionsUI();
    persistSettings();
  }

  function toggleSettingsDrawer() {
    const panel = qs('voice-settings-panel');
    if (panel) panel.classList.toggle('hidden');
  }

  function setTestState(state) {
    const overlay = qs('voice-mode-overlay');
    if (!overlay) return;
    overlay.classList.remove('hidden');
    renderActiveAvatar();
    applyVoiceAccent(selectedVoiceId);
    if (!remainingSeconds) remainingSeconds = 1800;
    showErrorBanner('');
    liveUserCaption = '';
    liveAiCaption = '';
    isMuted = state === 'muted';
    if (state === 'speaking') {
      liveUserCaption = 'Can you say hi in Tamil?';
      liveAiCaption = 'வணக்கம்! எப்படி இருக்கீங்க? நான் GoldSea.';
      setStatus('speaking');
    } else if (state === 'thinking') {
      liveUserCaption = 'What is the weather in Chennai today?';
      setStatus('thinking');
    } else if (state === 'muted') {
      setStatus('muted');
    } else if (state === 'error') {
      setStatus('error', 'Mic required');
      showErrorBanner('Microphone permission denied. Allow mic access in your browser settings and try again.', 'mic-off');
    } else {
      setStatus(state || 'listening');
    }
    updateMuteUI();
    updateCaptionsUI();
    updateLanguageChipsUI();
    updateRemainingDisplay();
  }

  function openVoiceSettingsOnly() {
    openVoiceMode().catch(() => {});
    setTimeout(() => {
      const panel = qs('voice-settings-panel');
      if (panel) panel.classList.remove('hidden');
    }, 250);
  }

  function switchVoiceSheetTab(tab) {
    const isLook = tab === 'look';
    const vBtn = qs('voice-tab-voices-btn');
    const lBtn = qs('voice-tab-look-btn');
    const vPanel = qs('voice-panel-voices');
    const lPanel = qs('voice-panel-look');
    if (vBtn) vBtn.classList.toggle('is-active', !isLook);
    if (lBtn) lBtn.classList.toggle('is-active', isLook);
    if (vPanel) vPanel.classList.toggle('hidden', isLook);
    if (lPanel) lPanel.classList.toggle('hidden', !isLook);
    if (isLook) renderVoiceLookControls();
  }

  function renderVoiceLookControls() {
    const grid = qs('voice-page-avatars');
    const liveBox = qs('voice-look-live-preview');
    if (!window.GoldSeaThemes || !window.GoldSeaVoiceAvatars) return;
    const prefs = window.GoldSeaThemes.getPrefs();
    const { AVATAR_CATALOG, renderMiniPreview } = window.GoldSeaVoiceAvatars;

    if (grid) {
      grid.innerHTML = AVATAR_CATALOG.map((av) => {
        const active = prefs.voiceAvatar === av.id;
        return `
          <button type="button" class="voice-avatar-card ${active ? 'is-selected' : ''}" data-vp-avatar="${av.id}" aria-pressed="${active}">
            <div class="voice-avatar-thumb">${renderMiniPreview(av.id)}</div>
            <span class="text-[11px] font-semibold truncate w-full text-center" style="color: var(--text)">${av.name}</span>
          </button>
        `;
      }).join('');

      grid.querySelectorAll('[data-vp-avatar]').forEach((btn) => {
        btn.addEventListener('click', () => {
          haptic(10);
          window.GoldSeaThemes.update({ voiceAvatar: btn.dataset.vpAvatar, voiceAvatarManual: true });
          renderVoiceLookControls();
        });
      });
    }

    if (liveBox) {
      window.GoldSeaVoiceAvatars.render(prefs.voiceAvatar || 'spider', liveBox);
    }

    document.querySelectorAll('#voice-panel-look [data-voice-pref]').forEach((btn) => {
      const k = btn.dataset.voicePref;
      const v = btn.dataset.voiceVal;
      const active = String(prefs[k]) === String(v);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    const wrap = qs('voice-page-custom-accent-wrap');
    const picker = qs('voice-page-custom-accent-picker');
    if (wrap) wrap.classList.toggle('hidden', prefs.voiceAccentMode !== 'custom');
    if (picker && /^#[0-9a-fA-F]{6}$/.test(prefs.voiceCustomAccent || '')) {
      picker.value = prefs.voiceCustomAccent;
    }
  }

  function init() {
    const openBtn = qs('live-voice-btn');
    if (openBtn) openBtn.addEventListener('click', openVoiceMode);

    const vTabVoices = qs('voice-tab-voices-btn');
    const vTabLook = qs('voice-tab-look-btn');
    if (vTabVoices) vTabVoices.addEventListener('click', () => switchVoiceSheetTab('voices'));
    if (vTabLook) vTabLook.addEventListener('click', () => switchVoiceSheetTab('look'));

    document.querySelectorAll('#voice-panel-look [data-voice-pref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        haptic(8);
        if (window.GoldSeaThemes) {
          window.GoldSeaThemes.update({ [btn.dataset.voicePref]: btn.dataset.voiceVal });
          renderVoiceLookControls();
        }
      });
    });

    const vpPicker = qs('voice-page-custom-accent-picker');
    if (vpPicker) {
      vpPicker.addEventListener('input', (e) => {
        if (window.GoldSeaThemes) {
          window.GoldSeaThemes.update({ voiceAccentMode: 'custom', voiceCustomAccent: e.target.value }, { transition: false });
        }
      });
    }

    const endBtn = qs('voice-end-btn');
    if (endBtn) endBtn.addEventListener('click', () => closeVoiceMode(true));

    const closeBtn = qs('voice-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => closeVoiceMode(true));

    const minBtn = qs('voice-minimize-btn');
    if (minBtn) minBtn.addEventListener('click', minimizeVoiceMode);

    const miniExpandBtn = qs('voice-mini-expand-btn');
    if (miniExpandBtn) miniExpandBtn.addEventListener('click', expandVoiceMode);

    const miniMuteBtn = qs('voice-mini-mute-btn');
    if (miniMuteBtn) miniMuteBtn.addEventListener('click', toggleMute);

    const miniEndBtn = qs('voice-mini-end-btn');
    if (miniEndBtn) miniEndBtn.addEventListener('click', () => closeVoiceMode(true));

    const muteBtn = qs('voice-mute-btn');
    if (muteBtn) muteBtn.addEventListener('click', toggleMute);

    const capBtn = qs('voice-captions-toggle-btn');
    if (capBtn) capBtn.addEventListener('click', toggleCaptions);

    const settingsBtn = qs('voice-settings-btn');
    if (settingsBtn) settingsBtn.addEventListener('click', toggleSettingsDrawer);

    const settingsCloseBtn = qs('voice-settings-close-btn');
    if (settingsCloseBtn) settingsCloseBtn.addEventListener('click', toggleSettingsDrawer);

    const chipWrap = qs('voice-lang-chips');
    if (chipWrap) {
      chipWrap.querySelectorAll('.voice-lang-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          const lang = chip.dataset.lang;
          if (!lang || lang === selectedLanguage) return;
          selectedLanguage = lang;
          haptic(10);
          const langSel = qs('voice-language-select');
          if (langSel) langSel.value = lang;
          updateLanguageChipsUI();
          persistSettings();
          if (ws && ws.readyState === WebSocket.OPEN) {
            restartSessionForPreferenceChange();
          }
        });
      });
    }

    const langSel = qs('voice-language-select');
    if (langSel) {
      langSel.addEventListener('change', (e) => {
        selectedLanguage = e.target.value;
        updateLanguageChipsUI();
        persistSettings();
        if (ws && ws.readyState === WebSocket.OPEN) {
          restartSessionForPreferenceChange();
        }
      });
    }

    // Escape closes voice mode
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        const panel = qs('voice-settings-panel');
        if (panel && !panel.classList.contains('hidden')) {
          panel.classList.add('hidden');
          return;
        }
        closeVoiceMode(true);
      }
    });

    // Resume audio if tab returns from background on mobile
    document.addEventListener('visibilitychange', () => {
      if (isOpen && document.visibilityState === 'visible' && audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    });

    // Live-update avatar, background, and accent on theme changes WITHOUT interrupting voice calls!
    window.addEventListener('goldsea:appearance-changed', () => {
      applyVoiceAccent(selectedVoiceId);
      renderActiveAvatar();
      const lPanel = qs('voice-panel-look');
      if (lPanel && !lPanel.classList.contains('hidden')) renderVoiceLookControls();
    });
    renderActiveAvatar();
    renderVoiceLookControls();
  }

  window.GoldSeaVoice = {
    open: openVoiceMode,
    close: closeVoiceMode,
    minimize: minimizeVoiceMode,
    expand: expandVoiceMode,
    openSettings: openVoiceSettingsOnly,
    __setTestState: setTestState,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
