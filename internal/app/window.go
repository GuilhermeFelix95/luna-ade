package app

import (
	"log"
	"os"
	"time"
)

// Window receives UI lifecycle notices.
type Window struct{}

// Ready is called after the first paint. With LUNA_MEASURE set it logs the
// time, for scripts/measure.sh.
func (*Window) Ready() {
	if os.Getenv("LUNA_MEASURE") != "" {
		log.Printf("measure: ready_unix_ms=%d", time.Now().UnixMilli())
	}
}
