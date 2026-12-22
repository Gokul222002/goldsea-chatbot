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
  let remainingSeconds = 0;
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

  function setStatus(state, customLabel) {
    currentState = state;
    const overlay = qs('voice-mode-overlay');
    const label = qs('voice-state-label');
    const orb = qs('voice-orb');
    if (overlay) {
      overlay.dataset.voiceState = state;
    }
    if (label) {
      label.textContent = customLabel || STATE_LABELS[state] || state;
    }
    if (orb) {
      orb.className = orb.className
        .replace(/\bvoice-state-\w+/g, '')
        .trim() + ` voice-state-${state}`;
    }
  }

  function showErrorBanner(msg) {
    const el = qs('voice-error-banner');
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function updateRemainingDisplay() {
    const el = qs('voice-remaining-label');
    if (!el) return;
    const elapsed = sessionStartTs ? Math.floor((Date.now() - sessionStartTs) / 1000) : 0;
    const remToday = Math.max(0, remainingSeconds - elapsed);
    const minsLeft = Math.ceil(remToday / 60);
    el.textContent = remToday <= 120 ? `${formatMinutesSeconds(remToday)} left` : `${minsLeft} min left today`;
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
    if (!btn) return;
    btn.classList.toggle('bg-red-500/20', isMuted);
    btn.classList.toggle('border-red-500/40', isMuted);
    btn.classList.toggle('text-red-300', isMuted);
    btn.setAttribute('aria-pressed', String(isMuted));
    btn.title = isMuted ? 'Unmute microphone' : 'Mute microphone';
    const iconName = isMuted ? 'mic-off' : 'mic';
    btn.innerHTML = `<i data-lucide="${iconName}" class="w-5 h-5"></i>`;
    if (window.lucide) window.lucide.createIcons();
  }

  function updateCaptionsToggleUI() {
    const btn = qs('voice-captions-toggle-btn');
    if (!btn) return;
    btn.classList.toggle('text-spider-400', captionsEnabled);
    btn.classList.toggle('border-spider-500/40', captionsEnabled);
    btn.classList.toggle('bg-spider-500/15', captionsEnabled);
    btn.setAttribute('aria-pressed', String(captionsEnabled));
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

    if (voiceSel) {
      voiceSel.innerHTML = (voiceConfig.voices || [])
        .map((v) => {
          const active = v.id === selectedVoiceId;
          return `
            <div class="voice-card flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-all cursor-pointer ${
              active
                ? 'bg-spider-500/15 border-spider-400/60 text-white'
                : 'bg-dark-900/70 border-spider-500/15 text-slate-300 hover:border-spider-500/40'
            }" data-voice-id="${v.id}">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-bold">${v.name}</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 capitalize">${v.gender}</span>
                  <span class="text-[10px] px-1.5 py-0.5 rounded bg-spider-500/15 text-spider-300">${v.tone}</span>
                </div>
                <p class="text-[11px] text-slate-400 truncate mt-0.5">${v.description}</p>
              </div>
              <button type="button" class="voice-sample-btn min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-spider-500/20 text-spider-400 border border-spider-500/20 shrink-0" data-sample-voice="${v.id}" title="Play ${v.name} sample" aria-label="Play sample for ${v.name}">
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
          populateSelectors();
          persistSettings();
          // Restart live session smoothly with the new voice if connected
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
    if (badge && activeVoice) {
      badge.textContent = `${activeVoice.name} · ${activeVoice.tone}`;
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
    remainingSeconds = voiceConfig.limits?.remaining_seconds_today ?? 1800;
    maxSessionSeconds = voiceConfig.limits?.max_session_seconds ?? 600;
    populateSelectors();
    updateCaptionsToggleUI();
    updateCaptionsUI();
    updateRemainingDisplay();

    if (!voiceConfig.enabled) {
      showErrorBanner('Voice mode needs GEMINI_API_KEY configured on the server.');
      return false;
    }
    if (remainingSeconds <= 0) {
      showErrorBanner(`You have used all ${voiceConfig.limits?.minutes_per_day || 30} voice minutes for today. Come back tomorrow!`);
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
    const orb = qs('voice-orb');
    const ringOuter = qs('voice-orb-ring-outer');
    const bars = document.querySelectorAll('.voice-wave-bar');
    const freqData = aiAnalyser ? new Uint8Array(aiAnalyser.frequencyBinCount) : null;

    function tick() {
      if (!isOpen) return;
      if (aiAnalyser && freqData && activeSources.length > 0) {
        aiAnalyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < freqData.length; i++) sum += freqData[i];
        aiEnergy = Math.min(1, (sum / freqData.length) / 90);
      } else {
        aiEnergy *= 0.85;
      }

      const energy = Math.max(
        currentState === 'speaking' ? aiEnergy : 0,
        !isMuted ? userEnergy : 0
      );
      const scale = 1 + energy * 0.22;
      if (orb) {
        orb.style.transform = `scale(${scale.toFixed(3)})`;
      }
      if (ringOuter) {
        ringOuter.style.transform = `scale(${(1 + energy * 0.42).toFixed(3)})`;
        ringOuter.style.opacity = String((0.25 + energy * 0.55).toFixed(2));
      }
      bars.forEach((bar, i) => {
        const wave = Math.sin(Date.now() * 0.008 + i * 0.9) * 0.35 + 0.65;
        const h = Math.max(10, Math.round((0.18 + energy * 0.82 * wave) * 44));
        bar.style.height = `${h}px`;
      });

      levelRafId = requestAnimationFrame(tick);
    }
    if (levelRafId) cancelAnimationFrame(levelRafId);
    levelRafId = requestAnimationFrame(tick);
  }

  async function connectLiveWebSocket() {
    setStatus('connecting');
    showErrorBanner('');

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
      const errData = await res.json().catch(() => ({}));
      setStatus('error', 'Unavailable');
      showErrorBanner(errData.detail || 'Could not start voice call.');
      return;
    }

    const sessionData = await res.json();
    activeConversationId = sessionData.conversation_id;
    remainingSeconds = sessionData.limits?.remaining_seconds_today ?? remainingSeconds;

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
          remainingSeconds = msg.remaining_seconds ?? remainingSeconds;
          maxSessionSeconds = msg.max_session_seconds ?? maxSessionSeconds;
          updateRemainingDisplay();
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
          // Start fresh AI caption when user starts a new turn
          if (liveAiCaption && !activeSources.length) {
            liveAiCaption = '';
          }
          updateCaptionsUI();
        } else if (msg.type === 'ai_transcript') {
          liveAiCaption += msg.text || '';
          updateCaptionsUI();
        } else if (msg.type === 'turn_complete') {
          // Keep captions visible until next utterance begins
        } else if (msg.type === 'warning') {
          showErrorBanner(msg.message);
        } else if (msg.type === 'idle_timeout' || msg.type === 'session_limit') {
          showErrorBanner(msg.message);
          closeVoiceMode(false);
        } else if (msg.type === 'error') {
          showErrorBanner(msg.message || 'Voice call encountered an error.');
          setStatus('error');
        } else if (msg.type === 'session_ended') {
          remainingSeconds = msg.remaining_seconds ?? remainingSeconds;
          updateRemainingDisplay();
        }
      } catch (_) {}
    };

    ws.onerror = () => {
      if (!userEndedCall) {
        showErrorBanner('Network issue with voice connection.');
      }
    };

    ws.onclose = () => {
      if (userEndedCall || !isOpen) return;
      if (reconnectAttempts < 2) {
        reconnectAttempts += 1;
        setStatus('reconnecting', `Reconnecting (${reconnectAttempts}/2)...`);
        setTimeout(() => {
          if (isOpen && !userEndedCall) {
            connectLiveWebSocket().catch(() => {});
          }
        }, 1200);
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

  function closeVoiceMode(hideOverlay = true) {
    userEndedCall = true;
    isOpen = false;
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

  function init() {
    const openBtn = qs('live-voice-btn');
    if (openBtn) openBtn.addEventListener('click', openVoiceMode);

    const endBtn = qs('voice-end-btn');
    if (endBtn) endBtn.addEventListener('click', () => closeVoiceMode(true));

    const closeBtn = qs('voice-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => closeVoiceMode(true));

    const muteBtn = qs('voice-mute-btn');
    if (muteBtn) muteBtn.addEventListener('click', toggleMute);

    const capBtn = qs('voice-captions-toggle-btn');
    if (capBtn) capBtn.addEventListener('click', toggleCaptions);

    const settingsBtn = qs('voice-settings-btn');
    if (settingsBtn) settingsBtn.addEventListener('click', toggleSettingsDrawer);

    const settingsCloseBtn = qs('voice-settings-close-btn');
    if (settingsCloseBtn) settingsCloseBtn.addEventListener('click', toggleSettingsDrawer);

    const langSel = qs('voice-language-select');
    if (langSel) {
      langSel.addEventListener('change', (e) => {
        selectedLanguage = e.target.value;
        persistSettings();
        if (ws && ws.readyState === WebSocket.OPEN) {
          restartSessionForPreferenceChange();
        }
      });
    }

    // Escape closes voice mode
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        closeVoiceMode(true);
      }
    });

    // Resume audio if tab returns from background on mobile
    document.addEventListener('visibilitychange', () => {
      if (isOpen && document.visibilityState === 'visible' && audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    });
  }

  window.GoldSeaVoice = { open: openVoiceMode, close: closeVoiceMode };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
