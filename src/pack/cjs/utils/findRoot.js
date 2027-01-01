"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveRootPath = resolveRootPath;
exports.findRootLockFile = findRootLockFile;
exports.findPackageJson = findPackageJson;
exports.findWorkspacesRoot = findWorkspacesRoot;
exports.findRootDir = findRootDir;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
function resolveRootPath(projectPath, rootPath) {
    const envRootPath = process.env.UTOO_ROOT_PATH;
    return envRootPath
        ? path_1.default.resolve(envRootPath)
        : rootPath || findRootDir(projectPath || process.cwd());
}
// The first of the names that is a file, in `cwd` or the closest folder above it.
function up(names, cwd) {
    for (let dir = path_1.default.resolve(cwd);; dir = path_1.default.dirname(dir)) {
        const found = names.map((name) => path_1.default.join(dir, name))
            .find((file) => fs_1.default.statSync(file, { throwIfNoEntry: false })?.isFile());
        if (found || dir === path_1.default.dirname(dir))
            return found;
    }
}
function findRootLockFile(cwd) {
    return up([
        "pnpm-lock.yaml",
        "package-lock.json",
        "yarn.lock",
        "bun.lock",
        "bun.lockb",
    ], cwd);
}
// compatible with tnpm
function findPackageJson(cwd) {
    return up(["package.json"], cwd);
}
function isWorkspaceRoot(pkgPath) {
    const pkgJson = fs_1.default.readFileSync(pkgPath, "utf-8");
    const pkgJsonContent = JSON.parse(pkgJson);
    return Boolean(pkgJsonContent.workspaces);
}
// refer from: https://github.com/umijs/mako/blob/next/crates/pm/src/helper/workspace.rs#L153
// TODO: 这块逻辑后续跟 utoo-pkg 使用一套方法
function findWorkspacesRoot(cwd) {
    const pkgJson = findPackageJson(cwd);
    if (!pkgJson)
        return cwd;
    const pkgJsonFiles = [pkgJson];
    while (true) {
        const lastPkgJson = pkgJsonFiles[pkgJsonFiles.length - 1];
        const currentDir = path_1.default.dirname(lastPkgJson);
        const parentDir = path_1.default.dirname(currentDir);
        if (parentDir === currentDir)
            break;
        if (isWorkspaceRoot(lastPkgJson))
            break;
        const newPkgJson = findPackageJson(parentDir);
        if (!newPkgJson)
            break;
        pkgJsonFiles.push(newPkgJson);
    }
    return path_1.default.dirname(pkgJsonFiles[pkgJsonFiles.length - 1]);
}
/**
 * Discover the existing project/workspace root for framework configuration.
 * UTOO_ROOT_PATH overrides the bundler's access root, not this directory.
 */
function findRootDir(cwd) {
    const lockFile = findRootLockFile(cwd);
    if (!lockFile)
        return findWorkspacesRoot(cwd);
    const lockFiles = [lockFile];
    while (true) {
        const lastLockFile = lockFiles[lockFiles.length - 1];
        const currentDir = path_1.default.dirname(lastLockFile);
        const parentDir = path_1.default.dirname(currentDir);
        // path.dirname('/')==='/' so if we happen to reach the FS root (as might happen in a container we need to quit to avoid looping forever
        if (parentDir === currentDir)
            break;
        const newLockFile = findRootLockFile(parentDir);
        if (!newLockFile)
            break;
        lockFiles.push(newLockFile);
    }
    return path_1.default.dirname(lockFiles[lockFiles.length - 1]);
}
