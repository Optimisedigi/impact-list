import { getAllPhases } from "@/server/queries/growth-phases";
import { getActiveBusinessPhase, getAllBusinessPhases } from "@/server/queries/business-phases";
import { getCurrentTargets } from "@/server/actions/category-targets";
import { BusinessPhaseCard } from "./components/business-phase-card";
import { getAllClients } from "@/server/actions/clients";
import { getAllRecurringTasks } from "@/server/actions/recurring-tasks";
import { CategoryTargetsForm } from "./components/category-targets-form";
import { GrowthPhasesManager } from "./components/growth-phases-manager";
import { ClientManager } from "./components/client-manager";
import { RecurringTasksManager } from "./components/recurring-tasks-manager";
import { CategoryManager } from "./components/category-manager";
import { CalendarSettingsCard } from "./components/calendar-settings-card";
import { AiAuthCard } from "./components/ai-auth-card";
import { CsvImportDialog } from "../tasks/components/csv-import-dialog";
import { getAllCategories } from "@/server/actions/categories";
import { getBusinessContext } from "@/server/actions/business-context";
import { BusinessContextForm } from "./components/business-context-form";
import { buildCategoryOptions } from "@/lib/constants";
import { getAccountsWithSubscriptions } from "@/server/queries/calendar-accounts";
import { getProfiles } from "@/server/queries/calendar-profiles";
import { getResolvedColors } from "@/server/queries/calendar-color-labels";
import { getKimiConnectionStatus } from "@/server/actions/ai-credentials";
import { PageHeader } from "@/components/layout/page-header";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ phase?: string }>;
}) {
  const params = await searchParams;
  const [businessPhases, activeBusinessPhase] = await Promise.all([getAllBusinessPhases(), getActiveBusinessPhase()]);
  // ?phase=<id> picks which business phase the Goals and Targets cards edit; defaults to the active one.
  const requestedId = Number(params.phase);
  const selectedPhase = businessPhases.find((p) => p.id === requestedId) ?? activeBusinessPhase;

  const [
    targets,
    phases,
    clients,
    recurring,
    dbCategories,
    bizContext,
    calendarAccounts,
    calendarProfiles,
    calendarColors,
    kimiStatus,
  ] = await Promise.all([
    selectedPhase ? getCurrentTargets(selectedPhase.id) : Promise.resolve([]),
    selectedPhase ? getAllPhases(selectedPhase.id) : Promise.resolve([]),
    getAllClients(),
    getAllRecurringTasks(),
    getAllCategories(),
    getBusinessContext(),
    getAccountsWithSubscriptions(),
    getProfiles(),
    getResolvedColors(),
    getKimiConnectionStatus(),
  ]);
  const clientNames = clients.map((c) => c.name);
  const categoryLabels = dbCategories.map((c) => c.label);
  const categoryOptions = buildCategoryOptions(dbCategories);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="What steers AI scoring, your goals and your time targets."
        actions={<CsvImportDialog />}
      />

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <AiAuthCard status={kimiStatus} />
        <BusinessContextForm initial={bizContext} />
        <div className="lg:col-span-2">
          <BusinessPhaseCard
            phases={businessPhases}
            selectedId={selectedPhase?.id ?? null}
            activeId={activeBusinessPhase?.id ?? null}
          />
        </div>
        {selectedPhase && (
          <>
            <GrowthPhasesManager key={`goals-${selectedPhase.id}`} phases={phases} businessPhase={selectedPhase} />
            <CategoryTargetsForm
              key={`targets-${selectedPhase.id}`}
              targets={targets}
              categoryOptions={categoryOptions}
              businessPhase={selectedPhase}
            />
          </>
        )}
        <RecurringTasksManager tasks={recurring} clientOptions={clientNames} categoryOptions={categoryOptions} />
        <CategoryManager categories={categoryLabels} />
        <ClientManager clients={clientNames} />
        <CalendarSettingsCard
          accounts={calendarAccounts}
          profiles={calendarProfiles}
          resolvedColors={calendarColors}
        />
      </div>

      <div className="rounded-lg bg-gray-900 p-5 text-sm text-gray-100 dark:bg-gray-950 dark:border dark:border-gray-800">
        <p className="font-semibold text-white text-base mb-3">How AI Scoring Works</p>
        <p className="text-gray-300 mb-2">
          When you press &quot;Score with AI&quot; on the Tasks page, the AI reads these things to prioritise your tasks:
        </p>
        <ol className="list-decimal list-inside space-y-1.5 text-gray-300">
          <li><strong className="text-white">Business Context</strong> &ndash; What your business does, the tools you use, team size, and revenue model. This tells the AI what &quot;high leverage&quot; means for <em>your</em> situation.</li>
          <li><strong className="text-white">Active Business Phase</strong> &ndash; The phase you&apos;re in now (e.g. &quot;Year 1: Foundations&quot;). Only its goals and time targets are used.</li>
          <li><strong className="text-white">Active Goals</strong> &ndash; The active phase&apos;s 90-day goal (primary) and 180-day goal (secondary). The AI judges how much each task unlocks progress toward these.</li>
          <li><strong className="text-white">Weekly Priorities</strong> &ndash; What you wrote as this week&apos;s focus. Matching tasks get a priority boost.</li>
          <li><strong className="text-white">Category Targets</strong> &ndash; The active phase&apos;s ideal time split. The AI factors in whether you are over or under-investing in a category.</li>
          <li><strong className="text-white">Your Tasks</strong> &ndash; Title, category, status, client, deadline, and hours for every active task.</li>
        </ol>
        <p className="text-gray-300 mt-3">
          Only <strong className="text-white">one business phase is active</strong> at a time, with one active goal per timeframe inside it. When your business moves on, start a new phase and make it active; old phases stay saved and can be switched back on.
        </p>
        <p className="font-semibold text-white mt-4 mb-1">Getting the best scores</p>
        <ol className="list-decimal list-inside space-y-1 text-gray-300 text-xs">
          <li>Fill in <strong className="text-white">Business Context</strong> above so the AI understands your world</li>
          <li>Set an <strong className="text-white">active 90-day goal</strong> with specific focus areas</li>
          <li>Write specific task titles that include the <strong className="text-white">outcome</strong>, not just the activity</li>
          <li>Add <strong className="text-white">deadlines</strong> and <strong className="text-white">estimated hours</strong> for better urgency and effort judgement</li>
          <li>Update <strong className="text-white">weekly priorities</strong> each week on the Focus page</li>
        </ol>
        <div className="mt-3 space-y-1.5">
          <p className="text-gray-400 text-xs font-medium">Example task titles:</p>
          <ul className="list-disc list-inside space-y-1 text-gray-300 text-xs">
            <li><strong className="text-red-400">Bad:</strong> &quot;Website work&quot; &ndash; vague, AI cannot judge impact</li>
            <li><strong className="text-green-400">Good:</strong> &quot;Build landing page for lead magnet to capture emails&quot; &ndash; AI sees this unlocks growth</li>
            <li><strong className="text-red-400">Bad:</strong> &quot;Client call&quot; &ndash; no context</li>
            <li><strong className="text-green-400">Good:</strong> &quot;Onboarding call with Client X to align on Q2 deliverables&quot; &ndash; AI sees client delivery value</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
