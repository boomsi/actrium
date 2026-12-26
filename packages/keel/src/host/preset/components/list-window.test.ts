import { expect, test } from 'bun:test';
import { historyLayout, rowWindow, scrollReserve } from './list-window';

const ids = Array.from({ length: 1000 }, (_, i) => String(i));
const measured = (height: number) => historyLayout(ids, new Map(ids.map(id => [id, height])));

test('a row taller than the screen still prepares adjacent rows on both sides', () => {
  const layout = measured(5000);
  const page = rowWindow(ids, layout, 500 * 5000 + 2500, 450, 0);
  expect(page.rows).toEqual(ids.slice(498, 503));
  expect(page.index).toBe(500);
  expect(page.inset).toBe(2500);
  expect(rowWindow(ids, layout, 5000000, 450, 0).rows).toEqual(ids.slice(-3));
});

test('reserve follows wheel velocity and keeps a bounded reverse margin', () => {
  const layout = measured(100);
  const up = scrollReserve(-600, 16, 500, 100);
  expect(up).toBe(-1500);
  expect(scrollReserve(600, 16, 500, 100)).toBe(1500);
  expect(scrollReserve(10, 16, 500, 100)).toBe(0);
  expect(rowWindow(ids, layout, 50000, 500, up).rows).toEqual(ids.slice(488, 515));
  expect(rowWindow(ids, layout, 50000, 500, -up).rows).toEqual(ids.slice(490, 517));
  expect(rowWindow(ids, layout, 50000, 500, 0).rows).toEqual(ids.slice(490, 515));
});

test('very short rows limit speculative work without limiting the visible range', () => {
  const layout = measured(5);
  expect(rowWindow(ids, layout, 2500, 500, 0).rows).toEqual(ids.slice(488, 612));
  expect(rowWindow([], historyLayout([], new Map()), 0, 450, 0).rows).toEqual([]);
});

import { recordLayout, trackMotion, type Motion } from './list-motion';

test('only new cells affect latency and directional reserves expire after idle', async () => {
  const motion: Motion = { reserve: 0, latency: 160, requested: ['new'], requestedAt: Date.now() - 300 };
  recordLayout(motion, 'already-rendered');
  expect(motion.latency).toBe(160);
  recordLayout(motion, 'new');
  expect(motion.latency).toBeGreaterThan(160);
  const refreshes: number[] = [];
  const size = { viewport: 500, offset: 5400, content: 18000 };
  const refresh = (offset: number) => { refreshes.push(offset); };
  trackMotion(motion, size, 4400, refresh);
  expect(motion.reserve).toBe(-1500);
  trackMotion(motion, size, 5600, refresh);
  expect(motion.reserve).toBe(1500);
  size.offset = 5600;
  await Bun.sleep(300);
  expect(motion.reserve).toBe(0);
  expect(refreshes).toEqual([5600]);
});
