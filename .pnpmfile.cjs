// tsup (via its bundled rollup-plugin-dts), typedoc and Astro's tsconfck/zod-to-ts load the
// TypeScript JS API through their `typescript` peer. TypeScript 7 ships only the native compiler
// (its `typescript` package exports no compiler API), so give them the TypeScript 6 API package.
// pnpm `overrides` and `packageExtensions` do not rewrite peer dependencies, hence this hook.
const NEEDS_TS_API = new Set(['tsup', 'typedoc', 'tsconfck', 'zod-to-ts']);
module.exports = {
  hooks: {
    readPackage(pkg) {
      if (NEEDS_TS_API.has(pkg.name)) {
        delete pkg.peerDependencies?.typescript;
        delete pkg.peerDependenciesMeta?.typescript;
        pkg.dependencies = { ...pkg.dependencies, typescript: 'npm:@typescript/typescript6@^6.0.2' };
      }
      return pkg;
    },
  },
};
