import { verificationChanges } from '../../src/admin/sellers.service';

describe('verificationChanges — only what actually changed is announced', () => {
  it('re-saving unchanged flags announces nothing', () => {
    const before = { identityVerified: true, addressVerified: true, fssaiVerified: false };
    expect(verificationChanges(before, { identityVerified: true, addressVerified: true, fssaiVerified: false })).toEqual({
      granted: [],
      revoked: [],
    });
  });

  it('a newly ticked box is the only grant', () => {
    const before = { identityVerified: true, addressVerified: false, fssaiVerified: false };
    expect(verificationChanges(before, { identityVerified: true, addressVerified: true })).toEqual({
      granted: ['address'],
      revoked: [],
    });
  });

  it('withdrawing a held badge is a revoke; "false" on one never held is not', () => {
    const before = { identityVerified: true, addressVerified: false, fssaiVerified: false };
    expect(verificationChanges(before, { identityVerified: false, fssaiVerified: false })).toEqual({
      granted: [],
      revoked: ['identity'],
    });
  });

  it('no profile yet means nothing was held', () => {
    expect(verificationChanges(null, { fssaiVerified: true, addressVerified: false })).toEqual({
      granted: ['FSSAI licence'],
      revoked: [],
    });
  });
});
