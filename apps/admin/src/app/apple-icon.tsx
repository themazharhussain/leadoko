import { ImageResponse } from 'next/og';

/** Home-screen icon for iPhone and iPad: the Leadoko mark, a white send arrow on brand violet. */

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
        background: '#5b3df5',
      }}
    >
      <svg width="104" height="104" viewBox="6 6 20 20" aria-hidden>
        <path
          d="M8.5 15.2 23.2 8.8c.8-.35 1.6.45 1.25 1.25L18.1 24.7c-.38.88-1.64.82-1.93-.1l-1.5-4.9a1 1 0 0 0-.65-.65l-4.9-1.5c-.92-.29-.98-1.55-.1-1.93Z"
          fill="#ffffff"
        />
        <path d="m14.3 18 4.4-4.4" stroke="#5b3df5" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </div>,
    size
  );
}
