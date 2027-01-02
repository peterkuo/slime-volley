'use strict';

(function () {
  const E = window.SlimeVolleyEngine;
  const A = window.SlimeVolleyAudio;
  if (!E || !A) return;

  const STORAGE_THEME = 'slime-volley:theme';
  const STORAGE_MUTE = 'slime-volley:mute';
  const STORAGE_LANG = 'slime-volley:lang';
  const THEMES = ['beach', 'geo', 'lcd'];
  const THEME_LABELS = { beach: 'SUN', geo: 'GEO', lcd: 'LCD' };

  const $ = (id) => document.getElementById(id);
  const canvas = $('court');
  const ctx = canvas.getContext('2d');
  const DIALOG = document.querySelector('dialog');
  const LANG_SEL = $('language');

  const els = {
    themeToggle: $('themeToggle'),
    muteBtn: $('muteBtn'),
    iconSoundOn: $('iconSoundOn'),
    iconSoundOff: $('iconSoundOff'),
    help: $('help'),
    mP1Val: $('mP1Val'),
    mP2Val: $('mP2Val'),
    mP2Label: $('mP2Label'),
    p1Val: $('p1Val'),
    p2Val: $('p2Val'),
    p2Label: $('p2Label'),
    modeAi: $('modeAi'),
    mode2p: $('mode2p'),
    btnLeft: $('btnLeft'),
    btnRight: $('btnRight'),
    btnJump: $('btnJump'),
    btnSmash: $('btnSmash'),
    resetBtn: $('resetBtn'),
    share: $('share'),
    resultOverlay: $('resultOverlay'),
    resultTitle: $('resultTitle'),
    finalScoreVal: $('finalScoreVal'),
    playAgainBtn: $('playAgainBtn'),
    overlayShareBtn: $('overlayShareBtn'),
    toast: $('toast')
  };

  let activeLang = 'en';
  let theme = 'beach';
  let muted = false;
  let mode = 'ai';
  let state = null;
  let rafId = 0;
  let lastTs = 0;
  let acc = 0;
  let toastTimer = 0;

  const p1Input = { left: false, right: false, jump: false, smash: false };
  const p2Input = { left: false, right: false, jump: false, smash: false };

  function readStorage(key, fallback) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch { return fallback; }
  }
  function writeStorage(key, val) {
    try { localStorage.setItem(key, val); } catch { /* ignore */ }
  }
  function t(key, fallback) {
    const dict = (typeof messages !== 'undefined' && (messages[activeLang] || messages.en)) || {};
    return dict[key] || fallback || key;
  }
  function showToast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    try { els.toast.showPopover(); } catch { els.toast.hidden = false; }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      try { els.toast.hidePopover(); } catch { els.toast.hidden = true; }
    }, 2200);
  }

  function applyLanguage(code) {
    const chosen = (typeof messages !== 'undefined' && messages[code])
      ? code
      : (typeof detectLanguage === 'function' ? detectLanguage(navigator.languages, navigator.language) : 'en');
    activeLang = chosen;
    document.documentElement.lang = chosen;
    document.documentElement.dir = chosen === 'ar' ? 'rtl' : 'ltr';
    const dict = (typeof messages !== 'undefined' && (messages[chosen] || messages.en)) || {};
    document.querySelectorAll('[data-text]').forEach((el) => {
      const key = el.getAttribute('data-text');
      if (dict[key]) el.textContent = dict[key];
    });
    if (dict.appTitle) document.title = dict.appTitle;
    if (LANG_SEL && LANG_SEL.options[0] && dict.auto) LANG_SEL.options[0].textContent = dict.auto;
    const fb = $('feedback');
    if (fb) fb.href = `https://peterkuo.github.io/webApps/feedback/?app=slime-volley&lang=${encodeURIComponent(chosen)}`;
  }

  function initLanguageAndDialog() {
    const verEl = $('version');
    if (verEl && typeof RELEASE !== 'undefined') verEl.textContent = RELEASE;
    const actVer = $('activeVersion');
    if (actVer && typeof RELEASE !== 'undefined') actVer.textContent = RELEASE;

    if (LANG_SEL && typeof messages !== 'undefined') {
      LANG_SEL.textContent = '';
      const autoOpt = document.createElement('option');
      autoOpt.value = 'auto';
      autoOpt.textContent = messages.en.auto || 'Automatic';
      LANG_SEL.appendChild(autoOpt);
      for (const [code, obj] of Object.entries(messages)) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = obj.name || code;
        LANG_SEL.appendChild(opt);
      }
      const urlLang = new URLSearchParams(location.search).get('lang');
      const saved = readStorage(STORAGE_LANG, 'auto');
      const initial = (urlLang && messages[urlLang]) ? urlLang : saved;
      LANG_SEL.value = (initial === 'auto' || messages[initial]) ? initial : 'auto';
      applyLanguage(LANG_SEL.value === 'auto' ? '' : LANG_SEL.value);
      LANG_SEL.addEventListener('change', () => {
        writeStorage(STORAGE_LANG, LANG_SEL.value);
        applyLanguage(LANG_SEL.value === 'auto' ? '' : LANG_SEL.value);
      });
    } else {
      applyLanguage('en');
    }

    if (els.help && DIALOG) {
      els.help.addEventListener('click', () => { if (!DIALOG.open) DIALOG.showModal(); });
      DIALOG.addEventListener('click', (e) => { if (e.target === DIALOG) DIALOG.close(); });
    }
  }

  function applyTheme(next) {
    theme = THEMES.includes(next) ? next : 'beach';
    document.body.dataset.theme = theme;
    els.themeToggle.textContent = THEME_LABELS[theme];
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'beach' ? '#0284c7' : (theme === 'geo' ? '#f4f1ea' : '#c9d4b5');
    writeStorage(STORAGE_THEME, theme);
    draw();
  }

  function applyMute(next) {
    muted = Boolean(next);
    A.setMuted(muted);
    els.muteBtn.setAttribute('aria-pressed', String(muted));
    els.iconSoundOn.hidden = muted;
    els.iconSoundOff.hidden = !muted;
    writeStorage(STORAGE_MUTE, muted ? '1' : '0');
  }

  function startNew() {
    state = E.createInitialState({ mode });
    els.resultOverlay.hidden = true;
    syncUI();
    draw();
  }

  function syncUI() {
    if (!state) return;
    const tag = mode === '2p' ? 'P2' : 'AI';
    els.mP2Label.textContent = tag;
    els.p2Label.textContent = tag;
    els.mP1Val.textContent = String(state.scores[0]);
    els.p1Val.textContent = String(state.scores[0]);
    els.mP2Val.textContent = String(state.scores[1]);
    els.p2Val.textContent = String(state.scores[1]);

    els.modeAi.classList.toggle('active', mode === 'ai');
    els.modeAi.setAttribute('aria-pressed', String(mode === 'ai'));
    els.mode2p.classList.toggle('active', mode === '2p');
    els.mode2p.setAttribute('aria-pressed', String(mode === '2p'));

    if (state.status === 'gameover') {
      els.resultTitle.textContent = state.winner === 0 ? t('p1Wins', 'P1 Wins!') : (mode === '2p' ? t('p2Wins', 'P2 Wins!') : t('aiWins', 'AI Wins!'));
      els.finalScoreVal.textContent = `${state.scores[0]} - ${state.scores[1]}`;
      els.resultOverlay.hidden = false;
    }
  }

  function palette() {
    if (theme === 'geo') {
      return { sky1: '#e0f2fe', sky2: '#f8fafc', sand: '#e7e5e4', net: '#334155', p1: '#2563eb', p2: '#dc2626', ball: '#f59e0b', smash: '#ef4444' };
    }
    if (theme === 'lcd') {
      return { sky1: '#c9d4b5', sky2: '#c9d4b5', sand: '#aebd96', net: '#1a2618', p1: '#1a2618', p2: '#2d3d28', ball: '#1a2618', smash: '#1a2618' };
    }
    return { sky1: '#0284c7', sky2: '#7dd3fc', sand: '#fbbf24', net: '#f8fafc', p1: '#facc15', p2: '#f43f5e', ball: '#ffffff', smash: '#fb923c' };
  }

  function draw() {
    if (!state) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== E.W * dpr || canvas.height !== E.H * dpr) { canvas.width = E.W * dpr; canvas.height = E.H * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const P = palette();

    const g = ctx.createLinearGradient(0, 0, 0, E.FLOOR_Y);
    g.addColorStop(0, P.sky1);
    g.addColorStop(1, P.sky2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, E.W, E.FLOOR_Y);

    // Sand floor
    ctx.fillStyle = P.sand;
    ctx.fillRect(0, E.FLOOR_Y, E.W, E.H - E.FLOOR_Y);

    // Center net
    ctx.fillStyle = P.net;
    ctx.fillRect(E.NET_X - E.NET_W / 2, E.FLOOR_Y - E.NET_H, E.NET_W, E.NET_H);

    // Ball smash trail
    const b = state.ball;
    for (let i = 0; i < b.trail.length; i++) {
      const [tx, ty] = b.trail[i];
      ctx.fillStyle = P.smash;
      ctx.globalAlpha = (i + 1) / (b.trail.length + 2) * 0.55;
      ctx.beginPath();
      ctx.arc(tx, ty, E.BALL_R * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Players (expressive geometric slime athletes)
    for (const p of state.players) {
      ctx.fillStyle = p.id === 0 ? P.p1 : P.p2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, E.SLIME_R, Math.PI, 0);
      ctx.closePath();
      ctx.fill();

      // Smash halo
      if (p.smashTimer > 0) {
        ctx.strokeStyle = P.smash;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, E.SLIME_R + 4, Math.PI, 0);
        ctx.stroke();
      }

      // Eye tracking ball
      const ex = p.x + (p.id === 0 ? 10 : -10);
      const ey = p.y - 12;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, Math.PI * 2);
      ctx.fill();
      const ang = Math.atan2(b.y - ey, b.x - ex);
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ex + Math.cos(ang) * 2.2, ey + Math.sin(ang) * 2.2, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Volleyball
    ctx.fillStyle = b.smashed ? P.smash : P.ball;
    ctx.beginPath();
    ctx.arc(b.x, b.y, E.BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'jump') A.jump();
      else if (ev.type === 'hit') A.hit();
      else if (ev.type === 'smash') A.smash();
      else if (ev.type === 'point') { A.point(); syncUI(); }
      else if (ev.type === 'gameover') { A.win(); syncUI(); }
    }
  }

  function tick(ts) {
    if (DIALOG && DIALOG.open) { lastTs = 0; rafId = requestAnimationFrame(tick); return; }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    acc += dt;
    while (acc >= E.FIXED_DT) {
      E.stepFixed(state, [p1Input, p2Input], E.FIXED_DT);
      if (state.events.length) handleEvents(state.events.splice(0));
      acc -= E.FIXED_DT;
    }
    draw();
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() { if (!rafId) { lastTs = 0; rafId = requestAnimationFrame(tick); } }
  function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }

  function bindHold(btn, key) {
    const down = (e) => {
      e.preventDefault();
      A.unlock();
      try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      p1Input[key] = true;
    };
    const up = () => { p1Input[key] = false; };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  }
  bindHold(els.btnLeft, 'left');
  bindHold(els.btnRight, 'right');
  bindHold(els.btnJump, 'jump');
  bindHold(els.btnSmash, 'smash');

  els.modeAi.addEventListener('click', (e) => { e.currentTarget.blur(); if (mode !== 'ai') { mode = 'ai'; startNew(); } });
  els.mode2p.addEventListener('click', (e) => { e.currentTarget.blur(); if (mode !== '2p') { mode = '2p'; startNew(); } });
  els.resetBtn.addEventListener('click', (e) => { e.currentTarget.blur(); startNew(); });
  els.playAgainBtn.addEventListener('click', (e) => { e.currentTarget.blur(); startNew(); });
  els.themeToggle.addEventListener('click', (e) => { e.currentTarget.blur(); applyTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]); });
  els.muteBtn.addEventListener('click', (e) => { e.currentTarget.blur(); applyMute(!muted); });

  async function doShare() {
    const text = `${t('appTitle', 'Slime Volley')} · ${state.scores[0]}-${state.scores[1]}\n${location.href}`;
    try { if (navigator.share) { await navigator.share({ title: t('appTitle', 'Slime Volley'), text, url: location.href }); return; } } catch { /* fallback */ }
    try { await navigator.clipboard.writeText(text); showToast(t('shareCopied', 'Link copied.')); return; } catch { /* fallback */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove();
      showToast(ok ? t('shareCopied', 'Link copied.') : t('shareFailed', 'Unable to share or copy the link.'));
    } catch { showToast(t('shareFailed', 'Unable to share or copy the link.')); }
  }
  els.share.addEventListener('click', doShare);
  els.overlayShareBtn.addEventListener('click', doShare);

  window.addEventListener('keydown', (e) => {
    if (DIALOG && DIALOG.open) return;
    if (e.key === 'a' || e.key === 'A') { p1Input.left = true; A.unlock(); }
    else if (e.key === 'd' || e.key === 'D') { p1Input.right = true; A.unlock(); }
    else if (e.key === 'w' || e.key === 'W') { p1Input.jump = true; A.unlock(); }
    else if (e.key === ' ' || e.key === 's' || e.key === 'S') {
      if (e.key === ' ' && document.activeElement && document.activeElement.tagName === 'BUTTON' && document.activeElement.closest('dialog')) return;
      e.preventDefault(); p1Input.smash = true; A.unlock();
    } else if (e.key === 'ArrowLeft') { e.preventDefault(); (mode === '2p' ? p2Input : p1Input).left = true; A.unlock(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); (mode === '2p' ? p2Input : p1Input).right = true; A.unlock(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (mode === '2p' ? p2Input : p1Input).jump = true; A.unlock(); }
    else if (e.key === 'Enter' && mode === '2p') { e.preventDefault(); p2Input.smash = true; A.unlock(); }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'a' || e.key === 'A') p1Input.left = false;
    else if (e.key === 'd' || e.key === 'D') p1Input.right = false;
    else if (e.key === 'w' || e.key === 'W') p1Input.jump = false;
    else if (e.key === ' ' || e.key === 's' || e.key === 'S') p1Input.smash = false;
    else if (e.key === 'ArrowLeft') { p1Input.left = false; p2Input.left = false; }
    else if (e.key === 'ArrowRight') { p1Input.right = false; p2Input.right = false; }
    else if (e.key === 'ArrowUp') { p1Input.jump = false; p2Input.jump = false; }
    else if (e.key === 'Enter') p2Input.smash = false;
  });

  window.addEventListener('blur', () => {
    p1Input.left = p1Input.right = p1Input.jump = p1Input.smash = false;
    p2Input.left = p2Input.right = p2Input.jump = p2Input.smash = false;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopLoop(); else startLoop(); });
  window.addEventListener('pagehide', stopLoop);

  initLanguageAndDialog();
  applyTheme(readStorage(STORAGE_THEME, 'beach'));
  applyMute(readStorage(STORAGE_MUTE, '0') === '1');
  startNew();
  startLoop();
})();

