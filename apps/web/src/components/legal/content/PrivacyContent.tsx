import { SITE } from '@leadoko/ui/constants/site';
import LegalArticle, { LegalHeading, LegalList } from '@/components/legal/LegalArticle';

// TODO: legal review before launch. Confirm the company name, address, the retention
// periods below and the provider list match what is actually running at launch.

const MAILBOX_ACCESS = [
  'Send the emails you set up in a campaign, from your own mailbox, and keep follow-ups in the same thread.',
  'Read replies, bounces and out-of-office messages to emails sent through Leadoko, so follow-ups stop when someone answers and replies reach you.',
  'Read your mailbox settings and sending addresses, so emails go out from the right address.',
] as const;

const PROVIDERS = [
  'Hosting and databases.',
  'An AI provider, to sort replies and help write emails.',
  'A business contact data provider.',
  'An email address checking provider.',
] as const;

export default function PrivacyContent() {
  return (
    <LegalArticle title="Privacy policy">
      <p>
        {SITE.companyName} is responsible for personal data collected through {SITE.name}. You can contact us at{' '}
        {SITE.contactEmail}.
      </p>

      <LegalHeading>What Leadoko does</LegalHeading>
      <p>
        {SITE.name} helps businesses run their own B2B outreach. Customers connect their own email account, choose who
        to contact, and {SITE.name} sends the emails they set up from that account, follows up, stops when someone
        replies and shows them the replies.
      </p>

      <LegalHeading>Our two roles</LegalHeading>
      <p>
        For your account and our own emails to you, we decide how data is used, so we are the controller. For the
        personal data in your campaigns and contact lists, and in mailboxes you connect, our customer decides who to
        contact and why, and we process that data on their instructions.
      </p>

      <LegalHeading>Our customers</LegalHeading>
      <p>
        When you sign up we collect your name, email and company, plus how you use the app. We use this to run your
        account, provide support and improve {SITE.name}.
      </p>

      <LegalHeading>Provider keys</LegalHeading>
      <p>
        {SITE.name} is free, and each workspace adds its own Hunter, Anthropic and MillionVerifier keys. We store each
        key encrypted, tied to your workspace and the provider it belongs to, and we open it only for the call that
        needs it. We never show it again after you save it (only the last 4 characters), never write it to logs, and
        never share it with another workspace. Only owners and admins can add, replace or remove a key, and each of
        those actions is recorded without the key itself. When you remove a key we delete it immediately.
      </p>

      <LegalHeading>Team members</LegalHeading>
      <p>
        When a customer invites someone to their workspace, we hold that person’s name, email, role and activity in the
        workspace, to run the workspace and keep an audit trail. Workspace owners and admins can see what members do in
        the workspace.
      </p>

      <LegalHeading>Connected mailboxes</LegalHeading>
      <p>
        You can connect a mailbox by signing in with Microsoft or Google, through your company administrator, or with an
        app password and server settings. When you sign in with Microsoft or Google we never see your password. App
        passwords and access tokens are stored encrypted and used only to run your mailbox in {SITE.name}. We use access
        to your mailbox only to:
      </p>
      <LegalList items={MAILBOX_ACCESS} />
      <p>
        We don’t read the rest of your mailbox, we don’t use your email data for advertising, and we never sell it. Our
        staff only look at mailbox data as described in Support access below, or when the law requires it.
      </p>

      <LegalHeading>Support access</LegalHeading>
      <p>
        When you ask us for help, or to investigate security or abuse, {SITE.name} support staff may view your account,
        including emails in your connected mailboxes, only to fix the problem. We never use this access for anything
        else, and every access is logged.
      </p>

      <LegalHeading>Google user data</LegalHeading>
      <p>
        {SITE.name}’s use and transfer to any other app of information received from Google APIs will adhere to the
        Google API Services User Data Policy, including the Limited Use requirements.
      </p>

      <LegalHeading>How we use AI</LegalHeading>
      <p>
        We send the text of replies, and the details you give us about your business and the people you want to reach,
        to our AI provider to sort replies (interested, not interested, out of office) and to help write emails. This is
        only used to provide these features to you. It isn’t used to train AI models.
      </p>

      <LegalHeading>People our customers contact</LegalHeading>
      <p>
        To find the right person at an organisation, we use business contact details (name, job title, work email,
        organisation) from third party data providers and public sources. Our customers use these to send business
        emails under legitimate interests. If you receive an email sent through {SITE.name}, you can opt out by replying
        or using the unsubscribe option, and you won’t be contacted again by that sender. You can also email{' '}
        {SITE.contactEmail} to ask what we hold about you or to have it deleted.
      </p>

      <LegalHeading>Sharing your data</LegalHeading>
      <p>
        We don’t sell personal data. We share it only with the providers that help us run {SITE.name}, under contracts
        that protect it:
      </p>
      <LegalList items={PROVIDERS} />
      <p>
        A list of the providers we use is available on request. Some of them process data in other countries. When they
        do, we use the safeguards the law requires, such as standard contractual clauses.
      </p>

      <LegalHeading>Why we’re allowed to use it</LegalHeading>
      <p>
        We use our customers’ data to provide the service they signed up for (our contract with them), and to meet legal
        and accounting duties. We use business contact details for B2B outreach under legitimate interests, balanced
        against the rights of the people contacted, who can opt out at any time.
      </p>

      <LegalHeading>Keeping it safe</LegalHeading>
      <p>
        Data is encrypted in transit and at rest. Mailbox passwords, access tokens and provider keys are encrypted
        separately, and access is limited to the people and systems that need it.
      </p>

      <LegalHeading>How long we keep it</LegalHeading>
      <p>
        When you disconnect a mailbox, we delete its access tokens or password straight away and the email data we
        stored for it within 30 days. Account data is kept while your account is open and for up to 6 years afterwards
        for legal and accounting reasons. Opt outs are kept permanently so nobody is contacted again.
      </p>

      <LegalHeading>Your rights</LegalHeading>
      <p>
        You can ask to see, correct, delete or move your data, or object to how we use it, by emailing{' '}
        {SITE.contactEmail}. You can also complain to the data protection authority where you live.
      </p>

      <LegalHeading>Changes to this policy</LegalHeading>
      <p>
        We’ll update the date at the top of this page when this policy changes, and email our customers about any
        important change.
      </p>
    </LegalArticle>
  );
}
