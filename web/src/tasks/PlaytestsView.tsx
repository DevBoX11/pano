/* Oyun testleri sayfası: oturumlar görev belgesinde (belge 2, `tests`) saklanır; notlar hata ve göreve dönüşür. */
import { Page, PageHeader } from '@/components/layout';
import { PlaytestsTab } from './Playtests';

export function PlaytestsView() {
  return (
    <Page>
      <PageHeader title="Oyun testleri" desc="Test oturumları, oyuncu notları ve en çok kafa karıştıran yerler." />
      <PlaytestsTab />
    </Page>
  );
}
