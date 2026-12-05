import type { AssessmentDetailDto } from "@/types/assessment";
import { errorDetails } from '@/utils/error';
import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Upload, Link2, FileText, Eye, AlertTriangle, Sparkles, ChevronDown, Info, Trash, ClipboardList, CalendarDays, SlidersHorizontal, BookOpen, UserRound, UsersRound } from "lucide-react";
import Dialog from "@/components/Dialog";
import ConfirmationDialog from "@/components/ConfirmationDialog";
import { RubricEditor, type RubricItem } from "./RubricEditor";
import assessmentService from "@/services/assessmentService";
import teamService from "@/services/teamService";
import type { TeamResponseDto } from "@/types/team";
import fileUploadService from "@/services/fileUploadService";
import { SubmissionType, SubmissionMethod } from "@/types/enums";
import type { UpdateAssessmentDto } from "@/types/assessment";
import { storage } from "@/lib/Storage";
import { routes } from "@/lib/routes";

interface UploadedFile {
  id?: string;
  name: string;
  size: string;
  uploadedAt: string;
  path?: string;
  type?: 'file' | 'link';
  url?: string;
  resourceId?: string | number;
}

interface EditAssignmentDetailProps {
  assignmentId?: number | string;
  classId?: string;
  onBack: () => void;
}

interface FormData {
  title: string;
  session: string;
  submissionType: "individual" | "team";
  instructions: string;
  startDate: string;
  dueDate: string;
  maxScore: number;
  allowedSubmissionMethod: SubmissionMethod;
  allowLateSubmissions: boolean;
  aiEvaluationEnabled: boolean;
  rubrics: RubricItem[];
  allowedTeamIds: number[];
}

