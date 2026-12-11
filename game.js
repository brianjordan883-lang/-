'use strict';
/* ============================================================
   СОЛДАТЫ КЛЕЙМОРАН — хоррор-платформер
   Уровень 1: ночной переулок, охотники без разума
   Уровень 2: город, работа, тетрадь, игра начинается
   Управление: A/D или стрелки — ходьба, Shift — бег,
   Пробел/W — прыжок, S — спрыгнуть с площадки,
   E/Enter — действие и диалоги, Esc — меню
   ============================================================ */

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 960, H = 540, GROUND = 460;

function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
}
addEventListener('resize', fit); fit();

/* ---------- утилиты ---------- */
function rng(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ov = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round((n >> 16) * k), 0, 255);
  const g = clamp(Math.round((n >> 8 & 255) * k), 0, 255);
  const b = clamp(Math.round((n & 255) * k), 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function wrap(c, text, maxW) {
  const words = text.split(' '); const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
const FONT = "'Segoe UI', Arial, sans-serif";

/* ---------- ввод ---------- */
const keys = {}, pressed = {};
addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!keys[e.code]) pressed[e.code] = true;
  keys[e.code] = true;
  Snd.init();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
/* касание / клик по экрану: меню, выбор ответа, «дальше» в диалогах */
const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
if (isTouch) document.body.classList.add('is-touch');
let touchRun = false;
function goFullscreen() {
  if (!isTouch) return;
  const el = document.documentElement;
  try {
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(() => {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
      }).catch(() => {});
    }
  } catch (e) { /* iPhone не умеет — не страшно */ }
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  Snd.init(); goFullscreen();
  const r = cv.getBoundingClientRect();
  const mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height;
  if (state === 'menu') {
    menuItems().forEach((it, i) => { if (Math.abs(my - (274 + i * 48)) < 22 && Math.abs(mx - W / 2) < 200) { menuSel = i; pressed.Enter = true; } });
    return;
  }
  if (dlg && dlg.opts && dlg._rects) {
    const hit = dlg._rects.findIndex(q => mx >= q.x && mx <= q.x + q.w && my >= q.y && my <= q.y + q.h);
    if (hit >= 0) { dlg.sel = hit; pressed.Enter = true; }
    return;
  }
  if (dlg || state === 'dead' || state === 'final' || notebook) pressed.Enter = true;
});
/* сенсорные кнопки */
function bindHold(id, codes) {
  const el = document.getElementById(id); if (!el) return;
  const down = e => { e.preventDefault(); Snd.init(); goFullscreen(); el.classList.add('down'); try { el.setPointerCapture(e.pointerId); } catch (_) {} for (const c of codes) { if (!keys[c]) pressed[c] = true; keys[c] = true; } };
  const up = e => { e.preventDefault(); el.classList.remove('down'); for (const c of codes) keys[c] = false; };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bindHold('bLeft', ['ArrowLeft']);
bindHold('bRight', ['ArrowRight']);
bindHold('bDown', ['ArrowDown']);
bindHold('bJump', ['Space']);
bindHold('bAct', ['KeyE']);
(() => {
  const run = document.getElementById('bRun');
  if (run) run.addEventListener('pointerdown', e => { e.preventDefault(); Snd.init(); touchRun = !touchRun; run.classList.toggle('on', touchRun); });
  const menu = document.getElementById('bMenu');
  if (menu) menu.addEventListener('pointerdown', e => { e.preventDefault(); pressed.Escape = true; });
})();
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());
const TXT = (pc, mob) => isTouch ? mob : pc;
const K = {
  left: () => keys.ArrowLeft || keys.KeyA,
  right: () => keys.ArrowRight || keys.KeyD,
  down: () => keys.ArrowDown || keys.KeyS,
  jump: () => pressed.Space || pressed.KeyW || pressed.ArrowUp,
  run: () => keys.ShiftLeft || keys.ShiftRight || touchRun,
  act: () => pressed.KeyE || pressed.Enter,
  ok: () => pressed.Enter || pressed.KeyE || pressed.Space,
};
function clearPressed() { for (const k in pressed) delete pressed[k]; }

/* ---------- звук (всё синтезируется, без файлов) ---------- */
const Snd = {
  ac: null, out: null, nb: null, drone: null, wantDrone: null,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ac = new AC();
    this.out = this.ac.createGain(); this.out.gain.value = 0.7; this.out.connect(this.ac.destination);
    const len = this.ac.sampleRate * 2, b = this.ac.createBuffer(1, len, this.ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.nb = b;
    if (this.wantDrone) this.droneStart(this.wantDrone);
  },
  env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  },
  tone(f, dur, type = 'sine', vol = 0.2, delay = 0, slide = 0, lp = 0) {
    if (!this.ac) return;
    const t = this.ac.currentTime + delay;
    const o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    this.env(g, t, Math.min(0.02, dur / 3), vol, dur);
    let node = o;
    if (lp) { const fl = this.ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); node = fl; }
    node.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  },
  noise(dur, vol = 0.2, freq = 1000, type = 'lowpass', delay = 0, q = 1) {
    if (!this.ac) return;
    const t = this.ac.currentTime + delay;
    const s = this.ac.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = this.ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ac.createGain(); this.env(g, t, Math.min(0.02, dur / 3), vol, dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  },
  step() { this.noise(0.05, 0.05, 1600, 'bandpass', 0, 3); },
  jump() { this.noise(0.1, 0.04, 700); },
  beat(v = 0.5) { this.tone(58, 0.16, 'sine', v); this.tone(52, 0.16, 'sine', v * 0.75, 0.2); },
  sting() {
    [196, 207.6, 293.7, 311.1].forEach(f => this.tone(f, 1.6, 'sawtooth', 0.045, 0, f * 0.97, 1800));
    this.noise(1.3, 0.12, 2500, 'highpass'); this.tone(80, 0.8, 'sine', 0.4, 0, 30);
  },
  groan() { this.tone(95 + Math.random() * 30, 1.2, 'sawtooth', 0.09, 0, 60, 500); this.noise(0.9, 0.05, 400, 'bandpass', 0.05, 4); },
  laugh(n = 10, base = 160, vol = 0.12, delay = 0) {
    if (!this.ac) return;
    let t = delay;
    for (let i = 0; i < n; i++) {
      const f = base * (1 + 0.15 * Math.sin(i * 1.3)) * (1 - i * 0.012);
      this.noise(0.05, vol * 0.5, 1600, 'bandpass', t, 2);
      this.tone(f, 0.13, 'sawtooth', vol, t + 0.03, f * 0.85, 1100);
      t += 0.17 + Math.random() * 0.05;
    }
  },
  crowdLaugh(k = 1) {
    this.laugh(14, 105, 0.16 * k); this.laugh(13, 165, 0.12 * k, 0.08);
    this.laugh(16, 240, 0.09 * k, 0.03); this.laugh(11, 320, 0.06 * k, 0.2);
  },
  buzz() { for (let i = 0; i < 3; i++) this.tone(175, 0.28, 'square', 0.05, i * 0.45, 0, 900); },
  flicker() { this.tone(110, 0.09, 'square', 0.05, 0, 0, 700); this.noise(0.08, 0.06, 3000, 'highpass'); },
  relief() { [262, 330, 392, 523].forEach((f, i) => this.tone(f, 0.9, 'triangle', 0.08, i * 0.12)); },
  save() { [523, 659].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.05, i * 0.1)); },
  scribble() { for (let i = 0; i < 7; i++) this.noise(0.07, 0.05, 2500 + Math.random() * 1500, 'bandpass', i * 0.09, 4); },
  chirp() { const f = 2200 + Math.random() * 1200; this.tone(f, 0.08, 'sine', 0.03, 0, f * 1.4); this.tone(f * 1.1, 0.07, 'sine', 0.025, 0.12, f * 1.5); },
  select() { this.tone(440, 0.06, 'triangle', 0.05); },
  droneStart(kind) {
    this.droneStop(); this.wantDrone = kind;
    if (!this.ac) return;
    const t = this.ac.currentTime, g = this.ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === 'city' ? 0.05 : 0.12, t + 2);
    g.connect(this.out);
    const nodes = [];
    const freqs = kind === 'city' ? [] : kind === 'red' ? [41, 43.6, 82.4] : [55, 58.3];
    freqs.forEach(f => { const o = this.ac.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(); nodes.push(o); });
    const s = this.ac.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const fl = this.ac.createBiquadFilter();
    fl.type = kind === 'city' ? 'bandpass' : 'lowpass';
    fl.frequency.value = kind === 'city' ? 600 : kind === 'red' ? 200 : 300;
    const ng = this.ac.createGain(); ng.gain.value = kind === 'city' ? 0.5 : 0.35;
    s.connect(fl); fl.connect(ng); ng.connect(g); s.start(); nodes.push(s);
    this.drone = { g, nodes };
  },
  droneStop() {
    this.wantDrone = null;
    if (!this.drone || !this.ac) { this.drone = null; return; }
    const { g, nodes } = this.drone, t = this.ac.currentTime;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    nodes.forEach(n => n.stop(t + 0.9));
    this.drone = null;
  },
};

/* ---------- голос (если в системе есть русский голос) ---------- */
let voiceOn = true, ruVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  ruVoice = speechSynthesis.getVoices().find(v => /^ru/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function speak(text, pitch = 1, rate = 1) {
  if (!voiceOn || !ruVoice) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = ruVoice; u.lang = ruVoice.lang; u.pitch = pitch; u.rate = rate;
    speechSynthesis.speak(u);
  } catch (e) { /* ничего */ }
}

/* ============================================================
   РИСОВАНИЕ ЧЕЛОВЕКА (с эмоциями)
   ============================================================ */
let T = 0;      // кадры
let now = 0;    // мс игрового времени

function limb(c, x1, y1, x2, y2, bx, by, col, w) {
  c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1);
  c.quadraticCurveTo((x1 + x2) / 2 + bx, (y1 + y2) / 2 + by, x2, y2); c.stroke();
}
function eye(c, x, y, r, pr, px = 0.8, py = 0) {
  c.fillStyle = '#fff'; c.beginPath(); c.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2); c.fill();
  if (pr) { c.fillStyle = '#161616'; c.beginPath(); c.arc(x + px, y + py, pr, 0, Math.PI * 2); c.fill(); }
}
function ln(c, x1, y1, x2, y2, w = 1.8, col = '#2a1a12') {
  c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}

