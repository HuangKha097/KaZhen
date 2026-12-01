import {
  type OpenDraftContent,
  type OpenSubmissionDraft,
  type RevisionConflictError,
  type WritingMark,
  updateStudentDraft,
  fetchStudentDraft,
} from "./open-activities-api";

function sameDraftText(left: Pick<OpenDraftContent, "text" | "textMarks">, right: Pick<OpenDraftContent, "text" | "textMarks">) {
  return left.text === right.text && JSON.stringify(left.textMarks ?? []) === JSON.stringify(right.textMarks ?? []);
}

export type DraftSaveStatus =
  | "idle"
  | "editing"
  | "saving"
  | "saved"
  | "error"
  | "conflict"
  | "revoked";

export interface DraftConflictInfo {
  serverRevision: number;
  localText: string;
}

export interface DraftEngineState {
  draftId: string;
  slotId: string;
  activityVersionId: string;
  revision: number;
  savedAt: string | null;
  localContent: OpenDraftContent;
  status: DraftSaveStatus;
  errorMessage: string | null;
  conflictInfo: DraftConflictInfo | null;
  isDirty: boolean;
}

export interface OpenDraftEngineOptions {
  initialDraft: OpenSubmissionDraft;
  getToken: () => Promise<string | null>;
  onStateChange?: (state: DraftEngineState) => void;
  debounceMs?: number;
}

export class OpenDraftEngine {
  private draftId: string;
  private slotId: string;
  private activityVersionId: string;
  private revision: number;
  private savedAt: string | null;
  private serverContent: OpenDraftContent;
  private localContent: OpenDraftContent;

  private status: DraftSaveStatus = "idle";
  private errorMessage: string | null = null;
  private conflictInfo: DraftConflictInfo | null = null;

  private readonly getToken: () => Promise<string | null>;
  private readonly onStateChange?: (state: DraftEngineState) => void;
  private readonly debounceMs: number;

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private savePromiseChain: Promise<void> = Promise.resolve();
  private isSaving = false;
  private mediaBusy = false;
  private mediaPreparing = false;

  public async prepareMediaMutation(): Promise<number> {
    if (this.mediaBusy || this.mediaPreparing) throw new Error("Media operation already in progress.");
    this.mediaPreparing = true;
    try {
      await this.flush();
      const state = this.getState();
      if (state.isDirty || ["conflict", "revoked", "error"].includes(state.status)) throw new Error("Please save or resolve the draft before uploading.");
      this.mediaBusy = true;
      return this.revision;
    } finally {
      this.mediaPreparing = false;
    }
  }

  public finishMediaMutation() {
    this.mediaBusy = false;
    if (this.getState().isDirty) this.scheduleDebouncedSave();
  }

  constructor(options: OpenDraftEngineOptions) {
    const { initialDraft, getToken, onStateChange, debounceMs = 1500 } = options;
    this.draftId = initialDraft.draftId;
    this.slotId = initialDraft.slotId;
    this.activityVersionId = initialDraft.activityVersionId;
    this.revision = initialDraft.revision;
    this.savedAt = initialDraft.savedAt;
    this.serverContent = {
      text: initialDraft.content.text || "",
      textMarks: initialDraft.content.textMarks,
      audioAssetId: initialDraft.content.audioAssetId || null,
      imageAssetIds: [...(initialDraft.content.imageAssetIds || [])],
    };
    this.localContent = {
      text: this.serverContent.text,
      textMarks: this.serverContent.textMarks,
      audioAssetId: this.serverContent.audioAssetId,
      imageAssetIds: [...this.serverContent.imageAssetIds],
    };
    this.getToken = getToken;
    this.onStateChange = onStateChange;
    this.debounceMs = debounceMs;
  }

