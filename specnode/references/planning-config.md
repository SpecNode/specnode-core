---
name: planning-config
version: 1.0.0
description: "Complete schema and options reference for .specnode/config.json"
domain: config
authority: "Configuration file schema, default values, override precedence, and option discovery"
token-estimate: 1200
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "config.json schema and all recognized keys",
    "Default values for every configuration option",
    "Override precedence: CLI flags > config.json > defaults",
    "Reserved keys and metadata conventions",
    "Path resolution rules for config values"
  ]
  DOES_NOT_COVER: [
    "Runtime state tracking (see STATE.md conventions)",
    "Project metadata like name, description, milestones (see project init)",
    "Model tier definitions and capability tables (see model-profiles reference)"
  ]
  CONSULT_WHEN: "A command reads or writes project configuration, or a user asks what options are available."
</scope>

## <rules>
  ### CONFIG-1: All config options have defaults — config.json is OPTIONAL
  **Rationale:** Zero-config startup is essential for onboarding. A new user should be able to run `sn project new` without creating a config file. Missing config.json means all defaults apply.

  ### CONFIG-2: CLI flags override config.json values for that invocation only
  **Rationale:** Temporary overrides should not require editing a file. A user running `sn phase execute 7 --model-profile quality` gets quality for that run without changing their default.

  ### CONFIG-3: Unknown keys in config.json are silently ignored
  **Rationale:** Forward compatibility. A config file created with a newer version of SpecNode should not cause errors in an older version. Unknown keys are logged at debug level but never cause failures.

  ### CONFIG-4: The `_spn_metadata` key is reserved for pipeline-injected metadata
  **Rationale:** Underscore-prefixed keys are excluded from option resolution. This allows CI pipelines and external tools to embed metadata (timestamps, build IDs) without interfering with runtime behavior.

  ### CONFIG-5: Boolean options use JSON native `true`/`false` — never strings, never integers
  **Rationale:** Type consistency prevents ambiguity. `"yes"`, `"true"`, `1`, and `true` should not all mean the same thing. JSON has a boolean type; use it.

  ### CONFIG-6: Path options are resolved relative to project root
  **Rationale:** Portable across machines and environments. An absolute path in config.json breaks when the project moves. Relative paths anchored to the project root work everywhere.

  ### CONFIG-7: `model_profile` must be one of: "quality", "balanced", "budget"
  **Rationale:** These three tiers map directly to the model-profiles reference. Any other value is an error. The default is "balanced".
</rules>

## <patterns>
  ### CONFIG-PATTERN-1: Option Resolution
  **Trigger:** A command or workflow needs a configuration value at runtime.
  **Steps:**
  1. Check CLI flags for the option (highest precedence, per CONFIG-2)
  2. If not found, read config.json from project root
  3. If config.json missing or key absent, use the hardcoded default (per CONFIG-1)
  4. Validate the resolved value against type constraints (per CONFIG-5, CONFIG-7)
  **Outcome:** A validated configuration value ready for use, with known provenance (flag, file, or default).

  ### CONFIG-PATTERN-2: Config Discovery
  **Trigger:** User runs `sn project settings` to see all available options.
  **Steps:**
  1. Load the full schema with all keys, types, defaults, and descriptions
  2. Load config.json if it exists and overlay current values
  3. Display each option with: key, current value, default value, source (file/default)
  **Outcome:** User sees a complete table of all options with their current and default values.
</patterns>

## <examples>
  ### Example: Option Resolution with CLI Override
  **Context:** config.json has `"model_profile": "balanced"`. User runs `sn phase execute 7 --model-profile quality`.
  **Action:** Per CONFIG-PATTERN-1, CLI flag takes precedence (CONFIG-2).
  **Result:** Phase 7 executes with `quality` model profile. config.json is unchanged. Next invocation without the flag reverts to `balanced`.

  ### Example: Missing Config File
  **Context:** New project, no config.json exists.
  **Action:** Per CONFIG-1, all defaults apply. Per CONFIG-7, model_profile defaults to "balanced".
  **Result:** All commands work with default values. `sn project settings` shows all options as "(default)".
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/project/3-settings.md",
      via: "<execution_context> REFERENCES",
      uses: "CONFIG-PATTERN-2 for displaying all options, CONFIG-1 through CONFIG-7 for validation"
    },
    {
      file: "commands/sn/util/2-profile.md",
      via: "<execution_context> REFERENCES",
      uses: "CONFIG-7 for model_profile validation, CONFIG-2 for override precedence"
    }
  ]
  <!-- NOTE: Many commands read config values at runtime, but only sn-project-settings
       and sn-util-profile explicitly load this reference. Other commands follow the
       config conventions through the StateManager API. -->
</consumers>
