package execution

import "testing"

func TestValidateCommandRejectsDangerousOperations(t *testing.T) {
	for _, command := range []string{"", "../run", "curl https://attacker.invalid", "docker ps", "echo ok\nrm -rf /"} {
		if err := validateCommand(command); err == nil {
			t.Fatalf("expected %q to be rejected", command)
		}
	}
	if err := validateCommand("python main.py"); err != nil {
		t.Fatalf("expected safe command to be accepted: %v", err)
	}
}

func TestValidateFilesRejectsTraversalAndOversizedProjects(t *testing.T) {
	for _, files := range [][]File{
		{{Path: "../secret", Content: "x"}},
		{{Path: "/etc/passwd", Content: "x"}},
		{{Path: "main.py", Content: string(make([]byte, 5*1024*1024+1))}},
	} {
		if err := validateFiles(files); err == nil {
			t.Fatalf("expected unsafe project %q to be rejected", files[0].Path)
		}
	}
	if err := validateFiles([]File{{Path: "src/main.py", Content: "print(1)"}}); err != nil {
		t.Fatalf("expected safe project to be accepted: %v", err)
	}
}

func TestImageForRejectsUnsupportedLanguage(t *testing.T) {
	if _, err := imageFor("shell"); err == nil {
		t.Fatal("expected unsupported language to be rejected")
	}
}

func TestExecutionWorkingDirectoryUsesCommonProjectFolder(t *testing.T) {
	if got := executionWorkingDirectory([]File{{Path: "code/main.cpp"}, {Path: "code/input.txt"}}); got != "/runner/code" {
		t.Fatalf("expected code workspace, got %q", got)
	}
	if got := executionWorkingDirectory([]File{{Path: "main.cpp"}}); got != "/runner" {
		t.Fatalf("expected root workspace, got %q", got)
	}
}