  public getState(): DraftEngineState {
    const isDirty =
      !sameDraftText(this.localContent, this.serverContent) ||
      this.localContent.audioAssetId !== this.serverContent.audioAssetId ||
      JSON.stringify(this.localContent.imageAssetIds) !== JSON.stringify(this.serverContent.imageAssetIds);

    return {
      draftId: this.draftId,
      slotId: this.slotId,
      activityVersionId: this.activityVersionId,
      revision: this.revision,
      savedAt: this.savedAt,
      localContent: {
        text: this.localContent.text,
        textMarks: this.localContent.textMarks,
        audioAssetId: this.localContent.audioAssetId,
        imageAssetIds: [...this.localContent.imageAssetIds],
      },
      status: this.status,
      errorMessage: this.errorMessage,
      conflictInfo: this.conflictInfo,
      isDirty,
    };
  }

  private notify() {
    if (this.onStateChange) {
      this.onStateChange(this.getState());
    }
  }

  /**
   * User edits draft text.
   */
  public updateText(text: string, textMarks: WritingMark[] = []) {
    if (this.status === "revoked") return;
    this.localContent.text = text;
    this.localContent.textMarks = textMarks;
    this.status = "editing";
    this.errorMessage = null;
    this.conflictInfo = null;
    this.notify();

    this.scheduleDebouncedSave();
  }

  /**
   * User attaches an audio or image asset.
   */
  public updateAssets(audioAssetId: string | null, imageAssetIds: string[]) {
    if (this.status === "revoked") return;
    this.localContent.audioAssetId = audioAssetId;
    this.localContent.imageAssetIds = [...imageAssetIds];
    this.status = "editing";
    this.errorMessage = null;
    this.conflictInfo = null;
    this.notify();

    this.scheduleDebouncedSave();
  }

  /**
   * Called when server attaches or unlinks an asset via dedicated endpoints,
   * which bump revision on the server.
   */
  public applyServerAssetUpdate(
    audioAssetId: string | null,
    imageAssetIds: string[],
    newRevision: number,
    savedAt?: string
  ) {
    if (newRevision < this.revision) return;
    this.revision = newRevision;
    if (savedAt) this.savedAt = savedAt;
    this.serverContent.audioAssetId = audioAssetId;
    this.serverContent.imageAssetIds = [...imageAssetIds];
    this.localContent.audioAssetId = audioAssetId;
    this.localContent.imageAssetIds = [...imageAssetIds];
    this.status = this.getState().isDirty ? "editing" : "saved";
    this.errorMessage = null;
    this.conflictInfo = null;
    this.notify();
  }

