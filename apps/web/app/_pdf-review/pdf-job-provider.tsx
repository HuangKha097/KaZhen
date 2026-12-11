"use client";

import { useAuth } from "@clerk/nextjs";
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { useUi } from "../ui-provider";
import { cancelPdfJob, runRecoverablePdfReview, type ApprovedPdfOptions, type PdfReview, type PdfReviewProgress, type PdfTarget } from "./pdf-review-api";
import { loadPdfDraft } from "./pdf-review-recovery";

export type PdfJobPointer = { draftKey: string; target: PdfTarget; challengeDraft?: string; operationKey: string };
type PdfJobInput = { pointer: PdfJobPointer; files: File[]; options: ApprovedPdfOptions };
type RecoverableInput = { files: File[]; task?: { options: ApprovedPdfOptions; fileIndex?: number } };
type JobPhase = "submitted" | "reconnecting" | "running" | "completed" | "cancelled" | "failed";

type PdfJobView = {
  ownerId: string;
  pointer: PdfJobPointer;
  phase: JobPhase;
  count: number;
  practice: boolean;
  fileNames: string[];
  events: PdfReviewProgress[];
  stage: Exclude<PdfReviewProgress, { type: "question" }> | null;
  verified: number;
  cancelling: boolean;
  cancelFailed: boolean;
};
type PdfJobRun = {
  view: PdfJobView;
  control: AbortController;
  completion: PromiseWithResolvers<PdfReview>;
  cancellation?: Promise<void>;
};
type PdfJobs = {
  job?: PdfJobView;
  start(input: PdfJobInput, resume: boolean): Promise<PdfReview>;
  cancel(): void;
  dismiss(): void;
};

const PdfJobsContext = createContext<PdfJobs | null>(null);
const activeKey = (ownerId: string) => `kazhen:pdf-job:${ownerId}`;
type ActivePhase = "submitted" | "reconnecting" | "running";
export const isPdfJobActive = (phase: JobPhase): phase is ActivePhase => phase === "submitted" || phase === "reconnecting" || phase === "running";

export function pdfJobHref(pointer: PdfJobPointer) {
  const { target, challengeDraft } = pointer;
  return "lessonId" in target ? `/teacher/lessons/${encodeURIComponent(target.lessonId)}/pdf`
    : `/teacher/challenges/${encodeURIComponent(challengeDraft ?? "new")}/pdf?class=${encodeURIComponent(target.classId)}`;
}

export function PdfJobProvider({ children }: { children: ReactNode }) {
  const { userId, getToken } = useAuth();
  const { updatePdfCredits, refreshCredits } = useUi();
  const current = useRef<PdfJobRun | undefined>(undefined);
  const [job, setJob] = useState<PdfJobView>();

  function update(run: PdfJobRun, patch: Partial<PdfJobView>) {
    if (current.current !== run) return;
    run.view = { ...run.view, ...patch };
    setJob(run.view);
  }

  function start({ pointer, files, options }: PdfJobInput, resume: boolean): Promise<PdfReview> {
    if (!userId) return Promise.reject({ code: "SESSION_EXPIRED" });
    const previous = current.current;
    if (previous?.view.ownerId === userId && previous.view.pointer.operationKey === pointer.operationKey) {
      return previous.completion.promise;
    }
    if (previous?.view.ownerId === userId && isPdfJobActive(previous.view.phase)) {
      return Promise.reject({ code: "PDF_REVIEW_BUSY" });
    }
    const run: PdfJobRun = {
      view: { ownerId: userId, pointer, phase: resume ? "reconnecting" : "submitted", count: options.count,
        practice: !!options.activityType && options.activityType !== "quiz", fileNames: files.map(file => file.name), events: [],
        stage: null, verified: 0, cancelling: false, cancelFailed: false },
      control: new AbortController(), completion: Promise.withResolvers<PdfReview>(),
    };
    current.current = run;
    setJob(run.view);
    try { sessionStorage.setItem(activeKey(userId), JSON.stringify(pointer)); } catch { /* The editor can recover directly from IndexedDB. */ }

    function finish(phase: JobPhase) {
      if (run.control.signal.aborted) return;
      update(run, { phase, cancelling: false, cancelFailed: false });
      refreshCredits();
      run.control.abort();
    }
    void run.completion.promise.then(() => finish("completed"), (cause: { code?: string }) => {
      finish(cause?.code === "PDF_REVIEW_CANCELLED" ? "cancelled" : "failed");
    });
    void runRecoverablePdfReview(getToken, pointer.target, files, options, run.control.signal, resume, progress => {
      if (run.control.signal.aborted) return;
      if (progress.type === "balance") {
        updatePdfCredits(progress.balance);
        return;
      }
      if (progress.type === "reservation") updatePdfCredits(progress.balance);
      update(run, { events: [...run.view.events.slice(-149), progress],
        ...(progress.type === "question" ? { verified: progress.index } : { stage: progress }) });
    }, phase => update(run, { phase })).then(run.completion.resolve, async cause => {
      // A cancel response carries the persisted state if it races the stream's final frame.
      await run.cancellation;
      run.completion.reject(cause);
    });
    return run.completion.promise;
  }

  function cancel() {
    const run = current.current;
    if (!run || run.view.ownerId !== userId || !isPdfJobActive(run.view.phase) || run.cancellation) return;
    update(run, { cancelling: true, cancelFailed: false });
    const { target, operationKey } = run.view.pointer;
    run.cancellation = (async () => {
      try {
        const status = await cancelPdfJob(await getToken(), target, operationKey);
        if (status.state === "completed") run.completion.resolve(status.result);
        else if (status.state === "failed") run.completion.reject({ code: status.code });
        else update(run, { cancelFailed: true, cancelling: false });
      } catch {
        if (isPdfJobActive(run.view.phase)) update(run, { cancelFailed: true, cancelling: false });
      } finally {
        run.cancellation = undefined;
      }
    })();
  }

  function dismiss() {
    const run = current.current;
    if (!userId || run?.view.ownerId !== userId || isPdfJobActive(run.view.phase)) return;
    current.current = undefined;
    setJob(undefined);
    try { sessionStorage.removeItem(activeKey(userId)); } catch { /* The app can still dismiss this card. */ }
  }

  const resume = useEffectEvent(async (ownerId: string, signal: AbortSignal) => {
    try {
      const pointer = JSON.parse(sessionStorage.getItem(activeKey(ownerId)) ?? "null") as PdfJobPointer | null;
      if (!pointer) return;
      const saved = await loadPdfDraft<RecoverableInput>(pointer.draftKey);
      const task = saved?.draft.task;
      if (signal.aborted || !task || saved.version !== pointer.operationKey || task.options.operationKey !== pointer.operationKey) return;
      const files = task.fileIndex === undefined ? saved.draft.files : [saved.draft.files[task.fileIndex]!];
      if (files.length && files.every(Boolean)) await start({ pointer, files, options: task.options }, true);
    } catch { /* The editor still owns its draft and any generation error. */ }
  });

  useEffect(() => {
    const request = new AbortController();
    if (userId) void resume(userId, request.signal);
    return () => {
      request.abort();
      const run = current.current;
      if (run?.view.ownerId === userId && run) {
        current.current = undefined;
        run.control.abort();
      }
    };
  }, [userId]);

  return <PdfJobsContext.Provider value={{ job: job?.ownerId === userId ? job : undefined, start, cancel, dismiss }}>{children}</PdfJobsContext.Provider>;
}

export function usePdfJobs() {
  const context = useContext(PdfJobsContext);
  if (!context) throw new Error("PDF job provider is missing");
  return context;
}
