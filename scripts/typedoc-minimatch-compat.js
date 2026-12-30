// TypeDoc 0.28 calls Minimatch#matchOne, which minimatch 11 removed. Restore it
// through the public API. Delete this file, and the direct minimatch
// devDependency, once a stable TypeDoc release supports minimatch 11.
import { Minimatch } from "minimatch";

Minimatch.prototype.matchOne ??= function (file, _pattern, partial) {
  return this.match(file.join("/"), partial);
};
