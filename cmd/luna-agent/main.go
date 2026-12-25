// Command luna-agent runs one turn of Luna's agent engine without the desktop
// app, for evaluation harnesses such as Harbor. It is not part of the product:
// it links no Wails, no GTK and no database, so it builds as a static binary.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"luna/internal/eval"
)

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("luna-agent", flag.ContinueOnError)
	flags.SetOutput(stderr)
	kind := flags.String("kind", env("LUNA_EVAL_KIND", "compatible"), "provider kind: compatible, openai, anthropic or google")
	baseURL := flags.String("base-url", env("LUNA_EVAL_BASE_URL", ""), "API base URL (required for compatible)")
	model := flags.String("model", env("LUNA_EVAL_MODEL", ""), "model ID")
	keyEnv := flags.String("key-env", "OPENKODO_API_KEY", "name of the environment variable that holds the API key")
	dir := flags.String("dir", ".", "working directory of the turn")
	prompt := flags.String("prompt", "", "task text")
	promptFile := flags.String("prompt-file", "", "file with the task text (takes the place of -prompt)")
	maxSteps := flags.Int("max-steps", envInt("LUNA_EVAL_MAX_STEPS", eval.DefaultMaxSteps), "limit of model steps")
	commandTimeout := flags.Duration("command-timeout", envDuration("LUNA_EVAL_COMMAND_TIMEOUT", eval.DefaultCommandTimeout), "limit of one run_command")
	delegate := flags.Bool("delegate", envBool("LUNA_EVAL_DELEGATE", false), "offer the delegate_tasks tool")
	maxSubagents := flags.Int("max-subagents", eval.DefaultMaxSubagents, "concurrent subagents when -delegate is set")
	allowInsecure := flags.Bool("allow-insecure-http", false, "accept a plain HTTP endpoint outside loopback (evaluation only)")
	effort := flags.String("effort", env("LUNA_EVAL_EFFORT", ""), "reasoning effort, when the API offers it")
	contextWindow := flags.Int("context-window", envInt("LUNA_EVAL_CONTEXT_WINDOW", 0), "override the model context window")
	maxOutput := flags.Int("max-output", envInt("LUNA_EVAL_MAX_OUTPUT", 0), "override the model output limit")
	resultPath := flags.String("result", "", "write the JSON result to this path")
	quiet := flags.Bool("quiet", false, "discard progress logs")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	text := *prompt
	if *promptFile != "" {
		data, err := os.ReadFile(*promptFile)
		if err != nil {
			fmt.Fprintf(stderr, "luna-agent: %v\n", err)
			return 2
		}
		text = string(data)
	}
	if strings.TrimSpace(text) == "" {
		fmt.Fprintln(stderr, "luna-agent: -prompt or -prompt-file required")
		return 2
	}
	workdir, err := filepath.Abs(*dir)
	if err != nil {
		fmt.Fprintf(stderr, "luna-agent: %v\n", err)
		return 2
	}
	if info, err := os.Stat(workdir); err != nil || !info.IsDir() {
		fmt.Fprintf(stderr, "luna-agent: %s is not a directory\n", workdir)
		return 2
	}
	key := os.Getenv(*keyEnv)
	if key == "" {
		fmt.Fprintf(stderr, "luna-agent: %s is empty; continuing without a key\n", *keyEnv)
	}
	logf := func(line string) { fmt.Fprintf(stderr, "luna-agent: %s\n", line) }
	if *quiet {
		logf = nil
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	result, runErr := eval.Run(ctx, eval.Config{
		Kind:              *kind,
		BaseURL:           *baseURL,
		Model:             *model,
		Key:               key,
		Dir:               workdir,
		Prompt:            text,
		Effort:            *effort,
		MaxSteps:          *maxSteps,
		CommandTimeout:    *commandTimeout,
		Delegate:          *delegate,
		MaxSubagents:      *maxSubagents,
		AllowInsecureHTTP: *allowInsecure,
		ContextWindow:     *contextWindow,
		MaxOutput:         *maxOutput,
		Log:               logf,
	})
	if *resultPath != "" {
		data, err := json.MarshalIndent(result, "", "  ")
		if err == nil {
			err = os.WriteFile(*resultPath, append(data, '\n'), 0o600)
		}
		if err != nil {
			fmt.Fprintf(stderr, "luna-agent: result: %v\n", err)
			if runErr == nil {
				runErr = err
			}
		}
	}
	if result.Final != "" {
		fmt.Fprintln(stdout, result.Final)
	}
	if !*quiet {
		fmt.Fprintf(stderr, "luna-agent: steps=%d toolCalls=%d inputTokens=%d outputTokens=%d costKnown=%v\n", result.Steps, result.ToolCalls, result.InputTokens, result.OutputTokens, result.CostKnown)
	}
	if runErr != nil {
		fmt.Fprintf(stderr, "luna-agent: %v\n", runErr)
		return 1
	}
	return 0
}

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func envInt(name string, fallback int) int {
	if value, err := strconv.Atoi(os.Getenv(name)); err == nil {
		return value
	}
	return fallback
}

func envDuration(name string, fallback time.Duration) time.Duration {
	if value, err := time.ParseDuration(os.Getenv(name)); err == nil {
		return value
	}
	return fallback
}

func envBool(name string, fallback bool) bool {
	if value, err := strconv.ParseBool(os.Getenv(name)); err == nil {
		return value
	}
	return fallback
}
