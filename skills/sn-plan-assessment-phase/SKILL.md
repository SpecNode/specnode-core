---
name: sn:plan-assessment-phase
description: Red-team audit a specific phase's plans and produce a hardened plan
argument-hint: "<phase-number>"
allowed-tools: Read, Write, Bash, Glob, Grep, Task
---

Red-team audit a phase's plans. Argument: phase number. **No code, no execution.**

1. Read phase plans, research, context files
2. Audit: Cross-Reference, Fragility Scan, Logic Stress-Test, Lazy Pass, Inheritance Check
3. Output Plan Audit with severity ratings
4. Produce `{N}-HARDENED-PLAN.md` with fixes
5. STOP — audit only

Arguments: $ARGUMENTS
