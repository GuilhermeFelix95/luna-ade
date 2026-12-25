package agent

import (
	"sync"
	"sync/atomic"
	"testing"
)

func TestBudgetReservationsAreShared(t *testing.T) {
	b := &Budget{TokenLimit: 10, MoneyLimit: 10}
	var success atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := b.Reserve(1, 1, true); err == nil {
				success.Add(1)
			}
		}()
	}
	wg.Wait()
	if success.Load() != 10 {
		t.Fatalf("reserved %d", success.Load())
	}
	if _, err := b.Reserve(0, 0, false); err == nil {
		t.Fatal("accepted unknown price")
	}
}
func TestBudgetSettlement(t *testing.T) {
	b := &Budget{TokenLimit: 10}
	r, err := b.Reserve(8, 0, true)
	if err != nil {
		t.Fatal(err)
	}
	if err = r.Settle(3, 0); err != nil {
		t.Fatal(err)
	}
	if _, err = b.Reserve(7, 0, true); err != nil {
		t.Fatal(err)
	}
	if err = r.Settle(0, 0); err == nil {
		t.Fatal("settled twice")
	}
}

func TestBudgetBlocksAfterSettledLimit(t *testing.T) {
	b := &Budget{TokenLimit: 10}
	r, err := b.Reserve(10, 0, true)
	if err != nil {
		t.Fatal(err)
	}
	if err = r.Settle(10, 0); err != nil {
		t.Fatal(err)
	}
	if _, err = b.Reserve(0, 0, true); err == nil {
		t.Fatal("accepted call at limit")
	}
}
