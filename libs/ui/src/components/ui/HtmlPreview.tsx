'use client';

import { useState } from 'react';

type HtmlPreviewProps = {
  html: string;
  /** Names the preview for screen readers: "Signature preview". */
  title: string;
};

// The page around the HTML: plain email-like text on white, as most mail clients show it, whatever our theme.
const frame = (html: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:12px 14px;font:15px/1.5 Arial,Helvetica,sans-serif;color:#222;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}p{margin:0}</style></head><body>${html}</body></html>`;

/**
 * Shows someone's HTML the way an email client would, inside a sandboxed frame: no scripts run, no forms send, and
 * the HTML cannot reach this page. Pictures load only from addresses the page's security rules allow.
 */
export default function HtmlPreview({ html, title }: HtmlPreviewProps) {
  const [height, setHeight] = useState(120);

  return (
    <iframe
      title={title}
      sandbox="allow-same-origin"
      srcDoc={frame(html)}
      className="w-full rounded-[10px] border border-line bg-white"
      style={{ height }}
      onLoad={(event) => {
        // allow-same-origin (with no allow-scripts) only lets us measure it, so the frame fits what it shows.
        const body = event.currentTarget.contentDocument?.body;
        if (body) setHeight(Math.min(Math.max(body.scrollHeight + 4, 60), 420));
      }}
    />
  );
}
