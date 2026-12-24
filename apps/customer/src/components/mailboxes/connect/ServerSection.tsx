'use client';

import { useId } from 'react';

export type ServerValues = { host: string; port: string };

const SSL_PORTS = new Set(['993', '465']);

/** The port decides the security: 993 and 465 are SSL from the start, anything else (587, 143) upgrades with STARTTLS. */
export const securityFor = (port: string): 'tls' | 'starttls' => (SSL_PORTS.has(port.trim()) ? 'tls' : 'starttls');

type ServerSectionProps = { title: string; value: ServerValues; onChange: (value: ServerValues) => void };

/** One server on one row: its name, host and port. */
export default function ServerSection({ title, value, onChange }: ServerSectionProps) {
  const uid = useId();

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 font-bold text-[15px]">{title}</legend>
      <div className="flex min-h-[50px] overflow-hidden rounded-[10px] border-[1.5px] border-line bg-panel focus-within:border-line-focus">
        <input
          id={`${uid}host`}
          aria-label={`${title} server`}
          required
          placeholder={title.includes('IMAP') ? 'imap.example.com' : 'smtp.example.com'}
          value={value.host}
          onChange={(e) => onChange({ ...value, host: e.target.value })}
          className="min-w-0 flex-1 border-0 bg-transparent px-3.5 py-[11px] text-base text-ink outline-none placeholder:text-muted"
        />
        <input
          id={`${uid}port`}
          aria-label={`${title} port`}
          required
          inputMode="numeric"
          value={value.port}
          onChange={(e) => onChange({ ...value, port: e.target.value })}
          className="w-[84px] border-0 border-line border-l bg-canvas text-center text-base text-ink outline-none"
        />
      </div>
    </fieldset>
  );
}
