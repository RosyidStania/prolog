import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import {
  activities,
  draftEntries,
  getDb,
  internships,
  users,
  wellbeingSignals,
} from "@/db";
import {
  evaluateDailyDensitySignal,
  type DailyDensityEvaluation,
  type DensityActivityInput,
} from "./density-signal";

type DbInstance = ReturnType<typeof getDb>;

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Re-evaluates deterministic DensitySignal rules for one or more local workDates
 * belonging to a student, upserts `wellbeing_signals`, and updates Opsi 5a
 * `has_density_flag` & `density_flag_reasons` on `draft_entries`.
 */
export async function recomputeDensitySignalsForUser(opts: {
  db?: DbInstance;
  userId: string;
  workDates: readonly string[];
}): Promise<DailyDensityEvaluation[]> {
  const uniqueDates = Array.from(
    new Set(opts.workDates.map((d) => d.trim()).filter(Boolean))
  );
  if (uniqueDates.length === 0) return [];

  const db = opts.db ?? getDb();

  const [userRow] = await db
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, opts.userId))
    .limit(1);

  if (!userRow) return [];

  const [internshipRow] = await db
    .select({ targetHoursPerWeek: internships.targetHoursPerWeek })
    .from(internships)
    .where(eq(internships.userId, opts.userId))
    .limit(1);

  const timezone = userRow.timezone || "Asia/Jakarta";
  const targetHoursPerWeek = internshipRow?.targetHoursPerWeek ?? 40;
  const now = new Date();
  const evaluations: DailyDensityEvaluation[] = [];

  for (const workDate of uniqueDates) {
    const dayDrafts = await db
      .select({
        id: draftEntries.id,
        status: draftEntries.status,
        durationMinutes: draftEntries.durationMinutes,
        isDurationEstimated: draftEntries.isDurationEstimated,
        hasDensityFlag: draftEntries.hasDensityFlag,
        densityFlagReasons: draftEntries.densityFlagReasons,
      })
      .from(draftEntries)
      .where(
        and(
          eq(draftEntries.userId, opts.userId),
          eq(draftEntries.workDate, workDate)
        )
      );

    const activeDrafts = dayDrafts.filter((d) => d.status !== "dismissed");
    const activeDraftIds = activeDrafts.map((d) => d.id);

    const evalActivities: DensityActivityInput[] = [];

    if (activeDraftIds.length > 0) {
      const actRows = await db
        .select({
          id: activities.id,
          draftEntryId: activities.draftEntryId,
          category: activities.category,
          startedAt: activities.startedAt,
          endedAt: activities.endedAt,
          durationMinutes: activities.durationMinutes,
          rawMetadata: activities.rawMetadata,
        })
        .from(activities)
        .where(
          and(
            eq(activities.userId, opts.userId),
            inArray(activities.draftEntryId, activeDraftIds)
          )
        );

      const byDraft = new Map<string, typeof actRows>();
      for (const act of actRows) {
        if (!act.draftEntryId) continue;
        const list = byDraft.get(act.draftEntryId) ?? [];
        list.push(act);
        byDraft.set(act.draftEntryId, list);
      }

      for (const draft of activeDrafts) {
        const linked = byDraft.get(draft.id) ?? [];
        if (linked.length === 0) continue;

        const linkedDurationSum = linked.reduce(
          (sum, item) => sum + Math.max(0, item.durationMinutes),
          0
        );

        // Reflect user's manual duration correction on draft_entries cleanly
        const hasManualOverride =
          !draft.isDurationEstimated &&
          linkedDurationSum !== draft.durationMinutes;

        linked.forEach((act, idx) => {
          const isAllDay = act.rawMetadata?.is_all_day === true;
          const adjustedDuration =
            hasManualOverride && !isAllDay
              ? idx === linked.length - 1
                ? Math.max(
                    0,
                    draft.durationMinutes - (linkedDurationSum - act.durationMinutes)
                  )
                : act.durationMinutes
              : act.durationMinutes;

          evalActivities.push({
            id: act.id,
            draftEntryId: act.draftEntryId,
            category: act.category,
            startedAt: act.startedAt,
            endedAt: act.endedAt,
            durationMinutes: Math.max(0, adjustedDuration),
            isAllDay,
          });
        });
      }
    }

    const evaluation = evaluateDailyDensitySignal({
      workDate,
      timezone,
      targetHoursPerWeek,
      activities: evalActivities,
    });
    evaluations.push(evaluation);

    await db
      .insert(wellbeingSignals)
      .values({
        id: randomUUID(),
        userId: opts.userId,
        signalDate: workDate,
        score: evaluation.score,
        triggeredRules: evaluation.triggeredRules,
        reasons: evaluation.reasons,
      })
      .onConflictDoUpdate({
        target: [wellbeingSignals.userId, wellbeingSignals.signalDate],
        set: {
          score: evaluation.score,
          triggeredRules: evaluation.triggeredRules,
          reasons: evaluation.reasons,
          updatedAt: now,
        },
      });

    // Opsi 5a: update card-level flags on all drafts of this date
    for (const draft of dayDrafts) {
      const nextReasons =
        draft.status === "dismissed"
          ? []
          : (evaluation.flaggedDraftIds[draft.id] ?? []);
      const nextFlag = nextReasons.length > 0;

      if (
        draft.hasDensityFlag !== nextFlag ||
        !sameStringArray(draft.densityFlagReasons ?? [], nextReasons)
      ) {
        await db
          .update(draftEntries)
          .set({
            hasDensityFlag: nextFlag,
            densityFlagReasons: nextReasons,
            updatedAt: now,
          })
          .where(
            and(
              eq(draftEntries.id, draft.id),
              eq(draftEntries.userId, opts.userId)
            )
          );
      }
    }
  }

  return evaluations;
}
