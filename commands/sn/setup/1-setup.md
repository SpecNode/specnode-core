---
name: sn:setup
cli: sn setup
version: 1.0.0
description: First-run setup wizard with provider selection, API key entry, connectivity validation, profile and budget configuration
scope: PROJECT
argument-hint: "[--provider <name>] [--key <key>] [--profile <preset>] [--budget <usd>] [--status] [--non-interactive]"
allowed-tools:
  - Read
  - Bash
---

## <intent>
  Provide a guided first-run experience that configures SpecNode's LLM connectivity
  in one command. Interactive mode walks through profile selection, API key entry,
  connectivity validation, and budget setup. Non-interactive mode supports CI/scripting.
  Credentials are stored securely via CredentialStore (not plain text).
</intent>

## <capability>
  ROLE: DETERMINISTIC_CODE
  SUITABILITY: FASTEST
</capability>

## <logic>
  1. Parse flags: --provider, --key, --profile, --budget, --status, --non-interactive.

  2. If --status: Display current provider status table and exit.

  3. If --provider and --key provided (or --non-interactive):
     a. Validate provider name against known providers (openai, anthropic, google, ollama).
     b. Store credential via CredentialStore.
     c. Resolve profile (--profile or default "balanced").
     d. Write specnode.config.json with tier mappings and budget.
     e. Run connectivity check, display result, exit.

  4. If stdin is not TTY and no --provider/--key: Exit with code 2 and usage hint.

  5. Interactive wizard:
     a. Detect first run (no config + no credentials).
     b. Step 1: Profile selection (minimal/balanced/full) via enquirer select.
     c. Step 2: API key entry for each cloud provider in profile via enquirer password.
     d. Step 3: Connectivity validation via generateText ping.
     e. Step 4: Budget cap input with profile default.
     f. Step 5: Write specnode.config.json.
     g. Display completion summary.
</logic>

## <contract_out>
  PRODUCED_STATE: "SpecNode configured with LLM provider credentials and specnode.config.json"
  ARTIFACTS: [
    "specnode.config.json",
    "~/.specnode/credentials.enc (or platform-native store)"
  ]
  NEXT_PHASE_EXPECTATION: "User can run sn project init or any sn command with configured providers"
</contract_out>

## <gate>
  CONFIDENCE_THRESHOLD: 0.90
  VALIDATION: [
    "specnode.config.json exists with budget_usd and tiers",
    "At least one provider has stored credentials (or Ollama-only profile)",
    "Connectivity check passed for at least one cloud provider (if configured)"
  ]
  ON_FAIL: "Re-run sn setup to reconfigure"
</gate>
