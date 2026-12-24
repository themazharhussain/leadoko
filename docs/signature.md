# Signatures

How a mailbox's signature is stored, where it comes from, and which emails carry it.
Code: `libs/application-generic/src/mailboxes/signatures/`, `libs/application-generic/src/warmup/shared/sign-off.ts`.

## The rule

> **Warm-up emails are signed with the sender's name only. Campaign emails carry the mailbox's full signature.**

Why: warm-up emails are everyday chat between colleagues, where people rarely paste a full signature block, and the
name under the text is what makes it read like a person. Campaign emails go to strangers, who expect the full
signature with title, company and phone.

## Warm-up emails

- The library text never signs itself: no name, signature or "Sent from my iPhone" at the end. The generator is told
  so, and `checkConversation` rejects it (`signsItself`). A bare "Thanks," or "Cheers" is fine.
- When sending (first email and every reply), the mailbox's display name goes under the text, or its address if it
  has no name (`signWarmupTurn`):
  - text ends with a comma ("Thanks,"): name on the next line
  - otherwise: a blank line, then the name
- Replies are matched by our `X-Ref-Code` token, never by their text, so nothing is stripped when reading.

## Campaign emails

Each mailbox may store `signature`:

| Field                  | What                                                                                   |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `signature.html`       | Cleaned HTML, max 20,000 characters                                                    |
| `signature.text`       | Plain-text copy made from the HTML (link addresses kept), max 10,000 characters        |
| `signature.append`     | Add it to campaign emails. Default on. Off if the customer writes it into the template |
| `signature.source`     | `manual` (written in Leadoko) or `provider` (imported from Gmail)                      |
| `signature.importedAt` | When it was last imported                                                              |
- No `signature` yet: the mailbox signs "Best regards," and its display name (`defaultSignature`), worked out when
  read, so no email goes out unsigned and no migration is needed. The API shows it with `source: 'default'`.
- A mailbox with no display name signs "Best regards," alone, and the drawer asks for a signature. Whole-company
  connects take the person's name from the company directory, never replacing a name already set.
- Sending (`signatureToAdd`, `addSignature`): if `append` is on, the signature goes under the body, before the
  unsubscribe footer. HTML gets its own block with a 16px top margin (not `<br><br>`, which shows as extra blank lines
  in Apple Mail and Outlook); a plain-text body gains an HTML part so links and a logo still show. The text part gets
  a blank line, then the plain-text copy.

## Where the signature comes from

| Connection                             | Signature                                                      |
| -------------------------------------- | -------------------------------------------------------------- |
| Google whole company                   | Imported from Gmail (`gmail.settings.basic`, already in scope) |
| Google app password                    | Typed or pasted by the customer. IMAP/SMTP has no settings     |
| Microsoft (one inbox or whole company) | Typed or pasted. Graph has no Outlook signature API            |
| Other IMAP/SMTP                        | Typed or pasted                                                |
| Bulk import                            | Optional `signature` column, plain text, `\n` for a new line   |

We never read the Sent folder to find a signature: we read only warm-up mail and replies to what we sent.

### Importing from Gmail

- Read `users.settings.sendAs`. Use the row for the address we send as; if none, the default or primary row.
- **On connect** (`GrantsService.connectOne`): import it if the mailbox has no signature yet. Never fails the connect:
  a failed read, an empty or a too-large signature keeps the default. A reconnect never replaces a stored signature.
- **Import button** (`POST /mailboxes/:id/signature/import`): replaces the stored signature with Gmail's.
- **An empty Gmail signature is not imported** (`result: 'empty'`): it never wipes one written in Leadoko.
- The call is made from the api with our service account's delegated token, like the other whole-company checks at
  connect. Delegation has no per-mailbox login for Google to compare, so there is no second client to worry about.
- The dashboard shows "Brought in from Gmail on (date)" or "Written in Leadoko".

### Writing it in Leadoko

- Mailbox drawer, Signature: a Tiptap editor (bold, italic, underline, links, pictures by web address), an HTML mode
  for pasted signatures (Gmail and Outlook ones open there, since the editor would flatten their tables and styles),
  and a preview in a sandboxed frame.
- `PUT /mailboxes/:id/signature` saves it with `source: manual`.
- **One signature for many mailboxes** (tick accounts, then Signature; `PUT /mailboxes/signatures` with `ids` or a
  `filter`): each mailbox gets its own values filled in at save time, and keeps its own on/off choice:

| Placeholder            | Value                          |
| ---------------------- | ------------------------------ |
| `{{sender.firstName}}` | First word of the mailbox name |
| `{{sender.lastName}}`  | The rest of the name           |
| `{{sender.fullName}}`  | Full name                      |
| `{{sender.email}}`     | The address we send from       |
- Placeholders are filled on every save, so a stored signature never holds one. Values are HTML-escaped. Any other
  `{{...}}` is refused (`SIGNATURE_PLACEHOLDER_UNKNOWN`) rather than sent to strangers as written.

## Safety

- Signatures are customer HTML shown to strangers: cleaned with sanitize-html on every save and import
  (`cleanSignatureHtml`). Kept: text formatting, tables, links (`http`, `https`, `mailto`, `tel`), pictures from
  `http(s)` addresses, and inline styles that load nothing. Removed: scripts, event handlers, forms, frames,
  stylesheets, `javascript:` links, `data:` pictures and any `url(...)` in a style.
- The preview renders in an `<iframe sandbox>` without scripts. Its pictures follow the dashboard's image rules, so a
  logo hosted elsewhere may not show in the preview even though it shows in the email.
- Keep HTML signatures light. Large images and heavy markup hurt inbox placement.
- Dev check: `pnpm --filter @leadoko/api script test-send <from> <to> --signed` sends one email with the campaign signature.