function drawFace(c, emo, p) {
  const E1 = -3, E2 = 7, EY = -2;
  switch (emo) {
    case 'smile': {
      c.strokeStyle = '#222'; c.lineWidth = 1.8;
      c.beginPath(); c.arc(E1, EY + 1, 2.6, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      c.beginPath(); c.arc(E2, EY + 1, 2.6, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      ln(c, E1 - 3, EY - 7, E1 + 2.5, EY - 7.5); ln(c, E2 - 2.5, EY - 7.5, E2 + 3, EY - 7);
      c.fillStyle = '#7a2a2a'; c.beginPath(); c.arc(3, 5, 5.5, 0.1 * Math.PI, 0.9 * Math.PI); c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,110,110,.35)';
      c.beginPath(); c.arc(-8, 4, 3, 0, 7); c.fill();
      c.beginPath(); c.arc(13, 4, 3, 0, 7); c.fill();
      break;
    }
    case 'fear': case 'panic': {
      const big = emo === 'panic';
      eye(c, E1, EY, 4.2, 1.3, 0.5, 0); eye(c, E2, EY, 4.2, 1.3, 0.5, 0);
      ln(c, E1 - 3.5, EY - 6, E1 + 2.5, EY - 9.5); ln(c, E2 - 2.5, EY - 9.5, E2 + 3.5, EY - 6);
      c.fillStyle = '#3a1414'; c.beginPath(); c.ellipse(3, 8, big ? 4 : 2.6, big ? 5 : 3.4, 0, 0, Math.PI * 2); c.fill();
      const sy = -8 + ((T * 0.5) % 14);
      c.fillStyle = 'rgba(150,200,255,.9)'; c.beginPath();
      c.moveTo(15, sy - 4); c.quadraticCurveTo(18, sy + 1, 15, sy + 2); c.quadraticCurveTo(12, sy + 1, 15, sy - 4); c.fill();
      break;
    }
    case 'think': {
      eye(c, E1, EY, 3.2, 1.7, 1.2, -1.2); eye(c, E2, EY, 3.2, 1.7, 1.2, -1.2);
      ln(c, E1 - 3, EY - 6, E1 + 2.5, EY - 6); ln(c, E2 - 2.5, EY - 9.5, E2 + 3.5, EY - 7);
      ln(c, 0, 8, 6, 7, 1.8, '#5a2a20');
      break;
    }
    case 'empty': {
      c.fillStyle = 'rgba(0,0,0,.35)';
      c.beginPath(); c.ellipse(E1, EY + 3, 3.5, 2, 0, 0, 7); c.fill();
      c.beginPath(); c.ellipse(E2, EY + 3, 3.5, 2, 0, 0, 7); c.fill();
      eye(c, E1, EY, 3.2, 0); eye(c, E2, EY, 3.2, 0);
      c.fillStyle = '#1b1010'; c.beginPath(); c.ellipse(3, 8, 3, 2, 0, 0, 7); c.fill();
      break;
    }
    case 'grin': {
      eye(c, E1, EY - 1, 4.2, 1, 0, 0); eye(c, E2, EY - 1, 4.2, 1, 0, 0);
      ln(c, E1 - 4, EY - 9, E1 + 3, EY - 6, 2.2, '#111'); ln(c, E2 - 3, EY - 6, E2 + 4, EY - 9, 2.2, '#111');
      const open = p.laugh ? 3 + Math.abs(Math.sin(T * 0.35)) * 5 : 3;
      c.fillStyle = '#2a0606'; c.beginPath();
      c.moveTo(-10, 3); c.quadraticCurveTo(3, 14 + open * 1.6, 18, 2); c.quadraticCurveTo(3, 8, -10, 3); c.fill();
      c.fillStyle = '#f4f0e0'; c.beginPath();
      c.moveTo(-9, 3.5); c.quadraticCurveTo(3, 8.5, 17, 2.5); c.lineTo(16, 4.8); c.quadraticCurveTo(3, 11.5, -8, 5.8); c.closePath(); c.fill();
      for (let k = 1; k < 8; k++) {
        const t = k / 8, x = (1 - t) * (1 - t) * -9 + 2 * (1 - t) * t * 3 + t * t * 17;
        const y = (1 - t) * (1 - t) * 3.5 + 2 * (1 - t) * t * 8.5 + t * t * 2.5;
        ln(c, x, y + 0.3, x, y + 2.6, 0.7, '#9a9080');
      }
      c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1;
      c.beginPath(); c.arc(-11, 3, 3, -0.6, 0.9); c.stroke();
      c.beginPath(); c.arc(19, 2, 3, 2.2, 3.8); c.stroke();
      break;
    }
    default: {
      eye(c, E1, EY, 3, 1.7, 0.9, 0); eye(c, E2, EY, 3, 1.7, 0.9, 0);
      ln(c, E1 - 3, EY - 6.5, E1 + 2.5, EY - 6.5); ln(c, E2 - 2.5, EY - 6.5, E2 + 3, EY - 6.5);
      ln(c, 0, 8, 7, 8, 1.8, '#6a3326');
    }
  }
}

/* p: {x, y(ноги), facing, phase, moving, air, emo, skin, shirt, pants, hair, hairStyle,
       scale, tremble, tilt, reach, laugh, alpha} */
function drawPerson(c, p) {
  const s = p.scale || 1, f = p.facing || 1;
  c.save();
  if (p.alpha !== undefined) c.globalAlpha = p.alpha;
  c.translate(p.x, p.y);
  if (p.tremble) c.translate((Math.random() - .5) * p.tremble * 2, (Math.random() - .5) * p.tremble);
  c.scale(s * f, s);
  c.lineCap = 'round'; c.lineJoin = 'round';
  const mv = p.moving ? 1 : 0, ph = p.phase || 0, sw = Math.sin(ph) * mv;
  const by = (mv ? -Math.abs(Math.cos(ph)) * 2 : 0) + (p.laugh ? -Math.abs(Math.sin(T * 0.35)) * 3 : 0);
  const dark = shade(p.shirt, 0.7), pdark = shade(p.pants, 0.72), shoe = '#121212';

  // ноги
  let f1, f2;
  if (p.air) {
    limb(c, -3, -34, -8, -6, -5, 2, pdark, 8); f1 = [-8, -6];
    limb(c, 3, -34, 10, -14, 7, -3, p.pants, 8); f2 = [10, -14];
  } else {
    const l1 = Math.max(0, Math.cos(ph)) * 5 * mv, l2 = Math.max(0, -Math.cos(ph)) * 5 * mv;
    limb(c, -2, -34 + by, -sw * 13, -l2, 3, 0, pdark, 8); f1 = [-sw * 13, -l2];
    limb(c, 2, -34 + by, sw * 13, -l1, 3, 0, p.pants, 8); f2 = [sw * 13, -l1];
  }
  c.fillStyle = shoe;
  c.beginPath(); c.ellipse(f1[0] + 3, f1[1] - 1, 6, 3, 0, 0, 7); c.fill();
  c.beginPath(); c.ellipse(f2[0] + 3, f2[1] - 1, 6, 3, 0, 0, 7); c.fill();

  // руки + туловище
  const armSw = sw * (p.emo === 'panic' ? 16 : 11);
  if (p.reach) limb(c, -1, -55 + by, 20, -57 + by, 0, 0, dark, 7);
  else limb(c, -1, -56 + by, -armSw, -34 + by, -3, 0, dark, 7);
  c.fillStyle = p.shirt; rr(c, -10, -62 + by, 21, 31, 6); c.fill();
  c.fillStyle = dark; c.fillRect(-10, -36 + by, 21, 4);
  let hand;
  if (p.reach) { limb(c, 2, -54 + by, 24, -53 + by, 0, 0, p.shirt, 7); hand = [26, -53 + by]; }
  else { limb(c, 2, -56 + by, armSw, -34 + by, 3, 0, p.shirt, 7); hand = [armSw, -33 + by]; }
  c.fillStyle = p.skin; c.beginPath(); c.arc(hand[0], hand[1], 3.6, 0, 7); c.fill();

  // голова
  c.translate(1, -61 + by);
  c.rotate(p.tilt || 0);
  c.fillStyle = p.skin; c.fillRect(-3, -4, 7, 6);
  if (p.hairStyle === 'long') { c.fillStyle = p.hair; rr(c, -15, -32, 22, 38, 9); c.fill(); }
  c.translate(3, -17);
  c.fillStyle = p.skin; c.beginPath(); c.arc(0, 0, 16, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(-11, 2, 4, 0, Math.PI * 2); c.fill();
  if (p.hairStyle === 'cap') {
    c.fillStyle = p.hair; c.beginPath(); c.arc(0, -3, 16.8, Math.PI, Math.PI * 2); c.closePath(); c.fill();
    c.fillRect(0, -6, 23, 4);
  } else if (p.hairStyle !== 'bald') {
    c.fillStyle = p.hair; c.beginPath();
    c.arc(0, -1, 16.6, Math.PI * 0.95, Math.PI * 1.9);
    c.quadraticCurveTo(11, -5, 4, -10);
    c.quadraticCurveTo(-5, -6, -13, 0);
    c.closePath(); c.fill();
  }
  drawFace(c, p.emo || 'neutral', p);
  c.restore();
}

const LOOK_PLAYER = { skin: '#f2c9a5', shirt: '#2f5f93', pants: '#2a2b35', hair: '#2b1a10', hairStyle: 'short' };

function makeBody(x, extra) {
  return Object.assign({ x, y: GROUND - 90, w: 28, h: 90, vx: 0, vy: 0, onGround: false, hitWall: false, facing: 1, phase: 0, emo: 'neutral' }, extra || {});
}
function makePlayer(x) { return makeBody(x, { stamina: 100, tired: false, bubble: null, look: LOOK_PLAYER }); }

function physics(b, solids) {
  b.vy = Math.min(b.vy + 0.6, 14);
  b.hitWall = false;
  b.x += b.vx;
  for (const s of solids) {
    if (s.thin || !ov(b, s)) continue;
    if (b.vx > 0) b.x = s.x - b.w; else if (b.vx < 0) b.x = s.x + s.w;
    b.hitWall = true;
  }
  const prevBottom = b.y + b.h;
  b.y += b.vy; b.onGround = false;
  for (const s of solids) {
    if (!ov(b, s)) continue;
    if (s.thin) {
      if (b.vy >= 0 && prevBottom <= s.y + 1 && !b.dropping) { b.y = s.y - b.h; b.vy = 0; b.onGround = true; }
    } else if (b.vy > 0) { b.y = s.y - b.h; b.vy = 0; b.onGround = true; }
    else if (b.vy < 0) { b.y = s.y + s.h; b.vy = 0; }
  }
}

function updatePlayer(p, solids, minX, maxX) {
  const L = K.left(), R = K.right();
  if (p.stamina <= 0) p.tired = true;
  if (p.tired && p.stamina > 30) p.tired = false;
  const running = K.run() && !p.tired && (L || R);
  const sp = running ? 5.6 : 3.2;
  let target = 0;
  if (L) target -= sp;
  if (R) target += sp;
  p.vx += (target - p.vx) * (p.onGround ? 0.35 : 0.15);
  if (Math.abs(p.vx) < 0.05) p.vx = 0;
  if (target !== 0) p.facing = Math.sign(target);
  if (running) p.stamina = Math.max(0, p.stamina - 0.7); else p.stamina = Math.min(100, p.stamina + 0.35);
  if (K.jump() && p.onGround) { p.vy = -12.2; Snd.jump(); }
  p.dropping = K.down();
  physics(p, solids);
  p.x = clamp(p.x, minX, maxX);
  if (p.onGround && Math.abs(p.vx) > 0.3) {
    const prev = p.phase; p.phase += Math.abs(p.vx) * 0.075;
    if (Math.floor(prev / Math.PI) !== Math.floor(p.phase / Math.PI)) Snd.step();
  }
}

function drawBody(b, extra) {
  drawPerson(ctx, Object.assign({
    x: b.x + b.w / 2, y: b.y + b.h, facing: b.facing, phase: b.phase,
    moving: b.onGround && Math.abs(b.vx) > 0.3, air: !b.onGround, emo: b.emo,
  }, b.look, extra || {}));
}
function drawBubble(b) {
  if (!b.bubble || now > b.bubble.until) return;
  ctx.font = '15px ' + FONT;
  const t = b.bubble.text, w = ctx.measureText(t).width + 20;
  const x = clamp(b.x + b.w / 2 - w / 2, cam + 10, cam + W - w - 10), y = b.y - 48;
  ctx.fillStyle = 'rgba(255,255,255,.92)'; rr(ctx, x, y, w, 28, 10); ctx.fill();
  ctx.beginPath(); ctx.moveTo(b.x + b.w / 2 - 6, y + 27); ctx.lineTo(b.x + b.w / 2 + 2, y + 38); ctx.lineTo(b.x + b.w / 2 + 6, y + 27); ctx.fill();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(t, b.x + b.w / 2, y + 14);
}

/* ============================================================
   СЦЕНАРИИ: диалоги, ожидания, затемнения
   ============================================================ */
let scriptToken = 0;
const waiters = [];
let dlg = null, phoneMsg = null, notebook = null, fin = null;
let fade = 1, fadeTarget = 0;

function waitUntil(cond) { const tok = scriptToken; return new Promise(r => waiters.push({ cond, r, tok })); }
function wait(ms) { const t = now + ms; return waitUntil(() => now >= t); }
function fadeOut() { fadeTarget = 1; return waitUntil(() => fade >= 1); }
function fadeIn() { fadeTarget = 0; return waitUntil(() => fade <= 0); }
function say(speaker, text, o = {}) {
  const tok = scriptToken;
  if (o.evil) speak(text, 0.1, 0.75);
  else if (speaker && speaker !== 'Ты') speak(text, 0.9, 1);
  return new Promise(r => { dlg = { speaker, text, shown: 0, o, r: v => { if (tok === scriptToken) r(v); } }; });
}
function choose(opts, text = '') {
  const tok = scriptToken;
  return new Promise(r => { dlg = { speaker: 'Ты', text, shown: text.length, o: {}, opts, sel: 0, r: v => { if (tok === scriptToken) r(v); } }; });
}
function resetScripts() {
  scriptToken++; waiters.length = 0; dlg = null; phoneMsg = null; notebook = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/* ============================================================
   УРОВЕНЬ 1 — НОЧНОЙ ПЕРЕУЛОК
   ============================================================ */
let state = 'menu', lvl = null, player = null, cam = 0, deadAt = 0, shop = null;
let brickPat = null;
function makeBrick() {
  const t = document.createElement('canvas'); t.width = 48; t.height = 24;
  const c = t.getContext('2d');
  c.fillStyle = '#1c1210'; c.fillRect(0, 0, 48, 24);
  c.fillStyle = '#33201b'; c.fillRect(1, 1, 22, 10); c.fillRect(25, 1, 22, 10);
  c.fillStyle = '#2e1d18'; c.fillRect(-11, 13, 22, 10); c.fillRect(13, 13, 22, 10); c.fillRect(37, 13, 22, 10);
  return ctx.createPattern(t, 'repeat');
}

const HUNTER_SHIRTS = ['#2d2f36', '#3a2f2f', '#2f3a35', '#33303d', '#3b3a33'];
const HUNTER_SKIN = ['#8e9399', '#7f878a', '#9a948c', '#868a7e'];
const HAIR_STYLES = ['short', 'bald', 'long', 'cap'];

function buildL1(cp) {
  const LEN = 5600, R = rng(7);
  const solids = [{ x: -600, y: GROUND, w: LEN + 1200, h: 200, kind: 'ground' }];
  const box = (x, w, h, kind = 'crate') => solids.push({ x, y: GROUND - h, w, h, kind });
  const ledge = (x, y, w) => solids.push({ x, y, w, h: 10, thin: true, kind: 'ledge' });
  box(520, 50, 50); box(900, 110, 55, 'dumpster'); box(1180, 50, 50); box(1230, 50, 95);
  box(1600, 120, 60, 'dumpster'); box(1950, 50, 50); box(2000, 55, 95);
  ledge(2280, GROUND - 110, 150); ledge(2470, GROUND - 200, 140); ledge(2680, GROUND - 120, 130);
  box(3050, 60, 60); box(3350, 130, 60, 'dumpster'); box(3700, 50, 50); box(3750, 50, 90);
  ledge(3950, GROUND - 110, 140);
  box(4300, 110, 55, 'dumpster'); box(4650, 50, 50); box(4700, 50, 95); box(5000, 60, 60);

  const lamps = [380, 1250, 2100, 2650, 3400, 4050, 4600, 5250].map(x => ({ x, fl: 1, next: 0 }));
  const cps = [150, 2620, 4020];

  const hunters = [];
  const mk = (x, st, speed) => {
    const h = makeBody(x, {
      hunter: true, state: st, speed: speed || (1.9 + R() * 0.9), wake: 230 + R() * 90, wakeT: 0,
      seed: R() * 10, emo: 'empty',
      look: { skin: HUNTER_SKIN[Math.floor(R() * 4)], shirt: HUNTER_SHIRTS[Math.floor(R() * 5)], pants: '#1d1d22', hair: R() < .5 ? '#111111' : '#2a2a2a', hairStyle: HAIR_STYLES[Math.floor(R() * 4)] },
    });
    hunters.push(h); return h;
  };
  const dormant = [820, 1450, 1800, 2250, 2900, 3150, 3210, 3600, 4150, 4450, 4520, 4900, 5150];
  const doors = [];
  for (const x of dormant) {
    doors.push(x - 10);
    if (x < cps[cp] + 350) continue;
    mk(x, 'dormant');
  }
  mk(cps[cp] - (cp === 0 ? 420 : 520), 'chase', 2.3);

  const windows = [];
  for (let x = 120; x < LEN; x += 170 + Math.floor(R() * 160)) {
    windows.push({ x, y: 200 + Math.floor(R() * 60), lit: R() < 0.18, w: 46, h: 60 });
  }
  const far = [];
  for (let x = -200; x < LEN * 0.3 + W + 200; x += 60 + Math.floor(R() * 90)) {
    const b = { x, w: 60 + Math.floor(R() * 90), h: 300 + Math.floor(R() * 130), lights: [] };
    for (let i = 0; i < 4; i++) if (R() < 0.5) b.lights.push([Math.floor(R() * (b.w - 12)), Math.floor(R() * (b.h - 160))]);
    far.push(b);
  }
  const puddles = [];
  for (let x = 300; x < LEN; x += 400 + Math.floor(R() * 300)) puddles.push({ x, w: 60 + Math.floor(R() * 80) });
  const rain = [];
  for (let i = 0; i < 140; i++) rain.push({ x: Math.random() * W, y: Math.random() * H, s: 9 + Math.random() * 6 });

  return { kind: 1, LEN, solids, lamps, cps, cp, hunters, doors, windows, far, puddles, rain, lastBeat: 0, won: false, cpMsg: 0, woke: false, startAt: now };
}

function startL1(cp = 0) {
  resetScripts();
  if (!brickPat) brickPat = makeBrick();
  lvl = buildL1(cp);
  player = makePlayer(lvl.cps[cp]);
  state = 'l1';
  cam = clamp(player.x - W * 0.4, 0, lvl.LEN - W);
  Snd.droneStart('night');
  fade = 1; fadeTarget = 0;
  if (cp === 0) l1Intro();
  else player.bubble = { text: 'Опять здесь...', until: now + 1800 };
}

async function l1Intro() {
  await wait(600);
  await say('', 'Ночь. Пустой переулок. Здесь нет ни людей, ни машин... никого.');
  await say('', 'Только те, у кого разум выключен. И они охотятся.');
  player.emo = 'fear';
  await say('Ты', 'Где я?.. Мне нужно выбраться отсюда. Быстро.');
  player.emo = 'neutral';
  lvl.startAt = now;
}

function updateHunter(h, L) {
  const dx = (player.x) - (h.x), adx = Math.abs(dx);
  if (h.state === 'dormant') {
    h.vx = 0;
    h.tilt = 0.35 + Math.sin(T * 0.05 + h.seed) * 0.05;
    if (adx < h.wake && Math.abs(player.y - h.y) < 220) {
      h.state = 'chase'; h.wakeT = 24; Snd.groan();
      if (!L.woke) { L.woke = true; Snd.sting(); player.bubble = { text: 'Они... они не люди!', until: now + 2200 }; }
    }
  } else {
    if (h.wakeT > 0) {
      h.wakeT--; h.vx = 0; h.tilt = Math.sin(T * 0.9) * 0.3;
    } else {
      const dir = Math.sign(dx) || 1; h.facing = dir;
      const jerk = 0.55 + 0.9 * Math.max(0, Math.sin(T * 0.12 + h.seed));
      h.vx = dir * h.speed * jerk;
      if (adx > 900) h.vx *= 0.6;
      h.tilt = Math.sin(T * 0.3 + h.seed) * 0.12;
      if (h.onGround && (h.hitWall || (adx < 80 && player.y + player.h < h.y + 30 && Math.random() < 0.04))) h.vy = -10;
    }
  }
  h.dropping = false;
  physics(h, L.solids);
  if (h.onGround && Math.abs(h.vx) > 0.2) h.phase += Math.abs(h.vx) * 0.07;
}

function caught(h) {
  if (h.state !== 'chase' || h.wakeT > 0) return false;
  return ov({ x: player.x + 6, y: player.y + 10, w: player.w - 12, h: player.h - 10 }, { x: h.x + 6, y: h.y + 10, w: h.w - 12, h: h.h - 10 });
}

function updateL1() {
  const L = lvl;
  for (const l of L.lamps) {
    if (now > l.next) {
      l.fl = Math.random() < 0.15 ? 0.15 + Math.random() * 0.5 : 1;
      l.next = now + (l.fl < 1 ? 60 + Math.random() * 140 : 400 + Math.random() * 2500);
    }
  }
  for (const d of L.rain) { d.y += d.s; d.x -= d.s * 0.25; if (d.y > H) { d.y = -10; d.x = Math.random() * (W + 100); } }
  if (state !== 'l1' || dlg || L.won) { camFollow(L.LEN); return; }

  updatePlayer(player, L.solids, 0, L.LEN - 40);

  for (let i = L.cps.length - 1; i > 0; i--) {
    if (player.x > L.cps[i] && L.cp < i) { L.cp = i; L.cpMsg = now + 2200; Snd.save(); break; }
  }

  let nearest = 1e9;
  for (const h of L.hunters) {
    updateHunter(h, L);
    if (h.state === 'chase' && h.wakeT <= 0) nearest = Math.min(nearest, Math.hypot(h.x - player.x, (h.y - player.y) * 0.6));
    if (caught(h)) { die(); return; }
  }
  player.emo = nearest < 140 ? 'panic' : nearest < 330 ? 'fear' : 'neutral';
  if (nearest < 650) {
    const iv = clamp(nearest * 1.1, 260, 900);
    if (now - L.lastBeat > iv) { L.lastBeat = now; Snd.beat(clamp(0.65 - nearest / 1100, 0.12, 0.65)); }
  }
  if (player.x > L.LEN - 300) { L.won = true; winL1(); }
  camFollow(L.LEN);
}

function camFollow(LEN) {
  const target = clamp(player.x + 14 - W * 0.4, 0, LEN - W);
  cam += (target - cam) * 0.12;
}

function die() {
  state = 'dead'; deadAt = now; player.emo = 'panic';
  Snd.sting(); Snd.groan();
}

async function winL1() {
  player.emo = 'smile'; player.vx = 0;
  Snd.relief();
  try { localStorage.setItem('klm_l2', '1'); } catch (e) { /* ок */ }
  await wait(500);
  await say('Ты', 'Выбрался... Я выбрался! Ха... получилось!');
  await say('', 'Наступило утро. Город проснулся. Будто ничего и не было...');
  await fadeOut();
  startL2();
}

function drawL1() {
  const L = lvl, cx = Math.round(cam);
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#04050b'); g.addColorStop(1, '#151a2c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // луна
  ctx.save(); ctx.shadowColor = '#c9d2ff'; ctx.shadowBlur = 40;
  ctx.fillStyle = '#d9dde9'; ctx.beginPath(); ctx.arc(760 - cam * 0.03, 78, 26, 0, 7); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#b9bfcf'; ctx.beginPath(); ctx.arc(752 - cam * 0.03, 72, 5, 0, 7); ctx.arc(768 - cam * 0.03, 88, 3, 0, 7); ctx.fill();
  // дальние дома
  for (const b of L.far) {
    const x = b.x - cam * 0.3; if (x > W || x + b.w < 0) continue;
    ctx.fillStyle = '#0a0c16'; ctx.fillRect(x, GROUND - b.h, b.w, b.h);
    ctx.fillStyle = 'rgba(255,200,120,.35)';
    for (const [lx, ly] of b.lights) ctx.fillRect(x + lx + 4, GROUND - b.h + 20 + ly, 6, 9);
  }

  ctx.save(); ctx.translate(-cx, 0);
  // стена
  ctx.fillStyle = brickPat; ctx.fillRect(cx - 10, 170, W + 20, GROUND - 170);
  ctx.fillStyle = '#120b0a'; ctx.fillRect(cx - 10, 160, W + 20, 14);
  for (const w of L.windows) {
    if (w.x > cx + W || w.x + w.w < cx) continue;
    ctx.fillStyle = '#0c0d12'; ctx.fillRect(w.x, w.y, w.w, w.h);
    if (w.lit) { ctx.fillStyle = 'rgba(255,190,110,' + (0.25 + Math.sin(T * 0.02 + w.x) * 0.08) + ')'; ctx.fillRect(w.x + 3, w.y + 3, w.w - 6, w.h - 6); }
    ctx.strokeStyle = '#2a2a30'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(w.x + i * w.w / 4, w.y); ctx.lineTo(w.x + i * w.w / 4, w.y + w.h); ctx.stroke(); }
  }
  for (const d of L.doors) {
    if (d > cx + W || d + 60 < cx) continue;
    ctx.fillStyle = '#07070a'; ctx.fillRect(d - 12, GROUND - 120, 74, 120);
    ctx.fillStyle = '#1c1512'; ctx.fillRect(d - 18, GROUND - 126, 86, 8);
  }
  // выход
  const ex = L.LEN - 240;
  g = ctx.createLinearGradient(ex, 0, L.LEN, 0);
  g.addColorStop(0, 'rgba(255,214,150,0)'); g.addColorStop(1, 'rgba(255,214,150,.9)');
  ctx.fillStyle = g; ctx.fillRect(ex, 170, 260, GROUND - 170);
  ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 20px ' + FONT; ctx.textAlign = 'center';
  ctx.fillText('ВЫХОД →', L.LEN - 120, 230);
  // фонари
  for (const l of L.lamps) {
    if (l.x < cx - 100 || l.x > cx + W + 100) continue;
    ctx.fillStyle = '#18181d'; ctx.fillRect(l.x - 3, 170, 6, GROUND - 170);
    ctx.fillRect(l.x - 3, 170, 34, 5);
    ctx.fillStyle = l.fl > 0.5 ? '#ffe7a8' : '#6b6040'; ctx.fillRect(l.x + 22, 174, 14, 7);
  }
  // земля
  ctx.fillStyle = '#121217'; ctx.fillRect(cx - 10, GROUND, W + 20, H - GROUND);
  ctx.fillStyle = '#23232c'; ctx.fillRect(cx - 10, GROUND, W + 20, 3);
  for (const p of L.puddles) {
    if (p.x > cx + W || p.x + p.w < cx) continue;
    ctx.fillStyle = 'rgba(120,140,190,.18)'; ctx.beginPath(); ctx.ellipse(p.x, GROUND + 30, p.w / 2, 7, 0, 0, 7); ctx.fill();
  }
  // препятствия
  for (const s of L.solids) {
    if (s.kind === 'ground' || s.x > cx + W || s.x + s.w < cx) continue;
    if (s.kind === 'crate') {
      ctx.fillStyle = '#4a3523'; ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = '#2c1f14'; ctx.lineWidth = 3; ctx.strokeRect(s.x + 2, s.y + 2, s.w - 4, s.h - 4);
      ctx.beginPath(); ctx.moveTo(s.x + 3, s.y + 3); ctx.lineTo(s.x + s.w - 3, s.y + s.h - 3); ctx.moveTo(s.x + s.w - 3, s.y + 3); ctx.lineTo(s.x + 3, s.y + s.h - 3); ctx.stroke();
    } else if (s.kind === 'dumpster') {
      ctx.fillStyle = '#1f3a2c'; ctx.fillRect(s.x, s.y + 6, s.w, s.h - 6);
      ctx.fillStyle = '#16281f'; ctx.fillRect(s.x - 4, s.y, s.w + 8, 9);
      ctx.fillStyle = '#0e1813'; for (let i = s.x + 12; i < s.x + s.w - 6; i += 18) ctx.fillRect(i, s.y + 16, 4, s.h - 24);
    } else if (s.kind === 'ledge') {
      ctx.fillStyle = '#2b2d33'; ctx.fillRect(s.x, s.y, s.w, 6);
      ctx.strokeStyle = '#2b2d33'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - 26); ctx.lineTo(s.x + s.w, s.y - 26);
      for (let i = s.x; i <= s.x + s.w; i += 14) { ctx.moveTo(i, s.y); ctx.lineTo(i, s.y - 26); }
      ctx.moveTo(s.x + 6, s.y + 6); ctx.lineTo(s.x + 6, 170); ctx.moveTo(s.x + s.w - 6, s.y + 6); ctx.lineTo(s.x + s.w - 6, 170);
      ctx.stroke();
    }
  }
  // охотники и герой
  for (const h of L.hunters) {
    if (h.x < cx - 80 || h.x > cx + W + 80) continue;
    drawBody(h, { tilt: h.tilt, reach: h.state === 'chase' && h.wakeT <= 0 });
  }
  if (state === 'dead') drawBody(player, { tremble: 2 });
  else drawBody(player, { tremble: player.emo === 'panic' ? 1.2 : player.emo === 'fear' ? 0.5 : 0 });
  ctx.restore();

  // дождь
  ctx.strokeStyle = 'rgba(150,165,210,.28)'; ctx.lineWidth = 1; ctx.beginPath();
  for (const d of L.rain) { ctx.moveTo(d.x, d.y); ctx.lineTo(d.x - 3, d.y + 12); }
  ctx.stroke();

  // темнота
  const holes = [{ x: player.x + 14 - cx, y: player.y + 40, r: 210 + Math.sin(T * 0.1) * 4, a: 1 }];
  for (const l of L.lamps) { const sx = l.x + 29 - cx; if (sx > -200 && sx < W + 200) holes.push({ x: sx, y: GROUND - 80, r: 180, a: 0.85 * l.fl }); }
  holes.push({ x: L.LEN - 100 - cx, y: 320, r: 330, a: 1 });
  darkness(0.94, holes);

  // светящиеся глаза охотников
  ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = 10; ctx.fillStyle = 'rgba(235,240,255,.95)';
  for (const h of L.hunters) {
    const cxh = h.x + h.w / 2 - cx; if (cxh < -40 || cxh > W + 40) continue;
    const hy = h.y + h.h - 61 - 17 - 2, f = h.facing;
    for (const e of [-3, 7]) { ctx.beginPath(); ctx.arc(cxh + f * (1 + 3 + e), hy + (h.tilt || 0) * 10 * f * (e + 3) / 10, 2.2, 0, 7); ctx.fill(); }
  }
  ctx.restore();
  // тёплый свет фонарей
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const l of L.lamps) {
    const sx = l.x + 29 - cx; if (sx < -200 || sx > W + 200) continue;
    const gg = ctx.createRadialGradient(sx, 180, 0, sx, 180, 60);
    gg.addColorStop(0, 'rgba(255,210,120,' + (0.35 * l.fl) + ')'); gg.addColorStop(1, 'rgba(255,210,120,0)');
    ctx.fillStyle = gg; ctx.fillRect(sx - 60, 120, 120, 120);
  }
  ctx.restore();

  ctx.save(); ctx.translate(-cx, 0); drawBubble(player); ctx.restore();

  // HUD
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(220,220,235,.85)'; ctx.font = 'bold 15px ' + FONT;
  ctx.fillText('УРОВЕНЬ 1 · НОЧНОЙ ПЕРЕУЛОК', 20, 30);
  ctx.font = '13px ' + FONT; ctx.fillText('Силы', 20, 54);
  ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(60, 44, 140, 10);
  ctx.fillStyle = player.tired ? '#b84a4a' : '#6fb7ff'; ctx.fillRect(60, 44, 140 * player.stamina / 100, 10);
  const prog = clamp(player.x / (L.LEN - 300), 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(W - 220, 24, 200, 6);
  ctx.fillStyle = '#ffd890'; ctx.fillRect(W - 220, 24, 200 * prog, 6);
  ctx.fillStyle = 'rgba(220,220,235,.8)'; ctx.textAlign = 'right'; ctx.fillText('до выхода', W - 20, 48);
  if (now < L.cpMsg) { ctx.textAlign = 'center'; ctx.fillStyle = '#9fe0a0'; ctx.font = 'bold 18px ' + FONT; ctx.fillText('Точка сохранения', W / 2, 80); }
  if (!dlg && now - L.startAt < 9000 && L.cp === 0 && state === 'l1') {
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(220,220,235,.75)'; ctx.font = '14px ' + FONT;
    ctx.fillText(TXT('A/D — идти · Shift — бежать · Пробел — прыжок · S — спрыгнуть вниз', '◀ ▶ — идти · БЕГ — включить бег · ⤒ — прыжок · ▼ — спрыгнуть'), W / 2, isTouch ? 150 : H - 20);
  }
  if (state === 'dead') {
    const k = clamp((now - deadAt) / 900, 0, 1);
    ctx.fillStyle = 'rgba(90,0,0,' + (0.65 * k) + ')'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,220,220,' + k + ')';
    ctx.font = 'bold 54px ' + FONT; ctx.fillText('ТЕБЯ ПОЙМАЛИ', W / 2, H / 2 - 10);
    ctx.font = '18px ' + FONT; ctx.fillText(TXT('Enter — попробовать снова · Esc — меню', 'Коснись экрана — попробовать снова'), W / 2, H / 2 + 30);
  }
}

