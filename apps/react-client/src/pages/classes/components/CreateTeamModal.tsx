"use client";

import { errorDetails } from '@/utils/error';

import { useState, useRef } from "react";
import Modal from "@/components/primitives/Modal";
import FormInput from "@/components/primitives/FormInput";
import teamService from "@/services/teamService";
import type { CreateTeamDto, CreateManyTeamsDto } from "@/types/team";

interface CreateTeamModalProps {
  isOpen: boolean;
  onClose: () => void;
  classId: string;
  onSuccess?: () => void;
}

interface TeamFormData {
  name: string;
  maxMembers: number;
}

const CreateTeamModal = ({ isOpen, onClose, classId, onSuccess }: CreateTeamModalProps) => {
  const [mode, setMode] = useState<"single" | "multiple">("single");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  
  const [singleTeam, setSingleTeam] = useState<TeamFormData>({ name: "", maxMembers: 5 });
  const [teams, setTeams] = useState<TeamFormData[]>([{ name: "", maxMembers: 5 }]);
  const [activeTeamIndex, setActiveTeamIndex] = useState(0);
  const [coverImageUrl, setCoverImageUrl] = useState<string>();

  const contentRef = useRef<HTMLDivElement>(null);

  const resetForm = () => {
    setSingleTeam({ name: "", maxMembers: 5 });
    setTeams([{ name: "", maxMembers: 5 }]);
    setActiveTeamIndex(0);
    setError(null);
    setSuccess(false);
    setCoverImageUrl(undefined);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const validateTeam = (team: TeamFormData): string | null => {
    if (!team.name.trim()) return "Team name is required";
    if (team.name.length < 2) return "Team name must be at least 2 characters";
    if (team.name.length > 100) return "Team name must be at most 100 characters";
    if (team.maxMembers < 2) return "Max members must be at least 2";
    if (team.maxMembers > 20) return "Max members must be at most 20";
    return null;
  };

  const handleSingleTeamChange = (field: keyof TeamFormData, value: string | number) => {
    setSingleTeam(prev => ({
      ...prev,
      [field]: field === "maxMembers" ? Number(value) : value
    }));
    setError(null);
  };

  const handleTeamChange = (index: number, field: keyof TeamFormData, value: string | number) => {
    const newTeams = [...teams];
    newTeams[index] = {
      ...newTeams[index],
      [field]: field === "maxMembers" ? Number(value) : value
    };
    setTeams(newTeams);
    setError(null);
  };

  const addTeam = () => {
    setTeams(prev => [...prev, { name: "", maxMembers: 5 }]);
    setActiveTeamIndex(teams.length);
    setTimeout(() => {
      if (contentRef.current) {
        contentRef.current.scrollTop = contentRef.current.scrollHeight;
      }
    }, 0);
  };

  const removeTeam = (index: number) => {
    setTeams(prev => prev.filter((_, i) => i !== index));
    if (activeTeamIndex >= teams.length - 1) {
      setActiveTeamIndex(Math.max(0, teams.length - 2));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    try {
      setIsSubmitting(true);

      if (mode === "single") {
        const validationError = validateTeam(singleTeam);
        if (validationError) {
          setError(validationError);
          return;
        }

        const payload: CreateTeamDto = {
          name: singleTeam.name.trim(),
          maxMembers: singleTeam.maxMembers,
          classId,
          coverImageUrl,
        };

        await teamService.createTeam(payload);
      } else {
        const validTeams = teams.filter(t => t.name.trim());
        
        if (validTeams.length === 0) {
          setError("At least one team is required");
          return;
        }

        for (const team of validTeams) {
          const validationError = validateTeam(team);
          if (validationError) {
            setError(`${team.name}: ${validationError}`);
            return;
          }
        }

        const payload: CreateManyTeamsDto = {
          classId,
          teams: validTeams.map(t => ({
            name: t.name.trim(),
            maxMembers: t.maxMembers,
          })),
        };

        await teamService.createManyTeams(payload);
      }

      setSuccess(true);
      setTimeout(() => {
        resetForm();
        onSuccess?.();
        handleClose();
      }, 1000);
    } catch (err: unknown) {
      setError(errorDetails(err).response?.data?.message || "Failed to create team(s). Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Create Team"
      size="md"
    >
      <div className="w-full">
        <p className="mb-5 text-sm text-slate-500">
          Set up a team now, then assign students from the team workspace.
        </p>

        {/* Mode Selector */}
        <div className="grid grid-cols-2 gap-3 pb-5 mb-5 border-b border-slate-200">
          <button
            type="button"
            onClick={() => {
              setMode("single");
              setError(null);
            }}
            className={`p-3 text-left rounded-xl border-2 transition-all ${
              mode === "single"
                ? "border-primary bg-primary/5 text-slate-900"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
            }`}
          >
            <span className="block text-sm font-semibold">Single team</span>
            <span className="mt-1 block text-xs font-normal text-slate-500">Create one team and set its capacity.</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("multiple");
              setError(null);
            }}
            className={`p-3 text-left rounded-xl border-2 transition-all ${
              mode === "multiple"
                ? "border-primary bg-primary/5 text-slate-900"
                : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
            }`}
          >
            <span className="block text-sm font-semibold">Multiple teams</span>
            <span className="mt-1 block text-xs font-normal text-slate-500">Add several teams in one step.</span>
          </button>
        </div>

        {/* Error Message */}
        {error && (
          <div className="p-3 mb-4 border border-red-200 rounded-lg bg-red-50">
            <p className="text-sm text-red-600">{error}</p>
          </div>
        )}

        {/* Success Message */}
        {success && (
          <div className="p-3 mb-4 border border-green-200 rounded-lg bg-green-50">
            <p className="text-sm text-green-600">Team(s) created successfully!</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "single" ? (
            <div className="space-y-4">
              <FormInput
                id="team-name"
                name="name"
                label="Team Name"
                placeholder="e.g., Development Team"
                value={singleTeam.name}
                onChange={(e) => handleSingleTeamChange("name", e.target.value)}
                required
                maxLength={100}
              />
              <p className="-mt-2 text-xs text-slate-500">Use a name students will recognize, such as “Frontend” or “Team Alpha”.</p>
              <div>
                <label htmlFor="team-cover" className="mb-2 block text-sm font-medium text-slate-700">Team image</label>
                <input id="team-cover" type="file" accept="image/*" className="w-full text-sm text-slate-600" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setCoverImageUrl(String(reader.result));
                  reader.readAsDataURL(file);
                }} />
                {coverImageUrl ? <img src={coverImageUrl} alt="Team preview" className="mt-2 h-16 w-16 rounded-lg object-cover" /> : null}
              </div>
              <div>
                <label htmlFor="team-maxmember" className="block mb-2 text-sm font-medium text-slate-700">
                  Max Members <span className="text-red-500">*</span>
                </label>
                <input
                  id="team-maxmember"
                  type="number"
                  min="2"
                  max="20"
                  value={singleTeam.maxMembers}
                  onChange={(e) => handleSingleTeamChange("maxMembers", e.target.value)}
                  className="w-full px-3 py-2 transition-all border rounded-lg border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                />
                <p className="mt-1 text-xs text-slate-500">Between 2 and 20 members</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">Teams to create</h3>
                  <p className="text-xs text-slate-500">Add names and set a capacity for each team.</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  {teams.length} {teams.length === 1 ? "team" : "teams"}
                </span>
              </div>
              <div
                ref={contentRef}
                className="pr-2 space-y-3 overflow-y-auto max-h-96"
              >
                {teams.map((team, index) => (
                  <div
                    key={index}
                    className={`p-4 rounded-lg border-2 transition-all cursor-pointer ${
                      activeTeamIndex === index
                        ? "border-primary bg-primary/5"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                    onClick={() => setActiveTeamIndex(index)}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="block text-sm font-medium text-slate-700">
                          Team {index + 1}
                        </label>
                        {teams.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeTeam(index);
                            }}
                            className="text-xs font-medium text-red-600 hover:text-red-700"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="Team name"
                        maxLength={100}
                        value={team.name}
                        onChange={(e) => handleTeamChange(index, "name", e.target.value)}
                        className="w-full px-3 py-2 text-sm border rounded border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <div>
                        <label className="block mb-1 text-xs font-medium text-slate-600">
                          Max Members
                        </label>
                        <input
                          type="number"
                          min="2"
                          max="20"
                          value={team.maxMembers}
                          onChange={(e) => handleTeamChange(index, "maxMembers", e.target.value)}
                          className="w-full px-3 py-2 text-sm border rounded border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addTeam}
                className="w-full px-4 py-2 text-sm font-medium transition-colors border-2 border-dashed rounded-lg border-primary text-primary hover:bg-primary/5"
              >
                + Add Team
              </button>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="flex-1 px-4 py-2.5 border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 px-4 py-2.5 bg-primary text-white font-medium rounded-lg hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <span className="w-4 h-4 border-2 border-white rounded-full border-t-transparent animate-spin" />
                  Creating...
                </>
              ) : (
                mode === "single" ? "Create Team" : `Create ${teams.filter((team) => team.name.trim()).length || teams.length} Teams`
              )}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};

export default CreateTeamModal;
