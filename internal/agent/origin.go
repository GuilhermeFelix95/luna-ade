package agent

import "context"

// OriginProvider keeps opaque provider data with the model that produced it:
// after a model switch, another provider would reject those blocks.
type OriginProvider struct {
	Provider Provider
	Source   string
}

func (p OriginProvider) own(messages []Message) []Message {
	out := append([]Message(nil), messages...)
	for i := range out {
		if out[i].ProviderSource != p.Source {
			out[i].ProviderData = nil
		}
	}
	return out
}
func (p OriginProvider) mark(m Message, err error) (Message, error) {
	if len(m.ProviderData) > 0 {
		m.ProviderSource = p.Source
	}
	return m, err
}
func (p OriginProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	return p.mark(p.Provider.Complete(ctx, p.own(messages), tools))
}
func (p OriginProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	if stream, ok := p.Provider.(StreamingProvider); ok {
		return p.mark(stream.Stream(ctx, p.own(messages), tools, onText))
	}
	return p.Complete(ctx, messages, tools)
}
