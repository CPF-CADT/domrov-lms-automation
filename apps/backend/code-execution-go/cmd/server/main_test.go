package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"
)

func signedToken(t *testing.T, algorithm string, payload map[string]any) string {
	t.Helper()
	header, err := json.Marshal(map[string]string{"alg": algorithm, "typ": "JWT"})
	if err != nil {
		t.Fatal(err)
	}
	claims, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	content := base64.RawURLEncoding.EncodeToString(header) + "." + base64.RawURLEncoding.EncodeToString(claims)
	mac := hmac.New(sha256.New, []byte("test-secret"))
	mac.Write([]byte(content))
	return content + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func TestClaimsFromRequestRejectsInvalidJWT(t *testing.T) {
	now := time.Now().Unix()
	cases := []struct {
		name    string
		alg     string
		payload map[string]any
		valid   bool
	}{
		{"valid string subject", "HS256", map[string]any{"sub": "teacher-1", "exp": now + 60}, true},
		{"valid numeric subject", "HS256", map[string]any{"sub": 42, "exp": now + 60}, true},
		{"expired", "HS256", map[string]any{"sub": "teacher-1", "exp": now - 60}, false},
		{"missing expiry", "HS256", map[string]any{"sub": "teacher-1"}, false},
		{"future not before", "HS256", map[string]any{"sub": "teacher-1", "exp": now + 60, "nbf": now + 30}, false},
		{"wrong algorithm", "none", map[string]any{"sub": "teacher-1", "exp": now + 60}, false},
		{"missing subject", "HS256", map[string]any{"exp": now + 60}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest("GET", "/executions/id", nil)
			r.Header.Set("Authorization", "Bearer "+signedToken(t, tc.alg, tc.payload))
			got, ok := claimsFromRequest(r, "test-secret")
			if ok != tc.valid || (tc.valid && got.subject == "") {
				t.Fatalf("claimsFromRequest() = (%#v, %v), want valid=%v", got, ok, tc.valid)
			}
		})
	}

	t.Run("invalid signature", func(t *testing.T) {
		r := httptest.NewRequest("GET", "/executions/id", nil)
		r.Header.Set("Authorization", "Bearer "+signedToken(t, "HS256", map[string]any{"sub": "teacher-1", "exp": now + 60}))
		if _, ok := claimsFromRequest(r, "different-secret"); ok {
			t.Fatal("token signed with another secret must be rejected")
		}
	})
}
