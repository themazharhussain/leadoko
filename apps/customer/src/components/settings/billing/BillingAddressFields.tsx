import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Select from '@leadoko/ui/components/ui/Select';
import { countryList } from '@leadoko/ui/constants/countries';
import type { useFormState } from '@leadoko/ui/hooks/useFormState';
import { capitalizeName } from '@leadoko/ui/utils/format';
import { type BillingAddress, type billingAddressSchema, postcodeFor, tidyPostcode } from './billingAddress';

type AddressForm = ReturnType<typeof useFormState<typeof billingAddressSchema, BillingAddress>>;

// Read once: the browser names every country, and the list never changes while the page is open.
const COUNTRIES = typeof Intl === 'undefined' ? [] : countryList();

/** Name and address for the invoice, with placeholders, as our own inputs (Stripe's box can't take placeholders). */
export default function BillingAddressFields({ form }: { form: AddressForm }) {
  const country = form.values.country;
  const postcode = postcodeFor(country);
  return (
    <div className="grid gap-4">
      <Field htmlFor={form.id('name')} label="Full name" error={form.errors.name}>
        <Input
          autoComplete="name"
          autoCapitalize="words"
          placeholder="Sam Taylor"
          {...form.bind('name', { format: capitalizeName })}
        />
      </Field>
      <Field htmlFor={form.id('country')} label="Country" error={form.errors.country}>
        <Select autoComplete="country" {...form.bind('country')}>
          <option value="" disabled>
            Choose a country
          </option>
          {COUNTRIES.map((option) => (
            <option key={option.code} value={option.code}>
              {option.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field htmlFor={form.id('line1')} label="Address" error={form.errors.line1}>
        <Input
          autoComplete="address-line1"
          placeholder="12 Main Street"
          {...form.bind('line1', { format: capitalizeName })}
        />
      </Field>
      <Field htmlFor={form.id('line2')} label="Address line 2" note="optional">
        <Input
          autoComplete="address-line2"
          placeholder="Flat, unit or floor"
          {...form.bind('line2', { format: capitalizeName })}
        />
      </Field>
      <div className="grid gap-4 min-[561px]:grid-cols-2">
        <Field htmlFor={form.id('city')} label="Town or city" error={form.errors.city}>
          <Input
            autoComplete="address-level2"
            placeholder={country === 'GB' ? 'Manchester' : undefined}
            {...form.bind('city', { format: capitalizeName })}
          />
        </Field>
        <Field
          htmlFor={form.id('postcode')}
          label={postcode.label}
          note={postcode.optional ? 'optional' : undefined}
          error={form.errors.postcode}
        >
          <Input
            autoComplete="postal-code"
            autoCapitalize="characters"
            placeholder={postcode.placeholder || undefined}
            spellCheck={false}
            maxLength={country === 'GB' ? 8 : 12}
            {...form.bind('postcode', {
              format: (value) => value.toUpperCase(),
              tidy: (value) => tidyPostcode(country, value),
            })}
          />
        </Field>
      </div>
    </div>
  );
}
