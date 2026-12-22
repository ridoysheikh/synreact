import { build } from "./commands/build";
import { serve } from "./commands/dev";
import * as webpackCompat from "./config/webpackCompat";
export { build };
export { serve };
export type { DevServerBuildContext, DevServerClientBuildContext, DevServerHandle, DevServerReadyContext, StartServerOptions, } from "./commands/dev";
export { devServerBuildPublicationVersion } from "./commands/dev";
/** Version of the native browser module-reference configuration contract. */
export { moduleReferencesVersion } from "./core/moduleReferences";
export { defineConfig } from "./defineConfig";
declare const pack: {
    build: typeof build;
    serve: typeof serve;
};
export default pack;
export * from "./config/types";
export * from "./config/webpackCompat";
export * from "./core/types";
export { BaseUpdate, EcmascriptMergedUpdate, IssuesUpdate, PartialUpdate, Update, } from "./core/types";
export * from "./utils/findRoot";
export type WebpackConfig = webpackCompat.WebpackConfig;
declare namespace pack {
    type WebpackConfig = webpackCompat.WebpackConfig;
}
