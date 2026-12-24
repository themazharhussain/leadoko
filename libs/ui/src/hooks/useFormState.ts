'use client';

import { type ChangeEvent, useId, useState } from 'react';
import type { z } from 'zod';
import { type FieldErrors, validateForm } from '../utils/validation';

type StringFields = Record<string, string>;

type BindOptions = {
  /** Tidies the value as it is typed, e.g. capitalising a name. Must keep the length, so the caret stays put. */
  format?: (value: string) => string;
  /** Tidies the value when the field is left, e.g. spacing a postcode. May change the length. */
  tidy?: (value: string) => string;
};

/**
 * Values + per-field errors for a plain form, validated by a zod schema.
 *
 *   const form = useFormState(accountSchema, { name: '', email: '' });
 *   <Field htmlFor={form.id('name')} error={form.errors.name}>
 *     <Input {...form.bind('name')} />
 *   </Field>
 *   const data = form.validate(); // null and errors shown when invalid
 *
 * A field is checked when you leave it (if something was typed), and once it shows an error it is checked on every
 * key, so the error goes the moment it is fixed.
 */
export function useFormState<S extends z.ZodType, T extends StringFields>(schema: S, initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [errors, setErrors] = useState<FieldErrors<T>>({});
  const prefix = useId();

  /** Unique per form instance, so two forms on a page never share ids. */
  const id = (name: keyof T & string) => `${prefix}${name}`;

  const setValue = (name: keyof T, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
  };

  // This one field's message for these values, leaving the other fields' errors as they are.
  const checkField = (name: keyof T, next: T) => {
    const fieldErrors = validateForm(schema, next).errors as FieldErrors<T> | null;
    const message = fieldErrors?.[name];
    setErrors((current) => ({ ...current, [name]: message }));
  };

  const bind = (name: keyof T & string, options: BindOptions = {}) => ({
    id: id(name),
    name,
    value: values[name],
    invalid: Boolean(errors[name]),
    'aria-describedby': errors[name] ? `${id(name)}-error` : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const input = event.target;
      const typed = input.value;
      const value = options.format ? options.format(typed) : typed;
      if (value !== typed && 'setSelectionRange' in input) keepCaret(input);
      const next = { ...values, [name]: value };
      setValue(name, value);
      if (errors[name]) checkField(name, next);
    },
    onBlur: () => {
      const value = options.tidy ? options.tidy(values[name]) : values[name];
      const next = { ...values, [name]: value };
      if (value !== values[name]) setValue(name, value);
      if (value.trim()) checkField(name, next);
    },
  });

  const validate = (): z.infer<S> | null => {
    const result = validateForm(schema, values);
    setErrors((result.errors ?? {}) as FieldErrors<T>);
    if (result.errors) focusFirstInvalid();

    return result.data;
  };

  return { values, errors, setValue, id, bind, validate };
}

// React moves the caret to the end when it writes a changed value; put it back where the person was typing.
function keepCaret(input: HTMLInputElement | HTMLTextAreaElement) {
  const { selectionStart, selectionEnd } = input;
  if (selectionStart === null || selectionEnd === null) return;
  requestAnimationFrame(() => input.setSelectionRange(selectionStart, selectionEnd));
}

/** Move focus to the first field marked invalid, after React has painted the errors. */
export function focusFirstInvalid(): void {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}
