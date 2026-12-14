// The hidden terminal: pick a game, then play it with the keyboard, mouse or touch.
// Loaded by script.js only when someone finds the blinking cursor (or types "joshua").
(function () {
  'use strict';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var dlg = document.createElement('dialog');
  dlg.className = 'wg';
  dlg.setAttribute('aria-label', 'Hidden games');
  dlg.innerHTML =
    '<div class="wg-bar"><span>WOPR</span><button type="button" class="wg-sound" aria-pressed="true">SOUND: ON</button>' +
    '<button type="button" class="wg-back" hidden>GAMES</button><button type="button" class="wg-close">LOGOFF</button></div>' +
    '<div class="wg-menu"><div class="wg-log" role="log"></div>' +
    '<form class="wg-prompt" autocomplete="off"><input class="wg-in" type="text" aria-label="Type a game or command" maxlength="40" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="send"></form></div>' +
    '<div class="wg-play" hidden><canvas class="wg-screen" width="160" height="128" tabindex="0"></canvas>' +
    '<p class="wg-help"></p><div class="wg-pads">' +
    ['green', 'red', 'yellow', 'blue'].map(function (c, i) {
      return '<button type="button" class="wg-pad wg-pad--' + c + '" data-pad="' + i + '" aria-label="' + c + ' button"><kbd>' + 'DFJK'[i] + '</kbd></button>';
    }).join('') + '</div><div class="wg-row"><button type="button" class="wg-btn wg-joy"></button><button type="button" class="wg-btn wg-rotate">ROTATE</button>' +
    '<button type="button" class="wg-btn wg-auto">PLACE FOR ME</button></div></div>';
  document.body.appendChild(dlg);

  var $ = function (s) { return dlg.querySelector(s); };
  var log = $('.wg-log'), input = $('.wg-in'), menu = $('.wg-menu'), playBox = $('.wg-play'), canvas = $('.wg-screen');
  var help = $('.wg-help'), joyBtn = $('.wg-joy'), padBox = $('.wg-pads'), rotateBtn = $('.wg-rotate'), autoBtn = $('.wg-auto'), back = $('.wg-back'), sound = $('.wg-sound');
  var padBtns = [].slice.call(dlg.querySelectorAll('.wg-pad'));
  var ctx = canvas.getContext('2d'), img = ctx.createImageData(160, 128);
  var game, kind, raf, last, typing, asked = 0;

  // ---- the terminal: lines are typed out one at a time, any key or click finishes them ----
  // A line is text, or { pick: 'GAME' } for a game name that can also be clicked.
  var lines = [], done, current;
  var put = function (line) {
    var el = document.createElement(line.pick ? 'button' : 'p');
    if (line.pick) { el.type = 'button'; el.className = 'wg-pick'; el.dataset.cmd = line.pick; }
    if (line.you) el.className = 'wg-you';
    el.textContent = line.pick || line.you || line || '\u00a0';
    log.appendChild(el);
    $('.wg-menu').scrollTop = 1e6;
    return el;
  };
  var finish = function () {
    clearTimeout(typing);
    if (current) { current.el.textContent = current.text; current = null; }
    while (lines.length) put(lines.shift());
    var then = done;
    done = null;
    dlg.classList.remove('is-typing');
    if (then) then();
  };
  var next = function () {
    if (!lines.length) return finish();
    var line = lines.shift(), el = put(line), text = el.textContent, n = 0;
    current = { el: el, text: text };
    el.textContent = '';
    (function tick() {
      el.textContent = text.slice(0, ++n);
      if (n < text.length) typing = setTimeout(tick, line.pick ? 8 : 32);
      else { current = null; typing = setTimeout(next, line.pick ? 30 : 320); }
    })();
  };
  var print = function (list, then) {
    finish();
    lines = list.slice(); done = then || null;
    dlg.classList.add('is-typing');
    if (reduce) finish(); else next();
  };
  var ready = function () { if (!matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true }); };
  var GAMES = [{ pick: "FALKEN'S MAZE" }, { pick: 'CHESS' }, { pick: 'SIMON SAYS' }, { pick: 'GT HERO' }, { pick: 'BATTLESHIP' }, '', { pick: 'GLOBAL THERMONUCLEAR WAR' }];

  var command = function (text) {
    var c = text.toUpperCase().replace(/[^A-Z' ]/g, ' ').replace(/\s+/g, ' ').trim(), you = { you: text.toUpperCase() };
    var say = function (list, then) { print([you, ''].concat(list, ''), then || ready); };
    if (!c) return;
    if (/SIMON/.test(c)) return say(['FINE.'], function () { start('simon'); });
    if (/HERO|DOOM/.test(c)) return say(['FINE.'], function () { start('hero'); });
    if (/BATTLE ?SHIP/.test(c)) return say(['FINE.'], function () { start('ship'); });
    if (/THERMO|NUCLEAR|\bWAR$/.test(c)) {
      if (!asked++) return say(["WOULDN'T YOU PREFER A GOOD GAME OF BATTLESHIP?"]);
      asked = 0;
      return say(['FINE.', '', 'A STRANGE GAME.', 'THE ONLY WINNING MOVE IS', 'NOT TO PLAY.', '', 'HOW ABOUT A NICE GAME OF BATTLESHIP?']);
    }
    if (/MAZE|CHESS/.test(c)) return say(['NOT AVAILABLE ON THIS SYSTEM.', 'HOW ABOUT A NICE GAME OF BATTLESHIP?']);
    if (/^(YES|SURE|OK|LOVE TO)/.test(c) || /LIST/.test(c)) return say(GAMES);
    if (/HELP.*GAMES/.test(c)) return say(["'GAMES' REFERS TO MODELS, SIMULATIONS AND GAMES", 'WHICH HAVE TACTICAL AND STRATEGIC APPLICATIONS.']);
    if (/HELP/.test(c)) return say(['TYPE THE NAME OF A GAME, OR:', 'LIST GAMES', 'HELP GAMES', 'LOGOFF']);
    if (/^(HELLO|HI|HEY)/.test(c)) return say(['HOW ARE YOU FEELING TODAY?']);
    if (/FINE|GOOD|GREAT|WELL/.test(c)) return say(["EXCELLENT. IT'S BEEN A LONG TIME.", '', 'SHALL WE PLAY A GAME?']);
    if (/LOG ?O(FF|UT)|EXIT|QUIT|^(NO|BYE)\b/.test(c)) return say(['--CONNECTION TERMINATED--'], function () { setTimeout(function () { dlg.close(); }, reduce ? 0 : 700); });
    say(['COMMAND NOT RECOGNIZED BY SYSTEM.', 'TYPE LIST GAMES.']);
  };

  // ---- buzzer: a square wave, like the PWM pin ----
  var audio, osc, gain, muted = false, lastHz = 0;
  var buzz = function (hz) {
    if (muted) hz = 0;
    if (!audio || hz === lastHz) return;
    lastHz = hz;
    if (hz) osc.frequency.setValueAtTime(hz, audio.currentTime);
    gain.gain.setTargetAtTime(!hz ? 0 : kind === 'ship' ? 0.12 : 0.04, audio.currentTime, 0.003);
  };
  var wakeAudio = function () {                  // must run inside a click or key press
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audio) {
      audio = new AC(); osc = audio.createOscillator(); gain = audio.createGain();
      osc.type = 'square'; gain.gain.value = 0;
      osc.connect(gain); gain.connect(audio.destination); osc.start();
    }
    audio.resume();
  };

  // ---- inputs: a press lasts at least 50 ms of game time, so the 20 ms sampling always sees it ----
  var joyUntil = 0, joyHeld = false, padUntil = [0, 0, 0, 0], padHeld = [false, false, false, false];
  var joy = function (on) { if (on && !joyHeld && game) joyUntil = game.now + 50; joyHeld = on; };
  var rotateUntil = 0, rotate = function () { if (game) rotateUntil = game.now + 50; };
  var tapJoy = function () { joy(true); joyHeld = false; };
  var pad = function (i, on) { if (on && !padHeld[i] && game) padUntil[i] = game.now + 50; padHeld[i] = on; };
  var release = function () { joyHeld = false; padHeld = [false, false, false, false]; };

  // ---- draw + step ----
  var paint = function () {
    for (var i = 0, p = game.d.px, out = img.data; i < p.length; i++) {
      var v = p[i], k = i * 4;
      out[k] = (v >> 11) * 255 / 31; out[k + 1] = (v >> 5 & 63) * 255 / 63; out[k + 2] = (v & 31) * 255 / 31; out[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    padBtns.forEach(function (b, i) { b.classList.toggle('is-lit', !!(game.leds >> i & 1)); });
  };
  var shown;
  var status = function () {
    if (kind !== 'ship') return;
    var now = game.state();
    var label = { start: 'START', setup: 'PLACE SHIP', mine: 'FIRE', end: 'PLAY AGAIN' }[now] || 'WAIT';
    var text = {
      start: 'PRIMARY GOAL: SINK ALL FIVE ENEMY SHIPS. WOPR CONTROLS THE OTHER BOARD.',
      setup: 'POSITION YOUR FLEET: MOUSE, TAP OR ARROW KEYS. R ROTATES.',
      mine: 'SELECT PRIMARY TARGET. TIME REMAINING: 15 SECONDS OR LESS.'
    }[now] || (now === 'end' ? 'GAME OVER.' : now === 'wait' ? 'AWAITING OPPONENT.' : 'ANALYZING. STAND BY.');
    if (label + text === shown) return;
    shown = label + text;
    joyBtn.textContent = label; help.textContent = text;
    joyBtn.setAttribute('aria-disabled', label === 'WAIT');
    rotateBtn.hidden = autoBtn.hidden = now !== 'setup';
  };
  var frame = function (t) {
    raf = requestAnimationFrame(frame);
    var ms = Math.min(Math.round(t - last), 100);   // a hidden tab pauses instead of racing to catch up
    if (ms < 1) return;
    last = t;
    while (ms--) {
      game.joy = joyHeld || game.now < joyUntil;
      game.yellow = game.now < rotateUntil;
      game.pads = 0;
      for (var i = 0; i < 4; i++) if (padHeld[i] || game.now < padUntil[i]) game.pads |= 1 << i;
      game.step();
    }
    buzz(game.hz); status(); paint();
  };

  var stop = function () {
    cancelAnimationFrame(raf); clearTimeout(typing); lines = []; done = current = null; buzz(0); release();
    game = null;
  };
  var showMenu = function (list) {
    stop();
    menu.hidden = false; playBox.hidden = back.hidden = true;
    log.textContent = ''; input.value = ''; asked = 0;
    print(list.concat('', GAMES, ''), ready);
  };
  var run = function (g) {
    game = g; shown = ''; joyUntil = rotateUntil = 0; padUntil = [0, 0, 0, 0]; release();
    menu.hidden = true; playBox.hidden = back.hidden = false;
    padBox.hidden = kind === 'ship';
    rotateBtn.hidden = autoBtn.hidden = true;
    joyBtn.removeAttribute('aria-disabled');
    if (kind !== 'ship') joyBtn.textContent = 'JOYSTICK (START / QUIT)';
    canvas.setAttribute('aria-label', { simon: 'Simon Says', hero: 'GT Hero', ship: 'Battleship' }[kind] + ' game screen');
    if (kind === 'simon') help.textContent = 'PRESS JOYSTICK OR ENTER TO BEGIN. REPEAT THE PATTERN: BUTTONS OR D F J K.';
    if (kind === 'hero') help.textContent = 'PRESS JOYSTICK OR ENTER TO BEGIN. STRIKE EACH NOTE AT THE BAR: BUTTONS OR D F J K.';
    canvas.focus({ preventScroll: true });
    cancelAnimationFrame(raf);
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  var start = function (name) {
    stop();
    kind = name;
    if (name === 'simon') return run(new WG.Simon(function () { return crypto.getRandomValues(new Uint32Array(1))[0]; }));
    if (name === 'hero') return run(new WG.Hero());
    run(new WG.Match(Math.random));
  };
  var joystick = function () {
    if (!game) return;
    tapJoy();
  };

  // ---- wiring ----
  dlg.addEventListener('click', function (e) {
    var b = e.target.closest('.wg-pick');
    if (b) { wakeAudio(); command(b.dataset.cmd); }
    else if (e.target === dlg) dlg.close();
    else if (!menu.hidden && e.target.closest('.wg-menu')) { finish(); if (!getSelection().toString()) ready(); }
  });
  $('.wg-prompt').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = input.value.trim();
    input.value = '';
    wakeAudio();
    if (dlg.classList.contains('is-typing')) finish();
    command(text);
  });
  $('.wg-close').addEventListener('click', function () { dlg.close(); });
  back.addEventListener('click', function () { showMenu(['SHALL WE PLAY A GAME?']); });
  sound.addEventListener('click', function () {
    muted = !muted;
    sound.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
    sound.setAttribute('aria-pressed', !muted);
  });
  joyBtn.addEventListener('click', joystick);
  rotateBtn.addEventListener('click', rotate);
  autoBtn.addEventListener('click', function () { if (game) game.auto = true; });
  // Battleship aiming: the mouse aims and clicks to fire. A finger only aims, so a slip doesn't cost a turn.
  var touch = false;
  var aim = function (e) {
    if (!game || kind !== 'ship') return;
    var r = canvas.getBoundingClientRect(), edge = canvas.clientLeft;
    var cell = function (p, offset) { return Math.max(0, Math.min(9, Math.floor((p / canvas.clientWidth * 160 - offset) / 11))); };
    game.x = cell(e.clientX - r.left - edge, 9); game.y = cell(e.clientY - r.top - edge, 17);
  };
  canvas.addEventListener('pointermove', aim);
  canvas.addEventListener('pointerdown', function (e) { touch = e.pointerType === 'touch'; aim(e); });
  canvas.addEventListener('click', function () {
    if (!game || !game.idle()) return;
    if (kind === 'ship' && touch && /setup|mine/.test(game.state())) return;
    joystick();
  });
  padBtns.forEach(function (b, i) {
    b.addEventListener('pointerdown', function (e) { e.preventDefault(); b.setPointerCapture(e.pointerId); pad(i, true); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { b.addEventListener(n, function () { pad(i, false); }); });
    b.addEventListener('click', function (e) { if (!e.detail) { pad(i, true); pad(i, false); } });   // keyboard or screen reader
  });
  var KEYS = { d: 0, f: 1, j: 2, k: 3, 1: 0, 2: 1, 3: 2, 4: 3 };
  dlg.addEventListener('keydown', function (e) {
    if (!game || e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key.toLowerCase();
    if (kind === 'ship') {
      var v = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
      if (v) { game.x = Math.max(0, Math.min(9, game.x + v[0])); game.y = Math.max(0, Math.min(9, game.y + v[1])); e.preventDefault(); return; }
      if (k === 'r') { if (!e.repeat) rotate(); return; }
    }
    if (k in KEYS) { pad(KEYS[k], true); e.preventDefault(); }
    else if ((k === 'enter' || k === ' ') && !e.target.closest('button')) { if (!e.repeat) joystick(); e.preventDefault(); }
  });
  dlg.addEventListener('keyup', function (e) { var k = e.key.toLowerCase(); if (k in KEYS) pad(KEYS[k], false); });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', function () { if (document.hidden) buzz(0); });
  dlg.addEventListener('close', function () { stop(); if (audio) audio.suspend(); });

  WG.open = function () {
    if (dlg.open) return;
    dlg.showModal();
    showMenu(['LOGON:  JOSHUA', '', 'GREETINGS PROFESSOR FALKEN.', '', 'SHALL WE PLAY A GAME?']);
    input.focus({ preventScroll: true });
  };
})();
