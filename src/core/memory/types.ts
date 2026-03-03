/**
 * Shared types for the vector memory subsystem (Phase 35).
 *
 * Used across EmbeddingManager, ContentChunker, ContextRetriever, and SyncBus.
 */

// ---------------------------------------------------------------------------
// Content type taxonomy
// ---------------------------------------------------------------------------

export type ContentType = 'summaries' | 'lessons' | 'decisions' | 'findings' | 'code_context' | 'research' | 'bugs';

export const CONTENT_TYPE_TABLES: ContentType[] = [
  'summaries', 'lessons', 'decisions', 'findings', 'code_context', 'research', 'bugs',
];

// ---------------------------------------------------------------------------
// LanceDB record shape
// ---------------------------------------------------------------------------

export interface VectorRecord {
  id: string;
  phase: number;
  milestone: string;
  content: string;
  vector: number[];
  source_file: string;
  content_type: ContentType;
  content_hash: string;
  token_count: number;
  heading_path: string;
  frozen: boolean;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Search / retrieval
// ---------------------------------------------------------------------------

export interface RetrievalResult {
  content: string;
  score: number;
  source_file: string;
  phase: number;
  milestone: string;
  content_type: ContentType;
  heading_path: string;
  token_count: number;
}

export interface RetrievalOptions {
  topK?: number;          // default: 10
  tokenBudget?: number;   // default: 4000
  contentTypes?: ContentType[];
  milestoneFilter?: string;
  phaseRange?: { min: number; max: number };
}

export interface RetrievalResponse {
  results: RetrievalResult[];
  totalAvailable: number;
  totalTokens: number;
  budgetUsed: number;
}

// ---------------------------------------------------------------------------
// Embeddings configuration
// ---------------------------------------------------------------------------

export interface EmbeddingsConfig {
  provider: 'ollama' | 'openai';
  fallback?: 'ollama' | 'openai';
  model?: string;
  dimensions?: number;
  endpoint?: string;
}

// ---------------------------------------------------------------------------
// Content chunking
// ---------------------------------------------------------------------------

export interface ContentChunk {
  id: string;
  content: string;
  source_file: string;
  content_type: ContentType;
  phase: number;
  milestone: string;
  heading_path: string;
  token_count: number;
  content_hash: string;
  frozen: boolean;
}
