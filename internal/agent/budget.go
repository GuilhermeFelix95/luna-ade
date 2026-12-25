package agent

import (
	"errors"
	"math"
	"sync"
)

// Budget coordinates reservations among a parent agent and its subagents.
// Costs are integer micro-units of the user's configured currency. A caller
// must reserve a conservative maximum before making a request and settle it
// with measured usage afterward.
type Budget struct {
	mu                                           sync.Mutex
	TokenLimit, MoneyLimit                       int64
	tokens, money, reservedTokens, reservedMoney int64
}
type Reservation struct {
	budget        *Budget
	tokens, money int64
	settled       bool
}

func (b *Budget) Reserve(tokens, money int64, priceKnown bool) (*Reservation, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if tokens < 0 || money < 0 || b.TokenLimit < 0 || b.MoneyLimit < 0 {
		return nil, errors.New("agent: invalid budget")
	}
	if tokens > math.MaxInt64-b.reservedTokens || money > math.MaxInt64-b.reservedMoney {
		return nil, errors.New("agent: budget overflow")
	}
	if b.MoneyLimit > 0 && !priceKnown {
		return nil, errors.New("agent: price required for money limit")
	}
	if b.TokenLimit > 0 {
		if b.tokens >= b.TokenLimit || b.reservedTokens >= b.TokenLimit-b.tokens || tokens > b.TokenLimit-b.tokens-b.reservedTokens {
			return nil, errors.New("agent: token limit reached")
		}
	}
	if b.MoneyLimit > 0 {
		if b.money >= b.MoneyLimit || b.reservedMoney >= b.MoneyLimit-b.money || money > b.MoneyLimit-b.money-b.reservedMoney {
			return nil, errors.New("agent: money limit reached")
		}
	}
	b.reservedTokens += tokens
	b.reservedMoney += money
	return &Reservation{budget: b, tokens: tokens, money: money}, nil
}

// Settle accounts actual use, even when it exceeds the reservation. Unknown
// usage must be conservatively settled at the reserved amount by the caller.
func (r *Reservation) Settle(tokens, money int64) error {
	if r == nil || r.budget == nil || tokens < 0 || money < 0 {
		return errors.New("agent: invalid settlement")
	}
	b := r.budget
	b.mu.Lock()
	defer b.mu.Unlock()
	if r.settled {
		return errors.New("agent: reservation already settled")
	}
	if tokens > math.MaxInt64-b.tokens || money > math.MaxInt64-b.money {
		return errors.New("agent: budget overflow")
	}
	r.settled = true
	b.reservedTokens -= r.tokens
	b.reservedMoney -= r.money
	b.tokens += tokens
	b.money += money
	return nil
}
