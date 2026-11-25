import { ANNA, PIOTR } from '../session/testing';
import { readShow, rememberShow } from './activity-show';

const ME = ANNA.user.id;
const OTHER = PIOTR.user.id;

describe('the remembered activity filter', () => {
  beforeEach(() => localStorage.clear());

  it('starts at Everything and remembers each person their own choice', () => {
    expect(readShow(ME)).toBe('everything');
    rememberShow(ME, 'comments');
    rememberShow(OTHER, 'changes');
    expect([readShow(ME), readShow(OTHER)]).toEqual(['comments', 'changes']);
    expect(localStorage.getItem(`wilco.activity-show.${ME}`)).toBe('comments');
  });

  it('reads Everything for a stored value that is not one of the three', () => {
    localStorage.setItem(`wilco.activity-show.${ME}`, 'deleted');
    expect(readShow(ME)).toBe('everything');
    localStorage.setItem(`wilco.activity-show.${ME}`, '"comments"');
    expect(readShow(ME)).toBe('everything');
  });

  it('reads Everything and never throws when storage is blocked', () => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(readShow(ME)).toBe('everything');
      expect(() => rememberShow(ME, 'changes')).not.toThrow();
    } finally {
      Storage.prototype.getItem = get;
      Storage.prototype.setItem = set;
    }
  });

  it('reads Everything and stores nothing without a person', () => {
    rememberShow(null, 'comments');
    rememberShow(undefined, 'comments');
    rememberShow('', 'comments');
    expect(localStorage.length).toBe(0);
    expect([readShow(null), readShow(undefined)]).toEqual(['everything', 'everything']);
  });
});
