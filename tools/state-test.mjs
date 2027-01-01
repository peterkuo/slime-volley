import test from 'node:test';
import assert from 'node:assert/strict';
import E from '../engine.js';

test('ball dropping on left court awards point to right player', () => {
  const s = E.createInitialState({ mode: '2p' });
  s.players[0].x = 40;
  s.ball.x = 120;
  s.ball.y = E.FLOOR_Y - 5;
  E.stepFixed(s, [{}, {}], E.FIXED_DT);
  assert.equal(s.scores[1], 1);
  assert.equal(s.status, 'point');
});

test('jumping and smashing ball launches fast spike over net', () => {
  const s = E.createInitialState({ mode: '2p' });
  s.players[0].x = 160;
  s.players[0].y = E.FLOOR_Y - 30;
  s.players[0].smashTimer = 0.2;
  s.ball.x = 175;
  s.ball.y = E.FLOOR_Y - 50;
  E.stepFixed(s, [{ smash: true }, {}], E.FIXED_DT);
  assert.equal(s.ball.smashed, true);
  assert.ok(s.ball.vx > 250);
});
