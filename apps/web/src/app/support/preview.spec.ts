import { clearPreview, previewHeader, readPreview } from './preview';

const NORTHWIND = '019aa0c0-0000-7000-8000-00000000c001';
const LENA = '019aa0c0-0000-7000-8000-00000000c101';

describe('the preview of a tab', () => {
  afterEach(() => sessionStorage.clear());
  it('is read from the address it opened, and kept for the tab', () => {
    expect(readPreview(`/support?preview=${NORTHWIND}&person=${LENA}`)).toEqual({
      company: NORTHWIND,
      person: LENA,
    });
    // A link inside the portal names nothing: the tab is still in the preview, and so after a reload.
    expect(readPreview('/support/requests/14')).toEqual({ company: NORTHWIND, person: LENA });
    expect(previewHeader({ company: NORTHWIND, person: LENA })).toBe(`${NORTHWIND}:${LENA}`);
    expect(previewHeader({ company: NORTHWIND, person: null })).toBe(NORTHWIND);
  });
  it('is none without one, for a malformed company, and once cleared ("Back to wilco")', () => {
    expect(readPreview('/support')).toBeNull();
    expect(readPreview('/support?preview=northwind')).toBeNull();
    expect(readPreview(`/support?preview=${NORTHWIND}&person=lena`)).toEqual({
      company: NORTHWIND,
      person: null,
    });
    clearPreview();
    expect(readPreview('/support')).toBeNull();
  });
});
