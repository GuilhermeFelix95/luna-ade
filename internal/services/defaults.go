package services

// ApplyOfficial gives a conversation the user just opened what the official
// plugins that are on bring: planning and the browser. The conversation's own
// buttons turn either off afterwards. Threads are not given them.
func (s *Sessions) ApplyOfficial(id, agentID string) error {
	if !s.isChatAgent(agentID) {
		return nil
	}
	if s.officialEnabled(questionCommand) {
		if err := s.SetQuestionOn(id, true); err != nil {
			return err
		}
	}
	// Without a browser installed every message would fail waiting for one.
	if s.Browser == nil || !s.officialEnabled(browserCommand) {
		return nil
	}
	status, err := s.Browser.Status()
	if err != nil || status.Program == "" && status.Address == "" {
		return err
	}
	return s.store.SetSetting(browserSession+id, browserAuto)
}
