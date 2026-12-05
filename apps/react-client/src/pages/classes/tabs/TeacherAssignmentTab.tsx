import { errorDetails } from '@/utils/error';
import { useState, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Edit2, Eye, Trash2, Loader2 } from "lucide-react";
import assessmentService from "@/services/assessmentService";
import type { AssessmentListItemDto } from "@/types/assessment";
import { routes } from "@/lib/routes";
import Swal from "sweetalert2";

/**
 * TeacherAssignmentTab - TEACHER-SPECIFIC
 * Teacher interface for creating, editing, publishing, and managing assignment lifecycle
 * Includes assignment creation, draft/publish management, and grading tools
 * NOT shared with student dashboard
 */

function getStatusColor(isPublic: boolean): string {
  return isPublic ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700";
}

function getStatusLabel(isPublic: boolean): string {
  return isPublic ? "Published" : "Draft";
}

function formatDueDate(raw: string | Date): string {
  const d = new Date(raw);
  if (isNaN(d.getTime())) return String(raw);
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function formatDueTime(raw: string | Date): string {
  const d = new Date(raw);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

export default function TeacherAssignmentTab({ classId }: { classId: string }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [assignments, setAssignments] = useState<AssessmentListItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [publishingId, setPublishingId] = useState<number | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  const activeFilter = (searchParams.get("status") as "all" | "published" | "drafts" | null) ?? "all";
  const currentPage = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const [creatingDraft, setCreatingDraft] = useState(false);

  // Session dialog state
  const [sessionDialogOpen, setSessionDialogOpen] = useState(false);
  const [sessionMode, setSessionMode] = useState<"existing" | "new">("existing");
  const [selectedSession, setSelectedSession] = useState("1");

  // A session only exists when an assignment explicitly has a valid session.
  // Do not infer Session 1 for an empty class; new classes have no existing
  // session to choose from.
  const existingSessions = [...new Set(
    assignments
      .map((assignment) => assignment.session)
      .filter((session): session is number => typeof session === "number" && Number.isFinite(session))
  )].sort((a, b) => a - b);
  const nextSession = (existingSessions.at(-1) ?? 0) + 1;

  const itemsPerPage = 4;

  const updateListQuery = (updates: { status?: string; page?: number }) => {
    const next = new URLSearchParams(searchParams);
    if (updates.status) next.set("status", updates.status);
    if (updates.page !== undefined) next.set("page", String(updates.page));
    setSearchParams(next);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await assessmentService.getAssessmentsByClass(classId);
      setAssignments(Array.isArray(response) ? response : []);
    } catch (err: unknown) {
      console.error("Failed to load assignments:", err);
      setError("Could not load assignments. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [classId]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (assignmentId: number) => {
    if (!confirm("Are you sure you want to delete this assignment?")) return;
    setDeletingId(assignmentId);
    try {
      await assessmentService.deleteAssessment(assignmentId);
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
    } catch (err) {
      console.error("Delete failed:", err);
      await Swal.fire({
        icon: "error",
        title: "Unable to delete",
        text: "Please try again.",
        confirmButtonText: "OK",
      });
    } finally {
      setDeletingId(null);
    }
  };

  // ── Publish: fetch full details, patch ALL required fields, then publish ───
  const handlePublish = async (assignmentId: number) => {
    setPublishingId(assignmentId);
    setPublishError(null);
    try {
      // Step 1 — fetch full details to check what's missing
      console.log(`Fetching details for #${assignmentId}...`);
      const details = await assessmentService.getAssessmentDetails(assignmentId);
      const maxScore = details.maxScore ?? 100;
      console.log("Current details:", {
        instruction: details.instruction,
        dueDate: details.dueDate,
        maxScore,
        rubrics: details.rubrics,
      });

      // Step 2 — patch all required fields that may be missing on old drafts
      // Backend requires: instruction, dueAt, rubric totalScore == maxScore
      await assessmentService.updateAssessment(assignmentId, {
        instruction: details.instruction?.trim()
          ? details.instruction
          : "No instructions provided.",
        dueAt: details.dueDate
          ? new Date(details.dueDate)
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
        rubrics: [{ definition: "Overall Score", totalScore: maxScore }],
      });
      console.log("Required fields patched");

      // Step 3 — publish
      console.log(`Publishing #${assignmentId}...`);
      await assessmentService.publishAssessment(assignmentId);
      console.log("Published");

      setAssignments((prev) =>
        prev.map((a) => a.id === assignmentId ? { ...a, isPublic: true } : a)
      );
    } catch (err: unknown) {
      console.error("Full error:", JSON.stringify(errorDetails(err)?.response?.data, null, 2));
      const msg = errorDetails(err)?.response?.data?.message ?? errorDetails(err)?.message ?? "Failed to publish.";
      setPublishError(`Assignment #${assignmentId}: ${msg}`);
    } finally {
      setPublishingId(null);
    }
  };

  // Create new assignment draft and navigate to create page
  const handleCreateAssignment = async () => {
    setCreatingDraft(true);
    try {
      const sessionToUse = Number(selectedSession);
      console.log("📝 Creating draft with session:", sessionToUse);

      // Create draft with selected session
      const draftRes = await assessmentService.createAssessmentDraft(
        classId,
        sessionToUse
      );

      const draftId = draftRes?.assessmentId;
      console.log("✅ Draft created, ID:", draftId);

      if (!draftId) throw new Error("No assessmentId returned");

      // Close dialog and reset state
      setSessionDialogOpen(false);
      setSessionMode(existingSessions.length > 0 ? "existing" : "new");
      setSelectedSession("1");

      // Navigate to create page with the new assignment ID
      navigate(routes.assignmentEdit(classId, draftId));
    } catch (err: unknown) {
      console.error("Failed to create draft:", err);
      await Swal.fire({
        icon: "error",
        title: "Unable to create assignment",
        text: errorDetails(err)?.message ?? "Failed to create assignment draft",
        confirmButtonText: "OK",
      });
    } finally {
      setCreatingDraft(false);
    }
  };

  // Open session selection dialog
  const handleOpenSessionDialog = () => {
    // Get existing sessions
    if (existingSessions.length > 0) {
      setSelectedSession(String(existingSessions[0]));
      setSessionMode("existing");
    } else {
      setSelectedSession(String(nextSession));
      setSessionMode("new");
    }

    setSessionDialogOpen(true);
  };

  const filteredAssignments = assignments.filter((a) => {
    if (activeFilter === "published") return a.isPublic === true;
    if (activeFilter === "drafts") return a.isPublic === false;
    return true;
  });

  const totalPages = Math.ceil(filteredAssignments.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedAssignments = filteredAssignments.slice(startIndex, startIndex + itemsPerPage);

  // ─── Main list ───────────────────────────────────────────────────────────────

  return (
    <div className="w-full max-w-none">
      <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Assignment</h1>
          <p className="mt-2 text-slate-600">Create, monitor, and grade your student assignments in one place.</p>
        </div>
        <button
          onClick={handleOpenSessionDialog}
          disabled={creatingDraft}
          className="flex w-full items-center justify-center gap-2 px-4 py-2 font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 sm:w-auto"
        >
          {creatingDraft ? <Loader2 className="w-5 h-5 animate-spin" /> : <Plus className="w-5 h-5" />}
          Create New Assignment
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-5 mb-6 overflow-x-auto border-b border-slate-200 sm:gap-8">
        {[
          { id: "all", label: "All Assignments" },
          { id: "published", label: "Published" },
          { id: "drafts", label: "Drafts" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => updateListQuery({ status: tab.id, page: 1 })}
            className={`pb-3 px-1 text-sm font-medium transition-colors relative ${activeFilter === tab.id ? "text-blue-600" : "text-slate-600 hover:text-slate-900"
              }`}
          >
            {tab.label}
            {activeFilter === tab.id && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600" />
            )}
          </button>
        ))}
      </div>

      {/* Publish error */}
      {publishError && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
          <p className="text-sm text-red-600">{publishError}</p>
          <button onClick={() => setPublishError(null)} className="text-red-400 hover:text-red-600 ml-4 text-lg leading-none">×</button>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
          <span className="ml-2 text-sm text-slate-500">Loading assignments...</span>
        </div>
      )}

      {/* Error */}
      {error && !loading && (
        <div className="p-4 mb-4 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between">
          <p className="text-sm text-red-600">{error}</p>
          <button onClick={load} className="text-sm text-red-600 underline">Retry</button>
        </div>
      )}

      {/* Table */}
      {!loading && !error && (
        <div className="mb-8 overflow-hidden bg-white border rounded-lg border-slate-200">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-6 py-4 text-xs font-semibold text-left uppercase text-slate-600">Assignment Title</th>
                  <th className="px-6 py-4 text-xs font-semibold text-left uppercase text-slate-600">Session</th>
                  <th className="px-6 py-4 text-xs font-semibold text-left uppercase text-slate-600">Due Date</th>
                  <th className="px-6 py-4 text-xs font-semibold text-left uppercase text-slate-600">Status</th>
                  <th className="px-6 py-4 text-xs font-semibold text-left uppercase text-slate-600">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-sm text-slate-500">
                      No {activeFilter === "all" ? "" : activeFilter} assignments yet.
                    </td>
                  </tr>
                ) : (
                  paginatedAssignments.map((assignment) => (
                    <tr key={assignment.id} className="transition-colors border-b border-slate-200 hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <p className="font-medium text-slate-900">{assignment.title}</p>
                        <p className="mt-1 text-sm text-slate-500">
                          {assignment.submissionType} · {assignment.allowedSubmissionMethod}
                        </p>
                      </td>
                      <td className="px-6 py-4 text-slate-700">{assignment.session}</td>
                      <td className="px-6 py-4 text-slate-700">
                        <p>{formatDueDate(assignment.dueDate)}</p>
                        <p className="text-sm text-slate-500">· {formatDueTime(assignment.dueDate)}</p>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${getStatusColor(assignment.isPublic)}`}>
                          · {getStatusLabel(assignment.isPublic)}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => navigate(routes.assignmentGrade(classId, assignment.id))}
                            className="px-2 py-1 text-xs font-medium text-green-600 border border-green-200 rounded-lg hover:bg-green-50 transition-colors"
                            title="Grade"
                          >
                            Grade
                          </button>
                          {!assignment.isPublic && (
                            <button
                              onClick={() => handlePublish(assignment.id)}
                              disabled={publishingId === assignment.id}
                              className="px-2 py-1 text-xs font-medium text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors"
                            >
                              {publishingId === assignment.id
                                ? <Loader2 className="w-3 h-3 animate-spin" />
                                : "Publish"
                              }
                            </button>
                          )}
                          <button
                            onClick={() => navigate(routes.assignmentEdit(classId, assignment.id))}
                            className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors"
                            title="Edit"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => navigate(routes.assignment(classId, assignment.id))}
                            className="p-2 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors"
                            title="View"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(assignment.id)}
                            disabled={deletingId === assignment.id}
                            className="p-2 rounded-lg hover:bg-red-50 text-slate-600 hover:text-red-600 disabled:opacity-50 transition-colors"
                            title="Delete"
                          >
                            {deletingId === assignment.id
                              ? <Loader2 className="w-4 h-4 animate-spin" />
                              : <Trash2 className="w-4 h-4" />
                            }
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-200 md:hidden">
            {paginatedAssignments.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-slate-500">No {activeFilter === "all" ? "" : activeFilter} assignments yet.</p>
            ) : paginatedAssignments.map((assignment) => (
              <article key={assignment.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-slate-900">{assignment.title}</h3>
                    <p className="mt-1 text-xs text-slate-500">Session {assignment.session} · {assignment.submissionType} · {assignment.allowedSubmissionMethod}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusColor(assignment.isPublic)}`}>{getStatusLabel(assignment.isPublic)}</span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-xs uppercase text-slate-400">Due</dt><dd className="mt-0.5 text-slate-700">{formatDueDate(assignment.dueDate)} · {formatDueTime(assignment.dueDate)}</dd></div>
                  <div><dt className="text-xs uppercase text-slate-400">Actions</dt><dd className="mt-1 flex flex-wrap gap-2">
                    <button onClick={() => navigate(routes.assignmentGrade(classId, assignment.id))} className="rounded-md border border-green-200 px-2 py-1 text-xs font-medium text-green-600">Grade</button>
                    {!assignment.isPublic && <button onClick={() => handlePublish(assignment.id)} disabled={publishingId === assignment.id} className="rounded-md border border-blue-200 px-2 py-1 text-xs font-medium text-blue-600">Publish</button>}
                    <button onClick={() => navigate(routes.assignmentEdit(classId, assignment.id))} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600">Edit</button>
                    <button onClick={() => navigate(routes.assignment(classId, assignment.id))} className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600">View</button>
                    <button onClick={() => handleDelete(assignment.id)} disabled={deletingId === assignment.id} className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-600">Delete</button>
                  </dd></div>
                </dl>
              </article>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-6 py-4 text-sm border-t border-slate-200 text-slate-600">
            <p>Showing {filteredAssignments.length === 0 ? 0 : startIndex + 1} of {filteredAssignments.length} assignments</p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => updateListQuery({ page: Math.max(1, currentPage - 1) })}
                disabled={currentPage === 1}
                className="px-3 py-1 border rounded-lg border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50"
              >
                Previous
              </button>
              <button
                onClick={() => updateListQuery({ page: Math.min(totalPages, currentPage + 1) })}
                disabled={currentPage === totalPages || totalPages === 0}
                className="px-3 py-1 border rounded-lg border-slate-300 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-slate-50"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Selection Dialog */}
      {sessionDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 px-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/5">
            <div className="border-b border-slate-100 px-6 py-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Plus className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Create assignment</h2>
                  <p className="mt-1 text-sm text-slate-500">Choose where this assignment belongs.</p>
                </div>
              </div>
            </div>

            <div className="space-y-3 px-6 py-5">
              {existingSessions.length > 0 && (
                <label className={`block cursor-pointer rounded-xl border-2 p-4 transition-colors ${sessionMode === "existing" ? "border-blue-500 bg-blue-50/70" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="session-mode"
                      value="existing"
                      checked={sessionMode === "existing"}
                      onChange={() => setSessionMode("existing")}
                      className="mt-1 h-4 w-4 accent-blue-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-semibold text-slate-900">Add to an existing session</p>
                        <span className="rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-slate-500 ring-1 ring-slate-200">
                          {existingSessions.length} available
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">Keep this assignment with work already in progress.</p>
                      {sessionMode === "existing" && (
                        <select
                          aria-label="Existing session"
                          value={selectedSession}
                          onChange={(e) => setSelectedSession(e.target.value)}
                          className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                        >
                          {existingSessions.map((session) => (
                            <option key={session} value={session}>Session {session}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </label>
              )}

              {/* New Session Option */}
              <label className={`block cursor-pointer rounded-xl border-2 p-4 transition-colors ${sessionMode === "new" ? "border-blue-500 bg-blue-50/70" : "border-slate-200 bg-white hover:border-slate-300"}`}>
                <input
                  type="radio"
                  name="session-mode"
                  value="new"
                  checked={sessionMode === "new"}
                  onChange={() => {
                    setSessionMode("new");
                    setSelectedSession(String(nextSession));
                  }}
                  className="mr-3 h-4 w-4 accent-blue-600"
                />
                <div className="inline-block align-top">
                  <p className="font-semibold text-slate-900">Start a new session</p>
                  <p className="mt-1 text-xs text-slate-500">Create a fresh session for a new unit of work.</p>
                  <span className="mt-3 inline-flex rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-100">
                    Session {nextSession}
                  </span>
                </div>
              </label>
            </div>

            {/* Buttons */}
            <div className="flex gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                onClick={() => setSessionDialogOpen(false)}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateAssignment}
                disabled={creatingDraft}
                className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {creatingDraft ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
