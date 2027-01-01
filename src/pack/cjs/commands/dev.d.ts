import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { BundleOptions } from "../config/types";
import { type WebpackConfig } from "../config/webpackCompat";
export interface DevHandle {
    /** A change has been seen, and its output is not all written. */
    building(): boolean;
    /** Takes the socket a browser opens for updates. */
    upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
    close(): Promise<void>;
}
export declare function serve(options: BundleOptions | WebpackConfig, projectPath?: string, rootPath?: string): Promise<DevHandle>;
