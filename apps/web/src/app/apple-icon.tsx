import { ImageResponse } from 'next/og';

/** Home-screen icon for iPhone and iPad: the Leadoko mark on the brand's night sky. */

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0d1a63',
      }}
    >
      <svg width="96" height="128" viewBox="-48 -64 96 128" aria-hidden>
        <path d="M-31.1 31.1 A44 44 0 0 1 31.1 -31.1 Z" fill="#ffb68f" />
        <path d="M31.1 -31.1 A44 44 0 0 1 -31.1 31.1 Z" fill="#f68048" />
      </svg>
    </div>,
    size
  );
}
