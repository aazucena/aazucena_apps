// @aazucena/config is not a declared dependency: the Dockerfile installs this service on its own
// with a frozen lockfile and never lints. It resolves through the workspace hoist (.npmrc).
import { baseConfig } from '@aazucena/config/eslint/base.js';

/** @type {import("eslint").Linter.Config[]} */
export default [...baseConfig];
