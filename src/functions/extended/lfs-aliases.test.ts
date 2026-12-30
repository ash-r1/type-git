import { describe, expect, it } from 'vitest';
import * as lfs from '../../lfs/index.js';

describe('deprecated LFS names', () => {
  it('are the extended functions under their old names', () => {
    expect(lfs.lfsPreUpload).toBe(lfs.lfsPreUploadEx);
    expect(lfs.lfsPreDownload).toBe(lfs.lfsPreDownloadEx);
  });
});
