package services

// What a notice tells the user about a session.
const (
	NoticeDone  = "done"  // the agent answered, and nothing else waits
	NoticeAsk   = "ask"   // it asks for permission
	NoticeError = "error" // it stopped on an error
	NoticeExit  = "exit"  // the terminal's CLI ended
)

// Notice is something worth telling a user who is not looking. It carries
// nothing the agent wrote.
type Notice struct {
	SessionID, Kind, Title, AgentID, Project string
}

func (s *Sessions) notice(id, kind string) {
	if s.OnNotice == nil {
		return
	}
	v, p, err := s.load(id)
	if err != nil {
		return
	}
	project := p.Name
	if v.ProjectID == "" {
		project = ""
	}
	s.OnNotice(Notice{id, kind, v.Title, v.AgentID, project})
}

// answered tells how a turn ended; with messages waiting it is not over yet.
func (s *Sessions) answered(id string, failed bool, waiting int) {
	switch {
	case failed:
		s.notice(id, NoticeError)
	case waiting == 0:
		s.notice(id, NoticeDone)
	}
}
