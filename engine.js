'use strict';

(function (root) {
  const FIXED_DT = 1 / 60;
  const W = 480;
  const H = 300;
  const FLOOR_Y = 264;
  const NET_X = W / 2;
  const NET_W = 8;
  const NET_H = 66;
  const SLIME_R = 24;
  const BALL_R = 13;
  const GRAVITY = 680;
  const WIN_SCORE = 7;

  function makePlayer(id) {
    return {
      id,
      x: id === 0 ? 110 : W - 110,
      y: FLOOR_Y,
      vx: 0,
      vy: 0,
      smashTimer: 0
    };
  }

  function makeBall(serveTo) {
    return {
      x: serveTo === 0 ? 110 : W - 110,
      y: 120,
      vx: 0,
      vy: 0,
      smashed: false,
      trail: []
    };
  }

  function createInitialState(options = {}) {
    const mode = options.mode === '2p' ? '2p' : 'ai';
    return {
      status: 'playing', // 'playing' | 'point' | 'gameover'
      mode,
      scores: [0, 0],
      winner: -1,
      serveTo: 0,
      pointDelay: 0,
      players: [makePlayer(0), makePlayer(1)],
      ball: makeBall(0),
      events: []
    };
  }

  function resetRally(state, serveTo) {
    state.serveTo = serveTo;
    state.players[0] = makePlayer(0);
    state.players[1] = makePlayer(1);
    state.ball = makeBall(serveTo);
    state.status = 'playing';
  }

  function computeAiInput(state) {
    const ai = state.players[1];
    const b = state.ball;
    const inp = { left: false, right: false, jump: false, smash: false };
    // Predict landing spot when ball is on AI side or heading right
    let targetX = W - 105;
    if (b.x > NET_X - 24 || b.vx > 20) {
      const tFall = Math.max(0, (FLOOR_Y - b.y) / Math.max(120, Math.abs(b.vy) + 120));
      targetX = Math.max(NET_X + SLIME_R + 12, Math.min(W - SLIME_R - 8, b.x + b.vx * tFall * 0.55 + 10));
    }
    if (ai.x < targetX - 10) inp.right = true;
    else if (ai.x > targetX + 10) inp.left = true;

    const dist = Math.hypot(b.x - ai.x, b.y - (ai.y - 18));
    if (b.x > NET_X + 6 && b.y < FLOOR_Y - 38 && b.y > FLOOR_Y - 120 && Math.abs(b.x - ai.x) < 42) {
      inp.jump = true;
      if (dist < 46 && b.x < NET_X + 115) inp.smash = true;
    }
    return inp;
  }

  function stepFixed(state, inputs = [{}, {}], dt = FIXED_DT) {
    state.events = [];
    if (state.status === 'gameover') return state;

    if (state.status === 'point') {
      state.pointDelay -= dt;
      if (state.pointDelay <= 0) resetRally(state, state.serveTo);
      return state;
    }

    const pInputs = [inputs[0] || {}, state.mode === 'ai' ? computeAiInput(state) : (inputs[1] || {})];

    // Move players
    for (let i = 0; i < 2; i++) {
      const p = state.players[i];
      const inp = pInputs[i];
      const moveSpeed = 215;
      p.vx = 0;
      if (inp.left) p.vx -= moveSpeed;
      if (inp.right) p.vx += moveSpeed;

      if (inp.jump && p.y >= FLOOR_Y - 0.5) {
        p.vy = -345;
        state.events.push({ type: 'jump', player: i });
      }
      if (inp.smash && p.smashTimer <= 0) {
        p.smashTimer = 0.22;
      }
      if (p.smashTimer > 0) p.smashTimer = Math.max(0, p.smashTimer - dt);

      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.y >= FLOOR_Y) { p.y = FLOOR_Y; p.vy = 0; }
      const minX = i === 0 ? SLIME_R + 4 : NET_X + NET_W / 2 + SLIME_R + 2;
      const maxX = i === 0 ? NET_X - NET_W / 2 - SLIME_R - 2 : W - SLIME_R - 4;
      p.x = Math.max(minX, Math.min(maxX, p.x));
    }

    // Move ball
    const b = state.ball;
    b.vy += GRAVITY * 0.62 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (b.smashed) {
      b.trail.push([b.x, b.y]);
      if (b.trail.length > 8) b.trail.shift();
    } else if (b.trail.length) {
      b.trail.shift();
    }

    // Wall bounce
    if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx) * 0.9; state.events.push({ type: 'wall' }); }
    else if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx) * 0.9; state.events.push({ type: 'wall' }); }
    if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy) * 0.85; }

    // Net collision
    const netTop = FLOOR_Y - NET_H;
    if (b.x + BALL_R > NET_X - NET_W / 2 && b.x - BALL_R < NET_X + NET_W / 2 && b.y + BALL_R > netTop) {
      if (b.y < netTop + 8 && b.vy > 0) {
        b.y = netTop - BALL_R;
        b.vy = -Math.abs(b.vy) * 0.78;
      } else if (b.x < NET_X) {
        b.x = NET_X - NET_W / 2 - BALL_R;
        b.vx = -Math.abs(b.vx) * 0.8;
      } else {
        b.x = NET_X + NET_W / 2 + BALL_R;
        b.vx = Math.abs(b.vx) * 0.8;
      }
      b.smashed = false;
      state.events.push({ type: 'net' });
    }

    // Player-ball collision (dome hemisphere)
    for (let i = 0; i < 2; i++) {
      const p = state.players[i];
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const dist = Math.hypot(dx, dy);
      const minD = SLIME_R + BALL_R;
      if (dist < minD && dist > 0.001) {
        const nx = dx / dist;
        const ny = Math.min(-0.25, dy / dist);
        b.x = p.x + nx * (minD + 1);
        b.y = p.y + ny * (minD + 1);

        const isSmash = p.smashTimer > 0 && p.y < FLOOR_Y - 12;
        if (isSmash) {
          const dir = i === 0 ? 1 : -1;
          const distNet = Math.abs(NET_X - p.x);
          b.vx = dir * 340;
          b.vy = distNet > 90 ? -65 : 75;
          b.smashed = true;
          state.events.push({ type: 'smash', player: i });
        } else {
          const speed = Math.max(255, Math.min(340, Math.hypot(b.vx, b.vy) * 0.92 + 65));
          b.vx = nx * speed + p.vx * 0.35;
          b.vy = Math.min(-210, ny * speed - 60);
          b.smashed = false;
          state.events.push({ type: 'hit', player: i });
        }
      }
    }

    // Floor hit → point scored!
    if (b.y + BALL_R >= FLOOR_Y) {
      const scorer = b.x < NET_X ? 1 : 0;
      state.scores[scorer] += 1;
      state.serveTo = scorer;
      state.events.push({ type: 'point', scorer });
      if (state.scores[scorer] >= WIN_SCORE) {
        state.status = 'gameover';
        state.winner = scorer;
        state.events.push({ type: 'gameover', winner: scorer });
      } else {
        state.status = 'point';
        state.pointDelay = 0.85;
      }
    }

    return state;
  }

  const api = {
    FIXED_DT, W, H, FLOOR_Y, NET_X, NET_W, NET_H, SLIME_R, BALL_R, WIN_SCORE,
    createInitialState, resetRally, stepFixed
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SlimeVolleyEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