const dk = document.createElement('canvas'); dk.width = W; dk.height = H;
const dc = dk.getContext('2d');
function darkness(alpha, holes, color = '2,3,10') {
  dc.globalCompositeOperation = 'source-over'; dc.clearRect(0, 0, W, H);
  dc.fillStyle = 'rgba(' + color + ',' + alpha + ')'; dc.fillRect(0, 0, W, H);
  dc.globalCompositeOperation = 'destination-out';
  for (const h of holes) {
    if (h.a <= 0) continue;
    const g = dc.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r);
    g.addColorStop(0, 'rgba(0,0,0,' + h.a + ')'); g.addColorStop(0.55, 'rgba(0,0,0,' + (h.a * 0.6) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dc.fillStyle = g; dc.fillRect(h.x - h.r, h.y - h.r, h.r * 2, h.r * 2);
  }
  dc.globalCompositeOperation = 'source-over';
  ctx.drawImage(dk, 0, 0);
}

/* ============================================================
   УРОВЕНЬ 2 — ГОРОД
   ============================================================ */
const SKINS = ['#f2c9a5', '#d9a47c', '#b97f5a', '#f5d5b8', '#8d5a3b'];
const SHIRTS = ['#d9534f', '#f0ad4e', '#5cb85c', '#5bc0de', '#8e6cc9', '#e07bb0', '#3b7dd8', '#c9a227', '#ffffff', '#4a4a4a'];
const PANTS = ['#2a2b35', '#3d4a6b', '#5a4a3a', '#222222', '#6b6b6b'];
const HAIRS = ['#2b1a10', '#111111', '#6b4423', '#c9a55c', '#8a8a8a', '#a0522d'];

