// Warm-up emails are signed with the sender's name only, never the full signature (docs/signature.md, Warm-up
// emails): colleagues rarely paste a signature block into everyday mail, and a name under the text reads like a person.

/** The library text with the sender's name under it: straight under a closing "Thanks," or after a blank line. */
export function signWarmupTurn(body: string, name: string | null | undefined, address: string): string {
  const text = body.trimEnd();
  const signer = name?.trim() || address;
  return text.endsWith(',') ? `${text}\n${signer}` : `${text}\n\n${signer}`;
}
