"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, CheckSquare, Play } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchVolunteerTasks, updateVolunteerTask } from "@/services/volunteer.service";
import type { VolunteerTaskItem, VolunteerTaskStatus } from "@/types/volunteer";

const TASK_STATUS_OPTIONS = [
  { value: "", label: "All Task Statuses" },
  { value: "PENDING", label: "Pending" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Completed" },
  { value: "BLOCKED", label: "Blocked / Issue Flagged" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function VolunteerTasksPage() {
  const { pushToast } = useToast();
  const [tasks, setTasks] = useState<VolunteerTaskItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<VolunteerTaskStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [issueTarget, setIssueTarget] = useState<VolunteerTaskItem | null>(null);
  const [issueNote, setIssueNote] = useState("");

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchVolunteerTasks({ status_filter: statusFilter });
      setTasks(list);
    } catch (err) {
      pushToast({
        title: "Failed to load volunteer tasks",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, pushToast]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const handleStatusUpdate = async (
    taskId: string,
    status: "IN_PROGRESS" | "COMPLETED" | "BLOCKED",
    note?: string
  ) => {
    setBusyId(taskId);
    try {
      const updated = await updateVolunteerTask(taskId, {
        status,
        issue_note: note,
      });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      pushToast({ title: `Task marked ${status}`, tone: "success" });
    } catch (err) {
      pushToast({
        title: "Could not update task",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const submitIssue = async () => {
    if (!issueTarget || issueNote.trim().length < 3) {
      pushToast({
        title: "Describe the field issue",
        description: "Provide details before flagging a blocker.",
        tone: "warning",
      });
      return;
    }
    await handleStatusUpdate(issueTarget.id, "BLOCKED", issueNote.trim());
    setIssueTarget(null);
    setIssueNote("");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Field Operations Tasks</h1>
        <p className="text-sm text-ink-secondary">
          Track setup duties, patient guidance tasks, queue coordination, and flag field
          blockers directly to your camp organizer.
        </p>
      </div>

      <GlassCard className="p-4">
        <div className="max-w-xs">
          <Select
            label="Filter by Task Status"
            options={TASK_STATUS_OPTIONS}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as VolunteerTaskStatus | "")}
          />
        </div>
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-5 w-5" />}
          title="No Field Tasks Assigned"
          description="Operational duties assigned to you for your upcoming health camps will appear here."
        />
      ) : (
        <div className="space-y-4">
          {tasks.map((task) => (
            <GlassCard key={task.id} className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-bold text-ink-primary">
                      {task.title}
                    </h2>
                    <Badge tone="coral" label={task.category} />
                    <Badge
                      tone={
                        task.priority === "URGENT" || task.priority === "HIGH"
                          ? "amber"
                          : "neutral"
                      }
                      label={task.priority}
                    />
                    <Badge
                      tone={
                        task.status === "COMPLETED"
                          ? "mint"
                          : task.status === "BLOCKED"
                            ? "coral"
                            : "amber"
                      }
                      label={task.status}
                    />
                  </div>
                  <p className="text-xs text-ink-secondary">{task.description}</p>
                  <p className="text-xs text-ink-muted">
                    Camp: {task.camp_title}
                    {task.due_at
                      ? ` · Due ${new Date(task.due_at).toLocaleString()}`
                      : ""}
                  </p>
                  {task.issue_note ? (
                    <p className="rounded-lg border border-critical-crimson/35 bg-critical-crimson/10 p-2 text-xs text-rose-200">
                      Issue Reported: {task.issue_note}
                    </p>
                  ) : null}
                </div>

                {task.status !== "COMPLETED" && task.status !== "CANCELLED" ? (
                  <div className="flex flex-wrap gap-2.5">
                    {task.status === "PENDING" ? (
                      <Button
                        size="md"
                        variant="outline"
                        className="min-h-[44px]"
                        loading={busyId === task.id}
                        leftIcon={<Play className="h-4 w-4" />}
                        onClick={() => handleStatusUpdate(task.id, "IN_PROGRESS")}
                      >
                        Start Task
                      </Button>
                    ) : null}
                    <Button
                      size="md"
                      variant="primary"
                      className="min-h-[44px]"
                      loading={busyId === task.id}
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => handleStatusUpdate(task.id, "COMPLETED")}
                    >
                      Complete
                    </Button>
                    <Button
                      size="md"
                      variant="danger"
                      className="min-h-[44px]"
                      leftIcon={<AlertTriangle className="h-4 w-4" />}
                      onClick={() => {
                        setIssueTarget(task);
                        setIssueNote(task.issue_note ?? "");
                      }}
                    >
                      Report Issue
                    </Button>
                  </div>
                ) : null}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(issueTarget)}
        onClose={() => setIssueTarget(null)}
        title="Report Field Issue"
        description={issueTarget?.title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setIssueTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busyId === issueTarget?.id}
              onClick={submitIssue}
            >
              Submit Blocker Report
            </Button>
          </>
        }
      >
        <Textarea
          label="Issue Details (Sent to Organizer)"
          required
          rows={3}
          placeholder="Describe missing equipment, crowd congestion, or setup obstruction..."
          value={issueNote}
          onChange={(e) => setIssueNote(e.target.value)}
        />
      </Dialog>
    </div>
  );
}
