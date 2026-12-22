import type { UserConfig } from "./config/types";
/**
 * Type-safe config helper for synreact.config.mjs / synreact.config.js.
 * Provides type inference and editor support, similar to Vite/Rollup defineConfig.
 *
 * @example
 * ```ts
 * // synreact.config.mjs
 * import { defineConfig } from 'synreact';
 * export default defineConfig({
 *   entry: [{ import: './src/index.ts', html: { template: './index.html' } }],
 *   output: { path: './dist', clean: true },
 * });
 * ```
 */
export declare function defineConfig(config: UserConfig): UserConfig;
