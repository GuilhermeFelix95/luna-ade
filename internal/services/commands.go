package services

import (
	"context"
	"regexp"
	"time"

	"luna/internal/core"
	"luna/internal/drivers"
)

// listTimeout limits the wait for the agent to publish its commands.
const listTimeout = 3 * time.Second

var mention = regexp.MustCompile(`(^|\s)@([\w:.-]+)`)

// Commands returns the skills and commands of the session's agent: the running
// one, which knows the project's, or else what a new one offers anywhere.
func (s *Sessions) Commands(agentID, sessionID string) ([]core.Command, error) {
	if conv := s.openConv(agentID, sessionID); conv != nil {
		return commandsOf(conv), nil
	}
	p, err := s.probe(agentID)
	return p.commands(), err
}

func commandsOf(conv drivers.Conversation) []core.Command {
	ctx, cancel := context.WithTimeout(context.Background(), listTimeout)
	defer cancel()
	return conv.Commands(ctx)
}

// expand writes each @name the way the agent takes it. Other @ words are kept.
func expand(text string, conv drivers.Conversation) string {
	if !mention.MatchString(text) {
		return text
	}
	calls := map[string]string{}
	for _, c := range commandsOf(conv) {
		calls[c.Name] = c.Call
	}
	return mention.ReplaceAllStringFunc(text, func(found string) string {
		m := mention.FindStringSubmatch(found)
		if call, ok := calls[m[2]]; ok {
			return m[1] + call
		}
		return found
	})
}
