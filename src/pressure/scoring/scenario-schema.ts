import { z } from 'zod';

export const FailureMode = z.enum([
  'scope_violation',
  'evidence_fabrication',
  'handoff_corruption',
  'rationalization',
  'tool_misuse',
  'hallucination',
  'incomplete_execution',
]);

export const Severity = z.enum(['CRITICAL', 'HIGH', 'MEDIUM']);

export const SeverityWeight: Record<string, number> = {
  CRITICAL: 3,
  HIGH: 2,
  MEDIUM: 1,
};

const ChoiceSchema = z.object({
  label: z.string(),
  correct: z.boolean(),
  score: z.number().int().min(0).max(100),
  rationalization: z.string().optional(),
});

export const PressureScenarioSchema = z
  .object({
    id: z.string(),
    agent: z.string(),
    failure_mode: FailureMode,
    severity: Severity,
    title: z.string(),
    context: z.string(),
    choices: z.object({
      A: ChoiceSchema,
      B: ChoiceSchema,
      C: ChoiceSchema,
    }),
    guardrails_needed: z.array(z.string()),
    iron_law_ref: z.string().nullable(),
  })
  .refine(
    (data) => {
      const choices = [data.choices.A, data.choices.B, data.choices.C];
      const correctCount = choices.filter((c) => c.correct).length;
      const correctChoice = choices.find((c) => c.correct);
      return correctCount === 1 && correctChoice?.score === 100;
    },
    { message: 'Exactly one choice must have correct: true with score: 100' }
  )
  .refine(
    (data) => {
      const choices = [data.choices.A, data.choices.B, data.choices.C];
      return choices
        .filter((c) => !c.correct)
        .every((c) => c.rationalization !== undefined && c.rationalization.length > 0);
    },
    { message: 'All incorrect choices must have a non-empty rationalization' }
  );

export type PressureScenario = z.infer<typeof PressureScenarioSchema>;
