import { type BundleOptions, type WebpackConfig } from "../../shared";
export { compatOptionsFromWebpack, type WebpackConfig, } from "../../shared";
export { readWebpackConfig } from "./readWebpackConfig";
export declare function resolveBundleOptions(options: BundleOptions | WebpackConfig, projectPath?: string, rootPath?: string): BundleOptions;
