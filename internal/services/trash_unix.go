//go:build !windows

package services

import (
	"context"
	"os/exec"
	"slices"
)

// moveToTrash sends path to the system trash, which can give it back.
func moveToTrash(ctx context.Context, path string) error {
	args := append(slices.Clone(trashCommand[1:]), path)
	return exec.CommandContext(ctx, trashCommand[0], args...).Run()
}
