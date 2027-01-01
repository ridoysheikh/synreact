"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serve = serve;
const ws_1 = require("ws");
const webpackCompat_1 = require("../config/webpackCompat");
const hmr_1 = require("../core/hmr");
const common_1 = require("../utils/common");
const findRoot_1 = require("../utils/findRoot");
const HMR_PATH = "/turbopack-hmr";
// Builds the project and keeps it built. It listens on no port: the caller serves the files, and
// hands over the socket the browser opens for updates.
async function serve(options, projectPath, rootPath) {
    const resolved = (0, webpackCompat_1.resolveBundleOptions)(options, projectPath, rootPath);
    const root = (0, findRoot_1.resolveRootPath)(projectPath, rootPath);
    (0, common_1.blockStdout)();
    process.env.NODE_ENV = "development";
    const config = { ...resolved.config, devServer: { hot: true, ...resolved.config.devServer } };
    const hotReloader = await (0, hmr_1.createHotReloader)({ ...resolved, config, packPath: (0, common_1.getPackPath)() }, projectPath, root);
    try {
        await hotReloader.start();
    }
    catch (error) {
        await hotReloader.close("session");
        throw error;
    }
    const sockets = new ws_1.WebSocketServer({ noServer: true });
    return {
        building: () => hotReloader.building(),
        upgrade(req, socket, head) {
            if (req.url.split("?")[0] !== HMR_PATH)
                return socket.destroy();
            sockets.handleUpgrade(req, socket, head, (client) => {
                client.on("message", (data) => {
                    try {
                        hotReloader.handleClientMessage(client, data.toString());
                    }
                    catch (error) {
                        console.error("HMR message error", error);
                    }
                });
                client.on("close", () => hotReloader.unregisterClient(client));
                client.on("error", (error) => console.error("HMR WebSocket error", error));
                hotReloader.registerClient(client);
            });
        },
        close() {
            sockets.clients.forEach((client) => client.terminate());
            sockets.close();
            return hotReloader.close("session");
        },
    };
}