function toDateTimeLocal(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function createDefaultSchedule() {
  const start = new Date();
  const due = new Date(start);
  due.setDate(due.getDate() + 7);
  return {
    startDate: toDateTimeLocal(start),
    dueDate: toDateTimeLocal(due),
  };
}

const DEFAULT_SCHEDULE = createDefaultSchedule();

const DEFAULT_FORM: FormData = {
  title: "",
  session: "1",
  submissionType: "individual",
  instructions: "",
  startDate: DEFAULT_SCHEDULE.startDate,
  dueDate: DEFAULT_SCHEDULE.dueDate,
  maxScore: 100,
  allowedSubmissionMethod: SubmissionMethod.GITHUB,
  allowLateSubmissions: false,
  aiEvaluationEnabled: false,
  rubrics: [{ definition: "Overall Score", totalScore: 100 }],
  allowedTeamIds: [],
};

function mapDtoToFormWithMethods(dto: AssessmentDetailDto): FormData {
  const rubrics = dto.rubrics && dto.rubrics.length > 0 ? dto.rubrics : [{ definition: "Overall Score", totalScore: dto.maxScore ?? 100 }];
  return {
    title: dto.title ?? "",
    session: String(dto.session ?? "1"),
    submissionType: dto.submissionType?.toLowerCase() === "team" ? "team" : "individual",
    instructions: dto.instruction ?? "",
    // Existing assignment dates are authoritative. Defaults are only used
    // when creating a new assignment (or when an older record has no dates).
    startDate: dto.startDate ? new Date(dto.startDate).toISOString().slice(0, 16) : DEFAULT_SCHEDULE.startDate,
    dueDate: dto.dueDate ? new Date(dto.dueDate).toISOString().slice(0, 16) : DEFAULT_SCHEDULE.dueDate,
    maxScore: Math.min(100, dto.maxScore ?? 100),
    allowedSubmissionMethod:
      dto.allowedSubmissionMethod === SubmissionMethod.ZIP ? SubmissionMethod.ZIP
        : dto.allowedSubmissionMethod === SubmissionMethod.GITHUB ? SubmissionMethod.GITHUB
          : SubmissionMethod.ANY,
    allowLateSubmissions: dto.allowLate ?? false,
    aiEvaluationEnabled: dto.aiEvaluationEnable ?? false,
    rubrics,
    allowedTeamIds: (dto.teamAssessments ?? []).map((item) => Number(item.team_id ?? item.team?.id)).filter(Number.isFinite),
  };
}

function mapToDto(data: FormData, uploadedFiles: UploadedFile[] = []): UpdateAssessmentDto {
  return {
    title: data.title,
    instruction: data.instructions,
    startAt: data.startDate ? new Date(data.startDate) : undefined,
    dueAt: data.dueDate ? new Date(data.dueDate) : undefined,
    maxScore: data.maxScore,
    session: Number(data.session),
    allowLate: data.allowLateSubmissions,
    submissionType: data.submissionType === "team"
      ? SubmissionType.TEAM
      : SubmissionType.INDIVIDUAL,
    aiEvaluationEnabled: data.aiEvaluationEnabled,
    allowedSubmissionMethod:
      data.allowedSubmissionMethod === SubmissionMethod.ZIP ? SubmissionMethod.ZIP
        : data.allowedSubmissionMethod === SubmissionMethod.GITHUB ? SubmissionMethod.GITHUB
          : SubmissionMethod.ANY,
    rubrics: data.rubrics.length > 0 ? data.rubrics : [
      { definition: "Overall Score", totalScore: data.maxScore }
    ],
    // Resources are uploaded as independent resource records. Persist the
    // assignment-to-resource links when saving so students can receive the
    // same resources through the published assignment API.
    resources: uploadedFiles
      .map((file) => file.resourceId)
      .filter((resourceId): resourceId is string | number => resourceId !== undefined && resourceId !== null && resourceId !== '')
      .map((resourceId) => ({ resourceId: String(resourceId) })),
  };
}

export default function EditAssignmentDetail({ assignmentId, classId, onBack }: EditAssignmentDetailProps) {
  const navigate = useNavigate();
  const id = assignmentId || "";
  const isNewDraft = !assignmentId || id === 0;
  const draftKey = classId ? `draft_assignment_detail_${classId}` : "draft_assignment_detail";

  const [formData, setFormData] = useState<FormData>(() => {
    if (!isNewDraft) return DEFAULT_FORM;
    try {
      const saved = storage.getJson<Partial<FormData>>(draftKey);
      return saved
        ? { ...DEFAULT_FORM, ...saved, startDate: saved.startDate || DEFAULT_FORM.startDate }
        : DEFAULT_FORM;
    } catch {
      return DEFAULT_FORM;
    }
  });

  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [teams, setTeams] = useState<TeamResponseDto[]>([]);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!isNewDraft);
  const [isSaving, setIsSaving] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [aiExpanded, setAiExpanded] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<{ index: number; file: UploadedFile } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [schedulePreset, setSchedulePreset] = useState<"next-week" | "two-weeks" | "custom">(isNewDraft ? "next-week" : "custom");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const assignmentGridRef = useRef<HTMLFormElement>(null);

  const applySchedulePreset = (preset: "next-week" | "two-weeks" | "custom") => {
    setSchedulePreset(preset);
    if (preset === "custom") return;
    const start = formData.startDate ? new Date(formData.startDate) : new Date();
    const due = new Date(start);
    due.setDate(due.getDate() + (preset === "next-week" ? 7 : 14));
    setFormData((current) => ({ ...current, dueDate: toDateTimeLocal(due) }));
  };

  // Use independent column stacking on desktop so cards do not inherit the
  // height of the card beside them. Mobile falls back to a normal single
  // column with the regular gap.
  useLayoutEffect(() => {
    const grid = assignmentGridRef.current;
    if (!grid) return;

    const layout = () => {
      const items = Array.from(grid.querySelectorAll<HTMLElement>("[data-masonry-item]"));
      const desktop = window.matchMedia("(min-width: 1024px)").matches;
      if (!desktop) {
        items.forEach((item) => {
          item.style.gridColumn = "";
          item.style.gridRowStart = "";
          item.style.gridRowEnd = "";
        });
        return;
      }

      const columns = [1, 2].map((column) => items
        .filter((item) => item.dataset.masonryColumn === String(column))
        .sort((a, b) => Number(a.dataset.masonryOrder) - Number(b.dataset.masonryOrder)));

      columns.forEach((columnItems, columnIndex) => {
        let row = 1;
        columnItems.forEach((item) => {
          item.style.gridColumn = String(columnIndex + 1);
          item.style.gridRowStart = String(row);
          const span = Math.max(1, Math.ceil((item.getBoundingClientRect().height + 24) / 4));
          item.style.gridRowEnd = `span ${span}`;
          row += span;
        });
      });
    };

    layout();
    const observer = new ResizeObserver(layout);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [formData, uploadedFiles.length, teams.length, aiExpanded]);

  useEffect(() => {
    storage.setJson(draftKey, formData);
  }, [formData, draftKey]);

  useEffect(() => {
    if (!classId || formData.submissionType !== "team") return;
    teamService.getTeamsByClass(classId).then(setTeams).catch(() => setTeamsError("Unable to load class teams."));
  }, [classId, formData.submissionType]);

  useEffect(() => {
    if (isNewDraft) return;

    let cancelled = false;
    async function loadAssignment() {
      setLoading(true);
      setError(null);
      try {
        const dto = await assessmentService.getAssessmentDetails(id);
        console.log("✅ Assignment details loaded:", dto);
        const mapped = mapDtoToFormWithMethods(dto);
        if (!cancelled) {
          setFormData(mapped);

          // Load resources from the assignment
          if (dto.resources && Array.isArray(dto.resources)) {
            const files: UploadedFile[] = dto.resources.map((res) => ({
              id: String(res.id),
              name: res.resource?.title || "Untitled",
              size: "N/A",
              uploadedAt: res.created_at ? new Date(res.created_at).toLocaleString() : "Unknown",
              path: res.resource?.url || "",
              type: 'file' as const,
              url: res.resource?.url || "",
              resourceId: res.resource?.id,
            }));
            setUploadedFiles(files);
            console.log("✅ Resources loaded:", files);
          }
        }
      } catch (err: unknown) {
        console.error("❌ Failed to load assignment:", err);
        if (!cancelled) setError("Could not load assignment details.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadAssignment();
    return () => { cancelled = true; };
  }, [id, isNewDraft]);

  useEffect(() => {
    setFormData((prev) => {
      if (
        prev.rubrics.length === 1 &&
        prev.rubrics[0].definition === "Overall Score" &&
        prev.rubrics[0].totalScore !== prev.maxScore
      ) {
        return {
          ...prev,
          rubrics: [{ definition: "Overall Score", totalScore: prev.maxScore }],
        };
      }
      return prev;
    });
  }, [formData.maxScore]);

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.currentTarget;
    const isCheckbox = type === "checkbox";
    const checkedValue = isCheckbox ? (e.currentTarget as HTMLInputElement).checked : false;

    setFormData((prev) => ({
      ...prev,
      [name]:
        isCheckbox
          ? checkedValue
          : name === "maxScore"
            ? Math.min(100, Math.max(1, Number(value)))
            : value,
    }));
  };

  const toggleTeam = (teamId: number) => {
    setFormData((prev) => ({
      ...prev,
      allowedTeamIds: prev.allowedTeamIds.includes(teamId)
        ? prev.allowedTeamIds.filter((id) => id !== teamId)
        : [...prev.allowedTeamIds, teamId],
    }));
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files);
      handleFiles(files);
    }
  };

  const handleFiles = async (files: File[]) => {
    if (isUploading || files.length === 0) return;
    setIsUploading(true);
    setUploadProgress(0);
    setError(null);
    setSuccessMessage(null);
    try {
      // Determine resourceType and resourceId based on mode
      const resourceType = isNewDraft ? 'class' : 'assessment';
      const resourceId = isNewDraft ? parseInt(classId || '0') : id;

      const uploadedFilesList: UploadedFile[] = [];

      for (const [index, file] of files.entries()) {
        const uploadResponse = await fileUploadService.uploadFileFlow(
          file,
          resourceType,
          resourceId,
          (progress) => {
            setUploadProgress(Math.round(((index + progress / 100) / files.length) * 100));
          }
        );

        uploadedFilesList.push({
          name: file.name,
          size: formatFileSize(file.size),
          uploadedAt: 'Just now',
          path: uploadResponse.key,
          type: 'file',
          url: uploadResponse.key,
          resourceId: uploadResponse.resourceId,
        });
      }

      setUploadedFiles((prev) => [...prev, ...uploadedFilesList]);
      setSuccessMessage(`Successfully uploaded ${uploadedFilesList.length} file(s).`);
    } catch (error: unknown) {
      console.error('Upload error:', error);
      setError(errorDetails(error).message || 'Upload failed. Please try again.');
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleAddLink = async () => {
    if (!linkInput.trim()) return;

    setIsUploading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const notifyResponse = await fileUploadService.createExternalResource(linkInput);

      const newLink: UploadedFile = {
        name: linkInput,
        size: 'Link',
        uploadedAt: 'Just now',
        type: 'link',
        url: linkInput,
        resourceId: notifyResponse.resourceId,
      };

      setUploadedFiles((prev) => [...prev, newLink]);
      setLinkInput('');
      setSuccessMessage('Link added successfully.');
    } catch (error: unknown) {
      console.error('Link addition error:', error);
      setError(errorDetails(error).message || 'Failed to add link. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteFile = (index: number, file: UploadedFile) => {
    setFileToDelete({ index, file });
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!fileToDelete) return;

    setIsDeleting(true);
    setError(null);
    setSuccessMessage(null);
    try {
      setUploadedFiles((prev) => prev.filter((_, idx) => idx !== fileToDelete.index));
      setSuccessMessage(`"${fileToDelete.file.name}" has been deleted successfully.`);
      setDeleteDialogOpen(false);
      setFileToDelete(null);
    } catch (error: unknown) {
      console.error('Delete error:', error);
      setError(errorDetails(error).message || 'Failed to delete file. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
  };

  const handleBrowseFiles = () => {
    fileInputRef.current?.click();
  }

  async function updateAssignmentData(): Promise<string | number> {
    const dto = mapToDto(formData, uploadedFiles);
    console.log("📤 Updating assignment:", id, dto);
    await assessmentService.updateAssessment(id, dto);
    console.log("✅ Assignment updated");
    return id;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.dueDate) {
      setError("Please set a due date before publishing.");
      return;
    }
    if (formData.submissionType === "team" && formData.allowedTeamIds.length === 0) {
      setError("Select at least one team before publishing.");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await updateAssignmentData();
      await assessmentService.publishAssessment(id);
      console.log("✅ Published:", id);
      setTimeout(() => onBack(), 500);
    } catch (err: unknown) {
      console.error("❌ Publish error:", err);
      setError(errorDetails(err)?.message ?? "Failed to publish assignment. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!formData.title.trim()) {
      setError("Please enter a title before saving.");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await updateAssignmentData();
      console.log("✅ Changes saved");
      if (isNewDraft) storage.remove(draftKey);

      // Navigate to the edit page after saving
      if (classId && id) {
        navigate(routes.assignmentEdit(classId, id));
      } else {
        setTimeout(() => onBack(), 500);
      }
    } catch (err: unknown) {
      console.error("❌ Save error:", err);
      setError(errorDetails(err)?.message ?? "Failed to save changes. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => setCancelDialogOpen(true);
  const handlePreview = () => console.log("Preview:", formData);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin inline-block">
          <div className="w-6 h-6 border-4 border-blue-500 border-t-transparent rounded-full"></div>
        </div>
        <span className="ml-2 text-sm text-slate-500">Loading assignment...</span>
      </div>
    );
  }

  if (error && !formData) {
    return (
      <div className="text-center py-20">
        <p className="text-red-500 text-sm">{error}</p>
        <button onClick={onBack} className="mt-3 text-slate-600 text-sm underline">
          Go back
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl pb-10">
      {/* Header */}
      <div className="sticky top-0 z-20 -mx-5 mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50/95 px-5 py-4 backdrop-blur">
        <div className="flex items-center gap-3">
        <button
          onClick={handleCancel}
          className="flex items-center justify-center transition-colors rounded-lg w-9 h-9 hover:bg-slate-100 text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{isNewDraft ? "Create Assignment" : "Edit Assignment"}</h1>
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-amber-700 ring-1 ring-amber-200">Draft</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">{isNewDraft ? "Set up the assignment details and rules for this class." : "Update assignment details and settings for this class."}</p>
        </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handlePreview} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50">
            <Eye className="h-4 w-4" /> Preview
          </button>
          <button type="button" onClick={handleSaveDraft} disabled={isSaving || !formData.title} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
            {isSaving ? "Saving..." : "Save Draft"}
          </button>
          <button type="submit" form="edit-assignment-form" disabled={isSaving || !formData.title || formData.maxScore > 100} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300">
            {isSaving ? "Publishing..." : "Publish"}
          </button>
      </div>
      </div>

      {/* API Error */}
      {error && (
        <div className="mb-6 px-4 py-3 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
          <p className="text-sm text-red-600">{error}</p>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600 ml-4 text-lg leading-none">×</button>
        </div>
      )}

      <style>{`\n        .assignment-masonry-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 4px; column-gap: 24px; row-gap: 0; align-items: start; }\n        @media (max-width: 1023px) { .assignment-masonry-grid { grid-template-columns: 1fr; grid-auto-rows: auto; row-gap: 24px; } }\n      `}</style>
      <form ref={assignmentGridRef} id="edit-assignment-form" onSubmit={handleSubmit} className="assignment-masonry-grid">
        {/* Assignment setup sections */}
        <div className="contents">

          {/* General Information */}
          <div data-masonry-item data-masonry-column="1" data-masonry-order="1" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><ClipboardList className="h-4 w-4" /></span>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">General Information</h2>
                  <p className="mt-1 text-xs text-slate-500">Basic details about the assignment</p>
                </div>
              </div>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-600">Required</span>
            </div>
            <div className="space-y-5">
              <div>
                <label className="block mb-2 text-xs font-semibold tracking-wide uppercase text-slate-700">
                  Assignment Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="title"
                  value={formData.title}
                  onChange={handleInputChange}
                  placeholder="Advanced Database Systems Project"
                  className="w-full px-3 py-2.5 text-sm bg-white text-slate-900 border border-slate-200 rounded-lg placeholder-slate-400 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  required
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block mb-2 text-xs font-semibold tracking-wide uppercase text-slate-700">
                    Session # <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    name="session"
                    value={formData.session}
                    onChange={handleInputChange}
                    placeholder="1"
                    min="1"
                    className="w-full px-3 py-2.5 text-sm bg-white text-slate-900 border border-slate-200 rounded-lg placeholder-slate-400 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                  <p className="mt-1 text-xs text-slate-400">Session number e.g. 1, 2, 3</p>
                </div>
                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-700">Type <span className="text-red-500">*</span></label>
                  <div className="grid grid-cols-2 gap-2">
                    {([['individual', 'Individual', UserRound], ['team', 'Group', UsersRound] ] as const).map(([value, label, Icon]) => (
                      <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition ${formData.submissionType === value ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}>
                        <input
                          type="radio"
                          name="submissionType"
                          value={value}
                          checked={formData.submissionType === value}
                          onChange={() => setFormData((prev) => ({ ...prev, submissionType: value }))}
                          className="sr-only"
                        />
                        <Icon className="h-4 w-4" />
                        <span className="font-medium">{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              {formData.submissionType === "team" && (
                <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-4">
                  <label className="block mb-2 text-xs font-semibold tracking-wide uppercase text-slate-700">Allowed teams</label>
                  {teamsError && <p className="text-xs text-red-600">{teamsError}</p>}
                  {!teamsError && teams.length === 0 && <p className="text-xs text-slate-500">No teams are available in this class.</p>}
                  <div className="space-y-2">
                    {teams.map((team) => (
                      <label key={team.id} className="flex items-center gap-2 text-sm text-slate-700">
                        <input type="checkbox" checked={formData.allowedTeamIds.includes(team.id)} onChange={() => toggleTeam(team.id)} />
                        <span>{team.name}</span>
                        <span className="text-xs text-slate-500">({team.members?.length ?? 0} members)</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Scheduling */}
          <div data-masonry-item data-masonry-column="2" data-masonry-order="1" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-start gap-3 border-b border-slate-100 pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><CalendarDays className="h-4 w-4" /></span>
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">Scheduling</h2>
                <p className="mt-1 text-xs text-slate-500">Set when students can start and submit</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block mb-2 text-xs font-semibold tracking-wide uppercase text-slate-700">Start Date</label>
                <input
                  type="datetime-local"
                  className="w-full px-3 py-2.5 text-sm bg-white text-slate-900 border border-slate-200 rounded-lg cursor-pointer hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  value={formData.startDate}
                  onChange={(e) => {
                    setSchedulePreset("custom");
                    setFormData({ ...formData, startDate: e.target.value });
                  }}
                />
              </div>
              <div>
                <label className="block mb-2 text-xs font-semibold tracking-wide uppercase text-slate-700">
                  Due Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="datetime-local"
                  className="w-full px-3 py-2.5 text-sm bg-white text-slate-900 border border-slate-200 rounded-lg cursor-pointer hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  value={formData.dueDate}
                  onChange={(e) => {
                    setSchedulePreset("custom");
                    setFormData({ ...formData, dueDate: e.target.value });
                  }}
                />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2.5">
              <div>
                <p className="text-xs font-semibold text-slate-700">Due date preset</p>
                <p className="text-xs text-slate-500">Choose a quick schedule or set dates manually.</p>
              </div>
              <select
                value={schedulePreset}
                onChange={(e) => applySchedulePreset(e.target.value as "next-week" | "two-weeks" | "custom")}
                className="rounded-md border border-blue-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Due date preset"
              >
                <option value="next-week">Next week (7 days)</option>
                <option value="two-weeks">Two weeks (14 days)</option>
                <option value="custom">Custom dates</option>
              </select>
            </div>
          </div>

          {/* Grading & Rules */}
          <div data-masonry-item data-masonry-column="2" data-masonry-order="2" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-start gap-3 border-b border-slate-100 pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><SlidersHorizontal className="h-4 w-4" /></span>
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">Grading &amp; Rules</h2>
                <p className="mt-1 text-xs text-slate-500">Configure scoring and submission requirements</p>
              </div>
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block mb-2 text-xs font-semibold tracking-wide uppercase text-slate-700">
                    Max Score
                    <span className="ml-1 text-slate-400 font-normal normal-case">(max 100)</span>
                  </label>
                  <input
                    type="number"
                    name="maxScore"
                    value={formData.maxScore}
                    onChange={handleInputChange}
                    min="1"
                    max="100"
                    className="w-full px-3 py-2.5 text-sm bg-white text-slate-900 border border-slate-200 rounded-lg hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  />
                  {formData.maxScore > 100 && (
                    <p className="mt-1 text-xs text-red-500">Maximum score is 100</p>
                  )}
                </div>
                <div>
                  <label className="block mb-2 text-xs font-semibold tracking-wide uppercase text-slate-700">Method</label>
                  <select
                    name="allowedSubmissionMethod"
                    value={formData.allowedSubmissionMethod}
                    onChange={handleInputChange}
                    className="w-full px-3 py-2.5 text-sm bg-white text-slate-900 border border-slate-200 rounded-lg appearance-none cursor-pointer hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                  >
                    <option value="ZIP">ZIP File</option>
                    <option value="GITHUB">GitHub Repository</option>
                    <option value="ANY">Any (ZIP or GitHub)</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Late Submissions</p>
                  <p className="mt-0.5 text-xs text-slate-500">Allow students to submit after the due date</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" name="allowLateSubmissions" checked={formData.allowLateSubmissions} onChange={handleInputChange} className="sr-only peer" />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600" />
                </label>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">AI Evaluation</p>
                  <p className="mt-0.5 text-xs text-slate-500">Automatically evaluate submissions with AI</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    name="aiEvaluationEnabled"
                    checked={formData.aiEvaluationEnabled}
                    onChange={(e) => {
                      const isChecked = (e.target as HTMLInputElement).checked;
                      handleInputChange(e);
                      if (isChecked) {
                        setAiExpanded(true);
                      }
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600" />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* AI Evaluation Info Section */}
        {formData.aiEvaluationEnabled && (
          <div data-masonry-item data-masonry-column="2" data-masonry-order="4" className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4 cursor-pointer" onClick={() => setAiExpanded(!aiExpanded)}>
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 rounded-lg">
                  <Sparkles className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-wider uppercase text-slate-900">AI Evaluation Enabled</h3>
                  <p className="text-xs text-slate-600 mt-0.5">Automated grading with AI</p>
                </div>
              </div>
              <ChevronDown className={`w-5 h-5 text-slate-600 transition-transform ${aiExpanded ? 'rotate-180' : ''}`} />
            </div>

            {aiExpanded && (
              <div className="space-y-4 pt-4 border-t border-blue-200">
                <div className="flex gap-3 p-4 bg-blue-50 rounded-lg border border-blue-100">
                  <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                  <div className="text-sm text-blue-900">
                    <p className="font-semibold mb-1">How AI Evaluation Works:</p>
                    <ul className="space-y-1 list-disc list-inside text-blue-800">
                      <li>Students submit code or assignments</li>
                      <li>AI automatically analyzes and grades submissions</li>
                      <li>You review and adjust AI feedback & scores</li>
                      <li>Approved grades become visible to students</li>
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-white rounded-lg border border-blue-100">
                    <p className="text-xs font-semibold text-slate-600 uppercase mb-2">Status</p>
                    <p className="text-sm font-semibold text-green-600 flex items-center gap-2">
                      <span className="w-2 h-2 bg-green-500 rounded-full"></span>
                      Enabled
                    </p>
                  </div>
                  <div className="p-4 bg-white rounded-lg border border-blue-100">
                    <p className="text-xs font-semibold text-slate-600 uppercase mb-2">Max Score</p>
                    <p className="text-sm font-semibold text-slate-900">{formData.maxScore} points</p>
                  </div>
                </div>

                <div className="p-3 bg-amber-100 text-amber-900 rounded-lg border border-amber-200 text-xs">
                  <strong>⚠️ Before Publishing:</strong> Make sure you've configured an AI provider in Dashboard → AI Evaluation settings.
                </div>
              </div>
            )}
          </div>
        )}

        {/* Instructions and resources */}
        <div className="contents">

          {/* Instructions */}
          <div data-masonry-item data-masonry-column="1" data-masonry-order="2" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><BookOpen className="h-4 w-4" /></span>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">Instructions <span className="text-red-500">*</span></h2>
                  <p className="mt-1 text-xs text-slate-500">Provide clear instructions for students</p>
                </div>
              </div>
              <span className="text-xs text-slate-500">Markdown enabled</span>
            </div>
            <div className="overflow-hidden border border-slate-200 rounded-lg">
              <div className="flex items-center gap-2 p-3 border-b border-slate-200 bg-slate-50">
                <button type="button" className="p-1 text-sm font-bold text-slate-700 rounded hover:bg-slate-200 transition-colors">B</button>
                <button type="button" className="p-1 text-sm italic text-slate-700 rounded hover:bg-slate-200 transition-colors">I</button>
                <button type="button" className="p-1 text-slate-700 rounded hover:bg-slate-200 transition-colors">≡</button>
                <button type="button" className="p-1 text-slate-700 rounded hover:bg-slate-200 transition-colors"><Link2 className="w-4 h-4" /></button>
              </div>
              <textarea
                name="instructions"
                value={formData.instructions}
                onChange={handleInputChange}
                placeholder="Outline expectations and deliverables..."
                maxLength={5000}
                className="h-44 w-full resize-none bg-white px-4 py-3 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                required
              />
              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                <span>Use clear requirements, deliverables, and expectations.</span>
                <span>{formData.instructions.length.toLocaleString()} / 5,000</span>
              </div>
            </div>
          </div>

          {/* Resources */}
          <div data-masonry-item data-masonry-column="1" data-masonry-order="3" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Upload className="h-4 w-4" /></span>
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-slate-900">Resources</h2>
                  <p className="mt-1 text-xs text-slate-500">Files and links to help students complete the assignment</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-500">Optional</span>
                <span className="text-xs text-slate-500">{uploadedFiles.length} files added</span>
              </div>
            </div>

            {/* Error Message Display */}
            {error && (
              <div className="bg-red-50 border-2 border-red-200 rounded-xl p-4 mb-4 flex items-start gap-3">
                <div className="flex-1">
                  <h4 className="text-sm font-bold text-red-900 mb-1">Error</h4>
                  <p className="text-sm text-red-800">{error}</p>
                </div>
                <button
                  onClick={() => setError(null)}
                  className="shrink-0 text-red-600 hover:text-red-800 font-bold"
                >
                  ×
                </button>
              </div>
            )}

            {/* Success Message Display */}
            {successMessage && (
              <div className="bg-green-50 border-2 border-green-200 rounded-xl p-4 mb-4 flex items-start gap-3">
                <div className="flex-1">
                  <h4 className="text-sm font-bold text-green-900 mb-1">Success</h4>
                  <p className="text-sm text-green-800">{successMessage}</p>
                </div>
                <button
                  onClick={() => setSuccessMessage(null)}
                  className="shrink-0 text-green-600 hover:text-green-800 font-bold"
                >
                  ×
                </button>
              </div>
            )}

            {/* File Upload Area */}
            <div
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`
                relative border-2 border-dashed rounded-2xl p-8 text-center transition-all mb-6
                ${isDragging ? 'border-blue-500 bg-blue-50 cursor-pointer' : ''}
                ${!isDragging ? 'border-slate-300 hover:border-blue-400 hover:bg-slate-50 cursor-pointer' : ''}
              `}
              onClick={handleBrowseFiles}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFileInput}
                disabled={isUploading}
                className="hidden"
                accept=".pdf,.docx,.zip,.mp4,.ppt,.pptx"
              />
              <div className="flex flex-col items-center gap-3">
                <div className="w-16 h-16 bg-gradient-to-br from-blue-100 to-indigo-100 rounded-2xl flex items-center justify-center">
                  <Upload className="w-8 h-8 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 mb-1">Drag and drop resources here</p>
                  <p className="text-xs text-slate-500">or <span className="text-blue-600 font-medium underline">browse from computer</span></p>
                </div>
                <p className="text-xs text-slate-400 mt-2">SUPPORTED: .PDF, .DOCX, .ZIP, .MP4, .PPT</p>
                {isUploading && (
                  <div className="w-full max-w-xs mt-2" aria-live="polite">
                    <div className="flex justify-between text-xs text-blue-600 font-medium mb-1">
                      <span>Uploading...</span><span>{uploadProgress}%</span>
                    </div>
                    <div className="h-2 bg-blue-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600 transition-all" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Link Input Area */}
            <div className="border-2 border-slate-300 rounded-2xl p-6 mb-6">
              <div className="flex flex-col gap-3">
                <label className="text-sm font-semibold text-slate-700">
                  Or Add a Link to External Resources
                </label>
                <input
                  type="url"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://example.com or https://drive.google.com/..."
                  className="w-full px-4 py-3 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  disabled={isUploading}
                />
                <button
                  onClick={handleAddLink}
                  disabled={!linkInput.trim() || isUploading}
                  className="px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-all"
                >
                  {isUploading ? 'Adding...' : 'Add Link'}
                </button>
                <p className="text-xs text-slate-500">
                  Add relevant links to help students: textbooks, documentation, tutorials, repositories, etc.
                </p>
              </div>
            </div>

            {/* Uploaded Files List */}
            {uploadedFiles.length > 0 && (
              <div>
                <h4 className="text-sm font-bold text-slate-700 uppercase tracking-wide mb-3">
                  Added Resources
                </h4>
                <div className="space-y-2">
                  {uploadedFiles.map((file, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl hover:border-slate-300 transition-all group"
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${file.type === 'link' ? 'bg-green-100' : 'bg-blue-100'}`}>
                          {file.type === 'link' ? (
                            <span className="text-lg">🔗</span>
                          ) : (
                            <FileText className="w-5 h-5 text-blue-600" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {file.type === 'link' ? (
                              <a href={file.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">
                                {file.name}
                              </a>
                            ) : (
                              file.name
                            )}
                          </p>
                          <p className="text-xs text-slate-500">{file.size} • Added {file.uploadedAt}</p>
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteFile(index, file);
                        }}
                        className="p-2 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Trash className="w-4 h-4 text-red-600" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Rubrics Section */}
        <div data-masonry-item data-masonry-column="2" data-masonry-order="3" className="rounded-2xl border border-slate-200 bg-white p-6 text-black shadow-sm">
          <RubricEditor
            rubrics={formData.rubrics}
            maxScore={formData.maxScore}
            onRubricsChange={(rubrics) => setFormData({ ...formData, rubrics })}
          />
        </div>

      </form>

      {/* Cancel Dialog */}
      <Dialog
        isOpen={cancelDialogOpen}
        onClose={() => setCancelDialogOpen(false)}
        title="Unsaved Changes"
        description="Are you sure you want to cancel? Unsaved changes will be lost."
        icon={<AlertTriangle className="w-6 h-6 text-yellow-600" />}
        iconBgColor="bg-yellow-100"
        buttons={[
          { label: isNewDraft ? "Keep Creating" : "Keep Editing", onClick: () => setCancelDialogOpen(false), variant: "secondary" },
          { label: "Discard", onClick: () => { setCancelDialogOpen(false); if (isNewDraft) storage.remove(draftKey); onBack(); }, variant: "danger" },
        ]}
      />

      {/* Reset Dialog */}
      <Dialog
        isOpen={resetDialogOpen}
        onClose={() => setResetDialogOpen(false)}
        title="Clear All Fields"
        description="Are you sure you want to clear all fields? This action cannot be undone."
        icon={<AlertTriangle className="w-6 h-6 text-orange-600" />}
        iconBgColor="bg-orange-100"
        buttons={[
          { label: "Keep Editing", onClick: () => setResetDialogOpen(false), variant: "secondary" },
          {
            label: "Clear Fields",
            onClick: () => {
              setFormData(DEFAULT_FORM);
              setUploadedFiles([]);
              if (isNewDraft) storage.remove(draftKey);
              setResetDialogOpen(false);
            },
            variant: "danger",
          },
        ]}
      />

      {/* Delete File Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={deleteDialogOpen}
        title="Delete Resource"
        message={`Are you sure you want to delete "${fileToDelete?.file.name}"? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        isDangerous={true}
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteDialogOpen(false);
          setFileToDelete(null);
        }}
      />
    </div>
  );
}
