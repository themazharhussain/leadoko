import { ImageResponse } from 'next/og';

/** Home-screen icon for iPhone and iPad: the Leadoko mark on the brand's deep indigo. */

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
        background: '#0d0a26',
      }}
    >
      <svg width="120" height="120" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" fill="#5b3df5" />
        <path
          d="M8.5 15.2 23.2 8.8c.8-.35 1.6.45 1.25 1.25L18.1 24.7c-.38.88-1.64.82-1.93-.1l-1.5-4.9a1 1 0 0 0-.65-.65l-4.9-1.5c-.92-.29-.98-1.55-.1-1.93Z"
          fill="#fff"
        />
        <path d="m14.3 18 4.4-4.4" stroke="#5b3df5" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </div>,
    size
  );
}
