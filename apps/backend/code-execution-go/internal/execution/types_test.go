package execution

import (
	"encoding/json"
	"testing"
	"time"
)

func TestResultResponsePreservesRESTContract(t *testing.T) {
	created := time.Date(2026, 12, 5, 10, 11, 12, 0, time.UTC)
	result := Result{
		ExecutionID: "exec-1", SubmissionID: "submission-1", TeacherID: "teacher-1",
		Status: Completed, Stdout: "ok\n", ExitCode: 0, DurationMs: 42,
		CreatedAt: created, StartedAt: created, CompletedAt: created,
	}

	encoded, err := json.Marshal(result.Response())
	if err != nil {
		t.Fatal(err)
	}
	want := `{"executionId":"exec-1","submissionId":"submission-1","teacherId":"teacher-1","status":"COMPLETED","stdout":"ok\n","exitCode":0,"durationMs":42,"createdAt":"2026-12-05T10:11:12Z","startedAt":"2026-12-05T10:11:12Z","completedAt":"2026-12-05T10:11:12Z"}`
	if string(encoded) != want {
		t.Fatalf("unexpected REST response: %s\nwant: %s", encoded, want)
	}
}

func TestResponseDTOsUseExecutionContractKeys(t *testing.T) {
	for name, value := range map[string]any{
		"queued":    QueuedResponse{ExecutionID: "exec-1", Status: Queued},
		"cancelled": CancelledResponse{ExecutionID: "exec-1", Status: Cancelled},
	} {
		encoded, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		if string(encoded) != `{"executionId":"exec-1","status":"`+map[string]string{"queued": Queued, "cancelled": Cancelled}[name]+`"}` {
			t.Fatalf("%s response has unexpected shape: %s", name, encoded)
		}
	}
}
