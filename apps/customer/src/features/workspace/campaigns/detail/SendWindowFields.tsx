'use client';

import Field from '@leadoko/ui/components/ui/Field';
import PillCheck from '@leadoko/ui/components/ui/PillCheck';
import Select from '@leadoko/ui/components/ui/Select';
import { useId } from 'react';
import type { SendWindow } from '../../data/types';

// The safe window (backend libs/sending/limits.ts): working days, 8am to 6pm. A campaign can only narrow it.
const DAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
] as const;
const WEEKDAYS = [1, 2, 3, 4, 5];
const HOURS_START = 8;
const HOURS_END = 18;

/** The full window, what a campaign sends in until it narrows it. */
export const FULL_WINDOW: SendWindow = { days: WEEKDAYS, fromHour: HOURS_START, untilHour: HOURS_END };

/** True when the window is the full one, so it is saved as "none" rather than a copy of the default. */
export const isFullWindow = (window: SendWindow) =>
  window.fromHour === HOURS_START &&
  window.untilHour === HOURS_END &&
  WEEKDAYS.every((day) => window.days.includes(day));

const hourLabel = (hour: number) => (hour === 12 ? '12pm' : hour > 12 ? `${hour - 12}pm` : `${hour}am`);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

type SendWindowFieldsProps = { value: SendWindow; onChange: (window: SendWindow) => void };

/** Which days we send, and from when until when. Saturday and Sunday show but cannot be picked. */
export default function SendWindowFields({ value, onChange }: SendWindowFieldsProps) {
  const id = useId();

  const toggleDay = (day: number) =>
    onChange({
      ...value,
      days: value.days.includes(day) ? value.days.filter((d) => d !== day) : [...value.days, day].sort(),
    });

  return (
    <>
      <fieldset className="grid min-w-0 gap-2 border-0 p-0">
        <legend className="mb-2 font-bold text-[15px]">Which days we send</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map(({ day, label }) => (
            <PillCheck
              key={day}
              id={`${id}day${day}`}
              checked={value.days.includes(day)}
              disabled={!WEEKDAYS.includes(day)}
              onChange={() => toggleDay(day)}
            >
              {label}
            </PillCheck>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3.5 min-[761px]:grid-cols-2">
        <Field htmlFor={`${id}from`} label="From">
          <Select
            id={`${id}from`}
            value={value.fromHour}
            onChange={(event) => onChange({ ...value, fromHour: Number(event.target.value) })}
          >
            {range(HOURS_START, HOURS_END - 1).map((hour) => (
              <option key={hour} value={hour} disabled={hour >= value.untilHour}>
                {hourLabel(hour)}
              </option>
            ))}
          </Select>
        </Field>
        <Field htmlFor={`${id}until`} label="Until">
          <Select
            id={`${id}until`}
            value={value.untilHour}
            onChange={(event) => onChange({ ...value, untilHour: Number(event.target.value) })}
          >
            {range(HOURS_START + 1, HOURS_END).map((hour) => (
              <option key={hour} value={hour} disabled={hour <= value.fromHour}>
                {hourLabel(hour)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </>
  );
}
