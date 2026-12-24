# Contacts, Do Not Contact and Saved Emails

The Contacts area of the dashboard: everyone the campaigns know, the lists of people never to email, and the emails
a customer keeps to reuse. Code: `libs/application-generic/src/contacts`, `libs/application-generic/src/leads` (do not contact), `libs/application-generic/src/templates`.

## Contacts (`GET /contacts`, `POST /contacts/import`, `GET /contacts/export.csv`)

A contact is a person across campaigns. There is no contacts collection: the list is the workspace's `leads`, one
row per address, each shown as its newest lead (`ContactsService`, `newestPerPerson`). Every pipeline starts with
`$match: { workspaceId }`, which the tenancy plugin checks.

| Field          | From the lead                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`         | first and last name, or the address                                                                                                                           |
| `role`, `org`  | `title`; `companyName`, or the domain                                                                                                                         |
| `website`      | `companyDomain`: what a do not contact website entry blocks                                                                                                   |
| `state`        | `queued` → waiting; `active` and `finished` → emailed, or opened once a person opened one (`openedAt`) and nobody replied; then replied / bounced / opted_out |
| `doNotContact` | the address or its domain is in `suppressions`                                                                                                                |

Filters: `status` (a state), `campaign`, `search`. The reply carries `counts` per state for the filter pills.

`POST /contacts/import` takes one of three shapes (owners and admins, `CONTACT_IMPORTS_PER_WINDOW`):

- `kind: 'email'`, `campaignId`, `lines`: people to email, pasted. The lines become a one-column CSV and go through
  `LeadsService.importCsv`, so the suppression, lock and duplicate checks are the same as any other add
- `kind: 'email-csv'`, `campaignId`, `csv`: a dropped spreadsheet, whole (at most `CONTACT_CSV_MAX_CHARS`), through the
  same `importCsv`, so First name, Last name, Job title, Company and Website are kept. The app sends it this way only
  when the first row names an Email column, comma separated; any other file is read for its addresses as `lines`.
  The app offers a sample with these columns ("Download a sample")
- Every campaign import leaves out, as "Not used": an address at a placeholder domain (`yourcompany.com`,
  `example.com`, `*.test`: `isPlaceholderDomain`), and an address whose domain DNS says has no mail server (never on a
  DNS hiccup: `MailProviderLookupService.mailOf`). The app refuses, before sending anything, a file with a `password`
  column (the email accounts file) and a file with no addresses in it; the samples use example domains
- `kind: 'do-not-contact'`, `listName`, `lines`: people the customer already works with. Each line gives a business (an
  address's domain, or the website) and the list blocks everyone there

`DELETE /contacts/:id` (owners and admins) removes a person **not emailed yet** from the contacts and every campaign
(`LeadsService.removeNotEmailed`): each entry is deleted only while still untouched (`queued`, never reserved), and the
workspace's 90-day hold on the address goes once none is left, so the person can be added again later. Anyone already
emailed is refused (`CONTACT_ALREADY_EMAILED`): their history stays, and do not contact is how to stop them. Audited
as `contact.removed`.

`GET /contacts/export.csv` writes the same rows through the shared `toCsv` (a cell starting with `=`, `+`, `-` or
`@` is prefixed, so a spreadsheet never runs it), at most `CONTACT_EXPORT_MAX_ROWS`, `CONTACT_EXPORTS_PER_WINDOW`.

## Do not contact (`/do-not-contact`)

Do not contact **is** the `suppressions` collection: the list the planner checks when a lead is picked and the
sender checks again right before a send (`SuppressionsService.blocks`). A `suppression_lists` row is only a name
over entries that carry its `listId`; nothing in sending reads lists.

- an entry is an address (`kind: email`, blocks one person) or a domain (`kind: domain`, shown as `site`, blocks
  everyone there), `reason: manual`, unique per workspace on the value
- `POST /do-not-contact` adds values to a list, or to the one `source: 'hand'` list ("Added by hand"), made on first use
- an upload under a name that already exists adds to that list; `how` says where a list came from
- `GET /do-not-contact/check?value=` answers whether the value is blocked (by itself or by its domain), the entry, its reason
  and its list. An opt-out or a bounce has no list: it is shown, never removable from here
- `DELETE /do-not-contact/:entryId` only removes an entry that is on a list, so an unsubscribe can never be undone by a customer
- `DELETE /do-not-contact/lists/:id` removes the list and every entry on it; the people on it may be emailed again

Numbers: `libs/application-generic/src/leads/limits.ts` and `libs/application-generic/src/contacts/limits.ts`.

## Saved emails (`/templates`)

A saved email is a first email and its reminders, each with up to `TEMPLATE_VERSIONS_MAX` wordings, kept to reuse
when building a campaign. A version's subject and body are validated like a campaign step (`noUnknownTags`), so a
saved email always fits into a campaign; the body may be empty until written. A campaign may carry `templateId`
(checked to be the workspace's own), which is how a saved email answers `usedBy`. The version counts (`sent`,
`opened`, `replied`) are 0: nothing sends by version yet, and open tracking is never on.

## Who can call what

Anyone in the workspace reads. Owners and admins import, add, remove, rename and delete (`RequireRole`). Every id
is loaded with `{ id, workspaceId }`; another workspace's record answers 404 like one that does not exist.
