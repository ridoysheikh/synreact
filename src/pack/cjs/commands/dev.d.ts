/**
 * Dev server implementation using Hono + @hono/node-server + @hono/node-ws.
 * Keeps the same public API as dev.ts; do not remove dev.ts until this is verified.
 */
import { BundleOptions } from "../config/types";
import { type WebpackConfig } from "../config/webpackCompat";
import type { Project } from "../core/types";
export interface SelfSignedCertificate {
    key: string;
    cert: string;
    rootCA?: string;
}
export interface DevServerReadyContext {
    port: number;
    hostname: string;
    /** Initial client asset paths written for all configured endpoints. */
    clientPaths: string[];
}
export interface DevServerClientBuildContext {
    /** Client asset paths written for all configured endpoints. */
    clientPaths: string[];
    isRebuild: boolean;
}
export declare const devServerBuildPublicationVersion = 1;
export interface DevServerBuildContext extends DevServerClientBuildContext {
    /** Monotonically increasing publication number within this serve() session. */
    revision: number;
    /** Output directions invalidated in this batch, including previously unpublished changes. */
    changedTargets: Array<"client" | "server">;
    /** Aborted if the dev server closes before the callback settles. Stop publishing on abort. */
    signal: AbortSignal;
}
export interface DevServerHandle {
    port: number;
    hostname: string;
    /** A change has been seen, and its output is not all written. */
    building(): boolean;
    /** Write current entrypoints and their HTML. Closing during onBuild publication rejects with AbortError. */
    writeAllEntrypointsToDisk: Project["writeAllEntrypointsToDisk"];
    /** Close the HTTP server, HMR connections and project without exiting the process. */
    close(): Promise<void>;
}
export interface StartServerOptions {
    port: number;
    https?: boolean;
    hostname?: string;
    logServerInfo?: boolean;
    /** Serve index.html for unmatched SPA routes. Defaults to false; the CLI enables it. */
    historyApiFallback?: boolean;
    /** Handle process signals and errors. Defaults to true; embedded servers can opt out. */
    handleSignals?: boolean;
    /** Deliver asynchronous dev runtime failures to the embedding application.
     * The host owns close(). Errors during initial compilation reject serve(). */
    onFatalError?: (error: Error) => void;
    selfSignedCertificate?: SelfSignedCertificate;
    /**
     * Awaited after successful client output, stats and HTML writes, including
     * rebuilds without a browser. The initial call precedes onReady.
     */
    onClientBuild?: (context: DevServerClientBuildContext) => void | Promise<void>;
    /** Awaited after successful output, configured stats and HTML writes, before the next write. */
    onBuild?: (context: DevServerBuildContext) => void | Promise<void>;
    /**
     * Called after the initial dev build has been written and the HTTP server is
     * listening. Integrations can await this instead of polling the internal
     * server port.
     */
    onReady?: (context: DevServerReadyContext) => void | Promise<void>;
}
export declare function serve(options: BundleOptions | WebpackConfig, projectPath: string | undefined, rootPath: string | undefined, serverOptions: StartServerOptions & {
    returnHandle: true;
}): Promise<DevServerHandle>;
export declare function serve(options: BundleOptions | WebpackConfig, projectPath: string | undefined, rootPath: string | undefined, serverOptions: StartServerOptions & {
    returnHandle: false;
}): Promise<void>;
export declare function serve(options: BundleOptions | WebpackConfig, projectPath: string | undefined, rootPath: string | undefined, serverOptions: StartServerOptions & {
    returnHandle: boolean;
}): Promise<DevServerHandle | void>;
export declare function serve(options: BundleOptions | WebpackConfig, projectPath?: string, rootPath?: string, serverOptions?: StartServerOptions & {
    returnHandle?: false;
}): Promise<void>;