function buildL2() {
  const LEN = 3600, R = rng(21);
  const solids = [{ x: -600, y: GROUND, w: LEN + 1200, h: 200, kind: 'ground' }];
  const names = ['КАФЕ', 'АПТЕКА', 'ХЛЕБ', 'ЦВЕТЫ', 'КНИГИ', 'ОБУВЬ', 'ТЕЛЕФОНЫ', 'ЧАСЫ', 'ФРУКТЫ'];
  const cols = ['#d98c6a', '#7fa7c9', '#e0c27a', '#9cc59a', '#c79ac9', '#e5a0a0', '#8fb7b0', '#d6b38a'];
  const shops = []; let x = 0, i = 0;
  while (x < 3100) {
    const w = 300 + Math.floor(R() * 140);
    shops.push({ x, w, h: 250 + Math.floor(R() * 90), col: cols[i % cols.length], aw: cols[(i + 3) % cols.length], name: names[i % names.length] });
    x += w; i++;
  }
  const work = { x, w: LEN - x + 200, h: 300 };
  const far = [];
  const pastel = ['#c9d6e8', '#e3cfc0', '#bcd0c4', '#d9c6d9', '#e8dfc0', '#c4c9dc'];
  for (let fx = -200; fx < LEN * 0.45 + W + 200; fx += 70 + Math.floor(R() * 80)) far.push({ x: fx, w: 80 + Math.floor(R() * 80), h: 300 + Math.floor(R() * 120), col: pastel[Math.floor(R() * pastel.length)] });
  const trees = [];
  for (let tx = 250; tx < LEN - 300; tx += 420 + Math.floor(R() * 200)) trees.push(tx);
  const npcs = [];
  for (let k = 0; k < 17; k++) {
    const nx = 250 + R() * 2900;
    npcs.push(makeBody(nx, {
      sp: 0.5 + R() * 0.7, tx: nx, wait: Math.floor(R() * 120), facing: R() < .5 ? -1 : 1,
      emo: R() < 0.45 ? 'smile' : 'neutral',
      look: { skin: SKINS[Math.floor(R() * SKINS.length)], shirt: SHIRTS[Math.floor(R() * SHIRTS.length)], pants: PANTS[Math.floor(R() * PANTS.length)], hair: HAIRS[Math.floor(R() * HAIRS.length)], hairStyle: ['short', 'long', 'short', 'bald', 'cap'][Math.floor(R() * 5)] },
    }));
  }
  const cars = [
    { x: 200, v: 4.2, col: '#c0392b' }, { x: 1400, v: 3.4, col: '#2c6fbb' },
    { x: 900, v: -3.8, col: '#e6b422' }, { x: 2300, v: -4.5, col: '#ececec' },
  ];
  const clouds = [];
  for (let k = 0; k < 7; k++) clouds.push({ x: R() * (W + 300), y: 40 + R() * 90, s: 0.6 + R() * 0.8 });
  return { kind: 2, LEN, solids, shops, work, far, trees, npcs, cars, clouds, phoned: false, stared: false, busy: false, doorX: x + 300, startAt: now };
}

