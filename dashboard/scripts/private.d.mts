export function inside(folder: string, path: string): boolean;
export function checkBundle(path: string | undefined, repository?: string): string;
export function checkHost(host: string | undefined): void;
export function allowed(
  request: { host?: string; origin?: string; site?: string; address?: string },
  port: number,
): boolean;
