import { SITE } from '@leadoko/ui/constants/site';
import LegalArticle, { LegalHeading, LegalList } from '@/components/legal/LegalArticle';

// TODO: legal review before launch. Confirm the exception list and the chargeback wording.

const COVERED = [
  'Subscription plans and plan upgrades.',
  'Add-ons, extra contacts and any other paid feature.',
] as const;

const EXCEPTIONS = [
  'A duplicate charge caused by an error in our billing system.',
  'A paid service we failed to provide within 7 business days of payment, where the failure was solely our fault.',
] as const;

const CANCEL = [
  'Cancelling stops the next billing cycle from being charged. Nothing is charged after you cancel.',
  'Everything you have paid for keeps working until the end of the period you have paid for.',
  'No refunds are given for unused time, unused contacts or a partly used period.',
] as const;

export default function RefundsContent() {
  return (
    <LegalArticle title="Refund and cancellation policy">
      <p>
        This policy covers every purchase made on {SITE.name}. Please check your plan, quantities and selections
        carefully before paying, because all purchases are final.
      </p>

      <LegalHeading>All purchases are final</LegalHeading>
      <p>
        Every purchase on {SITE.name} is final and non-refundable. Once a payment is completed we do not issue full or
        partial refunds. This applies to all our products and services, including:
      </p>
      <LegalList items={COVERED} />

      <LegalHeading>The only exceptions</LegalHeading>
      <p>We will consider a refund only in these situations:</p>
      <LegalList items={EXCEPTIONS} />
      <p>
        Meeting one of these conditions does not guarantee a refund. Each case is reviewed and decided at our sole
        discretion, and where we do make an exception we may issue it as account credit rather than cash.
      </p>

      <LegalHeading>Cancelling</LegalHeading>
      <p>You can cancel your plan at any time from your account settings.</p>
      <LegalList items={CANCEL} />

      <LegalHeading>Card disputes</LegalHeading>
      <p>
        If you believe a charge is wrong, contact us at {SITE.contactEmail} first and we will look into it quickly. You
        agree not to raise a card dispute or chargeback for charges made under this policy, which you accepted at
        checkout. If a dispute is raised against a charge that was made correctly, we may suspend the account while it
        is open, we will contest it with our records of your order, your acceptance of this policy and the service
        provided, and we may recover the costs the dispute causes us.
      </p>

      <LegalHeading>Questions</LegalHeading>
      <p>
        If anything here is unclear, email {SITE.contactEmail} before you buy. We would much rather answer a question
        first than disappoint you after a payment.
      </p>
    </LegalArticle>
  );
}
