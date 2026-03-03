---
name: ui-patterns
version: 1.0.0
description: "CLI output patterns for consistent user-facing formatting"
domain: ui
authority: "Banners, boxes, symbols, progress indicators, and error formatting for CLI output"
token-estimate: 1400
last-validated-with: "Claude 4.6 Sonnet"
---

## <scope>
  COVERS: [
    "CLI output formatting conventions (banners, boxes, tables)",
    "Status symbol definitions and usage rules",
    "Error, warning, and success message formatting",
    "Progress display patterns (bars, tables, counters)",
    "Indentation and visual hierarchy conventions"
  ]
  DOES_NOT_COVER: [
    "Internal logging or debug output (see Debugger service)",
    "Agent-to-agent message formatting",
    "File content formatting (Markdown, JSON schema)"
  ]
  CONSULT_WHEN: "A command or workflow produces user-facing CLI output and needs consistent formatting."
</scope>

## <rules>
  ### UI-1: Use Unicode box drawing for structured output (single-line: top-left/right/bottom-left/right/horizontal/vertical)
  **Rationale:** Consistent framing across all commands. Single-line boxes are the default for standard output sections. Mixing ASCII and Unicode creates visual inconsistency.

  ### UI-2: Status symbols are fixed and must not be substituted
  **Rationale:** Users learn symbol meanings once and apply them everywhere. The canonical set:
  - Pass/success
  - Fail/error
  - Warning
  - Pending (not started)
  - In-progress (active)
  - Next action (directional hint)

  ### UI-3: Error messages must include three parts: what failed, why it failed, what to do next
  **Rationale:** Actionable errors reduce user frustration. A bare "Error: failed" forces the user to guess. Including the fix path turns errors into guidance.

  ### UI-4: Progress bars use block characters with percentage and fraction
  **Rationale:** Visual progress is more informative than text-only counters. The filled/empty block pattern is universally recognized and renders correctly in all terminals.

  ### UI-5: Section headers use ALL_CAPS with a horizontal rule below
  **Rationale:** Clear visual hierarchy separates output sections. ALL_CAPS headers are scannable when scrolling through long output.

  ### UI-6: Phase and milestone banners use double-line box drawing to distinguish from standard sections
  **Rationale:** Major lifecycle events (phase complete, milestone shipped) deserve visual prominence. Double-line boxes signal "this is important" without requiring color.

  ### UI-7: Indentation uses 2 spaces per level, maximum 4 levels deep
  **Rationale:** Terminal width constraints mean deeply nested output wraps and becomes unreadable. Four levels (8 characters) keeps content within 80-column terminals.

  ### UI-8: Color is NEVER required for meaning — symbols and text convey status without color
  **Rationale:** Accessibility (color blindness), piped output (no ANSI codes in files), and CI environments (no terminal) all require color-independent communication.
</rules>

## <patterns>
  ### UI-PATTERN-1: Success Banner
  **Trigger:** A command completes successfully and needs to communicate completion to the user.
  **Steps:**
  1. Render a double-line box (per UI-6) with the success symbol and command name
  2. Inside the box, display summary statistics (items processed, time elapsed, files changed)
  3. Below the box, render a next-action hint prefixed with the next-action symbol
  **Outcome:** User sees a visually distinct completion message with actionable next step.

  ### UI-PATTERN-2: Error Report
  **Trigger:** A command fails and needs to communicate the failure to the user.
  **Steps:**
  1. Print the error symbol followed by the error message (what failed) per UI-3
  2. Print indented context line explaining what was being done when the error occurred (why it failed)
  3. Print the next-action symbol followed by a suggestion (what to try next)
  **Outcome:** User understands what went wrong and has a concrete recovery action.

  ### UI-PATTERN-3: Progress Table
  **Trigger:** A command needs to display status for multiple items (tasks, phases, todos).
  **Steps:**
  1. Render a header row with column names inside a single-line box (per UI-1)
  2. Render one row per item with the appropriate status symbol (per UI-2) and item details
  3. Render a summary row below the table with counts by status (e.g., "3 passed, 1 failed, 2 pending")
  **Outcome:** User sees at-a-glance status for all items with a summary total.
</patterns>

## <examples>
  ### Example: Error with Recovery Hint
  **Context:** User runs `sn phase execute 7` but the working tree is dirty.
  **Action:** Per UI-PATTERN-2 and UI-3, render a three-part error message.
  **Result:**
  ```
  [error symbol] Phase execution failed: working tree has uncommitted changes
    Context: Pre-execute validation detected modified files (README.md, src/index.ts)
  [next symbol] Run `git stash` or commit your changes, then retry `sn phase execute 7`
  ```

  ### Example: Phase Completion Banner
  **Context:** Phase 7 execution completes successfully with 3 waves, 12 tasks.
  **Action:** Per UI-PATTERN-1 and UI-6, render a double-line success banner.
  **Result:**
  ```
  [double-line box top]
  [box side] [success symbol] Phase 7 Complete — auth-system [box side]
  [box side]   3 waves | 12 tasks | 0 failures               [box side]
  [double-line box bottom]
  [next symbol] Run `sn phase verify 7` to validate delivery
  ```
</examples>

## <consumers>
  LOADED_BY: [
    {
      file: "commands/sn/project/2-progress.md",
      via: "<execution_context> REFERENCES",
      uses: "UI-PATTERN-3 for multi-phase progress table"
    },
    {
      file: "commands/sn/phase/7-execute.md",
      via: "<execution_context> REFERENCES",
      uses: "UI-PATTERN-1 for wave/phase completion banners"
    },
    {
      file: "commands/sn/session/5-status.md",
      via: "<execution_context> REFERENCES",
      uses: "UI-PATTERN-3 for session status display, UI-2 for status symbols"
    },
    {
      file: "commands/sn/project/4-health.md",
      via: "<execution_context> REFERENCES",
      uses: "UI-PATTERN-2 for health check error reports, UI-PATTERN-3 for health summary table"
    }
  ]
</consumers>
