/**
 * type-git/lfs - Git LFS commands.
 *
 * ```typescript
 * import * as git from 'type-git';
 * import * as lfs from 'type-git/lfs';
 *
 * const repo = await git.openRepo(ctx, '/path/to/repo');
 * await lfs.lfsPull(repo);
 * ```
 *
 * `setLfsMode` stays in the main entry because it changes how `switch`, `restore`, `reset`,
 * `merge`, `pull` and `rebase` treat LFS files.
 */

export {
  lfsPreDownload,
  lfsPreDownloadEx,
  lfsPreUpload,
  lfsPreUploadEx,
} from '../functions/extended/lfs.js';
export { globalLfsInstall, globalLfsUninstall } from '../functions/git/lfs.js';
export {
  lfsCheckout,
  lfsEnv,
  lfsFetch,
  lfsInstall,
  lfsLock,
  lfsLocks,
  lfsLsFiles,
  lfsMigrateExport,
  lfsMigrateImport,
  lfsMigrateInfo,
  lfsPrune,
  lfsPull,
  lfsPush,
  lfsStatus,
  lfsTrack,
  lfsTrackList,
  lfsUninstall,
  lfsUnlock,
  lfsUntrack,
  lfsVersion,
} from '../functions/lfs.js';
