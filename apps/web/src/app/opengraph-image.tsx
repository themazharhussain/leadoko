import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SITE } from '@leadoko/ui/constants/site';
import { ImageResponse } from 'next/og';

/**
 * The share image for every page (link previews on LinkedIn, X, Slack,
 * WhatsApp, iMessage). Generated once at build time.
 * Colours are written out here because the image renderer can't read CSS variables.
 */

export const alt = `${SITE.name}: ${SITE.homeTitle}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const INK = '#eceff3';
const MUTED = '#9aa3ae';
const NIGHT_TOP = '#07080b';
const NIGHT = '#10141b';
const KITE_LIGHT = '#ff5a4e';
const KITE = '#e3262f';

const fontFile = (name: string) => readFile(join(process.cwd(), 'src/app/_og', name));

export default async function OpenGraphImage() {
  const [display, body] = await Promise.all([fontFile('figtree-800.ttf'), fontFile('atkinson-400.ttf')]);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 80px',
        background: `linear-gradient(180deg, ${NIGHT_TOP} 0%, ${NIGHT} 100%)`,
        color: INK,
        fontFamily: 'Atkinson',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 40, fontFamily: 'Figtree' }}>
        <svg width="38" height="50" viewBox="-48 -64 96 128" aria-hidden>
          <path d="M-31.1 31.1 A44 44 0 0 1 31.1 -31.1 Z" fill={KITE_LIGHT} />
          <path d="M31.1 -31.1 A44 44 0 0 1 -31.1 31.1 Z" fill={KITE} />
        </svg>
        {SITE.name}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ fontSize: 76, fontFamily: 'Figtree', lineHeight: 1.04, letterSpacing: -1.5 }}>
          Go to bed. Wake up to yeses.
        </div>
        <div style={{ fontSize: 32, color: MUTED, maxWidth: 900 }}>{SITE.description}</div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: 'Figtree', data: display, weight: 800, style: 'normal' },
        { name: 'Atkinson', data: body, weight: 400, style: 'normal' },
      ],
    }
  );
}
