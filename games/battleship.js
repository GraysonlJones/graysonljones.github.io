// Two-board Battleship, ported line by line from Battleship.c in github.com/GraysonlJones/ECE2049-Labs.
// A match is two Boards trading the same 3-byte messages the real ones send over UART. WOPR plays the
// second one by turning its knobs and pressing its joystick, so it only knows what its own screen shows.
(function () {
  'use strict';
  var N = 10, LENGTHS = [5, 4, 3, 3, 2], TURN_MS = 15000, RESULT_MS = 2000, NONE = 255;
  var EMPTY = 0, SHIP = 1, HIT = 2, MISS = 3, SUNK = 4;
  var WHITE = 0xFFFF, GRID = 0x3B76, BG = 0x08E9, WATER = 0x1211, YELLOW = 0xFEE0, RED = 0xE8C3, GREEN = 0x2E4A, GREY = 0x8410;
  var X = function (col) { return 9 + col * 11 + 1; }, Y = function (row) { return 17 + row * 11 + 1; };
  var grid = function () { return new Uint8Array(N * N); };
  var count = function (g, v) { return g.reduce(function (n, x) { return n + (x === v); }, 0); };

  function Board(now, send) {
    var b = this, d = b.d = new WG.Screen(), art = window.WG_DATA.screens(d);
    b.now = now; b.joy = b.yellow = false; b.potX = b.potY = 0;                // inputs
    var mine = grid(), shots = b.shots = grid(), ids = grid(), queue = [];
    var ships = [], sunkCount, shipNum = 0, horizontal, row, col, prevRow, prevCol, prevHorizontal, prevFit;
    var iPressed, theyPressed = false, myRoll, theirRoll, first, seed = 0;
    var turnStart, lastSeconds, shotRow, shotCol, shotHit, shotSunk, waiting = false, won, timedOut;
    var rumble = null, rumbleStart, rumbleStep;
    b.hz = 0;                                                                  // output: buzzer pitch, 0 = quiet
    var showing = false, resultStart, mineNext, lockMs, shotCount;

    // ---- animations: frame n is drawn as a change from frame n - 1 ----
    var bg = { on: false }, result = { on: false };
    var animStart = function (a, def, ox, oy) { a.def = def; a.ox = ox; a.oy = oy; a.cur = 0; a.on = true; def.frame(0, ox, oy); a.due = b.now + def.ms[0]; };
    var animTick = function (a) {
      if (!a.on || b.now < a.due) return;
      var next = a.cur + 1;
      if (next >= a.def.count) {
        if (!a.def.loop) { a.on = false; return; }
        next = 0; a.def.frame(a.def.count, a.ox, a.oy);
      } else a.def.frame(next, a.ox, a.oy);
      a.cur = next; a.due += a.def.ms[next];
    };

    // ---- inputs, sampled every 20 ms ----
    var joyAt = 0, joyDown = false, yellowAt = 0, yellowDown = false;
    var joyPressed = function () {
      if (b.now - joyAt < 20) return false;
      joyAt = b.now; var p = b.joy && !joyDown; joyDown = b.joy; return p;
    };
    var yellowPressed = function () {
      if (b.now - yellowAt < 20) return false;
      yellowAt = b.now; var p = b.yellow && !yellowDown; yellowDown = b.yellow; return p;
    };
    var readCursor = function () { col = Math.floor(b.potX * N / 4096); row = Math.floor(b.potY * N / 4096); };

    // ---- low rumbles: a falling pitch that wobbles ----
    var nextRandom = function () { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed >>> 16; };
    var RUMBLE = { miss: [120, 75, 250], hit: [180, 80, 1000], sink: [150, 55, 1700], last: [130, 45, 2500] };   // from Hz, to Hz, ms
    var quiet = function () { rumble = null; b.hz = 0; };
    var rumblePitch = function (t) { b.hz = rumble[0] - Math.floor((rumble[0] - rumble[1]) * t / rumble[2]) + nextRandom() % 25; rumbleStep = b.now; };
    var play = function (r) { rumble = r; rumbleStart = b.now; rumblePitch(0); };
    var rumbleTick = function () {
      if (!rumble) return;
      if (b.now - rumbleStart >= rumble[2]) quiet();
      else if (b.now - rumbleStep >= 20) rumblePitch(b.now - rumbleStart);
    };

    // ---- drawing ----
    var cellBox = function (r, c, colour) { d.box(X(c) - 1, Y(r) - 1, 12, 12, colour); };
    var drawShip = function (r, c, len, h) { d.sprite(len === 5 ? art.carrier : len === 4 ? art.battleship : len === 3 ? art.cruiser : art.destroyer, X(c) + 1, Y(r) + 1, !h); };
    var drawMyShips = function () { for (var i = 0; i < shipNum; i++) drawShip(ships[i].row, ships[i].col, LENGTHS[i], ships[i].h); };
    var marker = function (v, r, c) {
      if (v === HIT) d.sprite(art.hit, X(c) + 1, Y(r) + 1);
      if (v === MISS) d.sprite(art.miss, X(c) + 1, Y(r) + 1);
      if (v === SUNK) d.sprite(art.sink[7], X(c) - 3, Y(r) + 1);
    };
    var number = function (y, n) { d.rect(124, y, 34, 16, BG); d.text(124, y, 2, WHITE, '' + n); };
    var sunk = function (id) { for (var i = 0; i < N * N; i++) if (ids[i] === id && mine[i] === SHIP) return false; return true; };
    var shipsLeft = function () { return LENGTHS.filter(function (l, i) { return !sunk(i + 1); }).length; };
    var hud = function (enemy, myTurn) {
      d.rect(126, 9, 30, 8, BG); d.text(126, 9, 1, WHITE, enemy ? 'ENEMY' : 'FLEET');
      number(33, enemy ? 5 - sunkCount : shipsLeft());
      number(67, enemy ? count(shots, HIT) + count(shots, SUNK) : count(mine, HIT));
      d.rect(124, 98, 30, 8, BG); d.text(124, 98, 1, myTurn ? YELLOW : RED, myTurn ? 'YOU' : 'THEM');
    };
    var shotScreen = function () {
      art.screenBoard.frame(0, 0, 0);
      shots.forEach(function (v, i) { marker(v, Math.floor(i / N), i % N); });
      hud(true, true);
    };
    var fleetScreen = function () {
      art.screenBoard.frame(0, 0, 0);
      drawMyShips();
      mine.forEach(function (v, i) { if (v === HIT || v === MISS) marker(v, Math.floor(i / N), i % N); });
      hud(false, false);
      if (timedOut) d.text(118, 112, 1, RED, 'TIME UP');
    };
    var placeSide = function () {
      d.rect(133, 39, 12, 16, BG); d.text(133, 39, 2, WHITE, '' + (5 - shipNum));
      d.rect(134, 70, 10, 55, BG);
      for (var k = 1; k < 5; k++) d.hline(133, 69 + 11 * k, 12, GRID);
      if (shipNum < 5) {
        var len = LENGTHS[shipNum];
        d.sprite(len === 5 ? art.carrier : len === 4 ? art.battleship : len === 3 ? art.cruiser : art.destroyer, 135, 71, true);
      }
    };
    // calls each(row, col) for every square of a ship
    var squares = function (r, c, len, h, each) { for (var i = 0; i < len; i++) each(h ? r : r + i, h ? c + i : c); };
    var fits = b.fits = function (r, c, len, h) {
      var ok = true;
      squares(r, c, len, h, function (y, x) { if (y >= N || x >= N || mine[y * N + x] !== EMPTY) ok = false; });
      return ok;
    };
    var preview = function (r, c, len, h, ok) {
      if (ok) drawShip(r, c, len, h);
      squares(r, c, len, h, function (y, x) { if (y < N && x < N) cellBox(y, x, ok ? GREEN : RED); });
    };
    var erasePreview = function (r, c, len, h, ok) {
      squares(r, c, len, h, function (y, x) {
        if (y >= N || x >= N) return;
        if (ok) d.rect(X(x), Y(y), 10, 10, WATER);
        cellBox(y, x, GRID);
      });
      if (!ok) drawMyShips();
    };
    var endScreen = function () {
      var avg = shotCount ? Math.floor(lockMs / shotCount / 100) & 255 : 0;
      d.fill(BG); d.rect(0, 84, 160, 44, WATER);
      d.centered(18, 2, won ? YELLOW : RED, won ? 'YOU WIN' : 'YOU LOSE');
      d.centered(44, 1, WHITE, 'avg ' + Math.floor(avg / 10) + '.' + avg % 10 + ' s/shot');
      d.centered(56, 1, GREY, shotCount + ' shots');
      if (won) d.sprite(art.carrier, 54, 96); else d.sprite(art.sink[7], 72, 96);
      d.centered(114, 1, WHITE, 'Press joystick to replay');
    };
    var startResult = function (myTurnNext) {
      showing = true; resultStart = b.now; mineNext = myTurnNext;
      play(shotSunk ? RUMBLE.sink : shotHit ? RUMBLE.hit : RUMBLE.miss);
      animStart(result, shotSunk ? art.screenSink : shotHit ? art.screenExplosion : art.screenSplash, X(shotCol), Y(shotRow));
      if (myTurnNext) hud(false, false); else hud(true, true);
    };

    // ---- state machine ----
    var enter = function (next) {
      b.state = next; bg.on = false;
      if (next === 'start') {
        mine.fill(0); shots.fill(0); ids.fill(0);
        iPressed = false; myRoll = theirRoll = -1; lockMs = shotCount = sunkCount = 0; timedOut = false; quiet();
        animStart(bg, art.screenTitle, 0, 0);
      } else if (next === 'setup') {
        shipNum = 0; horizontal = true; prevRow = prevCol = NONE;
        animStart(bg, art.screenPlace, 0, 0); placeSide();
      } else if (next === 'mine') {
        turnStart = b.now; lastSeconds = 0; prevRow = prevCol = NONE; timedOut = false; shotScreen();
      } else if (next === 'theirs') { if (!waiting) fleetScreen(); }
      else { theyPressed = false; endScreen(); play(RUMBLE.last); }
    };
    var roll = function () {
      myRoll = nextRandom() % 4; send('D', myRoll, 0);
    };
    var handle = function (type, r, c) {
      if (type === 'P') theyPressed = true;
      else if (type === 'D') { if (b.state === 'start') theirRoll = r; }
      else if (type === 'S') {                                   // they fired: check my grid and answer
        if (b.state !== 'theirs' || waiting) return;
        var at = r * N + c, fresh = mine[at] === SHIP;
        shotRow = r; shotCol = c; shotHit = fresh || mine[at] === HIT; shotSunk = false;
        if (shotHit) {
          mine[at] = HIT; shotSunk = fresh && sunk(ids[at]);
          if (!count(mine, SHIP)) { send('L', 0, 0); won = false; enter('end'); return; }
          send(shotSunk ? 'K' : 'H', r, c);
        } else { mine[at] = MISS; send('M', r, c); }
        startResult(true);
      } else if (type === 'T') { if (b.state === 'theirs' && !waiting) enter('mine'); }
      else {                                                     // H, K, M or L: the answer to my shot
        if (b.state !== 'theirs' || !waiting) return;
        waiting = false;
        if (type === 'L') { shots[shotRow * N + shotCol] = SUNK; sunkCount = 5; won = true; enter('end'); return; }
        shotHit = type !== 'M'; shotSunk = type === 'K';
        shots[shotRow * N + shotCol] = shotSunk ? SUNK : shotHit ? HIT : MISS;
        if (shotSunk) sunkCount++;
        startResult(false);
      }
    };
    var start = function (lock) {
      if (lock && !iPressed) {
        iPressed = true; seed = b.now; send('P', 0, 0); bg.on = false;
        d.rect(0, 112, 160, 8, WATER); d.centered(112, 1, WHITE, 'Waiting for player 2');
      }
      if (iPressed && theyPressed && myRoll < 0) roll();
      if (myRoll >= 0 && theirRoll >= 0) {
        if (myRoll === theirRoll) { theirRoll = -1; roll(); }
        else { first = myRoll > theirRoll; enter('setup'); }
      }
    };
    var setup = function (lock, rotate) {
      var len = LENGTHS[shipNum];
      readCursor();
      if (rotate) horizontal = !horizontal;
      if (row !== prevRow || col !== prevCol || horizontal !== prevHorizontal) {
        if (prevRow !== NONE) erasePreview(prevRow, prevCol, len, prevHorizontal, prevFit);
        prevFit = fits(row, col, len, horizontal);
        preview(row, col, len, horizontal, prevFit);
        prevRow = row; prevCol = col; prevHorizontal = horizontal;
      }
      if (!lock || !fits(row, col, len, horizontal)) return;
      squares(row, col, len, horizontal, function (y, x) { mine[y * N + x] = SHIP; ids[y * N + x] = shipNum + 1; });
      ships[shipNum] = { row: row, col: col, h: horizontal };
      squares(row, col, len, horizontal, function (y, x) { cellBox(y, x, GRID); });
      drawShip(row, col, len, horizontal);
      shipNum++; placeSide(); prevRow = prevCol = NONE;
      if (shipNum === 5) { waiting = false; enter(first ? 'mine' : 'theirs'); }
    };
    var myTurn = function (lock) {
      var t = b.now - turnStart, left = Math.ceil((TURN_MS - t) / 1000);
      if (t >= TURN_MS) { lockMs += TURN_MS; shotCount++; send('T', 0, 0); waiting = false; timedOut = true; enter('theirs'); return; }
      if (left !== lastSeconds) { lastSeconds = left; d.rect(124, 112, 18, 8, BG); d.text(124, 112, 1, YELLOW, left + 's'); }
      readCursor();
      if (row !== prevRow || col !== prevCol) {
        if (prevRow !== NONE) {
          cellBox(prevRow, prevCol, GRID);
          if (shots[prevRow * N + prevCol] === SUNK) marker(SUNK, prevRow, prevCol);
        }
        cellBox(row, col, YELLOW); prevRow = row; prevCol = col;
      }
      if (!lock) return;
      lockMs += t; shotCount++; shotRow = row; shotCol = col;
      send('S', row, col); waiting = true;
      d.rect(124, 112, 18, 8, BG); enter('theirs');
    };
    var showResult = function () {
      if (!showing) return;
      animTick(result);
      if (b.now - resultStart < RESULT_MS) return;
      showing = result.on = false;
      if (shotSunk) { d.vline(X(shotCol) - 1, Y(shotRow), 10, GRID); d.vline(X(shotCol) + 10, Y(shotRow), 10, GRID); }
      if (mineNext) enter('mine'); else fleetScreen();
    };

    b.receive = function (type, r, c) { if (queue.length < 3) queue.push([type, r, c]); };   // a 4-slot ring holds 3
    b.ship = function () { return { len: LENGTHS[shipNum], h: horizontal }; };
    b.pressedStart = function () { return iPressed; };
    b.step = function () {
      b.now++;
      var rotate = yellowPressed(), lock = joyPressed(), m = queue[0];
      animTick(bg); rumbleTick();
      if (m && !showing && !(b.state === 'setup' && (m[0] === 'S' || m[0] === 'T'))) { handle(m[0], m[1], m[2]); queue.shift(); }
      if (b.state === 'start') start(lock);
      else if (b.state === 'setup') setup(lock, rotate);
      else if (b.state === 'mine') myTurn(lock);
      else if (b.state === 'theirs') showResult();
      else if (lock) enter('start');
    };
    enter('start');
  }

  // ---- a player made of code: turns the knobs, presses the buttons, reads its own screen ----
  function Bot(b, random) {
    var due = 0, target = null, last = '', dead = {};
    var pick = function (list) { return list[Math.floor(random() * list.length)]; };
    var spot = function () {                                     // any place the next ship fits
      var s = b.ship(), list = [];
      for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) for (var h = 0; h < 2; h++) if (b.fits(r, c, s.len, !!h)) list.push({ r: r, c: c, h: !!h });
      return pick(list);
    };
    var at = function (r, c) { return r < 0 || c < 0 || r >= N || c >= N ? -1 : b.shots[r * N + c]; };
    var open = function (r, c) { return at(r, c) === HIT && !dead[r * N + c]; };
    var DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    var aim = function () {
      var line = [], near = [], any = [], r, c;
      for (r = 0; r < N; r++) for (c = 0; c < N; c++) {
        if (at(r, c) === SUNK && !dead[r * N + c]) {             // ship finished: stop chasing the hits joined to it
          dead[r * N + c] = true;
          DIRS.forEach(function (v) { for (var k = 1; open(r + v[0] * k, c + v[1] * k); k++) dead[(r + v[0] * k) * N + c + v[1] * k] = true; });
        }
      }
      for (r = 0; r < N; r++) for (c = 0; c < N; c++) {
        if (at(r, c) !== EMPTY) continue;
        any.push({ r: r, c: c });
        DIRS.forEach(function (v) {
          if (!open(r + v[0], c + v[1])) return;
          near.push({ r: r, c: c });
          if (open(r + 2 * v[0], c + 2 * v[1])) line.push({ r: r, c: c });
        });
      }
      return pick(line.length ? line : near.length ? near : any);
    };
    this.step = function (slow) {
      if (b.state !== last) { last = b.state; target = null; b.joy = b.yellow = false; due = b.now + (slow ? 500 + random() * 700 : 120); if (last === 'start') dead = {}; }
      if (b.now < due) return;
      if (b.joy || b.yellow) { b.joy = b.yellow = false; due = b.now + 60; return; }
      if (b.state === 'theirs' || (b.state === 'start' && b.pressedStart())) return;
      if (b.state === 'setup' || b.state === 'mine') {
        if (!target) {
          target = b.state === 'setup' ? spot() : aim();
          b.potX = target.c * 410 + 205; b.potY = target.r * 410 + 205;
          due = b.now + (slow ? 300 + random() * 600 : 140);
          return;
        }
        if (b.state === 'setup' && b.ship().h !== target.h) { b.yellow = true; due = b.now + 60; return; }
        target = null;
      }
      b.joy = true; due = b.now + 60;
    };
  }

  // ---- a match: your board, WOPR's board and the wires between them ----
  function Match(random) {
    var you, wopr, g = this;
    you = new Board(0, function (t, r, c) { wopr.receive(t, r, c); });
    wopr = new Board(1 + Math.floor(random() * 5000), function (t, r, c) { you.receive(t, r, c); });
    var enemy = new Bot(wopr, random), helper = new Bot(you, random);
    g.d = you.d; g.now = 0; g.joy = g.yellow = g.auto = false; g.pads = g.hz = g.leds = 0; g.x = g.y = 4;
    g.state = function () { return you.state === 'start' && you.pressedStart() ? 'wait' : you.state; };
    g.idle = function () { return true; };
    g.step = function () {
      g.now++;
      if (g.auto && you.state === 'setup') helper.step(false);
      else {
        g.auto = false;
        you.joy = g.joy; you.yellow = g.yellow; you.potX = g.x * 410 + 205; you.potY = g.y * 410 + 205;
      }
      you.step(); g.hz = you.hz;
      enemy.step(true);
      wopr.step();
    };
  }
  WG.Board = Board; WG.Match = Match;
})();
