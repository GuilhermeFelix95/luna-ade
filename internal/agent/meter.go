package agent

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"math/big"
	"sync"
)

// SessionStore keeps session state attached to its session lifecycle.
type SessionStore interface {
	NativeState(string, string) (string, error)
	SetNativeState(string, string, string) error
}

// Price is an estimated USD price in millionths of a dollar per million tokens.
type Price struct {
	Known                     bool
	InputMicros, OutputMicros int64
}

// MeterState belongs to one Luna session, shared by all its subagents.
type MeterState struct {
	InputTokens      int64 `json:"inputTokens"`
	OutputTokens     int64 `json:"outputTokens"`
	CostMicros       int64 `json:"costMicros"`
	CostKnown        bool  `json:"costKnown"`
	Uncertain        bool  `json:"uncertain"`
	Pending          int64 `json:"pending"`
	TokenLimit       int64 `json:"tokenLimit"`
	MoneyLimitMicros int64 `json:"moneyLimitMicros"`
}
type Meter struct {
	mu        sync.Mutex
	store     SessionStore
	sessionID string
	state     MeterState
}

func NewMeter(store SessionStore, sessionID string) (*Meter, error) {
	m := &Meter{store: store, sessionID: sessionID, state: MeterState{CostKnown: true}}
	if store == nil || sessionID == "" {
		m.store = nil
		return m, nil
	}
	raw, err := store.NativeState(sessionID, "usage")
	if err != nil {
		return nil, err
	}
	if raw != "" {
		if err = json.Unmarshal([]byte(raw), &m.state); err != nil {
			return nil, errors.New("uso da sessão inválido")
		}
		if m.state.InputTokens < 0 || m.state.OutputTokens < 0 || m.state.CostMicros < 0 || m.state.Pending < 0 {
			return nil, errors.New("uso da sessão inválido")
		}
		if m.state.Pending > 0 {
			m.state.Pending = 0
			m.state.Uncertain = true
			m.state.CostKnown = false
			if err = m.persist(); err != nil {
				return nil, err
			}
		}
	}
	return m, nil
}
func (m *Meter) persist() error {
	if m.store == nil {
		return nil
	}
	data, err := json.Marshal(m.state)
	if err != nil {
		return err
	}
	if err = m.store.SetNativeState(m.sessionID, "usage", string(data)); err != nil {
		return errors.New("não foi possível salvar o uso da sessão")
	}
	return nil
}
func (m *Meter) Snapshot() MeterState { m.mu.Lock(); defer m.mu.Unlock(); return m.state }

