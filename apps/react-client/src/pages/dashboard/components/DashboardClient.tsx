"use client";

import { useState, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import DashboardHeader from "@/pages/dashboard/components/DashboardHeader";
import ClassGrid from "@/pages/dashboard/components/ClassGrid";
import StatusFilters from "@/pages/dashboard/components/StatusFilters";
import JoinClassModal from "@/pages/dashboard/components/JoinClassModal";
import DeleteConfirmModal from "@/pages/dashboard/components/DeleteConfirmModal";
import { useDashboardFilters } from "@/hooks/useDashboardFilters";
import classService from "@/services/classService";
import type { ClassCard } from "@/types/classCard";
import { routes } from "@/lib/routes";
import Swal from "sweetalert2";

export default function DashboardClient() {
  const navigate = useNavigate();
  const [classList, setClassList] = useState<ClassCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingClass, setEditingClass] = useState<ClassCard | null>(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editImage, setEditImage] = useState<string | undefined>();

  // Fetch classes on mount
  useEffect(() => {
    const fetchClasses = async () => {
      try {
        setIsLoading(true);
        const classes = await classService.getMyClasses();
        // Map API response to ClassCard format
        const mappedClasses: ClassCard[] = classes.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description || '',
          coverImageUrl: c.coverImageUrl,
          joinCode: c.joinCode,
          status: c.status,
          owner: c.owner,
          role: c.role,
          createdAt: c.createdAt?.toString(),
        }));
        setClassList(mappedClasses);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch classes');
        setClassList([]);
      } finally {
        setIsLoading(false);
      }
    };
    fetchClasses();
  }, []);

  const { activeStatus, setActiveStatus, filteredClasses } =
    useDashboardFilters(classList);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    classId: string | null;
    className: string;
  }>({ isOpen: false, classId: null, className: "" });

  const handleOpen = useCallback(
    (id: string, role?: string) => {
      // Role is resolved by the class route from the API. Navigation carries
      // only the resource identity, so direct links and refreshes are safe.
      void role;
      navigate(routes.classGeneral(id));
    },
    [navigate],
  );

  const handleJoinClass = useCallback(
    async (code: string) => {
      try {
        const result = await classService.joinClassByCode({ joinCode: code });
        await Swal.fire({
          icon: "success",
          title: "Class joined",
          text: `Successfully joined class: ${result.className}`,
          confirmButtonText: "OK",
        });
        // Refresh class list
        const classes = await classService.getMyClasses();
        const mappedClasses: ClassCard[] = classes.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description || '',
          coverImageUrl: c.coverImageUrl,
          joinCode: c.joinCode,
          status: c.status,
          owner: c.owner,
          role: c.role,
          createdAt: c.createdAt?.toString(),
        }));
        setClassList(mappedClasses);
      } catch (err) {
        await Swal.fire({
          icon: "error",
          title: "Unable to join class",
          text: err instanceof Error ? err.message : "Failed to join class",
          confirmButtonText: "OK",
        });
      }
      setIsJoinModalOpen(false);
    },
    [],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteModalState.classId) return;
    try {
      await classService.deleteClass(deleteModalState.classId);
      // Remove from local state
      setClassList(prev => prev.filter(c => c.id.toString() !== deleteModalState.classId));
      setDeleteModalState({ isOpen: false, classId: null, className: "" });
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Unable to delete class",
        text: err instanceof Error ? err.message : String(err),
        confirmButtonText: "OK",
      });
    }
  }, [deleteModalState.classId]);

  const handleDeleteCancel = useCallback(() => {
    setDeleteModalState({ isOpen: false, classId: null, className: "" });
  }, []);

  const handleLeaveClass = useCallback(async (classId: string) => {
    try {
      await classService.leaveClass(classId);
      setClassList((previous) => previous.filter((item) => item.id.toString() !== classId));
    } catch (err) {
      await Swal.fire({
        icon: "error",
        title: "Unable to leave class",
        text: err instanceof Error ? err.message : "Could not leave class",
        confirmButtonText: "OK",
      });
    }
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center flex-1">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-4 border-primary-500 border-t-transparent mb-4 mx-auto"></div>
          <p className="text-slate-500">Loading classes...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DashboardHeader
        activeStatus={activeStatus}
        onChangeStatus={setActiveStatus}
        onJoinClass={() => setIsJoinModalOpen(true)}
        // Removed onViewAllClasses prop and button
      />

      <main className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Classes</h2>
            <p className="text-sm text-slate-500">
              Browse and manage your cohorts
            </p>
          </div>
          <StatusFilters activeStatus={activeStatus} onChange={setActiveStatus} />
        </div>

        {error && (
          <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <ClassGrid
            items={filteredClasses}
            onOpen={(id) => {
              const classItem = filteredClasses.find(c => c.id.toString() === id);
              handleOpen(id, classItem?.role);
            }}
            activeClassId={null}
            onEdit={(id) => {
              const current = classList.find((item) => String(item.id) === String(id));
              if (!current) return;
              // Editing a class is an inline dashboard action. Keep the
              // teacher in context and open the edit modal instead of routing
              // to the create-class flow.
              setEditingClass(current);
              setEditName(current.name);
              setEditDescription(current.description || "");
              setEditImage(current.coverImageUrl);
            }}
            onViewMembers={(id) => {
              console.log("View members for class:", id);
              // TODO: Implement view members functionality
            }}
            onLeaveClass={(id) => {
              void handleLeaveClass(id);
            }}
            onDeleteClass={(id) => {
              const classItem = classList.find(c => c.id.toString() === id);
              setDeleteModalState({
                isOpen: true,
                classId: id,
                className: classItem?.name ?? "this class",
              });
            }}
            onShareClass={(id) => {
              console.log("Share class:", id);
              // TODO: Implement share class functionality
            }}
          />
        </div>

        {!error && filteredClasses.length === 0 && (
          <div className="text-center py-12">
            <p className="text-slate-500">No classes found. Join or create a class to get started.</p>
          </div>
        )}
      </main>

      <JoinClassModal
        isOpen={isJoinModalOpen}
        onClose={() => setIsJoinModalOpen(false)}
        onJoin={handleJoinClass}
      />

      <DeleteConfirmModal
        isOpen={deleteModalState.isOpen}
        className={deleteModalState.className}
        onConfirm={handleDeleteConfirm}
        onCancel={handleDeleteCancel}
      />
      {editingClass && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4"><div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"><h2 className="text-lg font-semibold text-slate-900">Edit Class</h2><input className="mt-4 w-full rounded-lg border p-3 text-slate-900" value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Class name" /><textarea className="mt-3 w-full rounded-lg border p-3 text-slate-900" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} placeholder="Description" rows={3} /><input className="mt-3 w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-medium file:text-slate-700 hover:file:bg-slate-200" type="file" accept="image/*" onChange={(e) => { const f=e.target.files?.[0]; if(!f)return; const r=new FileReader(); r.onload=()=>setEditImage(String(r.result)); r.readAsDataURL(f); }} />{editImage && <img src={editImage} className="mt-3 h-24 w-full rounded-lg object-cover" alt="Preview" />}<div className="mt-5 flex justify-end gap-2"><button className="rounded-lg px-4 py-2 text-slate-600" onClick={() => setEditingClass(null)}>Cancel</button><button className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white" onClick={() => { void classService.updateClass(String(editingClass.id), { name: editName.trim(), description: editDescription.trim(), coverImageUrl: editImage }).then(() => { setClassList(items => items.map(item => String(item.id)===String(editingClass.id)?{...item,name:editName.trim(),description:editDescription.trim(),coverImageUrl:editImage}:item)); setEditingClass(null); }); }}>Save changes</button></div></div></div>}
    </div>
  );
}