;(function () {
  const fsBtn = document.getElementById('fullscreenBtn');
  const fsExitBtn = document.getElementById('fsExitBtn');
  const fsTarget = document.querySelector('.play-col, .stage-col, main');
  if (!fsBtn || !fsTarget) return;
  if (!document.fullscreenEnabled) {
    fsBtn.hidden = true;
    return;
  }
  function toggleFs() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(function () {});
    } else {
      fsTarget.requestFullscreen().catch(function () {});
    }
  }
  function syncFs() {
    const isFs = !!document.fullscreenElement;
    if (fsExitBtn) fsExitBtn.hidden = !isFs;
  }
  fsBtn.addEventListener('click', toggleFs);
  if (fsExitBtn) fsExitBtn.addEventListener('click', toggleFs);
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.key && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFs();
    }
  });
})();

/* Retro Encyclopedia Fullscreen Max-Fill Fit v2 */
;(function () {
  function fitFsCanvas() {
    const fsEl = document.fullscreenElement;
    const all = document.querySelectorAll('canvas:not(#contactSheet)');
    if (!fsEl) {
      all.forEach(function (cv) {
        cv.style.removeProperty('width');
        cv.style.removeProperty('height');
      });
      return;
    }
    const cv = fsEl.querySelector('canvas:not(#contactSheet)');
    if (!cv) return;
    const wrap = cv.parentElement || fsEl;
    const availW = Math.max(100, wrap.clientWidth);
    const availH = Math.max(100, wrap.clientHeight);
    const cw = cv.width || 480;
    const ch = cv.height || 320;
    const scale = Math.min(availW / cw, availH / ch);
    cv.style.setProperty('width', Math.floor(cw * scale) + 'px', 'important');
    cv.style.setProperty('height', Math.floor(ch * scale) + 'px', 'important');
  }
  function scheduleFit() {
    fitFsCanvas();
    requestAnimationFrame(fitFsCanvas);
    setTimeout(fitFsCanvas, 120);
  }
  document.addEventListener('fullscreenchange', scheduleFit);
  window.addEventListener('resize', function () {
    if (document.fullscreenElement) fitFsCanvas();
  });
})();
