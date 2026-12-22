"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defineConfig = defineConfig;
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
function defineConfig(config) {
    return config;
}
