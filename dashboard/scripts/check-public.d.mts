export interface CheckOptions {
  root?: string;
  repository?: string;
  needDist?: boolean;
  termsFile?: string;
  git?: boolean;
}
export function bundlesIn(value: unknown): { bundle?: { synthetic?: unknown } }[];
export function addressesIn(text: string): string[];
export function holdsPrivateBundle(text: string): boolean;
export type TermEntry = string | { term?: string; variants?: string[] };
export type TermPattern = { pattern: RegExp; plain: boolean };
export function termPatterns(list: { terms?: TermEntry[]; extra_terms?: TermEntry[] }): TermPattern[][];
export function findTerms(text: string, patterns: TermPattern[][]): { line: number; term: number }[];
export function check(options?: CheckOptions): {
  problems: string[];
  warnings: string[];
  terms: { count: number; files: number; binary: number } | null;
  counts: { public: number; dist: number; listed: number } | null;
};