function startL2() {
  resetScripts();
  lvl = buildL2();
  player = makePlayer(120);
  state = 'l2';
  cam = 0;
  Snd.droneStart('city');
  fade = 1; fadeTarget = 0;
  l2Intro();
}

async function l2Intro() {
  await wait(500);
  await say('', 'УРОВЕНЬ 2. Обычный город. Обычный день. Люди спешат по делам.');
  player.emo = 'smile';
  await say('Ты', 'Нормальные люди... Солнце... Значит, ночь была просто кошмаром?');
  player.emo = 'neutral';
  await say('Ты', 'Ладно. Сегодня мне нужно найти работу.');
}

async function phoneScript() {
  lvl.busy = true; player.vx = 0;
  Snd.buzz();
  await wait(900);
  phoneMsg = { from: 'Неизвестный номер', text: 'За тобой охотятся охотники.', time: '07:41' };
  player.emo = 'think';
  await wait(1200);
  await say('Ты', 'Что?.. Какие ещё охотники?');
  player.emo = 'fear';
  await say('Ты', 'Это из-за той ночи?..');
  player.emo = 'think';
  await say('Ты', 'Наверное, кто-то шутит. Не буду об этом думать. Пойду на работу.');
  phoneMsg = null; player.emo = 'neutral'; lvl.busy = false;
}

function updateL2() {
  const L = lvl;
  for (const c of L.clouds) { c.x -= c.s * 0.3; if (c.x < -200) c.x = W + 150; }
  for (const c of L.cars) {
    c.x += c.v;
    if (c.v > 0 && c.x > cam + W + 400) c.x = cam - 300 - Math.random() * 300;
    if (c.v < 0 && c.x < cam - 400) c.x = cam + W + 300 + Math.random() * 300;
  }
  if (Math.random() < 0.004 && !L.phoned) Snd.chirp();
  for (const n of L.npcs) {
    if (n.wait > 0) { n.wait--; n.vx = 0; }
    else {
      const d = n.tx - n.x;
      if (Math.abs(d) < 3) { n.wait = 60 + Math.floor(Math.random() * 200); n.tx = clamp(n.x + (Math.random() - .5) * 600, 120, 3050); }
      else { n.vx = Math.sign(d) * n.sp; n.x += n.vx; n.facing = Math.sign(d); n.phase += n.sp * 0.075; }
    }
    n.onGround = true;
    if (L.phoned && Math.abs(n.x - player.x) < 190) { n.wait = Math.max(n.wait, 30); n.vx = 0; n.facing = Math.sign(player.x - n.x) || 1; n.emo = 'neutral'; }
  }
  if (state !== 'l2' || dlg || L.busy) { camFollow(L.LEN); return; }

  updatePlayer(player, L.solids, 0, L.LEN - 60);

  if (!L.phoned && player.x > 1000) { L.phoned = true; phoneScript(); }
  if (L.phoned && !L.stared && player.x > 2100) {
    L.stared = true; player.emo = 'think';
    player.bubble = { text: 'Почему они все так на меня смотрят?..', until: now + 2600 };
    setTimeout(() => { if (state === 'l2' && player.emo === 'think') player.emo = 'neutral'; }, 2600);
  }
  if (Math.abs(player.x + 14 - L.doorX) < 50 && K.act()) { L.busy = true; enterShop(); }
  camFollow(L.LEN);
}

