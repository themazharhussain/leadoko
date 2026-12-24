import { describe, expect, it } from 'vitest';
import { OPEN_PIXEL_GIF, withOpenPixel } from './open-pixel.js';

describe('open pixel', () => {
  it('appends one hidden image with the address escaped, and the gif is a real 1x1 gif', () => {
    const html = withOpenPixel('<p>Hi</p>', 'https://api.example/t/o/abc.gif?x="y"');
    expect(html.startsWith('<p>Hi</p><img src="https://api.example/t/o/abc.gif?x=&quot;y&quot;"')).toBe(true);
    expect(html).toContain('width="1" height="1" alt=""');
    expect(OPEN_PIXEL_GIF.subarray(0, 6).toString('ascii')).toBe('GIF89a');
  });
});