  private scheduleDebouncedSave() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.flush();
    }, this.debounceMs);
  }

  /**
   * Serialized save execution.
   * Guarantees that saves are sent sequentially with the correct expectedRevision.
   */
  public async flush(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    // Chain onto existing save promise queue
    this.savePromiseChain = this.savePromiseChain.then(async () => {
      // Check if there are changes to save
      const isDirty =
        !sameDraftText(this.localContent, this.serverContent) ||
        this.localContent.audioAssetId !== this.serverContent.audioAssetId ||
        JSON.stringify(this.localContent.imageAssetIds) !== JSON.stringify(this.serverContent.imageAssetIds);

      if (!isDirty || this.mediaBusy || this.status === "conflict" || this.status === "revoked") {
        return;
      }

      this.isSaving = true;
      this.status = "saving";
      this.errorMessage = null;
      this.notify();

      const snapshotToSave = {
        text: this.localContent.text,
        textMarks: this.localContent.textMarks,
        audioAssetId: this.localContent.audioAssetId,
        imageAssetIds: [...this.localContent.imageAssetIds],
      };
      const expectedRevision = this.revision;

      try {
        const token = await this.getToken();
        if (!token) {
          throw new Error("UNAUTHENTICATED");
        }

        const response = await updateStudentDraft(token, this.draftId, {
          expectedRevision,
          content: snapshotToSave,
        });

        // Stale response guard: never lower revision
        if (response.revision <= this.revision) {
          return;
        }

        this.revision = response.revision;
        this.savedAt = response.savedAt;
        this.serverContent = {
          text: response.content.text || "",
          textMarks: response.content.textMarks,
          audioAssetId: response.content.audioAssetId || null,
          imageAssetIds: [...(response.content.imageAssetIds || [])],
        };

        // Accept server normalization only for fields unchanged since this request.
        // Edits made while the save was in flight must remain local and dirty.
        if (sameDraftText(this.localContent, snapshotToSave)) {
          this.localContent.text = this.serverContent.text;
          this.localContent.textMarks = this.serverContent.textMarks;
        }
        if (this.localContent.audioAssetId === snapshotToSave.audioAssetId) {
          this.localContent.audioAssetId = this.serverContent.audioAssetId;
        }
        if (JSON.stringify(this.localContent.imageAssetIds) === JSON.stringify(snapshotToSave.imageAssetIds)) {
          this.localContent.imageAssetIds = [...this.serverContent.imageAssetIds];
        }

        const stillDirty =
          !sameDraftText(this.localContent, this.serverContent) ||
          this.localContent.audioAssetId !== this.serverContent.audioAssetId ||
          JSON.stringify(this.localContent.imageAssetIds) !== JSON.stringify(this.serverContent.imageAssetIds);

        this.status = stillDirty ? "editing" : "saved";
        this.errorMessage = null;
        this.conflictInfo = null;
        this.notify();
      } catch (err: any) {
        const conflictErr = err as RevisionConflictError;
        if (conflictErr.statusCode === 409 && conflictErr.code === "OPEN_REVISION_CONFLICT") {
          // 409 OCC Revision conflict: Another tab saved first!
          const currentRev = conflictErr.currentRevision ?? (expectedRevision + 1);
          this.status = "conflict";
          this.conflictInfo = {
            serverRevision: currentRev,
            localText: this.localContent.text,
          };
          this.errorMessage = "Nội dung đã được lưu từ một phiên làm việc khác.";
          this.notify();
        } else if (conflictErr.statusCode === 403 || conflictErr.code === "FORBIDDEN_CLASS_ACCESS") {
          this.status = "revoked";
          this.errorMessage = "Quyền truy cập lớp học đã bị thu hồi. Không thể lưu bài.";
          this.notify();
        } else {
          this.status = "error";
          this.errorMessage = "Không thể kết nối máy chủ để lưu nháp.";
          this.notify();
        }
      } finally {
        this.isSaving = false;
      }
    });

    return this.savePromiseChain;
  }

  /**
   * Conflict Resolution Option 1: Keep local edits and overwrite server.
   * Updates expectedRevision to latest serverRevision and flushes. Local edits are preserved!
   */
  public async keepLocalAndOverwrite(): Promise<void> {
    if (!this.conflictInfo) return;

    this.revision = this.conflictInfo.serverRevision;
    this.conflictInfo = null;
    this.status = "editing";
    this.errorMessage = null;
    this.notify();

    await this.flush();
  }

  /**
   * Conflict Resolution Option 2: Discard local edits and reload server draft.
   */
  public async discardAndLoadServer(): Promise<void> {
    try {
      this.status = "saving";
      this.notify();

      const token = await this.getToken();
      if (!token) throw new Error("UNAUTHENTICATED");

      const serverDraft = await fetchStudentDraft(token, this.draftId);

      this.revision = serverDraft.revision;
      this.savedAt = serverDraft.savedAt;
      this.serverContent = {
        text: serverDraft.content.text || "",
        textMarks: serverDraft.content.textMarks,
        audioAssetId: serverDraft.content.audioAssetId || null,
        imageAssetIds: [...(serverDraft.content.imageAssetIds || [])],
      };
      this.localContent = {
        text: this.serverContent.text,
        textMarks: this.serverContent.textMarks,
        audioAssetId: this.serverContent.audioAssetId,
        imageAssetIds: [...this.serverContent.imageAssetIds],
      };

      this.status = "saved";
      this.conflictInfo = null;
      this.errorMessage = null;
      this.notify();
    } catch (err: any) {
      this.status = "error";
      this.errorMessage = "Không thể tải lại bản nháp từ máy chủ.";
      this.notify();
    }
  }

  public destroy() {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }
}
