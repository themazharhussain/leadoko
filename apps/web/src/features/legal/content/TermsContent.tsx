import { SITE } from '@leadoko/ui/constants/site';
import LegalArticle, { LegalHeading, LegalList } from '../components/LegalArticle';

// TODO: legal review before launch. Confirm the company name, address and plan details.

const SERVICE = [
  'Finding organisations and the right people to contact, based on the description you give us.',
  'Checking email addresses before anything is sent.',
  'Sending the emails you set up from your own connected mailboxes, and following up.',
  'Stopping follow-ups when someone replies, and sorting replies for you.',
  'Warming up your mailboxes so your emails are more likely to reach the inbox.',
] as const;

const ACCEPTABLE_USE = [
  'Only send relevant business emails to people at organisations, never to personal consumer addresses.',
  'Follow the email and data protection laws that apply to you, including UK GDPR and PECR.',
  'Say who you are in every email, and honour every opt out. We stop emailing anyone who opts out.',
  'Don’t send spam, misleading subject lines or content, or anything unlawful or harmful.',
  'Don’t try to get around sending limits, unsubscribe handling or our safety checks.',
  'Only connect mailboxes you own or are allowed to use, and follow your email provider’s own terms.',
] as const;

const WARM_UP = [
  'Your mailbox sends and receives automatic warm-up emails with other mailboxes in the Leadoko network, including mailboxes owned by other customers and by us.',
  'Leadoko opens, replies to, marks and moves warm-up emails out of spam, and files them in their own folder so they don’t fill your inbox.',
  'Please don’t delete warm-up emails or mark them as spam, as this harms every mailbox in the network. We may remove a mailbox from warm-up if this happens.',
  'You can switch warm-up off at any time.',
] as const;

