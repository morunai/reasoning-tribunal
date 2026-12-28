/// <reference types="vite/client" />

/** True only under `pnpm private`. */
declare const __PRIVATE_SERVER__: boolean;

declare module "virtual:bundle-validator" {
  interface Problem {
    instancePath: string;
    message?: string;
    params: Record<string, unknown>;
  }
  const validate: ((value: unknown) => boolean) & { errors?: Problem[] | null };
  export default validate;
}
