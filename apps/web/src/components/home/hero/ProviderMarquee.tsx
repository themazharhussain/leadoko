import { PROVIDERS } from '@/constants/content';

/** A slow, endless row of "works with" chips. Text only, no third-party logos. The list is doubled for the loop. */
export default function ProviderMarquee() {
  const chips = [...PROVIDERS, ...PROVIDERS];

  return (
    <div className="grid gap-4">
      <p className="eyebrow text-center text-muted">Works with Google Workspace, Microsoft 365 and any IMAP mailbox</p>
      <div className="overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
        <ul className="flex w-max animate-marquee gap-3 will-change-transform">
          {chips.map((name, index) => (
            <li
              key={`${name}-${index}`}
              aria-hidden={index >= PROVIDERS.length || undefined}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-line px-3 py-1.5 font-mono text-muted text-xs"
            >
              <span className="size-1.5 rounded-full bg-mint" />
              {name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
