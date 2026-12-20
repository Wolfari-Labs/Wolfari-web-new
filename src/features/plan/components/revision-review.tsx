import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

export type ReviewField = {
  id: string;
  label: string;
  before: string;
  mine: string;
  latest: string;
};

/** Only fields edited on both sides require a choice. Keep unrelated draft fields. */
export function RevisionReview({
  fields,
  onApply,
}: {
  fields: ReviewField[];
  onApply: (keep: (key: string) => boolean) => void;
}) {
  const { t } = useTranslation();
  const prefix = useId();
  const [choices, setChoices] = useState<Record<string, 'mine' | 'latest'>>({});
  const changed = fields.filter((field) => field.before !== field.latest);
  const collision = (field: ReviewField) =>
    field.mine !== field.before && field.mine !== field.latest;
  return (
    <section
      className="grid gap-3 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm"
      aria-label={t('planSafety.review')}
    >
      <p role="status" className="font-medium">
        {t('planSafety.reviewHint')}
      </p>
      {changed.map((field) => (
        <fieldset key={field.id} className="grid min-w-0 gap-1 break-words">
          <legend className="font-bold">{field.label}</legend>
          {collision(field) ? (
            <>
              <p className="text-xs">{t('planSafety.before', { value: field.before || '—' })}</p>
              {(['latest', 'mine'] as const).map((choice) => (
                <label key={choice} className="flex items-start gap-2">
                  <input
                    type="radio"
                    name={prefix + field.id}
                    checked={choices[field.id] === choice}
                    onChange={() => setChoices((old) => ({ ...old, [field.id]: choice }))}
                  />
                  <span className="min-w-0">
                    {t(`planSafety.${choice}`, { value: field[choice] || '—' })}
                  </span>
                </label>
              ))}
            </>
          ) : (
            <p>{t('planSafety.latest', { value: field.latest || '—' })}</p>
          )}
        </fieldset>
      ))}
      <Button
        type="button"
        size="sm"
        className="justify-self-start"
        disabled={changed.some((field) => collision(field) && !choices[field.id])}
        onClick={() =>
          onApply((key) => {
            const item = changed.find((field) => field.id === key);
            return !item || (collision(item) && choices[key] === 'mine');
          })
        }
      >
        {t('planSafety.review')}
      </Button>
    </section>
  );
}
