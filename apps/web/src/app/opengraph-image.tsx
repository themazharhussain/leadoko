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

const INK = '#edebfa';
const MUTED = '#b9b4dc';
const NIGHT = '#0d0a26';
const NIGHT_MID = '#24145f';
const BRAND = '#5b3df5';
const ACCENT = '#c9b8ff';

const fontFile = (name: string) => readFile(join(process.cwd(), 'src/app/_og', name));

export default async function OpenGraphImage() {
  const [display, body] = await Promise.all([fontFile('fraunces-500.ttf'), fontFile('geist-400.ttf')]);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 80px',
        background: `radial-gradient(900px 500px at 90% 110%, ${BRAND}, transparent), linear-gradient(180deg, ${NIGHT} 0%, ${NIGHT_MID} 100%)`,
        color: INK,
        fontFamily: 'Geist',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 38 }}>
        <svg width="52" height="52" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="9" fill={BRAND} />
          <path
            d="M8.5 15.2 23.2 8.8c.8-.35 1.6.45 1.25 1.25L18.1 24.7c-.38.88-1.64.82-1.93-.1l-1.5-4.9a1 1 0 0 0-.65-.65l-4.9-1.5c-.92-.29-.98-1.55-.1-1.93Z"
            fill="#ffffff"
          />
        </svg>
        {SITE.name}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div
          style={{ display: 'flex', flexDirection: 'column', fontSize: 80, fontFamily: 'Fraunces', lineHeight: 1.04 }}
        >
          <span>Say who you want to reach.</span>
          <span style={{ color: ACCENT }}>Leadoko does the rest.</span>
        </div>
        <div style={{ fontSize: 30, color: MUTED, maxWidth: 940 }}>
          Cold email software for small teams. Connect your own inboxes, find the right people and see the interested
          replies.
        </div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: 'Fraunces', data: display, weight: 500, style: 'normal' },
        { name: 'Geist', data: body, weight: 400, style: 'normal' },
      ],
    }
  );
}