// start reserves an in-flight slot before a request. Requests already in flight
// can exceed limits, because providers report actual usage only afterward.
func (m *Meter) start(tokenLimit, moneyLimit int64, price Price) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if tokenLimit < 0 || moneyLimit < 0 || price.InputMicros < 0 || price.OutputMicros < 0 {
		return errors.New("limite ou preço inválido")
	}
	if (tokenLimit > 0 || moneyLimit > 0) && m.state.Uncertain {
		return errors.New("uso anterior desconhecido; o limite da sessão não pode ser verificado")
	}
	if moneyLimit > 0 && (!price.Known || !m.state.CostKnown) {
		return errors.New("preço confiável necessário para o limite de gasto")
	}
	if m.state.InputTokens > math.MaxInt64-m.state.OutputTokens {
		return errors.New("uso da sessão inválido")
	}
	tokens := m.state.InputTokens + m.state.OutputTokens
	if tokenLimit > 0 && (tokens >= tokenLimit || m.state.Pending >= tokenLimit-tokens) {
		return errors.New("limite de tokens da sessão atingido")
	}
	if moneyLimit > 0 && (m.state.CostMicros >= moneyLimit || m.state.Pending >= moneyLimit-m.state.CostMicros) {
		return errors.New("limite de gasto da sessão atingido")
	}
	if m.state.Pending == math.MaxInt64 {
		return errors.New("requisições demais")
	}
	previous := m.state
	m.state.Pending++
	m.state.TokenLimit = tokenLimit
	m.state.MoneyLimitMicros = moneyLimit
	if err := m.persist(); err != nil {
		m.state = previous
		return err
	}
	return nil
}
func (m *Meter) finish(u *Usage, price Price) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.state.Pending <= 0 {
		return errors.New("reserva de uso inválida")
	}
	m.state.Pending--
	if u == nil || u.InputTokens < 0 || u.OutputTokens < 0 || u.CachedTokens < 0 || u.CachedTokens > u.InputTokens || u.InputTokens > math.MaxInt64-m.state.InputTokens || u.OutputTokens > math.MaxInt64-m.state.OutputTokens {
		m.state.Uncertain = true
		m.state.CostKnown = false
		return m.persist()
	}
	m.state.InputTokens += u.InputTokens
	m.state.OutputTokens += u.OutputTokens
	if !price.Known {
		m.state.CostKnown = false
	} else {
		cost, err := calculateCost(*u, price)
		if err != nil || cost > math.MaxInt64-m.state.CostMicros {
			m.state.Uncertain = true
		} else {
			m.state.CostMicros += cost
		}
	}
	return m.persist()
}
func calculateCost(u Usage, p Price) (int64, error) {
	if !p.Known || u.InputTokens < 0 || u.OutputTokens < 0 || p.InputMicros < 0 || p.OutputMicros < 0 {
		return 0, errors.New("preço ou uso inválido")
	}
	value := new(big.Int).Mul(big.NewInt(u.InputTokens), big.NewInt(p.InputMicros))
	value.Add(value, new(big.Int).Mul(big.NewInt(u.OutputTokens), big.NewInt(p.OutputMicros)))
	value.Add(value, big.NewInt(999999))
	value.Quo(value, big.NewInt(1000000))
	if !value.IsInt64() {
		return 0, errors.New("custo excede limite")
	}
	return value.Int64(), nil
}

// MeteredProvider prevents new requests at the configured limits and records
// actual provider usage. A failed request has unknown billing and is treated
// conservatively when limits are enabled.
type MeteredProvider struct {
	Provider               Provider
	Meter                  *Meter
	TokenLimit, MoneyLimit int64
	Price                  Price
	OnUpdate               func(MeterState)
}

func (p *MeteredProvider) Complete(ctx context.Context, messages []Message, tools []Tool) (Message, error) {
	return p.measure(func() (Message, error) { return p.Provider.Complete(ctx, messages, tools) })
}
func (p *MeteredProvider) Stream(ctx context.Context, messages []Message, tools []Tool, onText func(string)) (Message, error) {
	return p.measure(func() (Message, error) {
		if provider, ok := p.Provider.(StreamingProvider); ok {
			return provider.Stream(ctx, messages, tools, onText)
		}
		return p.Provider.Complete(ctx, messages, tools)
	})
}
func (p *MeteredProvider) measure(call func() (Message, error)) (Message, error) {
	if p.Provider == nil || p.Meter == nil {
		return Message{}, errors.New("medição indisponível")
	}
	if err := p.Meter.start(p.TokenLimit, p.MoneyLimit, p.Price); err != nil {
		return Message{}, err
	}
	result, err := call()
	usage := result.Usage
	if err != nil {
		usage = nil
	}
	finishErr := p.Meter.finish(usage, p.Price)
	if p.OnUpdate != nil {
		p.OnUpdate(p.Meter.Snapshot())
	}
	if finishErr != nil {
		return Message{}, finishErr
	}
	return result, err
}

// ReadMeterState reads persisted usage without treating active requests as interrupted.
func ReadMeterState(store SessionStore, sessionID string) (MeterState, error) {
	state := MeterState{CostKnown: true}
	if store == nil || sessionID == "" {
		return state, nil
	}
	raw, err := store.NativeState(sessionID, "usage")
	if err != nil || raw == "" {
		return state, err
	}
	if err = json.Unmarshal([]byte(raw), &state); err != nil {
		return MeterState{}, errors.New("uso da sessão inválido")
	}
	if state.InputTokens < 0 || state.OutputTokens < 0 || state.CostMicros < 0 || state.Pending < 0 || state.TokenLimit < 0 || state.MoneyLimitMicros < 0 {
		return MeterState{}, errors.New("uso da sessão inválido")
	}
	return state, nil
}
