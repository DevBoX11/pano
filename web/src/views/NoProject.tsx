import { FolderSimple } from '@phosphor-icons/react';
import { Page } from '@/components/layout';
import { Empty } from '@/components/ui/misc';

/** Hiçbir projeye üye olmayan kişi proje sayfasını açınca */
export function NoProject() {
  return (
    <Page>
      <Empty icon={FolderSimple} title="Henüz bir projen yok">
        <p className="max-w-[42ch] text-[13px] text-muted-foreground">
          Bir proje sahibi seni ekibine eklediğinde ya da sistem yöneticisi senin için proje açtığında burada çalışmaya başlarsın.
        </p>
      </Empty>
    </Page>
  );
}