function drawStore(s) {
  const top = GROUND - s.h;
  ctx.fillStyle = s.col; ctx.fillRect(s.x, top, s.w - 6, s.h);
  ctx.fillStyle = shade(s.col, 0.85); ctx.fillRect(s.x, top, s.w - 6, 10);
  for (let wy = top + 24; wy < GROUND - 170; wy += 56) {
    for (let wx = s.x + 22; wx < s.x + s.w - 50; wx += 64) {
      ctx.fillStyle = '#f4f4f4'; ctx.fillRect(wx - 3, wy - 3, 38, 44);
      ctx.fillStyle = '#bcdcf2'; ctx.fillRect(wx, wy, 32, 38);
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(wx + 3, wy + 3, 8, 32);
    }
  }
  const gw = s.w - 130;
  ctx.fillStyle = '#9fc9e3'; ctx.fillRect(s.x + 20, GROUND - 110, gw, 92);
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath(); ctx.moveTo(s.x + 40, GROUND - 110); ctx.lineTo(s.x + 70, GROUND - 110); ctx.lineTo(s.x + 30, GROUND - 18); ctx.lineTo(s.x + 20, GROUND - 18); ctx.fill();
  ctx.fillStyle = '#5a4030'; ctx.fillRect(s.x + s.w - 95, GROUND - 112, 52, 112);
  ctx.fillStyle = '#d8b060'; ctx.fillRect(s.x + s.w - 52, GROUND - 60, 4, 10);
  for (let ax = s.x + 10, k = 0; ax < s.x + s.w - 16; ax += 24, k++) {
    ctx.fillStyle = k % 2 ? '#ffffff' : s.aw;
    ctx.beginPath(); ctx.moveTo(ax, GROUND - 145); ctx.lineTo(ax + 24, GROUND - 145); ctx.lineTo(ax + 24, GROUND - 126);
    ctx.arc(ax + 12, GROUND - 126, 12, 0, Math.PI); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#fffaf0'; rr(ctx, s.x + s.w / 2 - 75, GROUND - 185, 150, 32, 6); ctx.fill();
  ctx.fillStyle = '#333'; ctx.font = 'bold 17px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(s.name, s.x + s.w / 2, GROUND - 168);
}

function drawL2() {
  const L = lvl, cx = Math.round(cam);
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#7fbbe8'); g.addColorStop(1, '#e3f2fb');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.shadowColor = '#fff3b0'; ctx.shadowBlur = 50; ctx.fillStyle = '#fff4c2';
  ctx.beginPath(); ctx.arc(820 - cam * 0.02, 80, 34, 0, 7); ctx.fill(); ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  for (const c of L.clouds) {
    ctx.beginPath(); ctx.arc(c.x, c.y, 22, 0, 7); ctx.arc(c.x + 26, c.y - 10, 28, 0, 7); ctx.arc(c.x + 56, c.y, 22, 0, 7); ctx.fill();
  }
  for (const b of L.far) {
    const x = b.x - cam * 0.45; if (x > W || x + b.w < 0) continue;
    ctx.fillStyle = b.col; ctx.fillRect(x, GROUND - b.h, b.w, b.h);
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    for (let wy = GROUND - b.h + 18; wy < GROUND - 60; wy += 30) for (let wx = x + 10; wx < x + b.w - 14; wx += 22) ctx.fillRect(wx, wy, 10, 14);
  }

  ctx.save(); ctx.translate(-cx, 0);
  for (const s of L.shops) if (s.x < cx + W && s.x + s.w > cx) drawStore(s);
  // рабочий магазин
  const wk = L.work;
  if (wk.x < cx + W) {
    ctx.fillStyle = '#6f7d8c'; ctx.fillRect(wk.x, GROUND - wk.h, wk.w, wk.h);
    ctx.fillStyle = '#58636f'; ctx.fillRect(wk.x, GROUND - wk.h, wk.w, 12);
    ctx.fillStyle = '#1d2530'; rr(ctx, wk.x + 60, GROUND - 210, 330, 44, 6); ctx.fill();
    ctx.fillStyle = '#ffd35c'; ctx.font = 'bold 22px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('МАГАЗИН «КЛЕЙМОРАН»', wk.x + 225, GROUND - 188);
    ctx.fillStyle = '#a9cbe0'; ctx.fillRect(wk.x + 30, GROUND - 120, 240, 100);
    ctx.fillStyle = '#fff'; ctx.fillRect(wk.x + 90, GROUND - 106, 120, 70);
    ctx.fillStyle = '#c0392b'; ctx.font = 'bold 13px ' + FONT;
    ctx.fillText('ТРЕБУЕТСЯ', wk.x + 150, GROUND - 86); ctx.fillText('ПРОДАВЕЦ', wk.x + 150, GROUND - 68);
    ctx.fillStyle = '#555'; ctx.font = '10px ' + FONT; ctx.fillText('зарплата высокая', wk.x + 150, GROUND - 50);
    ctx.fillStyle = '#3d2a1e'; ctx.fillRect(L.doorX - 28, GROUND - 120, 56, 120);
    ctx.fillStyle = '#c9a24a'; ctx.fillRect(L.doorX + 16, GROUND - 64, 4, 12);
  }
  // деревья
  for (const tx of L.trees) {
    if (tx < cx - 100 || tx > cx + W + 100) continue;
    ctx.fillStyle = '#6b4a2b'; ctx.fillRect(tx - 6, GROUND - 120, 12, 120);
    ctx.fillStyle = '#4f9a4a';
    ctx.beginPath(); ctx.arc(tx, GROUND - 150, 42, 0, 7); ctx.arc(tx - 30, GROUND - 128, 28, 0, 7); ctx.arc(tx + 30, GROUND - 128, 28, 0, 7); ctx.fill();
  }
  // тротуар
  ctx.fillStyle = '#c9c6c0'; ctx.fillRect(cx - 10, GROUND, W + 20, 20);
  ctx.strokeStyle = '#b3afa8'; ctx.lineWidth = 1;
  ctx.beginPath(); for (let k = Math.floor(cx / 40) * 40; k < cx + W + 40; k += 40) { ctx.moveTo(k, GROUND); ctx.lineTo(k - 6, GROUND + 20); } ctx.stroke();
  ctx.fillStyle = '#8f8b85'; ctx.fillRect(cx - 10, GROUND + 20, W + 20, 5);

  for (const n of L.npcs) if (n.x > cx - 60 && n.x < cx + W + 60) drawBody(n, { moving: Math.abs(n.vx) > 0.1, air: false });
  drawBody(player);
  // дорога
  ctx.fillStyle = '#4a4d55'; ctx.fillRect(cx - 10, GROUND + 25, W + 20, H - GROUND - 25);
  ctx.fillStyle = '#e8e8e8'; for (let k = Math.floor(cx / 80) * 80; k < cx + W + 80; k += 80) ctx.fillRect(k, GROUND + 52, 40, 4);
  for (const c of L.cars) {
    if (c.x < cx - 200 || c.x > cx + W + 200) continue;
    const y = c.v > 0 ? GROUND + 30 : GROUND + 44;
    ctx.fillStyle = c.col; rr(ctx, c.x, y + 10, 120, 26, 6); ctx.fill();
    rr(ctx, c.x + 25, y - 6, 65, 20, 6); ctx.fill();
    ctx.fillStyle = '#bfe3f7'; ctx.fillRect(c.x + 32, y - 2, 24, 12); ctx.fillRect(c.x + 60, y - 2, 24, 12);
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(c.x + 25, y + 36, 9, 0, 7); ctx.arc(c.x + 95, y + 36, 9, 0, 7); ctx.fill();
  }
  drawBubble(player);
  if (Math.abs(player.x + 14 - L.doorX) < 50 && !L.busy && !dlg) {
    ctx.fillStyle = 'rgba(0,0,0,.7)'; rr(ctx, L.doorX - 80, GROUND - 160, 160, 30, 8); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 15px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TXT('E — войти', 'ДЕЙСТ. — войти'), L.doorX, GROUND - 145);
  }
  ctx.restore();

  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(30,40,60,.85)'; ctx.font = 'bold 15px ' + FONT;
  ctx.fillText('УРОВЕНЬ 2 · ГОРОД', 20, 30);
  ctx.font = '14px ' + FONT;
  ctx.fillText(L.phoned ? 'Цель: найди магазин, где ищут продавца →' : 'Цель: иди искать работу →', 20, 52);
  if (phoneMsg) drawPhone();
}

function drawPhone() {
  const x = 700, y = 150;
  ctx.fillStyle = '#111'; rr(ctx, x, y, 210, 330, 24); ctx.fill();
  ctx.fillStyle = '#f2f2f5'; rr(ctx, x + 10, y + 26, 190, 280, 10); ctx.fill();
  ctx.fillStyle = '#222'; rr(ctx, x + 80, y + 10, 50, 8, 4); ctx.fill();
  ctx.fillStyle = '#ddd'; ctx.fillRect(x + 10, y + 26, 190, 44);
  ctx.fillStyle = '#333'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 13px ' + FONT; ctx.fillText(phoneMsg.from, x + 105, y + 42);
  ctx.font = '11px ' + FONT; ctx.fillStyle = '#777'; ctx.fillText('сегодня, ' + phoneMsg.time, x + 105, y + 58);
  ctx.font = '15px ' + FONT;
  const lines = wrap(ctx, phoneMsg.text, 140);
  ctx.fillStyle = '#ffffff'; rr(ctx, x + 22, y + 90, 160, lines.length * 20 + 18, 12); ctx.fill();
  ctx.strokeStyle = '#ccc'; ctx.stroke();
  ctx.fillStyle = '#b01818'; ctx.textAlign = 'left';
  lines.forEach((l, i) => ctx.fillText(l, x + 32, y + 108 + i * 20));
}

/* ============================================================
   МАГАЗИН — ПОДПИСЬ — РАЗОБЛАЧЕНИЕ
   ============================================================ */
function setupShop() {
  const p = (x, look, facing, name) => ({ x, y: GROUND, facing, emo: 'neutral', laugh: false, name, look });
  shop = {
    dark: false, red: false,
    people: [
      p(270, { skin: '#f5d5b8', shirt: '#c0392b', pants: '#2a2b35', hair: '#6b4423', hairStyle: 'long' }, 1, 'Продавщица'),
      p(665, { skin: '#e0b48f', shirt: '#2f2f3a', pants: '#1d1d24', hair: '#555555', hairStyle: 'short' }, -1, 'Хозяин'),
      p(840, { skin: '#c99272', shirt: '#2b4a6b', pants: '#222222', hair: '#111111', hairStyle: 'cap' }, -1, 'Охранник'),
      p(910, { skin: '#f2c9a5', shirt: '#5cb85c', pants: '#3d4a6b', hair: '#c9a55c', hairStyle: 'short' }, -1, 'Кассир'),
    ],
    goods: [],
  };
  const R = rng(5), cols = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#9b59b6', '#e67e22', '#ecf0f1'];
  for (let row = 0; row < 3; row++) for (let k = 0; k < 9; k++) shop.goods.push({ x: 40 + k * 22, y: 200 + row * 70, h: 20 + Math.floor(R() * 26), c: cols[Math.floor(R() * cols.length)] });
  player = makePlayer(40); player.onGround = true;
}

