export interface SymbolInfo {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'type' | 'const' | 'enum';
}

export interface RepomapEntry {
  path: string;           // absolute file path
  relativePath: string;   // path relative to project root
  hash: string;           // SHA-256 content hash
  tokens: number;         // BPE token count of file content
  symbols: SymbolInfo[];  // exported symbols
  depthLevel: 'structural' | 'symbol';
  imports: string[];      // resolved absolute import paths (internal only)
  connectivityScore: number; // in-degree + out-degree (computed in-memory, NOT from DB)
  updatedAt: number;      // Unix timestamp ms
}
