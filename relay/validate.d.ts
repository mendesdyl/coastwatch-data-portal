export const DEFAULT_HOSTS: string[];
export const MAX_BYTES: number;
export const TIMEOUT_MS: number;
export const MAX_REDIRECTS: number;
export function parseList(value: string | undefined | null): string[];
export function allowedHosts(extra?: string | null): string[];
export function methodAllowed(method: string): boolean;
export function checkTarget(
  raw: string | null | undefined,
  hosts: string[],
): { ok: true; url: URL } | { ok: false; status: number; error: string };
export function corsOrigin(requestOrigin: string | null | undefined, allowed: string[]): string | null;
export function corsHeaders(origin: string): Record<string, string>;
export function tooLarge(contentLength: string | number | null | undefined, max?: number): boolean;
