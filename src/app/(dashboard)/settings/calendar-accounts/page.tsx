import { getAccountsWithSubscriptions } from "@/server/queries/calendar-accounts";
import { getProfiles } from "@/server/queries/calendar-profiles";
import { CalendarAccountsManager } from "./components/calendar-accounts-manager";
import { PageHeader } from "@/components/layout/page-header";

export const dynamic = "force-dynamic";

export default async function CalendarAccountsPage() {
  const [accounts, profiles] = await Promise.all([
    getAccountsWithSubscriptions(),
    getProfiles(),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar accounts"
        description={
          <>
          Connect Google Calendar or Apple Calendar (iCloud) to sync events
          two-way. Assign each calendar to a{" "}
          <a href="/settings/calendar-profiles" className="underline">
            profile
          </a>{" "}
          so all its events share the same color.
          </>
        }
      />
      <CalendarAccountsManager accounts={accounts} profiles={profiles} />
    </div>
  );
}
