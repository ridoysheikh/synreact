"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FAST_REFRESH_RUNTIME_RELOAD = exports.HMR_ACTIONS_SENT_TO_BROWSER = exports.HMR_CLIENT_MESSAGE_MAX_BYTES = void 0;
exports.parseHmrClientMessage = parseHmrClientMessage;
exports.createHotReloader = createHotReloader;
const pack_shared_1 = require("../../shared");
const nanoid_1 = require("nanoid");
const ws_1 = require("ws");
const cacheDirectory_1 = require("../utils/cacheDirectory");
const damagedCache_1 = require("../utils/damagedCache");
const cleanOutput_1 = require("../utils/cleanOutput");
const common_1 = require("../utils/common");
const env_1 = require("../utils/env");
const HtmlGenerationManager_1 = require("../utils/HtmlGenerationManager");
const htmlEntry_1 = require("../utils/htmlEntry");
const lockfile_1 = require("../utils/lockfile");
const normalizePath_1 = require("../utils/normalizePath");
const runtimePluginStratety_1 = require("../utils/runtimePluginStratety");
const target_1 = require("../utils/target");
const taskProgress_1 = require("../utils/taskProgress");
const validateEntry_1 = require("../utils/validateEntry");
const browserLogs_1 = require("./browserLogs");
const hmrSubscription_1 = require("./hmrSubscription");
const project_1 = require("./project");
const wsServer = new ws_1.WebSocketServer({ noServer: true });
const projectWriteIssueKey = "project";
const projectHtmlWriteKey = "html:project";
exports.HMR_CLIENT_MESSAGE_MAX_BYTES = 1000000;
/** Normalize and validate messages shared by the legacy and current HMR transports. */
function parseHmrClientMessage(data) {
    let serializedData;
    if (typeof data === "string") {
        serializedData = data;
    }
    else if (Buffer.isBuffer(data)) {
        if (data.byteLength > exports.HMR_CLIENT_MESSAGE_MAX_BYTES) {
            return { status: "too-large" };
        }
        serializedData = data.toString("utf8");
    }
    else if (Array.isArray(data) && data.every(Buffer.isBuffer)) {
        if (data.reduce((total, chunk) => total + chunk.byteLength, 0) >
            exports.HMR_CLIENT_MESSAGE_MAX_BYTES) {
            return { status: "too-large" };
        }
        serializedData = Buffer.concat(data).toString("utf8");
    }
    else if (data instanceof ArrayBuffer) {
        if (data.byteLength > exports.HMR_CLIENT_MESSAGE_MAX_BYTES) {
            return { status: "too-large" };
        }
        serializedData = Buffer.from(data).toString("utf8");
    }
    else if (ArrayBuffer.isView(data)) {
        if (data.byteLength > exports.HMR_CLIENT_MESSAGE_MAX_BYTES) {
            return { status: "too-large" };
        }
        serializedData = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8");
    }
    else {
        return { status: "malformed" };
    }
    if (Buffer.byteLength(serializedData) > exports.HMR_CLIENT_MESSAGE_MAX_BYTES) {
        return { status: "too-large" };
    }
    try {
        const value = JSON.parse(serializedData);
        if (!value || typeof value !== "object" || Array.isArray(value)) {
            return { status: "malformed" };
        }
        return { status: "ok", value: value };
    }
    catch (_a) {
        return { status: "malformed" };
    }
}
// Re-export HMR types from pack-shared for backward compatibility
var pack_shared_2 = require("../../shared");
Object.defineProperty(exports, "HMR_ACTIONS_SENT_TO_BROWSER", { enumerable: true, get: function () { return pack_shared_2.HMR_ACTIONS_SENT_TO_BROWSER; } });
exports.FAST_REFRESH_RUNTIME_RELOAD = "Fast Refresh had to perform a full reload due to a runtime error.";
function hasBlockingIssues(issues) {
    for (const issueMap of issues.values()) {
        for (const issue of issueMap.values()) {
            if (issue.severity !== "warning") {
                return true;
            }
        }
    }
    return false;
}
function hasBlockingResultIssues(result) {
    return result.issues.some((issue) => issue.severity === "error" || issue.severity === "fatal");
}
function addIssuesToErrors(errors, issues) {
    for (const issueMap of issues.values()) {
        for (const [key, issue] of issueMap) {
            if (issue.severity === "warning") {
                continue;
            }
            errors.set(key, {
                message: (0, pack_shared_1.formatIssue)(issue),
            });
        }
    }
}
function getClientIssueKey(id) {
    return `client:${id}`;
}
// How long closing waits for a build to end.
const closeLimit = 5000;
async function createHotReloader(bundleOptions, projectPath, rootPath, onClientBuild, onBuild, onFatalError) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    const sessionId = Math.floor(Number.MAX_SAFE_INTEGER * Math.random());
    const resolvedProjectPath = projectPath || process.cwd();
    const resolvedRootPath = rootPath || projectPath || process.cwd();
    const browserToTerminal = (_b = (_a = bundleOptions.config.devServer) === null || _a === void 0 ? void 0 : _a.browserToTerminal) !== null && _b !== void 0 ? _b : false;
    (0, htmlEntry_1.processHtmlEntry)(bundleOptions.config, resolvedProjectPath);
    (0, validateEntry_1.validateEntryPaths)(bundleOptions.config, resolvedProjectPath);
    await (0, cleanOutput_1.cleanOutput)(bundleOptions.config, resolvedProjectPath);
    const watchOptions = {
        hasServerOutput: Boolean(((_c = bundleOptions.config.server) === null || _c === void 0 ? void 0 : _c.entry) ||
            ((_d = bundleOptions.config.server) === null || _d === void 0 ? void 0 : _d.function)),
        nodeTarget: (0, target_1.isNodeTarget)(bundleOptions.config.target),
    };
    const createProject = (0, project_1.projectFactory)(watchOptions);
    const persistentCaching = (0, env_1.isPersistentCachingEnabled)(bundleOptions.config.persistentCaching);
    const turbopackMemoryEviction = (0, env_1.normalizeTurbopackMemoryEviction)(bundleOptions.config.turbopackMemoryEviction);
    const smallPreallocation = (0, env_1.isTruthyEnv)(process.env.UTOO_TURBOPACK_SMALL_PREALLOCATION);
    const cacheDirectory = (0, cacheDirectory_1.resolveCacheDirectory)(resolvedProjectPath, bundleOptions.config.cacheDirectory);
    const persistentCacheLock = await (0, lockfile_1.acquirePersistentCacheLock)(cacheDirectory, "synreact dev", persistentCaching);
    if (persistentCaching)
        (0, damagedCache_1.removeDamaged)(cacheDirectory);
    const resolvedOutputPath = (0, cleanOutput_1.getOutputPath)(bundleOptions.config, resolvedProjectPath);
    const htmlGenerationManager = new HtmlGenerationManager_1.HtmlGenerationManager(bundleOptions.config, resolvedOutputPath, (_e = bundleOptions.config.output) === null || _e === void 0 ? void 0 : _e.publicPath);
    const shouldCreateWebpackStats = Boolean(process.env.ANALYZE) || Boolean(bundleOptions.config.stats);
    const showProgress = (_f = bundleOptions.tracing) !== null && _f !== void 0 ? _f : true;
    let project;
    try {
        project = await createProject({
            processEnv: (_g = bundleOptions.processEnv) !== null && _g !== void 0 ? _g : {},
            watch: {
                ...bundleOptions.watch,
                enable: true,
            },
            dev: true,
            buildId: bundleOptions.buildId || (0, nanoid_1.nanoid)(),
            tracing: showProgress,
            config: {
                ...bundleOptions.config,
                mode: "development",
                stats: shouldCreateWebpackStats,
                optimization: {
                    ...bundleOptions.config.optimization,
                    minify: false,
                    moduleIds: "named",
                },
                persistentCaching,
                pluginRuntimeStrategy: (_j = (_h = bundleOptions === null || bundleOptions === void 0 ? void 0 : bundleOptions.config) === null || _h === void 0 ? void 0 : _h.pluginRuntimeStrategy) !== null && _j !== void 0 ? _j : ((0, runtimePluginStratety_1.useWorkerThreads)() ? "workerThreads" : "childProcesses"),
            },
            projectPath: (0, normalizePath_1.normalizePath)(resolvedProjectPath),
            rootPath: resolvedRootPath,
            packPath: (0, common_1.getPackPath)(),
        }, {
            persistentCaching,
            turbopackMemoryEviction,
            smallPreallocation,
            turbopackGc: bundleOptions.config.turbopackGc,
            cacheDirectory,
        });
    }
    catch (error) {
        persistentCacheLock === null || persistentCacheLock === void 0 ? void 0 : persistentCacheLock.unlockSync();
        throw error;
    }
    const progress = showProgress ? new taskProgress_1.TaskProgress(project) : undefined;
    const entrypointsSubscription = project.entrypointsSubscribe();
    let updatesSubscription;
    let currentEntriesHandlingResolve;
    let rejectInitialWrite;
    let currentEntriesHandling = new Promise((resolve, reject) => {
        currentEntriesHandlingResolve = resolve;
        rejectInitialWrite = reject;
    });
    let hmrEventHappened = false;
    let hmrHash = 0;
    const clients = new Set();
    const clientStates = new WeakMap();
    const currentEntryIssues = new Map();
    const currentWriteIssues = new Map();
    const currentWriteFailures = new Set();
    let projectUpdateInProgress = false;
    let onUpdateEnd;
    let lastBroadcastWriteErrors = new Map();
    const backgroundWatchSubscriptions = new Set();
    let currentWatchedEntrypoints = [];
    let currentEntrypoints = {};
    let backgroundWatchersStarted = false;
    let backgroundWatchGeneration = 0;
    let outputWriteTask = Promise.resolve();
    const configuredTargets = watchOptions.nodeTarget
        ? ["server"]
        : watchOptions.hasServerOutput
            ? ["client", "server"]
            : ["client"];
    const unpublishedTargets = new Set();
    let revision = 0;
    let pendingBatch;
    let cancelPublication;
    let closed = false;
    let closePromise;
    function reportFatal(error) {
        if (closed)
            return;
        if (onFatalError) {
            onFatalError(error instanceof Error ? error : new Error(String(error)));
            return;
        }
        if (persistentCaching && (0, damagedCache_1.markDamaged)(cacheDirectory, error))
            console.error("The saved build cache is damaged. Start again, and it is made anew.");
        else
            console.error(error);
        process.exit(1);
    }
    // Output that is queued or being written.
    let outputWrites = 0;
    function queueOutputWrite(write) {
        outputWrites++;
        const task = outputWriteTask
            .then(() => {
            if (closed)
                throw new Error("The dev server is closing or closed");
            return write();
        })
            .finally(() => {
            outputWrites--;
            broadcastLateWriteErrors();
        });
        outputWriteTask = task.then(() => { }, () => { });
        return task;
    }
    function hasBlockingBuildIssues() {
        return (currentWriteFailures.size > 0 ||
            hasBlockingIssues(currentEntryIssues) ||
            hasBlockingIssues(currentWriteIssues));
    }
    async function notifyBuild(isRebuild) {
        // Let HMR clients observe recovery before waiting for host publication.
        broadcastLateWriteErrors();
        if (closed || hasBlockingBuildIssues())
            return;
        const clientPaths = hotReloader.getClientPaths();
        if (onBuild) {
            const publication = new AbortController();
            try {
                await new Promise((resolve, reject) => {
                    cancelPublication = () => {
                        // Close has stopped new writes. Notify the host after the close
                        // promise is installed, so its abort handler can also call close().
                        queueMicrotask(() => publication.abort());
                        resolve();
                    };
                    Promise.resolve(onBuild({
                        revision: ++revision,
                        isRebuild,
                        clientPaths: [...clientPaths],
                        changedTargets: configuredTargets.filter((target) => unpublishedTargets.has(target)),
                        signal: publication.signal,
                    })).then(resolve, reject);
                });
            }
            finally {
                cancelPublication = undefined;
            }
            if (closed)
                return;
            unpublishedTargets.clear();
        }
        if (!closed && clientPaths.length > 0) {
            await (onClientBuild === null || onClientBuild === void 0 ? void 0 : onClientBuild({ clientPaths, isRebuild }));
        }
    }
    function markHmrEvent() {
        if (!progress || hmrEventHappened) {
            return;
        }
        progress.start("Compiling");
        hmrEventHappened = true;
    }
    function finishHmrEvent(duration) {
        if (!progress || !hmrEventHappened) {
            return;
        }
        const completedTasks = progress.stop();
        console.log(`Compiled in ${(0, taskProgress_1.formatDuration)(duration)} (${(0, taskProgress_1.formatTaskCount)(completedTasks)})`);
        hmrEventHappened = false;
    }
    function sendToClient(client, payload) {
        client.send(JSON.stringify(payload));
    }
    function sendEnqueuedMessages() {
        if (hasBlockingBuildIssues()) {
            return;
        }
        for (const client of clients) {
            const state = clientStates.get(client);
            if (!state) {
                continue;
            }
            if (hasBlockingIssues(state.clientIssues)) {
                return;
            }
            for (const payload of state.hmrPayloads.values()) {
                sendToClient(client, payload);
            }
            state.hmrPayloads.clear();
            if (state.turbopackUpdates.length > 0) {
                sendToClient(client, {
                    action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.TURBOPACK_MESSAGE,
                    data: state.turbopackUpdates,
                });
                state.turbopackUpdates.length = 0;
            }
        }
    }
    const sendEnqueuedMessagesDebounce = (0, common_1.debounce)(sendEnqueuedMessages, 2);
    function getWriteErrors() {
        const errors = new Map();
        addIssuesToErrors(errors, currentWriteIssues);
        if (currentWriteFailures.size > 0) {
            errors.set("output-write-failure", {
                message: "Failed to write development output. See the terminal for details.",
            });
        }
        return errors;
    }
    function getBuildErrors(writeErrors = getWriteErrors()) {
        const errors = new Map(writeErrors);
        addIssuesToErrors(errors, currentEntryIssues);
        return errors;
    }
    let printedErrors = new Set();
    // Each error once, however many bundles and builds it is in.
    function printBuildErrors(errors) {
        const messages = new Set([...errors.values()].map((error) => error.message));
        for (const message of messages)
            if (!printedErrors.has(message))
                console.error(`\u001b[31m⨯\u001b[39m ${message.trimEnd()}\n`);
        printedErrors = messages;
    }
    function broadcastBuilt(writeErrors = getWriteErrors()) {
        sendEnqueuedMessages();
        lastBroadcastWriteErrors = writeErrors;
        const errors = getBuildErrors(writeErrors);
        printBuildErrors(errors);
        for (const client of clients) {
            const state = clientStates.get(client);
            if (!state)
                continue;
            const clientErrors = new Map(errors);
            addIssuesToErrors(clientErrors, state.clientIssues);
            sendToClient(client, {
                action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.BUILT,
                hash: String(++hmrHash),
                errors: [...clientErrors.values()],
                warnings: [],
            });
        }
    }
    function broadcastLateWriteErrors() {
        // A native end event may have already broadcast the previous write result.
        if (closed || projectUpdateInProgress)
            return;
        const errors = getWriteErrors();
        const unchanged = errors.size === lastBroadcastWriteErrors.size &&
            [...errors].every(([key, error]) => { var _a; return error.message === ((_a = lastBroadcastWriteErrors.get(key)) === null || _a === void 0 ? void 0 : _a.message); });
        if (!unchanged)
            broadcastBuilt(errors);
    }
    function sendTurbopackMessage(client, payload) {
        const state = clientStates.get(client);
        if (!state) {
            return;
        }
        payload.issues = [];
        state.turbopackUpdates.push(payload);
        markHmrEvent();
        sendEnqueuedMessagesDebounce();
    }
    const writtenEndpointPaths = new Map();
    function updateWrittenEndpointPaths(endpoints, paths) {
        if (!endpoints || !paths) {
            return;
        }
        endpoints.forEach((endpoint, index) => {
            const written = paths[index];
            if (written) {
                writtenEndpointPaths.set(endpoint, written);
                htmlGenerationManager.setWrittenEndpointPath(endpoint, written);
            }
        });
    }
    function setEntrypoints(entrypoints) {
        writtenEndpointPaths.clear();
        htmlGenerationManager.setEntrypoints(entrypoints);
        updateWrittenEndpointPaths(entrypoints.apps, entrypoints.appPaths);
        updateWrittenEndpointPaths(entrypoints.libraries, entrypoints.libraryPaths);
    }
    async function trackWriteFailure(key, write) {
        try {
            const result = await write();
            currentWriteFailures.delete(key);
            return result;
        }
        catch (error) {
            currentWriteFailures.add(key);
            throw error;
        }
    }
    async function generateAllHtml() {
        await trackWriteFailure(projectHtmlWriteKey, () => htmlGenerationManager.generateAll());
        for (const key of currentWriteFailures) {
            if (key.startsWith("html:"))
                currentWriteFailures.delete(key);
        }
    }
    async function writeAllEntrypointsToDisk() {
        const result = await trackWriteFailure(projectWriteIssueKey, () => project.writeAllEntrypointsToDisk());
        currentWriteIssues.clear();
        (0, common_1.processIssues)(currentWriteIssues, projectWriteIssueKey, result, true, true);
        currentWriteIssues.delete(projectWriteIssueKey);
        for (const key of currentWriteFailures) {
            if (!key.startsWith("html:"))
                currentWriteFailures.delete(key);
        }
        // All-write results contain new EndpointImpl objects. Keep the identities
        // used by subscriptions so subsequent endpoint writes update the same HTML groups.
        setEntrypoints({
            ...result,
            apps: currentEntrypoints.apps,
            libraries: currentEntrypoints.libraries,
        });
        await generateAllHtml();
        return result;
    }
    async function writeEntrypointToDisk(entrypoint, generateHtml = true) {
        const issueKey = String(currentWatchedEntrypoints.indexOf(entrypoint));
        const result = await trackWriteFailure(issueKey, () => entrypoint.writeToDisk());
        (0, common_1.processIssues)(currentWriteIssues, issueKey, result, true, true);
        currentWriteIssues.delete(issueKey);
        writtenEndpointPaths.set(entrypoint, result);
        htmlGenerationManager.setWrittenEndpointPath(entrypoint, result);
        if (generateHtml) {
            await trackWriteFailure(`html:${issueKey}`, () => htmlGenerationManager.generateForEndpoint(entrypoint));
        }
    }
    function needsProjectWrite() {
        // A project-wide failure cannot be cleared by a successful write of one endpoint.
        return (shouldCreateWebpackStats ||
            currentWriteIssues.has(projectWriteIssueKey) ||
            currentWriteFailures.has(projectWriteIssueKey) ||
            currentWriteFailures.has(projectHtmlWriteKey));
    }
    async function disposeBackgroundWatchSubscriptions() {
        const subscriptions = [...backgroundWatchSubscriptions];
        backgroundWatchSubscriptions.clear();
        currentEntryIssues.clear();
        await Promise.all(subscriptions.map((subscription) => { var _a; return (_a = subscription.return) === null || _a === void 0 ? void 0 : _a.call(subscription); }));
    }
    async function writeEntrypointsAndHtml(endpoints) {
        // A failed endpoint must not release the publication queue while its siblings still write.
        const writes = await Promise.allSettled(endpoints.map((endpoint) => writeEntrypointToDisk(endpoint, false)));
        const failed = writes.find((result) => result.status === "rejected");
        if ((failed === null || failed === void 0 ? void 0 : failed.status) === "rejected")
            throw failed.reason;
        await generateAllHtml();
    }
    async function flushEndpointBatch(batch) {
        await currentEntriesHandling;
        await queueOutputWrite(async () => {
            if (pendingBatch !== batch ||
                batch.generation !== backgroundWatchGeneration)
                return;
            pendingBatch = undefined;
            for (const target of batch.targets)
                unpublishedTargets.add(target);
            markHmrEvent();
            if (needsProjectWrite()) {
                await writeAllEntrypointsToDisk();
            }
            else {
                let failure;
                // Every dirty endpoint needs a new issue snapshot, even after a sibling fails.
                for (const endpoint of batch.endpoints) {
                    try {
                        await writeEntrypointToDisk(endpoint);
                    }
                    catch (error) {
                        failure !== null && failure !== void 0 ? failure : (failure = { error });
                    }
                }
                if (failure)
                    throw failure.error;
            }
            await notifyBuild(true);
        });
    }
    function scheduleOutputWrite(entrypoint, generation, target) {
        if (!backgroundWatchersStarted ||
            closed ||
            generation !== backgroundWatchGeneration) {
            return;
        }
        if ((pendingBatch === null || pendingBatch === void 0 ? void 0 : pendingBatch.generation) === generation) {
            pendingBatch.endpoints.add(entrypoint);
            pendingBatch.targets.add(target);
            return;
        }
        const batch = {
            generation,
            endpoints: new Set([entrypoint]),
            targets: new Set([target]),
        };
        pendingBatch = batch;
        // Native callbacks for both targets and several endpoints can arrive in one turn.
        setImmediate(() => {
            void flushEndpointBatch(batch).catch((error) => {
                // What is wrong in the source is printed by `printBuildErrors`.
                if (closed || error.name === "ModuleBuildError")
                    return;
                console.error(error);
            });
        });
    }
    async function refreshBackgroundWatchers() {
        const generation = ++backgroundWatchGeneration;
        await disposeBackgroundWatchSubscriptions();
        if (!backgroundWatchersStarted || closed) {
            return;
        }
        await Promise.all(currentWatchedEntrypoints.map(async (entrypoint) => {
            var _a, _b;
            const [clientChanges, serverChanges] = await Promise.all([
                entrypoint.clientChanged(),
                entrypoint.serverChanged(true),
            ]);
            if (closed || generation !== backgroundWatchGeneration) {
                await Promise.all([
                    (_a = clientChanges.return) === null || _a === void 0 ? void 0 : _a.call(clientChanges),
                    (_b = serverChanges.return) === null || _b === void 0 ? void 0 : _b.call(serverChanges),
                ]);
                return;
            }
            backgroundWatchSubscriptions.add(clientChanges);
            backgroundWatchSubscriptions.add(serverChanges);
            const watchChanges = async (subscription, issueKey, target) => {
                try {
                    for await (const data of subscription) {
                        if (closed || generation !== backgroundWatchGeneration) {
                            return;
                        }
                        (0, common_1.processIssues)(currentEntryIssues, issueKey, data, false, false);
                        if (hasBlockingResultIssues(data)) {
                            markHmrEvent();
                            sendEnqueuedMessagesDebounce();
                            continue;
                        }
                        scheduleOutputWrite(entrypoint, generation, target);
                    }
                }
                catch (error) {
                    if (!closed && generation === backgroundWatchGeneration) {
                        reportFatal(error);
                    }
                }
                finally {
                    backgroundWatchSubscriptions.delete(subscription);
                    currentEntryIssues.delete(issueKey);
                }
            };
            const entrypointIndex = currentWatchedEntrypoints.indexOf(entrypoint);
            void watchChanges(clientChanges, `entrypoint:${entrypointIndex}:client`, "client");
            void watchChanges(serverChanges, `entrypoint:${entrypointIndex}:server`, "server");
        }));
    }
    async function subscribeToHmrEvents(client, id, expectedVersion) {
        const state = clientStates.get(client);
        if (!state || state.subscriptions.has(id)) {
            return;
        }
        const subscription = project.hmrEvents(id, expectedVersion);
        state.subscriptions.set(id, subscription);
        const issueKey = getClientIssueKey(id);
        try {
            await (0, hmrSubscription_1.consumeHmrSubscription)(subscription, (data) => (0, common_1.processIssues)(state.clientIssues, issueKey, data, false, false), (data) => sendTurbopackMessage(client, data));
        }
        catch (e) {
            // The client might be using an HMR session from a previous server, tell them
            // to fully reload the page to resolve the issue. We can't use
            // `hotReloader.send` since that would force every connected client to
            // reload, only this client is out of date.
            const reloadAction = {
                action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.RELOAD,
                data: `error in HMR event subscription for ${id}: ${e}`,
            };
            sendToClient(client, reloadAction);
            client.close();
            return;
        }
    }
    function unsubscribeFromHmrEvents(client, id) {
        const state = clientStates.get(client);
        if (!state) {
            return;
        }
        const subscription = state.subscriptions.get(id);
        subscription === null || subscription === void 0 ? void 0 : subscription.return();
        state.clientIssues.delete(getClientIssueKey(id));
    }
    async function handleEntrypointsSubscription() {
        for await (const entrypoints of entrypointsSubscription) {
            if (closed)
                return;
            ++backgroundWatchGeneration;
            if (!currentEntriesHandlingResolve) {
                currentEntriesHandling = new Promise(
                // eslint-disable-next-line no-loop-func
                (resolve) => (currentEntriesHandlingResolve = resolve));
            }
            await queueOutputWrite(async () => {
                var _a, _b;
                for (const target of configuredTargets)
                    unpublishedTargets.add(target);
                currentWriteIssues.clear();
                currentWriteFailures.clear();
                currentEntrypoints = entrypoints;
                currentWatchedEntrypoints = [
                    ...((_a = entrypoints.apps) !== null && _a !== void 0 ? _a : []),
                    ...((_b = entrypoints.libraries) !== null && _b !== void 0 ? _b : []),
                ];
                setEntrypoints(entrypoints);
                if (shouldCreateWebpackStats) {
                    await writeAllEntrypointsToDisk();
                }
                else {
                    await writeEntrypointsAndHtml(currentWatchedEntrypoints);
                }
                if (backgroundWatchersStarted) {
                    await refreshBackgroundWatchers();
                    await notifyBuild(true).catch((error) => console.error(error));
                }
            });
            currentEntriesHandlingResolve();
            currentEntriesHandlingResolve = undefined;
        }
    }
    const hotReloader = {
        turbopackProject: project,
        serverStats: null,
        getClientPaths() {
            return [
                ...new Set([...writtenEndpointPaths.values()].flatMap((endpoint) => endpoint.clientPaths)),
            ];
        },
        // A change has been seen, and its output is not all written.
        building() {
            // A batch of an earlier generation is never written, and stays behind.
            const waiting = pendingBatch !== undefined && pendingBatch.generation === backgroundWatchGeneration;
            return projectUpdateInProgress || waiting || outputWrites > 0;
        },
        async writeAllEntrypointsToDisk() {
            await currentEntriesHandling;
            return queueOutputWrite(async () => {
                const result = await writeAllEntrypointsToDisk();
                await notifyBuild(true);
                if (closed && onBuild) {
                    throw new DOMException("The dev server closed before completing build publication", "AbortError");
                }
                return result;
            });
        },
        onHMR(req, socket, head, onUpgrade) {
            wsServer.handleUpgrade(req, socket, head, (client) => {
                onUpgrade === null || onUpgrade === void 0 ? void 0 : onUpgrade(client);
                const subscriptions = new Map();
                clients.add(client);
                clientStates.set(client, {
                    hmrPayloads: new Map(),
                    turbopackUpdates: [],
                    subscriptions,
                    clientIssues: new Map(),
                });
                client.on("close", () => {
                    var _a;
                    // Remove active subscriptions
                    for (const subscription of subscriptions.values()) {
                        (_a = subscription.return) === null || _a === void 0 ? void 0 : _a.call(subscription);
                    }
                    clientStates.delete(client);
                    clients.delete(client);
                });
                client.addEventListener("message", ({ data }) => {
                    const result = parseHmrClientMessage(data);
                    if (result.status === "too-large") {
                        client.close(1009, "HMR client message exceeds the 1 MB limit");
                        return;
                    }
                    if (result.status === "malformed")
                        return;
                    const parsedData = result.value;
                    // messages
                    switch (parsedData.event) {
                        case "browser-logs":
                            if ((0, browserLogs_1.isBrowserLogsMessage)(parsedData)) {
                                void (0, browserLogs_1.forwardBrowserLogs)(parsedData, browserToTerminal, project, resolvedProjectPath, resolvedOutputPath).catch((error) => {
                                    console.error("Unable to forward browser logs", error);
                                });
                            }
                            break;
                        case "client-error": // { errorCount, clientId }
                        case "client-warning": // { warningCount, clientId }
                        case "client-success": // { clientId }
                        case "client-full-reload": // { stackTrace, hadRuntimeError }
                            const { hadRuntimeError, dependencyChain } = parsedData;
                            if (hadRuntimeError) {
                                console.warn(exports.FAST_REFRESH_RUNTIME_RELOAD);
                            }
                            if (Array.isArray(dependencyChain) &&
                                typeof dependencyChain[0] === "string") {
                                const cleanedModulePath = dependencyChain[0]
                                    .replace(/^\[project\]/, ".")
                                    .replace(/ \[.*\] \(.*\)$/, "");
                                console.warn(`Fast Refresh had to perform a full reload when ${cleanedModulePath} changed.`);
                            }
                            break;
                        default:
                            // Might be a Turbopack message...
                            if (!parsedData.type) {
                                throw new Error(`unrecognized HMR message "${data}"`);
                            }
                    }
                    // Turbopack messages
                    switch (parsedData.type) {
                        case "turbopack-subscribe":
                            if (typeof parsedData.path === "string") {
                                subscribeToHmrEvents(client, parsedData.path, typeof parsedData.version === "string"
                                    ? parsedData.version
                                    : undefined);
                            }
                            break;
                        case "turbopack-unsubscribe":
                            if (typeof parsedData.path === "string") {
                                unsubscribeFromHmrEvents(client, parsedData.path);
                            }
                            break;
                        default:
                            if (!parsedData.event) {
                                throw new Error(`unrecognized Turbopack HMR message "${data}"`);
                            }
                    }
                });
                const turbopackConnected = {
                    action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.TURBOPACK_CONNECTED,
                    data: { sessionId, browserToTerminal },
                };
                sendToClient(client, turbopackConnected);
                const errors = [...getBuildErrors().values()];
                (async function () {
                    const sync = {
                        action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.SYNC,
                        errors,
                        warnings: [],
                        hash: "",
                    };
                    sendToClient(client, sync);
                })();
            });
        },
        registerClient(ws) {
            const subscriptions = new Map();
            clients.add(ws);
            clientStates.set(ws, {
                hmrPayloads: new Map(),
                turbopackUpdates: [],
                subscriptions,
                clientIssues: new Map(),
            });
            const turbopackConnected = {
                action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.TURBOPACK_CONNECTED,
                data: { sessionId, browserToTerminal },
            };
            sendToClient(ws, turbopackConnected);
            const errors = [...getBuildErrors().values()];
            const sync = {
                action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.SYNC,
                errors,
                warnings: [],
                hash: "",
            };
            sendToClient(ws, sync);
        },
        unregisterClient(ws) {
            var _a;
            const state = clientStates.get(ws);
            if (state) {
                for (const subscription of state.subscriptions.values()) {
                    (_a = subscription.return) === null || _a === void 0 ? void 0 : _a.call(subscription);
                }
            }
            clientStates.delete(ws);
            clients.delete(ws);
        },
        handleClientMessage(ws, data) {
            const result = parseHmrClientMessage(data);
            if (result.status === "too-large") {
                ws.close(1009, "HMR client message exceeds the 1 MB limit");
                return;
            }
            if (result.status === "malformed")
                return;
            const parsedData = result.value;
            switch (parsedData.event) {
                case "browser-logs":
                    if ((0, browserLogs_1.isBrowserLogsMessage)(parsedData)) {
                        void (0, browserLogs_1.forwardBrowserLogs)(parsedData, browserToTerminal, project, resolvedProjectPath, resolvedOutputPath).catch((error) => {
                            console.error("Unable to forward browser logs", error);
                        });
                    }
                    break;
                case "client-error":
                case "client-warning":
                case "client-success":
                case "client-full-reload": {
                    const { hadRuntimeError, dependencyChain } = parsedData;
                    if (hadRuntimeError) {
                        console.warn(exports.FAST_REFRESH_RUNTIME_RELOAD);
                    }
                    if (Array.isArray(dependencyChain) &&
                        typeof dependencyChain[0] === "string") {
                        const cleanedModulePath = dependencyChain[0]
                            .replace(/^\[project\]/, ".")
                            .replace(/ \[.*\] \(.*\)$/, "");
                        console.warn(`Fast Refresh had to perform a full reload when ${cleanedModulePath} changed.`);
                    }
                    break;
                }
                default:
                    if (!parsedData.type) {
                        throw new Error(`unrecognized HMR message "${data}"`);
                    }
            }
            switch (parsedData.type) {
                case "turbopack-subscribe":
                    if (typeof parsedData.path === "string") {
                        subscribeToHmrEvents(ws, parsedData.path, typeof parsedData.version === "string"
                            ? parsedData.version
                            : undefined);
                    }
                    break;
                case "turbopack-unsubscribe":
                    if (typeof parsedData.path === "string") {
                        unsubscribeFromHmrEvents(ws, parsedData.path);
                    }
                    break;
                default:
                    if (!parsedData.event) {
                        throw new Error(`unrecognized Turbopack HMR message "${data}"`);
                    }
            }
        },
        send(action) {
            const payload = JSON.stringify(action);
            for (const client of clients) {
                client.send(payload);
            }
        },
        setHmrServerError(_error) {
            // Not implemented yet.
        },
        clearHmrServerError() {
            // Not implemented yet.
        },
        async start() {
            if (backgroundWatchersStarted) {
                return;
            }
            await queueOutputWrite(async () => {
                backgroundWatchersStarted = true;
                await refreshBackgroundWatchers();
                await notifyBuild(false);
            });
        },
        async buildFallbackError() {
            // Not implemented yet.
        },
        async activateLazyChunk(chunkPath) {
            await currentEntriesHandling;
            return queueOutputWrite(async () => {
                if (!(await project.activateLazyChunk(chunkPath))) {
                    return false;
                }
                unpublishedTargets.add("client");
                const owners = [...writtenEndpointPaths.entries()]
                    .filter(([, written]) => written.clientPaths.includes(chunkPath))
                    .map(([endpoint]) => endpoint);
                if (owners.length === 0 || shouldCreateWebpackStats) {
                    // Refresh project-wide stats, or recover a chunk without a known owner.
                    await writeAllEntrypointsToDisk();
                }
                else {
                    await writeEntrypointsAndHtml(owners);
                }
                await notifyBuild(true);
                return true;
            });
        },
        async close(reason = "session") {
            var _a, _b;
            hmrEventHappened = false;
            progress === null || progress === void 0 ? void 0 : progress.stop();
            closed = true;
            const idle = await updatesEnded();
            cancelPublication === null || cancelPublication === void 0 ? void 0 : cancelPublication();
            const disposePromise = Promise.all([
                disposeBackgroundWatchSubscriptions(),
                (_a = entrypointsSubscription.return) === null || _a === void 0 ? void 0 : _a.call(entrypointsSubscription),
                (_b = updatesSubscription === null || updatesSubscription === void 0 ? void 0 : updatesSubscription.return) === null || _b === void 0 ? void 0 : _b.call(updatesSubscription),
            ]);
            closePromise !== null && closePromise !== void 0 ? closePromise : (closePromise = outputWriteTask
                .then(() => !idle
                ? undefined
                : reason === "process-exit" && !persistentCaching
                ? project.onExit()
                : project.shutdown())
                .catch((err) => {
                if (onFatalError)
                    throw err;
                console.error(err);
            })
                .finally(() => {
                persistentCacheLock === null || persistentCacheLock === void 0 ? void 0 : persistentCacheLock.unlockSync();
            }));
            for (const wsClient of clients) {
                wsClient.close();
            }
            clients.clear();
            await Promise.all([disposePromise, closePromise]);
        },
    };
    const initialBuildStart = Date.now();
    markHmrEvent();
    handleEntrypointsSubscription().catch((err) => {
        if (closed)
            return;
        if ((onBuild || onFatalError) && rejectInitialWrite) {
            rejectInitialWrite(err);
            return;
        }
        reportFatal(err);
    });
    // Write empty manifests
    try {
        await currentEntriesHandling;
    }
    catch (error) {
        try {
            await hotReloader.close();
        }
        catch (closeError) {
            throw new AggregateError([error, closeError], "Failed to start and close the dev Project");
        }
        throw error;
    }
    finally {
        rejectInitialWrite = undefined;
    }
    finishHmrEvent(Date.now() - initialBuildStart);
    // The engine's shutdown never returns if it is called during a build. False if one is still running.
    async function updatesEnded() {
        const deadline = Date.now() + closeLimit;
        while (projectUpdateInProgress && Date.now() < deadline) {
            await new Promise((resolve) => {
                const timer = setTimeout(resolve, deadline - Date.now());
                onUpdateEnd = () => {
                    clearTimeout(timer);
                    resolve();
                };
            });
        }
        return !projectUpdateInProgress;
    }
    async function handleProjectUpdates() {
        updatesSubscription = project.updateInfoSubscribe(30);
        for await (const updateMessage of updatesSubscription) {
            switch (updateMessage.updateType) {
                case "start": {
                    projectUpdateInProgress = true;
                    hotReloader.send({ action: pack_shared_1.HMR_ACTIONS_SENT_TO_BROWSER.BUILDING });
                    break;
                }
                case "end": {
                    projectUpdateInProgress = false;
                    onUpdateEnd === null || onUpdateEnd === void 0 ? void 0 : onUpdateEnd();
                    broadcastBuilt();
                    finishHmrEvent(updateMessage.value.duration);
                    break;
                }
                default:
            }
        }
    }
    handleProjectUpdates().catch(reportFatal);
    return hotReloader;
}