export default function TermsContent() {
  return (
    <LegalArticle title="Terms of use">
      <p>
        These terms cover your use of {SITE.name}, provided by {SITE.companyName} (“we”, “us”). By creating an account
        you agree to them.
      </p>

      <LegalHeading>What {SITE.name} does</LegalHeading>
      <LegalList items={SERVICE} />

      <LegalHeading>The service can change</LegalHeading>
      <p>
        {SITE.name} is always being improved. We may add, change or remove features at any time, with or without notice,
        and we may set or change limits on how features are used. Things we say about future plans, on our website or
        anywhere else, are intentions, not promises, and buying {SITE.name} doesn’t oblige us to build anything in
        particular. If we ever remove something central to what you pay for, we’ll tell you and you can cancel before
        your next renewal.
      </p>

      <LegalHeading>Your account</LegalHeading>
      <p>
        You must be 18 or over and using {SITE.name} for business purposes. You’re responsible for keeping your login
        secure, for the emails you choose to send and for everything sent from mailboxes you connect.
      </p>

      <LegalHeading>How you can use {SITE.name}</LegalHeading>
      <LegalList items={ACCEPTABLE_USE} />

      <LegalHeading>Warm-up</LegalHeading>
      <p>When warm-up is switched on for a mailbox:</p>
      <LegalList items={WARM_UP} />

      <LegalHeading>Contact data</LegalHeading>
      <p>
        Contact details we find for you come from third party data providers and public sources. We check them before
        use, but we can’t guarantee they are complete or up to date. Use them only for your own business outreach
        through {SITE.name}. Don’t sell or share them.
      </p>

      <LegalHeading>Emails written with AI</LegalHeading>
      <p>
        {SITE.name} can suggest and write emails for you. Please read them before they go out. You’re responsible for
        what is sent in your name.
      </p>

      <LegalHeading>Sending limits and safety</LegalHeading>
      <p>
        To protect your mailboxes and everyone else’s, we set daily sending limits and may automatically pause a
        mailbox, campaign or account when bounces, spam complaints or other warning signs get too high. We can suspend
        accounts that break these terms or put our service or sending reputation at risk. A suspension for breaking
        these terms does not entitle you to a refund.
      </p>

      <LegalHeading>You are the sender</LegalHeading>
      <p>
        For every law that applies to email, you are the sender of every email sent from your account, and you’re
        responsible for having a lawful basis to contact each person. If we receive an abuse complaint about your
        sending, you agree to answer our questions about it within 5 business days. Not cooperating with an abuse
        investigation is grounds for ending your account without a refund.
      </p>

      <LegalHeading>Services we depend on</LegalHeading>
      <p>
        {SITE.name} works with services run by others: email providers such as Google and Microsoft and our payment
        provider. When you connect a mailbox, their terms apply to your use of it as well as ours. We choose these
        services carefully, but we don’t control them, and we’re not responsible when one of them changes, has an
        outage, or suspends an account because of how it was used. If your conduct causes one of them to charge us, you
        agree to cover that cost.
      </p>

      <LegalHeading>Your team</LegalHeading>
      <p>
        You can invite people into your workspace and choose what they can do. You’re responsible for everyone you
        invite and for everything done in your workspace, so remove people when they leave and keep your own sign-in
        safe. We act on instructions from anyone signed in to your workspace with permission to give them.
      </p>

      <LegalHeading>Plans and payment</LegalHeading>
      <p>
        Plans and other recurring purchases are billed monthly in advance and renew automatically until you cancel. Each
        plan includes a monthly number of new contacts found for you. Unused contacts don’t roll over to the next month,
        and you can buy more when you need them. You can cancel at any time and everything you’ve paid for runs to the
        end of the period you’ve paid for. We’ll give you at least 30 days’ notice of any price change, and changes
        apply from your next renewal.
      </p>

      <LegalHeading>Refunds</LegalHeading>
      <p>
        All purchases are final and non-refundable, including plans and add-ons, except in the narrow cases set out in
        our refund and cancellation policy, which forms part of these terms. Please read it before buying. Where we make
        an exception, we may issue account credit rather than cash.
      </p>

      <LegalHeading>Card disputes</LegalHeading>
      <p>
        If you think a charge is wrong, contact us at {SITE.contactEmail} first. You agree not to raise a chargeback for
        charges correctly made under these terms. If one is raised anyway, we may suspend the account while the dispute
        is open and will contest it with our records of the order, your acceptance at checkout and the service provided.
      </p>

      <LegalHeading>Taxes</LegalHeading>
      <p>
        Our prices are shown without VAT unless the page says otherwise. Where VAT or a similar tax applies, it’s added
        at checkout and shown on your invoice.
      </p>

      <LegalHeading>What we each own</LegalHeading>
      <p>
        {SITE.name}, its software, design and name belong to us. Your data belongs to you: your campaigns, your emails,
        your replies and your contact lists. You give us permission to handle that data only to run the service for you.
        If you send us ideas or feedback, we can use them to improve {SITE.name} without owing you anything.
      </p>

      <LegalHeading>New and experimental features</LegalHeading>
      <p>
        We sometimes release features early, labelled as new or beta. They may change or be withdrawn at any time and
        are provided as they are, without promises, while they’re in that state.
      </p>

      <LegalHeading>Data protection</LegalHeading>
      <p>
        Each of us is responsible for following data protection law for our part. For the personal data in your
        campaigns and contact lists, you decide who to contact and why, and we process it on your instructions. Our
        privacy policy explains how we handle personal data.
      </p>

      <LegalHeading>Ending your account</LegalHeading>
      <p>
        You can close your account at any time. When you do, we stop sending, disconnect your mailboxes and delete your
        data as set out in our privacy policy. We can end your account with 30 days’ notice, or immediately if you
        seriously or repeatedly break these terms, and in that case refund nothing.
      </p>

      <LegalHeading>No guarantees</LegalHeading>
      <p>
        {SITE.name} is provided as it is. Outreach depends on many things outside our control: who you contact, what you
        offer, how email providers treat each message on the day. So while we build everything to maximise your results,
        we can’t guarantee results, reply rates, inbox placement, delivery of any particular email or uninterrupted
        service, and reports and health scores in the app are a best reading, not a promise.
      </p>

      <LegalHeading>Our responsibility</LegalHeading>
      <p>
        We’re not liable for indirect losses such as lost profits, lost business or lost data, and our total liability
        to you is limited to the fees you paid us in the 12 months before a claim. If a claim is brought against us
        because of what you sent, who you contacted or content you provided, you agree to cover the costs and losses it
        causes us. Nothing in these terms limits liability that can’t be limited by law.
      </p>

      <LegalHeading>Changes to these terms</LegalHeading>
      <p>We’ll tell you by email at least 30 days before any important change takes effect.</p>

      <LegalHeading>General</LegalHeading>
      <p>
        These terms are the whole agreement between us about {SITE.name}. If a court finds one part unenforceable, the
        rest still stands, and if we don’t enforce something straight away we’re not giving it up. You can’t transfer
        your account to someone else without asking us; we may transfer this agreement if {SITE.name} is sold or
        reorganised, and your rights stay the same. These terms are governed by the laws of England and Wales, and the
        courts of England and Wales have exclusive jurisdiction. Questions? Email {SITE.contactEmail}.
      </p>
    </LegalArticle>
  );
}
