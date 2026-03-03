/**
 * ManifestBuilder — YAML-based process manifest persistence.
 *
 * Uses js-yaml with JSON_SCHEMA to prevent boolean coercion (Research Pitfall 1).
 * Atomic writes via writeFileSync(tmp) + renameSync() pattern (CredentialStore).
 * [H:C1-2] Unmatched steps get tool="UNMATCHED" and server="UNMATCHED".
 * [H:C3-3] storeStepOutput uses atomic write for large output files.
 */

import { existsSync, mkdirSync, writeFileSync, readFileSync, renameSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import yaml from 'js-yaml';

import type {
  ProcessManifest,
  ProcessStep,
  ProcessConfig,
  ToolMatch,
} from './types.js';
import { DEFAULT_PROCESS_CONFIG, OUTPUT_SIZE_THRESHOLD } from './types.js';

export class ManifestBuilder {
  private readonly config: ProcessConfig;

  constructor(config?: Partial<ProcessConfig>) {
    this.config = { ...DEFAULT_PROCESS_CONFIG, ...config };
  }

  /**
   * Build a ProcessManifest from a name, description, and ToolMatch results.
   * [H:C1-2] Unmatched steps get tool="UNMATCHED" and server="UNMATCHED".
   */
  buildManifest(name: string, description: string, matches: ToolMatch[]): ProcessManifest {
    const now = new Date().toISOString();
    const steps: ProcessStep[] = matches.map((match, index) => ({
      id: `step-${index + 1}`,
      name: match.intent_step.name,
      tool: match.matched ? match.tool_name! : 'UNMATCHED',
      server: match.matched ? match.server_name! : 'UNMATCHED',
      parameters: match.intent_step.suggested_parameters,
      status: 'pending' as const,
      started_at: null,
      completed_at: null,
      output: null,
      output_file: null,
      error: null,
      blocked_by: index > 0 ? [`step-${index}`] : [],
    }));

    return {
      schema_version: 1,
      name,
      description,
      status: 'pending',
      created_at: now,
      updated_at: now,
      steps,
    };
  }

  /**
   * Write a manifest to YAML using atomic tmp+rename pattern.
   * Uses JSON_SCHEMA to prevent boolean coercion of yes/no/on/off values.
   * @returns The path of the written manifest file.
   */
  writeManifest(manifest: ProcessManifest): string {
    const dir = this.config.manifest_dir;
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    const filePath = join(dir, `${manifest.name}.yaml`);
    const content = yaml.dump(manifest, { schema: yaml.JSON_SCHEMA, lineWidth: 120 });
    const tmpPath = `${filePath}.tmp`;
    writeFileSync(tmpPath, content, 'utf-8');
    renameSync(tmpPath, filePath);
    return filePath;
  }

  /**
   * Read a manifest from YAML.
   * Uses JSON_SCHEMA to prevent boolean coercion.
   * @returns The parsed manifest, or null if the file does not exist.
   */
  readManifest(name: string): ProcessManifest | null {
    const filePath = join(this.config.manifest_dir, `${name}.yaml`);
    if (!existsSync(filePath)) {
      return null;
    }
    const content = readFileSync(filePath, 'utf-8');
    return yaml.load(content, { schema: yaml.JSON_SCHEMA }) as ProcessManifest;
  }

  /**
   * Update (overwrite) a manifest atomically. Updates the updated_at timestamp.
   * @returns The path of the written manifest file.
   */
  updateManifest(manifest: ProcessManifest): string {
    manifest.updated_at = new Date().toISOString();
    return this.writeManifest(manifest);
  }

  /**
   * Store step output. If output exceeds threshold, write to a separate file
   * using atomic tmp+rename pattern [H:C3-3].
   */
  storeStepOutput(manifest: ProcessManifest, stepId: string, output: string): void {
    const step = manifest.steps.find((s) => s.id === stepId);
    if (!step) {
      throw new Error(`Step '${stepId}' not found in manifest '${manifest.name}'.`);
    }

    if (Buffer.byteLength(output, 'utf-8') <= (this.config.max_inline_output_bytes ?? OUTPUT_SIZE_THRESHOLD)) {
      step.output = output;
    } else {
      const outputDir = join(this.config.manifest_dir, manifest.name);
      if (!existsSync(outputDir)) {
        mkdirSync(outputDir, { recursive: true });
      }
      const outputPath = join(outputDir, `${stepId}-output.txt`);
      const tmpPath = `${outputPath}.tmp`;
      writeFileSync(tmpPath, output, 'utf-8');
      renameSync(tmpPath, outputPath);
      step.output_file = outputPath;
    }
  }

  /**
   * Check if a manifest exists on disk.
   */
  manifestExists(name: string): boolean {
    return existsSync(join(this.config.manifest_dir, `${name}.yaml`));
  }

  /**
   * Get the file path for a manifest.
   */
  getManifestPath(name: string): string {
    return join(this.config.manifest_dir, `${name}.yaml`);
  }

  /**
   * List all manifest names (without .yaml extension). Excludes .tmp files.
   */
  listManifests(): string[] {
    const dir = this.config.manifest_dir;
    if (!existsSync(dir)) {
      return [];
    }
    return readdirSync(dir)
      .filter((f) => f.endsWith('.yaml') && !f.endsWith('.tmp'))
      .map((f) => f.replace(/\.yaml$/, ''));
  }
}
