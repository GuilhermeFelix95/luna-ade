package agent

import (
	"encoding/json"
	"strings"
	"testing"
)

func BenchmarkCheckpointMarshal(b *testing.B) {
	msgs := make([]Message, 0, 200)
	body := strings.Repeat("x\n", 10000)
	for i := 0; i < 200; i++ {
		msgs = append(msgs, Message{Role: "tool", Text: body})
	}
	b.ResetTimer()
	for b.Loop() {
		data, err := json.Marshal(msgs)
		if err != nil {
			b.Fatal(err)
		}
		b.SetBytes(int64(len(data)))
	}
}
