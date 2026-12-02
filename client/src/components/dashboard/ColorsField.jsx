import { useState } from 'react';
import { useFieldArray, Controller } from 'react-hook-form';
import { Plus, X, ArrowUp, ArrowDown } from 'lucide-react';
import { Button, IconButton, Input } from '@/components/ui';
import { cn } from '@/utils/format';

export const MAX_COLORS = 12;
const HEX = /^#[0-9a-f]{6}$/i;

/** One-click starting points; the admin can still rename or re-pick any of them. */
const PRESETS = [
  { name: 'Black', hex: '#111111' },
  { name: 'Charcoal', hex: '#3a3a3a' },
  { name: 'Gold', hex: '#d4af37' },
  { name: 'Champagne', hex: '#e6d8b5' },
  { name: 'Ivory', hex: '#f5f1e8' },
  { name: 'White', hex: '#ffffff' },
  { name: 'Silver', hex: '#c0c0c0' },
  { name: 'Navy', hex: '#1f2a44' },
];

/** Native colour picker styled as a round swatch. Keeps working while the hex text is mid-edit. */
function Swatch({ value, onChange, label, size = 'h-10 w-10' }) {
  return (
    <label className={cn('relative block shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-line-strong ring-offset-2 ring-offset-surface transition hover:ring-gold', size)} title={label}>
      <span className="absolute inset-0" style={{ background: HEX.test(value || '') ? value : '#000000' }} />
      <input
        type="color"
        aria-label={label}
        value={HEX.test(value || '') ? value.toLowerCase() : '#000000'}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </label>
  );
}

/**
 * Repeatable "colours this product comes in" editor for react-hook-form.
 * Values: [{ name, hex }] under `name` (default "colors").
 */
export function ColorsField({ control, register, errors, name = 'colors' }) {
  const list = useFieldArray({ control, name });
  const [draft, setDraft] = useState({ name: '', hex: '#d4af37' });
  const [draftError, setDraftError] = useState('');
  const full = list.fields.length >= MAX_COLORS;
  const taken = (n) => list.fields.some((f) => f.name?.trim().toLowerCase() === n.trim().toLowerCase());

  const add = (c = draft) => {
    const n = c.name.trim();
    if (!n) return setDraftError('Give the colour a name, e.g. “Midnight black”.');
    if (n.length > 30) return setDraftError('Keep the name under 30 characters.');
    if (!HEX.test(c.hex)) return setDraftError('Pick a colour or type a hex code like #D4AF37.');
    if (taken(n)) return setDraftError(`“${n}” is already added.`);
    if (full) return setDraftError(`Up to ${MAX_COLORS} colours.`);
    list.append({ name: n, hex: c.hex.toLowerCase() });
    // Presets leave whatever the admin is typing alone; the manual row clears its name for the next colour.
    if (c === draft) setDraft((d) => ({ ...d, name: '' }));
    setDraftError('');
    return undefined;
  };

  const rootError = errors?.[name]?.root?.message || errors?.[name]?.message;

  return (
    <div className="space-y-4">
      {list.fields.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-4 py-5 text-center text-sm text-ink-muted">No colours yet. Add the shades this product comes in — they appear as swatches on the product page.</p>
      ) : (
        <ul className="space-y-2" aria-label="Product colours">
          {list.fields.map((f, i) => {
            const err = errors?.[name]?.[i];
            return (
              <li key={f.id} className="rounded-md border border-line bg-sunken p-2.5">
                <div className="flex items-center gap-2.5">
                  <Controller
                    control={control}
                    name={`${name}.${i}.hex`}
                    render={({ field }) => (
                      <>
                        <Swatch value={field.value} onChange={(v) => field.onChange(v)} label={`Pick colour ${i + 1}`} />
                        <div className="grid min-w-0 flex-1 grid-cols-[1fr_7.5rem] gap-2">
                          <Input aria-label={`Colour ${i + 1} name`} placeholder="Name" maxLength={30} invalid={!!err?.name} {...register(`${name}.${i}.name`)} />
                          <Input
                            aria-label={`Colour ${i + 1} hex code`}
                            value={field.value || ''}
                            onChange={(e) => field.onChange(e.target.value.trim())}
                            onBlur={field.onBlur}
                            maxLength={7}
                            spellCheck={false}
                            invalid={!!err?.hex}
                            className="font-mono uppercase"
                          />
                        </div>
                      </>
                    )}
                  />
                  <div className="flex shrink-0 items-center">
                    <IconButton label={`Move colour ${i + 1} up`} icon={ArrowUp} size="icon-sm" disabled={i === 0} onClick={() => list.move(i, i - 1)} />
                    <IconButton label={`Move colour ${i + 1} down`} icon={ArrowDown} size="icon-sm" disabled={i === list.fields.length - 1} onClick={() => list.move(i, i + 1)} />
                    <IconButton label={`Remove colour ${i + 1}`} icon={X} size="icon-sm" variant="danger-ghost" onClick={() => list.remove(i)} />
                  </div>
                </div>
                {(err?.name?.message || err?.hex?.message) && (
                  <p role="alert" className="mt-1.5 pl-[3.25rem] text-xs text-danger-fg">{err?.name?.message || err?.hex?.message}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Add a colour */}
      <div className="rounded-md border border-line p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Swatch value={draft.hex} onChange={(hex) => { setDraft((d) => ({ ...d, hex })); setDraftError(''); }} label="Pick a new colour" />
          <div className="min-w-[10rem] flex-1">
          <Input
            aria-label="New colour name"
            placeholder="Colour name, e.g. Midnight black"
            maxLength={30}
            value={draft.name}
            disabled={full}
            onChange={(e) => { setDraft((d) => ({ ...d, name: e.target.value })); setDraftError(''); }}
            // Enter adds the colour instead of submitting the whole product form.
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          />
          </div>
          <div className="w-28 shrink-0">
          <Input
            aria-label="New colour hex code"
            value={draft.hex}
            maxLength={7}
            spellCheck={false}
            disabled={full}
            onChange={(e) => { setDraft((d) => ({ ...d, hex: e.target.value.trim() })); setDraftError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
            className="font-mono uppercase"
          />
          </div>
          <Button size="sm" variant="secondary" icon={Plus} disabled={full} onClick={() => add()}>Add colour</Button>
        </div>
        {draftError && <p role="alert" className="mt-2 text-xs text-danger-fg">{draftError}</p>}

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">Quick add</span>
          {PRESETS.map((p) => {
            const added = taken(p.name);
            return (
              <button
                key={p.name}
                type="button"
                disabled={added || full}
                onClick={() => add(p)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs text-ink-soft transition-colors hover:border-gold hover:text-gold-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink-soft"
                aria-label={added ? `${p.name} already added` : `Add ${p.name}`}
              >
                <span className="h-3 w-3 rounded-full ring-1 ring-line-strong" style={{ background: p.hex }} aria-hidden />
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-ink-muted">
        {list.fields.length}/{MAX_COLORS} colours. Shown on the product page in this order. Colours are for display — stock and price still come from the variants.
      </p>
      {rootError && <p role="alert" className="text-sm text-danger-fg">{rootError}</p>}
    </div>
  );
}
