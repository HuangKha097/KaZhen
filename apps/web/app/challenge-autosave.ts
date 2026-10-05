type Answer = { questionId: string; selectedIndex: number };
type Attempt = { revision: number; answers: Answer[]; status: string };
type SaveState = { answers: Answer[]; status: "saving" | "saved" | "error"; error?: unknown };

/** PATCH replaces the entire draft. Serialize writes and retain edits until acknowledged. */
export function createChallengeAutosave(
  initial: Attempt,
  save: (revision: number, answers: Answer[]) => Promise<Attempt>,
  reload: () => Promise<Attempt>,
  onChange: (state: SaveState) => void = () => {},
) {
  let revision = initial.revision;
  let acknowledged = new Map(initial.answers.map(a => [a.questionId, a.selectedIndex]));
  const pending = new Map<string, { value: number; version: number }>();
  let version = 0;
  let inFlight: Promise<void> | null = null;
  const answers = () => {
    const current = new Map(acknowledged);
    for (const [id, edit] of pending) current.set(id, edit.value);
    return [...current].map(([questionId, selectedIndex]) => ({ questionId, selectedIndex }));
  };
  const emit = (status: SaveState["status"], error?: unknown) => onChange({ answers: answers(), status, error });
  async function drain() {
    try {
      let conflicts = 0;
      while (pending.size) {
        emit("saving");
        const sent = new Map(pending);
        let updated: Attempt;
        try {
          updated = await save(revision, answers());
        } catch (error) {
          const code = (error as { code?: string })?.code;
          if (code !== "CHALLENGE_ATTEMPT_REVISION_CONFLICT" || conflicts++ >= 1) throw error;
          const latest = await reload();
          if (latest.status !== "in_progress") throw error;
          revision = latest.revision;
          acknowledged = new Map(latest.answers.map(a => [a.questionId, a.selectedIndex]));
          continue;
        }
        revision = updated.revision;
        acknowledged = new Map(updated.answers.map(a => [a.questionId, a.selectedIndex]));
        for (const [id, edit] of sent) {
          if (pending.get(id)?.version === edit.version) pending.delete(id);
        }
      }
      emit("saved");
    } catch (error) {
      emit("error", error);
      throw error;
    }
  }
  const flush = () => {
    if (!inFlight && pending.size) {
      inFlight = drain().finally(() => { inFlight = null; });
    }
    return inFlight ?? Promise.resolve();
  };
  return {
    get answers() { return answers(); },
    get isDirty() { return pending.size > 0; },
    select(questionId: string, selectedIndex: number) {
      pending.set(questionId, { value: selectedIndex, version: ++version });
      emit("saving");
      // The caller can await flush for pause/submit/retry. Keep auto-start failures handled.
      void flush().catch(() => {});
    },
    flush,
  };
}
