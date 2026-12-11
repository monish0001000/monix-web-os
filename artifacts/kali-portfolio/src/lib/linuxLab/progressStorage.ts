import { LabProgress } from "./types";

const STORAGE_KEY = "monix_linux_lab_progress_v1";

export function createDefaultProgress(): LabProgress {
  return {
    completedChallengeIds: [],
    triedCommands: [],
    totalExecutions: 0,
    lastUpdated: Date.now(),
  };
}

export function loadLabProgress(): LabProgress {
  try {
    if (typeof localStorage === "undefined") return createDefaultProgress();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<LabProgress>;
    return {
      completedChallengeIds: Array.isArray(parsed.completedChallengeIds)
        ? parsed.completedChallengeIds
        : [],
      triedCommands: Array.isArray(parsed.triedCommands) ? parsed.triedCommands : [],
      totalExecutions: typeof parsed.totalExecutions === "number" ? parsed.totalExecutions : 0,
      lastUpdated: typeof parsed.lastUpdated === "number" ? parsed.lastUpdated : Date.now(),
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveLabProgress(progress: LabProgress): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore quota / sandbox errors
  }
}

export function recordCommandExecution(
  progress: LabProgress,
  commandName: string
): LabProgress {
  const clean = commandName.trim().toLowerCase();
  const tried =
    clean && !progress.triedCommands.includes(clean)
      ? [...progress.triedCommands, clean]
      : progress.triedCommands;
  const next: LabProgress = {
    ...progress,
    triedCommands: tried,
    totalExecutions: progress.totalExecutions + 1,
    lastUpdated: Date.now(),
  };
  saveLabProgress(next);
  return next;
}

export function markChallengeCompleted(
  progress: LabProgress,
  challengeId: string
): LabProgress {
  if (progress.completedChallengeIds.includes(challengeId)) return progress;
  const next: LabProgress = {
    ...progress,
    completedChallengeIds: [...progress.completedChallengeIds, challengeId],
    lastUpdated: Date.now(),
  };
  saveLabProgress(next);
  return next;
}

export function resetLabProgress(): LabProgress {
  const fresh = createDefaultProgress();
  saveLabProgress(fresh);
  return fresh;
}
