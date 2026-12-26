package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
)

func main() {
	fmt.Println(`{"event":"ready","data":{"ok":true}}`)
	lines := bufio.NewScanner(os.Stdin)
	lines.Buffer(make([]byte, 0, 64<<10), 4<<20)
	for lines.Scan() {
		var r struct {
			ID     int             `json:"id"`
			Method string          `json:"method"`
			Params json.RawMessage `json:"params"`
		}
		if json.Unmarshal(lines.Bytes(), &r) != nil {
			continue
		}
		switch r.Method {
		case "status":
			fmt.Printf("{\"id\":%d,\"result\":{\"ok\":true}}\n", r.ID)
		case "prompt.hook":
			var p struct {
				Stage string `json:"stage"`
				Text  string `json:"text"`
			}
			_ = json.Unmarshal(r.Params, &p)
			out, _ := json.Marshal(map[string]string{"text": p.Text})
			fmt.Printf("{\"id\":%d,\"result\":%s}\n", r.ID, out)
		case "tool.call":
			var p struct {
				Name      string `json:"name"`
				Arguments struct {
					Message string `json:"message"`
				} `json:"arguments"`
			}
			_ = json.Unmarshal(r.Params, &p)
			out, _ := json.Marshal(map[string]string{"pong": p.Arguments.Message})
			fmt.Printf("{\"id\":%d,\"result\":%s}\n", r.ID, out)
		case "driver.open":
			fmt.Printf("{\"id\":%d,\"result\":{\"ref\":\"showcase-1\",\"canResume\":true}}\n", r.ID)
		case "driver.options":
			fmt.Printf("{\"id\":%d,\"result\":{\"model\":\"echo\",\"models\":[{\"id\":\"echo\",\"label\":\"Echo\"}]}}\n", r.ID)
		case "driver.commands":
			fmt.Printf("{\"id\":%d,\"result\":[{\"name\":\"ping\",\"description\":\"Responde pong\"}]}\n", r.ID)
		case "driver.set_option", "driver.cancel", "driver.respond", "driver.stop":
			fmt.Printf("{\"id\":%d,\"result\":null}\n", r.ID)
		case "driver.prompt":
			var p struct {
				ConversationID string `json:"conversationId"`
				Text           string `json:"text"`
			}
			_ = json.Unmarshal(r.Params, &p)
			ev1, _ := json.Marshal(map[string]any{
				"event": "driver.event",
				"data":  map[string]any{"conversationId": p.ConversationID, "kind": "text", "text": "Showcase Echo: " + p.Text},
			})
			ev2, _ := json.Marshal(map[string]any{
				"event": "driver.event",
				"data":  map[string]any{"conversationId": p.ConversationID, "kind": "turn_end"},
			})
			fmt.Println(string(ev1))
			fmt.Println(string(ev2))
		default:
			fmt.Printf("{\"id\":%d,\"error\":\"método desconhecido\"}\n", r.ID)
		}
	}
}
