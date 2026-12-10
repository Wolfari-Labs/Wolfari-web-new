import { useState } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDresscodeCopy } from './dresscode-copy';
import { OutfitCard } from './outfit-card';
import type { DresscodeRepository, OutfitSuggestion } from './dresscode-types';
import styles from './dresscode-choice.module.css';

const searchable = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim();

export function OutfitLibraryDialog({
  outfits,
  selectedNames,
  repository,
  tripId,
  version,
  onPick,
  onClose,
}: {
  outfits: readonly OutfitSuggestion[];
  selectedNames: ReadonlySet<string>;
  repository: DresscodeRepository;
  tripId: string;
  version: number;
  onPick: (outfit: OutfitSuggestion) => void;
  onClose: () => void;
}) {
  const { language } = useDresscodeCopy();
  const english = language === 'en';
  const [query, setQuery] = useState('');
  const tropicalOutfit = outfits.find((outfit) => outfit.id === 'do_bo_nhiet_doi');
  const orderedOutfits = outfits.filter((outfit) => outfit.id !== 'do_bo_nhiet_doi');
  if (tropicalOutfit) orderedOutfits.splice(5, 0, tropicalOutfit);
  const results = orderedOutfits.filter((outfit) =>
    searchable(outfit.name).includes(searchable(query)),
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        title={english ? 'Clothing style library' : 'Thư viện kiểu trang phục'}
        description={
          english
            ? 'Browse reference styles. Library entries have not been ranked for your itinerary.'
            : 'Chọn mẫu tham khảo. Các kiểu trong thư viện chưa được xếp hạng theo lịch trình.'
        }
        className={styles.libraryDialog}
      >
        <div className={styles.librarySearch}>
          <Input
            aria-label={english ? 'Search clothing styles' : 'Tìm kiểu trang phục'}
            placeholder={english ? 'Search by style name…' : 'Tìm theo tên kiểu trang phục…'}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <span>
            {results.length}/{outfits.length}
          </span>
        </div>
        <div
          className={styles.libraryResults}
          role="group"
          aria-label={english ? 'Library styles' : 'Các kiểu trong thư viện'}
        >
          {results.map((outfit) => (
            <div key={outfit.id} className="grid min-w-0 content-start gap-2">
              <OutfitCard
                name={outfit.name}
                selected={selectedNames.has(
                  outfit.name.normalize('NFKC').trim().toLocaleLowerCase('vi'),
                )}
                onSelect={() => {
                  onPick(outfit);
                  onClose();
                }}
                repository={repository}
                tripId={tripId}
                mediaId={outfit.media_ids?.[0]}
                referenceImage={outfit.reference_image}
                version={version}
                showCaption={false}
                className={styles.outfitButton}
              />
            </div>
          ))}
          {!results.length && (
            <p className={styles.libraryEmpty}>
              {english
                ? 'No styles match this search.'
                : 'Không tìm thấy kiểu trang phục phù hợp từ khóa.'}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
