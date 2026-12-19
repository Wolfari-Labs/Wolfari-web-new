import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <EmptyState
        size="page"
        scene="lost"
        title={t('errors.pageNotFoundTitle')}
        body={t('errors.pageNotFoundBody')}
        action={
          <Button asChild>
            <Link to="/">{t('nav.home')}</Link>
          </Button>
        }
      />
    </div>
  );
}
