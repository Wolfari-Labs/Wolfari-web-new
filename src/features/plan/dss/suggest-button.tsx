import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function SuggestButton({ onClick, className }: { onClick: () => void; className?: string }) {
  const { t } = useTranslation();
  return (
    <Button size="sm" onClick={onClick} className={cn('min-h-10 px-4', className)}>
      <Sparkles aria-hidden="true" />
      {t('planner.open')}
    </Button>
  );
}
