import { describe, expect, it } from 'vitest';
import { drawStyle, LENGTHS, OPENINGS, THEMES, TONES } from './themes.js';
import { isTopic } from './topics.js';

describe('drawStyle', () => {
  it('is fixed by its key, and varies across keys', () => {
    expect(drawStyle('write:2026-11-03T06:0')).toEqual(drawStyle('write:2026-11-03T06:0'));
    const draws = Array.from({ length: 400 }, (_, i) => drawStyle(`k${i}`));
    expect(new Set(draws.map((d) => d.theme)).size).toBeGreaterThan(40);
    expect(new Set(draws.map((d) => d.tone)).size).toBe(TONES.length);
    expect(new Set(draws.map((d) => d.opening)).size).toBe(OPENINGS.length);
    expect(new Set(draws.map((d) => d.length)).size).toBe(LENGTHS.length);
  });

  it('asks for 1 to 5 replies, so threads have 2 to 6 messages, each filed under a real topic', () => {
    const replies = Array.from({ length: 400 }, (_, i) => drawStyle(`r${i}`).replies);
    expect(Math.min(...replies)).toBe(1);
    expect(Math.max(...replies)).toBe(5);
    expect(THEMES).toHaveLength(48);
    for (const { topic } of THEMES) expect(isTopic(topic)).toBe(true);
  });
});
