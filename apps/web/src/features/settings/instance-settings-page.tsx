import { Page, PageHeader, PageTitle } from '@/components/page';
import { SignInPanel } from '@/features/auth/sign-in-panel';
import { SelfObservePanel } from '@/features/self-observe/self-observe-panel';
import { WeeklyEmailPanel } from '@/features/weekly-email/weekly-email-panel';

/** Settings of the whole collector, outside any project. */
export function InstanceSettingsPage() {
  return (
    <Page>
      <PageHeader>
        <PageTitle subtitle="Settings of this collector, shared by every project.">
          Collector settings
        </PageTitle>
      </PageHeader>
      <SelfObservePanel />
      <SignInPanel />
      {import.meta.env.VITE_DEMO !== 'true' ? <WeeklyEmailPanel /> : null}
    </Page>
  );
}
