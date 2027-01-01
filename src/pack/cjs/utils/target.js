"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isNodeTarget = isNodeTarget;
// A Browserslist query whose first entry is Node, such as `node 22`.
function isNodeTarget(target) {
    return /^(current |maintained )?node\b/.test(target?.split(",")[0].trim() ?? "");
}
