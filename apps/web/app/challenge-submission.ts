import type { StudentAttemptAnswer, SubmitChallengeResponse } from "./challenges-api.ts";
type SubmissionAnswer = Pick<StudentAttemptAnswer, "questionId" | "selectedIndex">;

type SendSubmission = (
  operationKey: string,
  answers: SubmissionAnswer[]
) => Promise<SubmitChallengeResponse>;

/** One runner/attempt owns one unresolved submission, including its answer snapshot. */
export function createChallengeSubmission(send: SendSubmission) {
  let operation: { key: string; answers: SubmissionAnswer[] } | null = null;
  let inFlight: Promise<SubmitChallengeResponse> | null = null;
  let receipt: SubmitChallengeResponse | null = null;
  return {
    get isUnconfirmed() { return operation !== null && receipt === null; },
    submit(answers: SubmissionAnswer[]): Promise<SubmitChallengeResponse> {
      if (receipt) return Promise.resolve(receipt);
      if (inFlight) return inFlight;
      operation ??= { key: crypto.randomUUID(), answers: answers.map(answer => ({ ...answer })) };
      const snapshot = operation;
      inFlight = Promise.resolve().then(() => send(snapshot.key, snapshot.answers)).then(result => {
        receipt = result;
        return result;
      }).catch((error: unknown) => {
        // A lost response/5xx may have committed: retry the same key and payload.
        // Definitive validation/auth failures allow the student to correct answers.
        const status = (error as { statusCode?: number })?.statusCode;
        if (status && [400, 401, 403, 404, 422].includes(status)) operation = null;
        throw error;
      }).finally(() => { inFlight = null; });
      return inFlight;
    },
  };
}
