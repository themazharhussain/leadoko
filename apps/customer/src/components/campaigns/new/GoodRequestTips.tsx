'use client';

import { InfoIcon } from '@leadoko/ui/components/icons';
import Button from '@leadoko/ui/components/ui/Button';
import Modal from '@leadoko/ui/components/ui/Modal';
import { useState } from 'react';

const PARTS = [
  ['The kind of business', '“dental practices”, not “businesses”'],
  ['Where they are', 'a city, region or country, like Lagos, Texas or Worldwide'],
  ['Who to email', 'the owner, or the practice manager'],
  ['What you offer', 'eco-friendly packaging, a free trial'],
] as const;

/** A small ⓘ by the campaign question that opens what a good request says, so the first search finds the right businesses. */
export default function GoodRequestTips() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="What makes a good request"
        className="ml-1.5 inline-grid size-6 place-items-center rounded-full align-middle text-muted hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
      >
        <InfoIcon />
      </button>
      {open ? (
        <Modal
          title="What makes a good request"
          onClose={() => setOpen(false)}
          footer={<Button onClick={() => setOpen(false)}>Got it</Button>}
        >
          <div className="grid gap-5 font-normal text-[15px]">
            <ul className="m-0 grid list-none gap-3 p-0">
              {PARTS.map(([part, example]) => (
                <li key={part}>
                  <b>{part}:</b> <span className="text-muted">{example}</span>
                </li>
              ))}
            </ul>
            <div className="grid gap-2">
              <p>
                <b className="text-ok">Good:</b> “Owners of dental practices in Dallas. I sell teeth whitening kits.”
              </p>
              <p>
                <b className="text-warn-ink">Too vague:</b> “Everyone in London” or “Small businesses”.
              </p>
            </div>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
