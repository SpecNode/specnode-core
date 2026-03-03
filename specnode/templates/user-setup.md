---
name: user-setup
version: 1.0.0
description: "Human-required configuration steps — prerequisites, setup instructions, verification, and troubleshooting"
type: phase
output-path: ".planning/phases/{N}-{slug}/{N}-SETUP.md"
produced-by:
  - agent: "sn-executor"
    when: "During execution when a task requires human action that cannot be automated"
consumed-by:
  - agent: "user"
    reads: "Full document — to perform manual setup steps and verify correctness"
---

## <purpose>
  Records manual configuration steps that the executor cannot perform autonomously.
  Some tasks require human action: creating API keys, configuring external services,
  installing system-level tools, or granting permissions. Without this artifact, these
  requirements are buried in plan comments or mentioned verbally, and the user has no
  structured checklist to follow or verify against.
</purpose>

## <scaffold>
  # Phase {N} Setup: {phase_name}

  > Phase: {N}
  > Date: {YYYY-MM-DD}
  > Status: DRAFT | COMPLETE
  > Produced by: sn-executor

  ## Prerequisites
  <!-- What must be installed, configured, or available before starting these steps.
       Format: bulleted list with version requirements where applicable.
       Each: "- {tool/service} {version_requirement} — {why it's needed}"
       Examples: "Node.js >= 18.0.0", "GitHub CLI (gh) authenticated", "Docker running"
       If no prerequisites, write "None — steps are self-contained." -->

  ## Setup Steps
  <!-- Numbered steps the user must perform, in order.
       Format per step:
       ### Step {N}: {action_title}
       {What to do — imperative voice, specific commands or UI actions}

       **Expected output:**
       ```
       {what the user should see after completing this step}
       ```

       Rules:
       - Imperative voice ("Run...", "Navigate to...", "Copy the value from...")
       - Every step has expected output — the user must be able to verify each step
       - Include exact commands where possible (not "run the install command")
       - If a step involves secrets, note where to store them (env var, config file)
       - Steps must be idempotent where possible (re-running doesn't break things) -->

  ## Verification
  <!-- How to confirm the entire setup is correct after all steps complete.
       Format: numbered list of verification commands/checks.
       Each: "{command or action} — Expected: {result}"
       This is the final "green light" check before automated execution resumes. -->

  ## Troubleshooting
  <!-- Common issues and fixes for these setup steps.
       Format:
       ### {symptom or error message}
       **Cause:** {why this happens}
       **Fix:** {what to do}

       Include at least 2 entries. If the setup is trivial,
       include "Permission denied" and "Command not found" as generic entries. -->
</scaffold>

## <completeness>
  - [ ] File exists at `.planning/phases/{N}-{slug}/{N}-SETUP.md`
  - [ ] All 4 section headers are present (Prerequisites through Troubleshooting)
  - [ ] No section contains placeholder text (TBD, TODO, PLACEHOLDER)
  - [ ] Every Setup Step has an "Expected output" block
  - [ ] Verification section has at least one check with expected result
  - [ ] Troubleshooting section has at least 2 entries with Cause and Fix
</completeness>

## <quality_signals>
  ### Setup Steps
  GOOD: "### Step 1: Create GitHub OAuth App
        Navigate to GitHub > Settings > Developer settings > OAuth Apps > New OAuth App.
        Fill in:
        - Application name: `SpecNode Local Dev`
        - Homepage URL: `http://localhost:3000`
        - Callback URL: `http://localhost:3000/auth/callback`
        Click 'Register application'.

        **Expected output:**
        ```
        Application registered. Client ID displayed on the app settings page.
        ```

        Copy the Client ID and Client Secret. Store them:
        ```bash
        echo 'GITHUB_CLIENT_ID=your_id_here' >> .env
        echo 'GITHUB_CLIENT_SECRET=your_secret_here' >> .env
        ```"
  BAD: "### Step 1: Set up OAuth
        Create an OAuth app on GitHub and put the credentials somewhere."
  WHY: "The user follows these steps exactly. Vague instructions produce guesswork,
        wrong configurations, and wasted debugging time. Specific steps with
        expected output let the user verify correctness at each point."

  ### Troubleshooting
  GOOD: "### 'Error: redirect_uri_mismatch' during OAuth callback
        **Cause:** The callback URL registered in GitHub doesn't match the URL
        your local server uses. Common when using `127.0.0.1` vs `localhost`.
        **Fix:** Update the GitHub OAuth App callback URL to exactly match
        your `AUTH_CALLBACK_URL` env var. Both must use the same hostname."
  BAD: "### Something went wrong
        **Cause:** Unknown.
        **Fix:** Try again."
  WHY: "Users hit troubleshooting when they're already frustrated. Specific symptoms
        with root causes and fixes resolve the issue. Generic entries waste time
        and erode trust in the setup document."
</quality_signals>