async function enterShop() {
  await fadeOut();
  setupShop();
  state = 'shop';
  Snd.droneStop();
  await fadeIn();
  // заходит
  await waitUntil(() => {
    player.vx = 2.4; player.x += player.vx; player.phase += 0.18;
    if (Math.floor(player.phase / Math.PI) !== Math.floor((player.phase - 0.18) / Math.PI)) Snd.step();
    if (player.x >= 455) { player.vx = 0; return true; }
    return false;
  });
  const boss = shop.people[1], girl = shop.people[0], guard = shop.people[2], cashier = shop.people[3];
  girl.facing = 1;
  boss.emo = 'smile';
  await say('Хозяин', 'О, новенький? Ты насчёт работы?');
  player.emo = 'smile';
  await say('Ты', 'Да. Я видел объявление — вам нужен продавец.');
  cashier.emo = 'smile'; girl.emo = 'smile';
  await say('Хозяин', 'Отлично! Работа простая, зарплата хорошая. Ну что, согласен?');
  const ch = await choose(['Согласен', 'Мне надо подумать...']);
  if (ch === 1) {
    boss.emo = 'neutral';
    await say('Хозяин', 'Думать некогда. Все соглашаются.');
    await choose(['...Ладно. Согласен.']);
  }
  player.emo = 'neutral'; boss.emo = 'smile';
  await say('Хозяин', 'Тогда распишись вот здесь. В этой тетради.');
  notebook = { p: 0, signing: false, done: false };
  await waitUntil(() => notebook && notebook.done);
  await wait(900);
  notebook = null;

  // всё меняется
  Snd.droneStart('red');
  for (let i = 0; i < 9; i++) { shop.dark = !shop.dark; Snd.flicker(); await wait(110 + Math.random() * 200); }
  shop.dark = false; shop.red = true;
  for (const pp of shop.people) { pp.emo = 'grin'; pp.laugh = true; pp.facing = pp.x < player.x ? 1 : -1; }
  player.emo = 'fear';
  Snd.crowdLaugh();
  await wait(2600);
  await say('Хозяин', 'ХА-ХА-ХА!.. А кто тебе дал эту тетрадь, а?', { evil: true });
  await say('Продавщица', 'Маленький мальчик...', { evil: true });
  await say('Хозяин', 'Ты проиграл.', { evil: true });
  player.emo = 'panic';
  await say('Хозяин', 'Теперь за тобой охотятся топ-люди. За твою голову — 100 миллионов долларов.', { evil: true });
  await say('Охранник', 'Если доживёшь до утра — эти 100 миллионов получишь ты сам.', { evil: true });
  await say('Кассир', 'А если не доживёшь — их получит тот, кто тебя убьёт. Хи-хи-хи...', { evil: true });
  await say('Хозяин', 'У тебя 24 часа. Выживи. Что бы ни случилось. Игра началась.', { evil: true });
  Snd.crowdLaugh(1.2);
  await wait(1800);
  await fadeOut();
  finalScript();
}

function updateShop() {
  if (notebook && !notebook.done) {
    if (!notebook.signing && K.act()) { notebook.signing = true; Snd.scribble(); clearPressed(); }
    if (notebook.signing) { notebook.p += 0.018; if (notebook.p >= 1) { notebook.p = 1; notebook.done = true; } }
  }
}

function drawShop() {
  let g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, '#efe5cf'); g.addColorStop(1, '#d9ccb0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, GROUND);
  // плитка
  for (let y = GROUND, r = 0; y < H; y += 20, r++) for (let x = (r % 2) * 20 - 20; x < W; x += 40) {
    ctx.fillStyle = '#cbbfa6'; ctx.fillRect(x, y, 20, 20);
    ctx.fillStyle = '#b5a98f'; ctx.fillRect(x + 20, y, 20, 20);
  }
  // полки
  ctx.fillStyle = '#8a6a48'; ctx.fillRect(30, 170, 210, 10); ctx.fillRect(30, 240, 210, 10); ctx.fillRect(30, 310, 210, 10); ctx.fillRect(30, 380, 210, 10);
  for (const it of shop.goods) { ctx.fillStyle = it.c; ctx.fillRect(it.x, it.y + 40 - it.h, 16, it.h); }
  // окно
  ctx.fillStyle = shop.red ? '#2a1010' : '#bfe3f7'; ctx.fillRect(330, 120, 180, 150);
  ctx.strokeStyle = '#8a6a48'; ctx.lineWidth = 6; ctx.strokeRect(330, 120, 180, 150);
  ctx.beginPath(); ctx.moveTo(420, 120); ctx.lineTo(420, 270); ctx.stroke();
  // табличка
  ctx.fillStyle = '#1d2530'; rr(ctx, 600, 90, 220, 40, 6); ctx.fill();
  ctx.fillStyle = shop.red ? '#ff3b3b' : '#ffd35c'; ctx.font = 'bold 18px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(shop.red ? 'ИГРА НАЧАЛАСЬ' : 'КЛЕЙМОРАН', 710, 110);
  // лампы
  for (const lx of [200, 480, 760]) {
    ctx.fillStyle = '#555'; ctx.fillRect(lx - 1, 0, 2, 40);
    ctx.fillStyle = shop.dark ? '#333' : '#fff6d0'; ctx.beginPath(); ctx.arc(lx, 46, 10, 0, 7); ctx.fill();
  }
  // люди (хозяин за прилавком)
  for (const pp of shop.people) {
    drawPerson(ctx, Object.assign({ x: pp.x, y: pp.y, facing: pp.facing, emo: pp.emo, laugh: pp.laugh, tremble: pp.laugh ? 0.6 : 0, scale: 1.4 }, pp.look));
  }
  // прилавок
  ctx.fillStyle = '#7a5235'; ctx.fillRect(570, GROUND - 58, 190, 58);
  ctx.fillStyle = '#94673f'; ctx.fillRect(562, GROUND - 64, 206, 10);
  ctx.fillStyle = '#3a3a44'; ctx.fillRect(710, GROUND - 90, 44, 28);
  ctx.fillStyle = '#9ad'; ctx.fillRect(716, GROUND - 86, 32, 12);
  ctx.fillStyle = shop.red ? '#5a0a0a' : '#2c3e50'; ctx.save(); ctx.translate(590, GROUND - 68); ctx.rotate(-0.08); ctx.fillRect(0, 0, 44, 6); ctx.restore();
  drawBody(player, { tremble: player.emo === 'panic' ? 1.4 : player.emo === 'fear' ? 0.7 : 0, moving: player.vx > 0, air: false, scale: 1.4 });

  if (shop.dark) { ctx.fillStyle = 'rgba(0,0,0,.88)'; ctx.fillRect(0, 0, W, H); }
  if (shop.red) {
    const holes = shop.people.map(pp => ({ x: pp.x + pp.facing * 6, y: GROUND - 105, r: 140, a: 0.9 }));
    holes.push({ x: player.x + 14, y: GROUND - 95, r: 150, a: 0.9 });
    darkness(0.75, holes, '20,0,0');
    ctx.fillStyle = 'rgba(160,0,0,' + (0.12 + Math.sin(T * 0.08) * 0.05) + ')'; ctx.fillRect(0, 0, W, H);
  }
}

function drawNotebook() {
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, H);
  const x = 250, y = 110, w = 460, h = 330;
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(-0.02); ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = '#fbf7ea'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#b9d3ea'; ctx.lineWidth = 1;
  for (let ly = 60; ly < h; ly += 26) { ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(w, ly); ctx.stroke(); }
  ctx.strokeStyle = '#e8a0a0'; ctx.beginPath(); ctx.moveTo(50, 0); ctx.lineTo(50, h); ctx.stroke();
  ctx.fillStyle = '#222'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 22px Georgia, serif'; ctx.fillText('ДОГОВОР', 170, 40);
  ctx.font = '17px Georgia, serif';
  ctx.fillText('Я соглашаюсь работать продавцом.', 62, 80);
  ctx.fillText('Я соглашаюсь на условия ИГРЫ.', 62, 106);
  ctx.fillStyle = 'rgba(120,0,0,.28)'; ctx.font = 'italic 13px Georgia, serif';
  ctx.fillText('правила знают все, кроме тебя', 62, 132);
  ctx.fillText('ставка: 100 000 000 $ · до рассвета', 62, 158);
  ctx.fillStyle = '#222'; ctx.font = '17px Georgia, serif';
  ctx.fillText('Подпись: ______________________', 62, 262);
  if (notebook.p > 0) {
    ctx.strokeStyle = '#1b2f7a'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.beginPath();
    const n = Math.floor(notebook.p * 120);
    for (let i = 0; i <= n; i++) {
      const t = i / 120, sx = 150 + t * 190 + Math.sin(t * 40) * 10, sy = 252 - Math.abs(Math.sin(t * 22)) * 18 + t * 6;
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
  }
  ctx.restore();
  if (!notebook.signing) {
    ctx.fillStyle = '#fff'; ctx.font = 'bold 18px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText(TXT('E — поставить подпись', 'Коснись тетради — поставить подпись'), W / 2, 480);
  }
}

/* ============================================================
   ФИНАЛ — ОН ДУМАЕТ И БОИТСЯ
   ============================================================ */
async function finalScript() {
  state = 'final';
  fin = { sec: 24 * 3600, full: '', shown: 0, emo: 'fear', end: false, nextLaugh: now + 3500 };
  await fadeIn();
  const lines = [
    ['think', 'Что я подписал?..'],
    ['fear', 'Сто миллионов... или смерть.'],
    ['think', 'Они все были заодно. С самого начала.'],
    ['fear', 'Кто они — «топ-люди»? Где они сейчас?'],
    ['think', 'Мне нужно дожить до утра. Любой ценой.'],
  ];
  for (const [emo, text] of lines) {
    fin.emo = emo; fin.full = text; fin.shown = 0;
    await waitUntil(() => fin.shown >= fin.full.length);
    await wait(1500);
  }
  fin.emo = 'fear'; fin.end = true;
}

function updateFinal() {
  if (!fin) return;
  if (T % 60 === 0 && fin.sec > 0) fin.sec--;
  fin.shown = Math.min(fin.full.length, fin.shown + 0.6);
  if (now > fin.nextLaugh) { Snd.laugh(8, 120 + Math.random() * 150, 0.05); fin.nextLaugh = now + 3500 + Math.random() * 3000; }
}

function drawFinal() {
  const pulse = 0.5 + 0.5 * Math.sin(T * 0.05);
  const g = ctx.createRadialGradient(330, 260, 40, 480, 270, 600);
  g.addColorStop(0, '#3d0707'); g.addColorStop(1, '#070000');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // хохочущие тени
  const ghost = { skin: '#3a1515', shirt: '#1a0505', pants: '#100303', hair: '#0a0000', hairStyle: 'short' };
  [[650, 560, 2.4, -1], [840, 600, 2.8, -1], [110, 640, 2.6, 1], [960, 520, 2.0, -1], [540, 700, 3, -1]].forEach(([x, y, s, f], i) => {
    drawPerson(ctx, Object.assign({}, ghost, { x, y, scale: s, facing: f, emo: 'grin', laugh: true, alpha: 0.35 + 0.15 * Math.sin(T * 0.04 + i), hairStyle: HAIR_STYLES[i % 4] }));
  });
  // герой крупно
  drawPerson(ctx, Object.assign({}, LOOK_PLAYER, { x: 300, y: 612, scale: 4.5, facing: 1, emo: fin.emo, tremble: fin.emo === 'fear' ? 1.6 : 0.6 }));
  // виньетка
  const v = ctx.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 600);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.85)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // таймер
  const hh = String(Math.floor(fin.sec / 3600)).padStart(2, '0'), mm = String(Math.floor(fin.sec / 60) % 60).padStart(2, '0'), ss = String(fin.sec % 60).padStart(2, '0');
  ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,80,80,' + (0.7 + pulse * 0.3) + ')'; ctx.font = 'bold 56px Consolas, monospace';
  ctx.fillText(hh + ':' + mm + ':' + ss, W - 30, 70);
  ctx.font = 'bold 14px ' + FONT; ctx.fillStyle = 'rgba(255,200,200,.8)';
  ctx.fillText('ОСТАЛОСЬ ДО КОНЦА ИГРЫ', W - 32, 92);
  ctx.fillText('НАГРАДА: 100 000 000 $', W - 32, 114);
  // мысли
  if (fin.full) {
    const bx = 520, by = 250, bw = 390, bh = 90;
    ctx.fillStyle = 'rgba(255,255,255,.93)';
    ctx.beginPath(); ctx.arc(440, 250, 8, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(470, 272, 12, 0, 7); ctx.fill();
    rr(ctx, bx, by, bw, bh, 40); ctx.fill();
    ctx.fillStyle = '#1a0a0a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'italic 19px ' + FONT;
    const lines = wrap(ctx, fin.full.slice(0, Math.floor(fin.shown)), bw - 50);
    lines.forEach((l, i) => ctx.fillText(l, bx + bw / 2, by + bh / 2 + (i - (lines.length - 1) / 2) * 24));
  }
  if (fin.end) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ff4b4b'; ctx.font = 'bold 30px ' + FONT; ctx.fillText('КОНЕЦ 2 УРОВНЯ', 700, 420);
    ctx.fillStyle = 'rgba(255,220,220,.85)'; ctx.font = '18px ' + FONT; ctx.fillText('Продолжение следует… Ночь только начинается.', 700, 450);
    ctx.font = '14px ' + FONT; ctx.fillText(TXT('Enter — в меню', 'Коснись экрана — в меню'), 700, 480);
  }
}

