export interface CheckOptions {
  root?: string;
  repository?: string;
  needDist?: boolean;
  termsFile?: string;
  git?: boolean;
}
export function bundlesIn(value: unknown): { bundle?: { synthetic?: unknown } }[];
export function addressesIn(text: string): string[];
export function termPatterns(list: { terms?: { term: string; variants?: string[] }[]; extra_terms?: string[] }): RegExp[][];
export function findTerms(text: string, patterns: RegExp[][]): { line: number; term: number }[];
export function check(options?: CheckOptions): {
  problems: string[];
  terms: { count: number; files: number } | null;
  counts: { public: number; dist: number; listed: number } | null;
};
