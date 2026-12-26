"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.markDamaged = markDamaged;
exports.removeDamaged = removeDamaged;
const fs = require("fs");
const path = require("path");
const mark = (cacheDirectory) => path.join(cacheDirectory, "damaged");
// The engine can save work that was cut off as it stopped, and then fails with it at every start.
// Only marked here, as the engine still has the files open. True if it was this.
function markDamaged(cacheDirectory, error) {
    if (!/ was canceled$/m.test(String(error && error.message)) || !fs.existsSync(cacheDirectory))
        return false;
    fs.writeFileSync(mark(cacheDirectory), "");
    return true;
}
function removeDamaged(cacheDirectory) {
    if (!fs.existsSync(mark(cacheDirectory)))
        return;
    fs.rmSync(path.join(cacheDirectory, ".cache"), { recursive: true, force: true });
    fs.rmSync(mark(cacheDirectory));
}
