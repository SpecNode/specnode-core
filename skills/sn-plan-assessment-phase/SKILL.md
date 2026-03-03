---
name: sn:plan-assessment-phase
description: Red-team audit a specific phase's plans and produce a hardened plan
argument-hint: "<phase-number>"
allowed-tools: Read, Write, Bash, Glob, Grep, Task
---

Red-team audit a specific phase's plans. Argument: phase number (e.g., `12`). **NO CODE IMPLEMENTATION, NO PHASE EXECUTION.**

Supports both single-plan phases (`{N}-PLAN.md`) and multi-plan phases (`{N}-01-PLAN.md`, `{N}-02-PLAN.md`, ...). Multi-plan phases are audited as a set and produce a single hardened file structured by mini plan headings.

1. **Read** the specified phase's files, plans (all mini plans if multi-plan), research, context, and related folders
2. **Red-team audit** the plans as the "SN Red-Team Architect" using these 5 checks:
   - **Cross-Reference**: Compare plan against research. Identify "Impossible Promises" where the plan assumes capabilities the research proved are missing or restricted.
   - **Fragility Scan**: Identify "Phantom Dependencies" — files, endpoints, or state the plan assumes exist but are not yet defined.
   - **Logic Stress-Test**: Search for race conditions, security vulnerabilities, or performance bottlenecks the architect ignored.
   - **The Lazy Pass**: Identify every vague instruction (e.g., "handle error", "implement auth") and force a specific technical decision (e.g., "use Zod for schema validation", "use JWT with X expiry").
   - **Inheritance Check**: Ensure the plan does not violate any Constraint Inheritance passed down from the Project level.
3. **Output** a Plan Audit file documenting all findings with severity ratings
4. **Fix the plans** — produce a Hardened Plan (`{N}-HARDENED-PLAN.md`) that integrates specific fixes for every flaw identified
5. **STOP** — do NOT write implementation code, do NOT execute the phase. Only audit and fix plans.

Arguments: $ARGUMENTS
