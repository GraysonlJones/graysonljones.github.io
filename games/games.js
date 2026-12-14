// Simon Says and GT Hero, ported line by line from the C in github.com/GraysonlJones/ECE2049-Labs.
// Each game is stepped once per millisecond, like the board. (Battleship is in battleship.js.)
(function () {
  'use strict';
  var W = 160, H = 128;
  var BLACK = 0, WHITE = 0xFFFF, RED = 0xF800, GREEN = 0x07E0, BLUE = 0x001F, YELLOW = 0xFFE0, CYAN = 0x07FF;
  var COLORS = [GREEN, RED, YELLOW, BLUE];
  var bytes = function (b64) { return Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); }); };
  var FONT = bytes(window.WG_DATA.FONT);

  // ---- the 160x128 RGB565 screen ----
  function Screen() { this.px = new Uint16Array(W * H); }
  Screen.prototype.rect = function (x, y, w, h, c) {
    for (var j = Math.max(y, 0); j < Math.min(y + h, H); j++)
      for (var i = Math.max(x, 0); i < Math.min(x + w, W); i++) this.px[j * W + i] = c;
  };
  Screen.prototype.fill = function (c) { this.px.fill(c); };
  Screen.prototype.text = function (x, y, size, c, s) {
    for (var k = 0; k < s.length; k++, x += 6 * size)
      for (var i = 0; i < 5; i++)
        for (var j = 0, bits = FONT[s.charCodeAt(k) * 5 + i]; j < 8; j++)
          if (bits >> j & 1) this.rect(x + i * size, y + j * size, size, size, c);
  };
  Screen.prototype.centered = function (y, size, c, s) { this.text((W - s.length * 6 * size) / 2, y, size, c, s); };

  Screen.prototype.hline = function (x, y, w, c) { this.rect(x, y, w, 1, c); };
  Screen.prototype.vline = function (x, y, h, c) { this.rect(x, y, 1, h, c); };
  Screen.prototype.box = function (x, y, w, h, c) {
    this.hline(x, y, w, c); this.hline(x, y + h - 1, w, c); this.vline(x, y, h, c); this.vline(x + w - 1, y, h, c);
  };
  // Adafruit_GFX circles: walk one eighth of the circle and mirror it
  var octant = function (r, each) {
    var f = 1 - r, dx = 1, dy = -2 * r, x = 0, y = r;
    while (x < y) {
      if (f >= 0) { y--; dy += 2; f += dy; }
      x++; dx += 2; f += dx;
      each(x, y);
    }
  };
  Screen.prototype.circle = function (x0, y0, r, c) {
    var d = this, dot = function (x, y) { d.rect(x0 + x, y0 + y, 1, 1, c); d.rect(x0 - x, y0 + y, 1, 1, c); d.rect(x0 + x, y0 - y, 1, 1, c); d.rect(x0 - x, y0 - y, 1, 1, c); };
    dot(0, r); dot(r, 0);
    octant(r, function (x, y) { dot(x, y); dot(y, x); });
  };
  Screen.prototype.disc = function (x0, y0, r, c) {
    var d = this, px = 0, py = r;
    var bars = function (x, y) { d.vline(x0 + x, y0 - y, 2 * y + 1, c); d.vline(x0 - x, y0 - y, 2 * y + 1, c); };
    bars(0, r);
    octant(r, function (x, y) {
      if (x < y + 1) bars(x, y);
      if (y !== py) { bars(py, px); py = y; }
      px = x;
    });
  };
  // run-length sprites: high 4 bits = length - 1, low 4 bits = colour (0 = clear)
  Screen.prototype.sprite = function (s, x, y, vertical) {
    for (var r = 0, p = 0; r < s.h; r++)
      for (var c = 0; c < s.w;) {
        var n = (s.rle[p] >> 4) + 1, colour = window.WG_DATA.PALETTE[s.rle[p++] & 15];
        if (s.rle[p - 1] & 15) { if (vertical) this.vline(x + r, y + c, n, colour); else this.hline(x + c, y + r, n, colour); }
        c += n;
      }
  };

  // Inputs and outputs every game shares: joy + pads go in, hz + leds come out
  function base(g) {
    g.d = new Screen(); g.now = 0; g.joy = false; g.pads = 0; g.hz = 0; g.leds = 0;
    var lastState = 0, lastSample = 0, lastJoy = true;
    g.held = function () { return lastState; };
    g.resetButtons = function () { lastState = 0; };
    g.newPress = function () {                       // sampled every 20 ms = debounced
      if (g.now - lastSample < 20) return 0;
      lastSample = g.now;
      var just = g.pads & ~lastState;
      lastState = g.pads;
      return just;
    };
    g.joyPressed = function () { var p = g.joy && !lastJoy; lastJoy = g.joy; return p; };
    return g;
  }

  // ---- Simon Says ----
  function Simon(random) {
    var g = base(this), d = g.d, TONES = [523, 659, 784, 494], DIM = 0x4208, MAX = 32;
    var state, start, seq = [], history = [], level = 0, input = 0, score = 0;
    var lastCount, lastFlash, lastPads = 0, lit = 0, ledOn = false, counting = false;
    var randomPad = function () { return random() % 4; };
    var output = function (p, on) {
      g.leds = on ? g.leds | 1 << p : g.leds & ~(1 << p);
      g.hz = on ? TONES[p] : 0;
    };
    var padSet = function (p, on) {
      output(p, on);
      d.rect(6 + (p % 2) * 46, 18 + (p >> 1) * 46, 42, 42, on ? COLORS[p] : DIM);
    };
    var allOff = function () { g.leds = g.hz = 0; ledOn = false; };
    var message = function (s, c) { d.rect(0, 112, 160, 16, BLACK); d.text(4, 116, 1, c, s); };
    var hud = function () {
      d.rect(102, 32, 56, 16, BLACK);
      d.text(102, 32, 2, WHITE, '' + level);
      var first = Math.max(history.length - 5, 0);
      for (var k = 0; k < 5; k++)
        d.rect(102 + k * 11, 72, 9, 9, first + k < history.length ? COLORS[history[first + k]] : BLACK);
    };
    var enter = function (next) {
      state = next; start = g.now;
      if (next === 'welcome') {
        allOff(); d.fill(BLACK);
        d.text(35, 20, 3, WHITE, 'SIMON'); d.text(20, 60, 1, WHITE, 'Push to start');
      } else if (next === 'showing') {
        ledOn = false;
        if (counting) { d.fill(BLACK); lastCount = 0; }
        else { hud(); message(level > 1 ? 'Correct' : 'Watch', WHITE); }
      } else if (next === 'input') {
        input = lastPads = 0; history = [];
        g.resetButtons(); hud(); message('Your turn!', CYAN);
      } else if (next === 'score') {
        allOff(); d.fill(BLACK);
        d.text(10, 30, 3, RED, score >= MAX ? 'YOU WIN' : 'YOU LOSE');
        d.text(50, 70, 1, WHITE, 'Score: ' + score); d.text(20, 95, 1, WHITE, 'Push SELECT to reset');
      } else {
        allOff(); d.fill(BLACK);
        d.text(44, 30, 3, RED, 'GAME'); d.text(44, 60, 3, RED, 'OVER'); lastFlash = -1;
      }
    };
    var countdown = function (t) {
      var n = 3 - Math.floor(t / 1000);
      if (t >= 3000) {
        counting = false; d.fill(BLACK);
        d.text(6, 5, 1, WHITE, 'SIMON'); d.text(102, 20, 1, WHITE, 'LEVEL'); d.text(102, 60, 1, WHITE, 'LAST 5');
        for (var i = 0; i < 4; i++) padSet(i, false);
        enter('showing');
      } else if (n !== lastCount) {
        lastCount = n;
        d.rect(64, 44, 32, 40, BLACK); d.text(68, 48, 4, WHITE, '' + n);
      }
    };
    var showing = function (t) {
      if (t < 1000) return;
      t -= 1000;
      var step = Math.floor(t / 900), on = t % 900 < 600;
      if (step >= level) { allOff(); enter('input'); }
      else if (on && !ledOn) { lit = seq[step]; padSet(lit, true); ledOn = true; }
      else if (!on && ledOn) { padSet(lit, false); ledOn = false; }
    };
    var play = function () {
      var press = g.newPress(), pads = g.held(), pad = 0;
      for (var i = 0; i < 4; i++) if ((pads ^ lastPads) & 1 << i) padSet(i, !!(pads & 1 << i));
      lastPads = pads;
      if (press && input < level) {
        while (!(press & 1 << pad)) pad++;
        history.push(pad); hud();
        if (pad !== seq[input]) { score = level - 1; enter('over'); } else input++;
      } else if (!pads && input >= level) {
        if (level >= MAX) { score = level; enter('score'); }
        else { seq[level++] = randomPad(); enter('showing'); }
      }
    };
    g.idle = function () { return state === 'welcome' || state === 'score'; };
    g.step = function () {
      g.now++;
      var t = g.now - start, pressed = g.joyPressed();
      if (pressed && state !== 'welcome' && state !== 'score') { counting = false; enter('welcome'); return; }
      if (state === 'welcome') {
        if (pressed) { level = 1; seq[0] = randomPad(); counting = true; enter('showing'); }
      } else if (state === 'showing') { if (counting) countdown(t); else showing(t); }
      else if (state === 'input') play();
      else if (state === 'score') { if (pressed || t >= 5000) enter('welcome'); }
      else if (t >= 3000) enter('score');
      else if (Math.floor(t / 50) !== lastFlash) {
        lastFlash = Math.floor(t / 50); g.leds = 0; output(randomPad(), true);
      }
    };
    enter('welcome');
  }

  // ---- GT Hero (the version I handed in: 80 ms window) ----
  // Doom theme: pitch letter + sixteenths until the next note. e = low E, played but not hit.
  var NOTES = { e: [-1, 329], a: [0, 474], b: [0, 494], c: [1, 523], d: [2, 587], E: [3, 659] };
  var SONG = ('e2e2E2e2e2d2e2e2c2e2e2a2e2 e2b2c2e2e2E2e2e2d2e2e2c2e2 e2a10e2e2E2e2e2d2e2 e2c2e2e2a2e2e2b2c2e2e2E2e2 ' +
    'e2d2e2e2c2e2e2a10e2 e2E2e2e2d2e2e2c2e2e2a2e2e2 b2c2e2e2E2e2e2d2e2e2c2e2e2 a10e2e2E2e2e2d2e2e2')
    .match(/[a-eE]\d+/g).map(function (n) { return { pad: NOTES[n[0]][0], hz: NOTES[n[0]][1], ms: 93 * n.slice(1) }; });
  var TOTAL = SONG.filter(function (n) { return n.pad >= 0; }).length;

  function Hero() {
    var g = base(this), d = g.d, GRAY = 0x4208, DARK = 0x18E3, MID = 0x8410, TOP = 12, BOT = 118, HIT = 108, FALL = 960;
    var state, start, hits, misses, lastCount, lastPads = 0, noteIdx, playMs, dropIdx, dropMs, lastFrame, falling;
    var laneX = function (i) { return 2 + 29 * i; };
    var bar = function (i, on) { d.rect(laneX(i), HIT - 4, 27, 8, on ? COLORS[i] : GRAY); };
    var note = function (i, y, erase) {
      var top = Math.max(y - 3, TOP), h = Math.min(y + 3, BOT) - top;
      if (h <= 0) return;
      d.rect(laneX(i), top, 27, h, erase ? BLACK : COLORS[i]);
      if (!erase) return;
      d.rect(laneX(i) + 13, top, 1, h, DARK);
      if (top < HIT + 4 && top + h > HIT - 4) bar(i, false);
    };
    var hud = function () {
      [[24, GREEN, hits], [56, RED, misses], [88, WHITE, TOTAL - hits - misses]].forEach(function (r) {
        d.rect(124, r[0], 36, 16, BLACK); d.text(124, r[0], 2, r[1], '' + r[2]);
      });
    };
    var enter = function (next) {
      state = next; start = g.now;
      if (next !== 'playing') g.leds = g.hz = 0;
      d.fill(BLACK);
      if (next === 'welcome') {
        d.centered(26, 3, WHITE, 'GT_HERO');
        for (var i = 0; i < 4; i++) d.rect(38 + i * 22, 62, 18, 6, COLORS[i]);
        d.centered(84, 1, WHITE, 'Press the joystick'); d.centered(96, 1, WHITE, 'to begin');
      } else if (next === 'countdown') { d.centered(16, 1, WHITE, 'GET READY...'); lastCount = 0; }
      else if (next === 'playing') {
        hits = misses = noteIdx = dropIdx = lastPads = 0; falling = [];
        dropMs = lastFrame = g.now; playMs = g.now + FALL;
        d.text(2, 2, 1, WHITE, 'GT_HERO');
        for (var k = 0; k < 4; k++) { d.rect(laneX(k) + 13, TOP, 1, BOT - TOP, DARK); bar(k, false); }
        d.rect(120, TOP, 1, BOT - TOP, MID);
        d.text(124, 14, 1, MID, 'HIT'); d.text(124, 46, 1, MID, 'MISS'); d.text(124, 78, 1, MID, 'LEFT');
        hud();
      } else {
        var win = hits * 10 >= TOTAL * 7;
        d.centered(18, 2, win ? GREEN : RED, win ? 'YOU WIN' : 'YOU LOSE');
        d.centered(52, 1, WHITE, 'Score: ' + hits + ' / ' + TOTAL);
        d.centered(64, 1, WHITE, 'Accuracy: ' + Math.floor(100 * hits / TOTAL) + '%');
        d.centered(76, 1, MID, 'Misses: ' + misses); d.centered(104, 1, WHITE, 'Push SELECT');
      }
    };
    var play = function () {
      var press = g.newPress(), pads = g.held(), now = g.now, scored = false;
      for (var i = 0; i < 4; i++) if ((pads ^ lastPads) & 1 << i) bar(i, !!(pads & 1 << i));
      g.leds = lastPads = pads;
      var n = SONG[noteIdx], next = SONG[dropIdx];
      if (n && now >= playMs) { g.hz = n.hz; playMs += n.ms; noteIdx++; }
      else if (now >= playMs - 15) g.hz = 0;                       // a short gap between notes
      if (next && now >= dropMs) {                                 // dropped 960 ms before it plays
        if (next.pad >= 0) falling.push({ pad: next.pad, drop: dropMs, y: TOP, judged: false });
        dropMs += next.ms; dropIdx++;
      }
      if (now - lastFrame >= 30) {
        lastFrame = now;
        falling = falling.filter(function (f) {
          var y = TOP + Math.floor((now - f.drop) / 10);
          if (y === f.y) return true;
          note(f.pad, f.y, true);
          if (y > BOT + 6) return false;
          note(f.pad, y); f.y = y;
          return true;
        });
      }
      falling = falling.filter(function (f) {
        if (f.judged) return true;
        var at = f.drop + FALL;
        if (press & 1 << f.pad && Math.abs(now - at) <= 80) {
          hits++; press &= ~(1 << f.pad); note(f.pad, f.y, true); scored = true;
          return false;
        }
        if (now > at + 80) { misses++; f.judged = scored = true; }
        return true;
      });
      if (scored) hud();
      if (!n && now >= playMs) enter('result');
    };
    g.idle = function () { return state === 'welcome' || state === 'result'; };
    g.step = function () {
      g.now++;
      var pressed = g.joyPressed(), t = g.now - start, c = 3 - Math.floor(t / 1000);
      if (pressed && state !== 'welcome') { enter('welcome'); return; }
      if (state === 'welcome') { if (pressed) enter('countdown'); }
      else if (state === 'countdown') {
        if (t >= 3000) enter('playing');
        else if (c !== lastCount) {
          lastCount = c; d.rect(60, 40, 40, 48, BLACK); d.centered(46, 5, WHITE, '' + c);
        }
      } else if (state === 'playing') play();
    };
    enter('welcome');
  }

  window.WG = { Simon: Simon, Hero: Hero, Screen: Screen, W: W, H: H };
})();
