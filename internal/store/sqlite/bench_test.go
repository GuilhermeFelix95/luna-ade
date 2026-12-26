package sqlite

import (
	"fmt"
	"path/filepath"
	"strings"
	"testing"

	"luna/internal/core"
)

func seedBenchStore(b *testing.B) *Store {
	b.Helper()
	s, err := Open(filepath.Join(b.TempDir(), "bench.db"))
	if err != nil {
		b.Fatal(err)
	}
	b.Cleanup(func() { _ = s.Close() })
	if _, err := s.AddProject(core.Project{ID: "p", Name: "p", Path: "/p"}); err != nil {
		b.Fatal(err)
	}
	tx, err := s.db.Begin()
	if err != nil {
		b.Fatal(err)
	}
	for i := 0; i < 100; i++ {
		id := fmt.Sprintf("s%d", i)
		if _, err := tx.Exec(
			"INSERT INTO sessions(id,project_id,agent_id,title,branch,base_commit,worktree,status,created_at,updated_at) VALUES(?, 'p','claude-acp',?,'','','/p','idle',1,1)",
			id, id,
		); err != nil {
			b.Fatal(err)
		}
		for j := 0; j < 400; j++ {
			typ := "tool"
			if j%5 == 0 {
				typ = "message"
			}
			text := strings.Repeat("lorem ipsum ", 150)
			payload := fmt.Sprintf(`{"seq":%d,"type":"%s","text":"%s"}`, j, typ, text)
			if _, err := tx.Exec("INSERT INTO events VALUES(?,?,?,?,1)", id, j, typ, payload); err != nil {
				b.Fatal(err)
			}
			if typ == "message" {
				if _, err := tx.Exec("INSERT INTO events_fts(session_id,seq,text) VALUES(?,?,?)", id, j, text); err != nil {
					b.Fatal(err)
				}
			}
		}
	}
	if err := tx.Commit(); err != nil {
		b.Fatal(err)
	}
	return s
}

func BenchmarkStoreHotPaths(b *testing.B) {
	s := seedBenchStore(b)

	b.Run("SearchMiss", func(b *testing.B) {
		for b.Loop() {
			if _, err := s.SearchSessions("zzzz", 30); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("Items400", func(b *testing.B) {
		for b.Loop() {
			if _, err := s.Items("s1"); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("MaxSeq", func(b *testing.B) {
		for b.Loop() {
			var n int
			if err := s.db.QueryRow("SELECT MAX(seq) FROM events WHERE session_id='s1'").Scan(&n); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("Page40", func(b *testing.B) {
		for b.Loop() {
			if _, _, err := s.ItemsPage("s1", 0, 40); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("Setting", func(b *testing.B) {
		for b.Loop() {
			if _, err := s.Setting("x"); err != nil {
				b.Fatal(err)
			}
		}
	})

	b.Run("PutItem", func(b *testing.B) {
		for b.Loop() {
			if err := s.PutItem("s1", core.Item{Seq: 1, Type: "message", Text: "x"}, 1); err != nil {
				b.Fatal(err)
			}
		}
	})
}
