import { useCallback, useEffect, useState } from "react";
import { getClassStudents } from "@/services/classService";

interface Student {
  id: string | number;
  userId?: string | number;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  profilePictureUrl?: string | null;
}

interface StudentsTabProps {
  classId: string;
}

function getDisplayName(student: Student): string {
  const name = [student.firstName, student.lastName]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");
  if (name) return name;
  return student.userId != null ? `User ID ${student.userId}` : "Student profile unavailable";
}

function getInitials(student: Student): string {
  // Enrollment rows can omit profile names. Normalize each value before
  // calling string methods so one incomplete row cannot crash the whole tab.
  const firstName = typeof student.firstName === "string" ? student.firstName.trim() : "";
  const lastName = typeof student.lastName === "string" ? student.lastName.trim() : "";
  const initials = `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  return initials || "?";
}

function Avatar({ student, displayName }: { student: Student; displayName: string }) {
  if (student.profilePictureUrl) {
    return (
      <img
        src={student.profilePictureUrl}
        alt={displayName}
        className="w-9 h-9 rounded-full object-cover shrink-0"
        onError={(e) => {
          // Fallback to initials if image fails
          (e.target as HTMLImageElement).style.display = "none";
        }}
      />
    );
  }
  return (
    <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
      <span className="text-xs font-semibold text-blue-700">
        {getInitials(student)}
      </span>
    </div>
  );
}

export default function StudentsTab({ classId }: StudentsTabProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await getClassStudents(classId);
      const rows = Array.isArray(raw) ? raw : [];
      setStudents(rows.flatMap((row, index) => {
        if (!row || typeof row !== "object") return [];
        const record = row as Partial<Student> & { userId?: string | number };
        const userId = record.userId ?? record.id;
        return [{
          ...record,
          id: record.id ?? userId ?? `student-row-${index}`,
          userId,
        }];
      }));
    } catch {
      setError("Could not load students. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [classId]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  // ── Loading skeleton ────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="w-full max-w-none">
        <div className="bg-white rounded-lg border border-slate-200">
          <div className="p-6 border-b border-slate-200">
            <div className="h-5 w-32 bg-slate-200 rounded animate-pulse" />
          </div>
          <div className="divide-y divide-slate-200">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="p-4 flex items-center gap-4 animate-pulse">
                <div className="w-9 h-9 rounded-full bg-slate-200 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-36 bg-slate-200 rounded" />
                  <div className="h-3 w-48 bg-slate-100 rounded" />
                </div>
                <div className="h-5 w-14 bg-slate-200 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Error ───────────────────────────────────────────────────────────────────

  if (error) {
    return (
      <div className="w-full max-w-none">
        <div className="bg-white rounded-lg border border-slate-200 p-12 text-center">
          <p className="text-red-500 text-sm">{error}</p>
          <button
            onClick={() => void loadStudents()}
            className="mt-3 text-slate-600 text-sm underline"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div className="w-full max-w-none">
      <div className="bg-white rounded-lg border border-slate-200">

        {/* Header */}
        <div className="p-6 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900">
            Students ({students.length})
          </h2>
        </div>

        {/* Student list */}
        {students.length > 0 ? (
          <div className="divide-y divide-slate-200">
            {students.map((student) => {
              const displayName = getDisplayName(student);
              const contact = student.email?.trim() || (student.userId != null ? `ID: ${student.userId}` : "Profile details unavailable");
              return (
                <div
                  key={student.id}
                  className="p-4 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <Avatar student={student} displayName={displayName} />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-medium text-slate-900 truncate">
                        {displayName}
                      </h4>
                      <p className="text-sm text-slate-500 truncate">{contact}</p>
                    </div>
                    <span className="text-xs font-medium text-green-700 bg-green-50 border border-green-200 px-2.5 py-0.5 rounded-full shrink-0">
                      Active
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-12 text-center text-slate-500">
            <p className="text-sm">No students enrolled in this class yet.</p>
          </div>
        )}

      </div>
    </div>
  );
}
