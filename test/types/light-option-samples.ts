// Puts the light option sample tables in the type-checked contract suite: their
// `satisfies Samples<Opts>` checks fail when a light option type gains a key without a sample.
// The samples are exercised at run time by src/impl/light-strict-sync.test.ts.
export * as LightOptionSamples from '../support/light-option-samples.js';
