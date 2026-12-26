'use client';
import { Field } from '../../look';
import { MAX_LEN } from './lib';

// In the order they stand in the email. The names are the ones the preview uses (previewHighlight.js).
const FIELDS = [
  ['name', 'Template name', 'e.g. Diwali 2026 sale'],
  ['subject', 'Subject', 'e.g. Big Diwali sale: 20% off'],
  ['headline', 'Headline', 'e.g. Your biggest sale of the year'],
  ['eyebrow', 'Small top line (optional)', 'e.g. Special offer'],
  ['body', 'Message', 'Write your email here'],
  ['offerText', 'Offer line (optional)', 'e.g. 20% OFF'],
  ['note', 'Small print (optional)', 'e.g. Ends 31 October'],
  ['ctaLabel', 'Button (optional)', 'Shop now'],
  ['ctaUrl', 'Button link (optional)', 'https://…'],
];

const errorOf = (saveError, field) => (saveError && typeof saveError === 'object' && saveError.field === field ? saveError.error : null);

export default function WordsCard({ draft, setDraftField, saveError }) {
  return (
    <div className="lo-g es-wo">
      {FIELDS.map(([key, name, placeholder]) => {
        const value = draft[key] || '';
        const max = MAX_LEN[key];
        const error = errorOf(saveError, key);
        const input = {
          className: 'lo-i', value, maxLength: max, placeholder, 'aria-invalid': error ? true : undefined,
          onChange: (e) => setDraftField(key, e.target.value),
        };
        // The room left only matters near the end of it
        const label = max && value.length >= max * 0.8 ? <span className="es-lb">{name}<i>{`${value.length}/${max}`}</i></span> : name;
        return (
          <Field key={key} label={label} error={error} data-field={key}>
            {key === 'body' ? <textarea {...input} /> : <input {...input} />}
          </Field>
        );
      })}
    </div>
  );
}
