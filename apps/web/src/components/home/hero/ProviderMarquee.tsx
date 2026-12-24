import { PROVIDERS } from '@/constants/content';

/** A slow, endless row of "works with" chips. Text only, no third-party logos. The list is doubled for the loop. */
export default function ProviderMarquee() {
  const chips = [...PROVIDERS, ...PROVIDERS];

  return (
    <div className="grid gap-4">
      <p className="text-center text-sm text-white/70">
        Works with Google Workspace, Microsoft 365 and any IMAP mailbox
      </p>
      <div className="overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
        <ul className="flex w-max animate-marquee gap-3 will-change-transform">
          {chips.map((name, index) => (
            <li
              key={`${name}-${index}`}
              aria-hidden={index >= PROVIDERS.length || undefined}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-4 py-2 font-medium text-sm text-white/85"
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