/* ============================================================
   МЕНЮ
   ============================================================ */
let menuSel = 0;
const menuEyes = [];
for (let i = 0; i < 9; i++) menuEyes.push({ x: 60 + Math.random() * (W - 120), y: 380 + Math.random() * 120, next: Math.random() * 3000, open: true });
function menuItems() {
  return ['Новая игра — Уровень 1', 'Уровень 2 — Город', 'Голос персонажей: ' + (voiceOn ? 'вкл' : 'выкл')];
}
function goMenu() {
  resetScripts(); state = 'menu'; fin = null; shop = null;
  Snd.droneStart('night'); fade = 1; fadeTarget = 0;
}
function updateMenu() {
  const n = menuItems().length;
  if (pressed.ArrowUp || pressed.KeyW) { menuSel = (menuSel + n - 1) % n; Snd.select(); }
  if (pressed.ArrowDown || pressed.KeyS) { menuSel = (menuSel + 1) % n; Snd.select(); }
  if (pressed.Enter || pressed.Space || pressed.KeyE) {
    if (menuSel === 0) startL1(0);
    else if (menuSel === 1) startL2();
    else { voiceOn = !voiceOn; Snd.select(); if (voiceOn) speak('Голос включён', 0.4, 0.9); }
  }
  for (const e of menuEyes) if (now > e.next) { e.open = !e.open; e.next = now + (e.open ? 1500 + Math.random() * 4000 : 120 + Math.random() * 200); if (e.open && Math.random() < .3) { e.x = 60 + Math.random() * (W - 120); e.y = 380 + Math.random() * 120; } }
}
function drawMenu() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#050509'); g.addColorStop(1, '#1a0a0c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = 10; ctx.fillStyle = '#e8ecff';
  for (const e of menuEyes) if (e.open) { ctx.beginPath(); ctx.arc(e.x, e.y, 2.4, 0, 7); ctx.arc(e.x + 11, e.y, 2.4, 0, 7); ctx.fill(); }
  ctx.restore();
  // герой в луче света
  const lg = ctx.createRadialGradient(W / 2, 470, 10, W / 2, 470, 140);
  lg.addColorStop(0, 'rgba(255,230,180,.25)'); lg.addColorStop(1, 'rgba(255,230,180,0)');
  ctx.fillStyle = lg; ctx.fillRect(W / 2 - 160, 330, 320, 210);
  drawPerson(ctx, Object.assign({}, LOOK_PLAYER, { x: W / 2 - 30, y: 532, scale: 1, facing: 1, emo: 'fear', tremble: 0.5 }));
  // название
  const fl = Math.random() < 0.03 ? 0.4 : 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.save(); ctx.shadowColor = '#ff1a1a'; ctx.shadowBlur = 28 * fl;
  ctx.fillStyle = 'rgba(230,30,30,' + fl + ')'; ctx.font = "bold 64px Impact, 'Segoe UI', Arial";
  ctx.fillText('СОЛДАТЫ КЛЕЙМОРАН', W / 2, 150); ctx.restore();
  ctx.fillStyle = 'rgba(220,200,200,.7)'; ctx.font = '17px ' + FONT;
  ctx.fillText('Выживи до утра. Ставка — 100 миллионов.', W / 2, 190);
  menuItems().forEach((t, i) => {
    const y = 270 + i * 48, sel = i === menuSel;
    ctx.fillStyle = sel ? 'rgba(200,30,30,.35)' : 'rgba(255,255,255,.04)';
    rr(ctx, W / 2 - 200, y - 22, 400, 38, 8); ctx.fill();
    ctx.fillStyle = sel ? '#fff' : 'rgba(220,220,230,.7)'; ctx.font = (sel ? 'bold ' : '') + '19px ' + FONT;
    ctx.fillText(t, W / 2, y + 4);
  });
  ctx.fillStyle = 'rgba(200,200,210,.5)'; ctx.font = '13px ' + FONT;
  ctx.fillText(TXT('↑ ↓ — выбор · Enter — начать · Esc — выход в меню во время игры', 'Коснись пункта, чтобы начать · играй горизонтально'), W / 2, 408);
}

/* ============================================================
   ДИАЛОГОВОЕ ОКНО
   ============================================================ */
function drawDialog() {
  if (!dlg) return;
  const evil = dlg.o && dlg.o.evil;
  const sx = evil ? (Math.random() - .5) * 3 : 0, sy = evil ? (Math.random() - .5) * 3 : 0;
  ctx.save(); ctx.translate(sx, sy);
  const x = 40, y = 18, w = W - 80;
  ctx.font = '19px ' + FONT;
  const text = dlg.text.slice(0, Math.floor(dlg.shown));
  const lines = wrap(ctx, text, w - 40);
  const optH = dlg.opts ? dlg.opts.length * 32 + 6 : 0;
  const h = 46 + Math.max(1, lines.length) * 26 + optH;
  ctx.fillStyle = evil ? 'rgba(40,0,0,.9)' : 'rgba(8,8,14,.88)'; rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = evil ? '#b01818' : 'rgba(255,255,255,.25)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  if (dlg.speaker) {
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillStyle = dlg.speaker === 'Ты' ? '#7fc0ff' : evil ? '#ff5050' : '#ffcf70';
    ctx.fillText(dlg.speaker, x + 20, y + 28);
  }
  ctx.font = (dlg.speaker ? '' : 'italic ') + '19px ' + FONT;
  ctx.fillStyle = evil ? '#ffd0d0' : '#f2f2f2';
  lines.forEach((l, i) => ctx.fillText(l, x + 20, y + (dlg.speaker ? 56 : 36) + i * 26));
  if (dlg.opts) {
    dlg._rects = [];
    dlg.opts.forEach((o, i) => {
      const oy = y + h - optH + i * 32 + 6;
      dlg._rects.push({ x: x + 18 + sx, y: oy + sy - 4, w: 340, h: 34 });
      ctx.fillStyle = i === dlg.sel ? 'rgba(127,192,255,.25)' : 'rgba(255,255,255,.05)';
      rr(ctx, x + 18, oy, 340, 26, 6); ctx.fill();
      ctx.fillStyle = i === dlg.sel ? '#fff' : '#aaa'; ctx.font = '17px ' + FONT;
      ctx.fillText((i === dlg.sel ? '▶ ' : '   ') + o, x + 28, oy + 19);
    });
  } else if (dlg.shown >= dlg.text.length) {
    ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + 0.4 * Math.sin(T * 0.15)) + ')'; ctx.font = '13px ' + FONT; ctx.textAlign = 'right';
    ctx.fillText(TXT('Enter ▶', 'Коснись ▶'), x + w - 16, y + h - 12);
  }
  ctx.restore();
}

/* ============================================================
   ЦИКЛ ИГРЫ
   ============================================================ */
let ctrlHidden = null;
function step() {
  now += 1000 / 60; T++;
  const hide = state === 'menu' || state === 'final';
  if (hide !== ctrlHidden) { ctrlHidden = hide; document.body.classList.toggle('no-controls', hide); }
  for (let i = waiters.length - 1; i >= 0; i--) {
    const w = waiters[i];
    if (w.tok !== scriptToken) { waiters.splice(i, 1); continue; }
    if (w.cond()) { waiters.splice(i, 1); w.r(); }
  }
  if (fade < fadeTarget) fade = Math.min(fadeTarget, fade + 0.035);
  if (fade > fadeTarget) fade = Math.max(fadeTarget, fade - 0.035);

  if (pressed.Escape && state !== 'menu') { goMenu(); clearPressed(); return; }

  if (dlg) {
    dlg.shown = Math.min(dlg.text.length, dlg.shown + 0.9);
    if (dlg.opts) {
      if (pressed.ArrowUp || pressed.KeyW) dlg.sel = (dlg.sel + dlg.opts.length - 1) % dlg.opts.length;
      if (pressed.ArrowDown || pressed.KeyS) dlg.sel = (dlg.sel + 1) % dlg.opts.length;
    }
    if (K.ok()) {
      if (dlg.shown < dlg.text.length) dlg.shown = dlg.text.length;
      else { const d = dlg; dlg = null; d.r(d.opts ? d.sel : 0); }
      clearPressed();
    }
  }

  switch (state) {
    case 'menu': updateMenu(); break;
    case 'l1': updateL1(); break;
    case 'dead':
      updateL1();
      if (now - deadAt > 700 && (pressed.Enter || pressed.Space || pressed.KeyE)) startL1(lvl.cp);
      break;
    case 'l2': updateL2(); break;
    case 'shop': updateShop(); break;
    case 'final':
      updateFinal();
      if (fin && fin.end && (pressed.Enter || pressed.Space || pressed.KeyE)) goMenu();
      break;
  }
  clearPressed();
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  switch (state) {
    case 'menu': drawMenu(); break;
    case 'l1': case 'dead': drawL1(); break;
    case 'l2': drawL2(); break;
    case 'shop': drawShop(); if (notebook) drawNotebook(); break;
    case 'final': if (fin) drawFinal(); break;
  }
  drawDialog();
  if (fade > 0) { ctx.fillStyle = 'rgba(0,0,0,' + fade + ')'; ctx.fillRect(0, 0, W, H); }
}

let last = performance.now(), acc = 0;
function frame(t) {
  acc += Math.min(100, t - last); last = t;
  while (acc >= 1000 / 60) { step(); acc -= 1000 / 60; }
  draw();
  requestAnimationFrame(frame);
}
goMenu();
requestAnimationFrame(frame);

// для отладки
window.__game = { startL1, startL2, goMenu, get state() { return state; }, get player() { return player; }, enterShop: () => { lvl.busy = true; enterShop(); }, get lvl() { return lvl; }, finalScript };
