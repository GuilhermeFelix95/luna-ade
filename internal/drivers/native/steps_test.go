package native

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"

	"luna/internal/core"
	"luna/internal/drivers"
)

func TestStepsToolShowsProgress(t *testing.T) {
	var got []drivers.Event
	tool := stepsTool(func(e drivers.Event) { got = append(got, e) })
	input := `{"steps":[{"content":"Ler o código","status":"completed"},{"content":"Editar","status":"in_progress"}]}`
	if _, err := tool.Run(context.Background(), json.RawMessage(input)); err != nil {
		t.Fatal(err)
	}
	want := drivers.Plan{Entries: []core.PlanEntry{{Content: "Ler o código", Status: "completed"}, {Content: "Editar", Status: "in_progress"}}}
	t.Logf("events %+v", got)
	if len(got) != 1 || !reflect.DeepEqual(got[0], drivers.Event(want)) {
		t.Fatalf("got %+v", got)
	}
	for _, bad := range []string{`{}`, `{"steps":[{"content":"x","status":"done"}]}`, `{"steps":[{"content":" ","status":"pending"}]}`} {
		if _, err := tool.Run(context.Background(), json.RawMessage(bad)); err == nil {
			t.Errorf("%s accepted", bad)
		}
	}
	if len(got) != 1 {
		t.Errorf("a refused list was shown: %+v", got)
	}
}
