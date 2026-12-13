import { OwnChanges } from './own-changes';

describe('OwnChanges', () => {
  it('names to a read the changes on their way and those saved after it began, oldest first', () => {
    const own = new OwnChanges<string>();
    own.saved('before');
    const mark = own.mark();
    own.add('on its way');
    own.saved('after');
    expect(own.since(mark)).toEqual(['on its way', 'after']);
  });

  it('forgets a change once a read that began after its save answers, and keeps one still on its way', () => {
    const own = new OwnChanges<string>();
    own.add('slow');
    own.saved('quick');
    expect(own.since(own.mark())).toEqual(['slow']);
    own.saved('slow');
    expect(own.since(own.mark())).toEqual([]);
  });

  it('names to a read of a part what it cannot hold yet, forgetting nothing for the other reads', () => {
    const own = new OwnChanges<string>();
    const older = own.mark();
    own.saved('added');
    expect(own.after(own.mark())).toEqual([]);
    expect(own.since(older)).toEqual(['added']);
  });

  it('drops a refused change', () => {
    const own = new OwnChanges<string>();
    const mark = own.mark();
    own.add('refused');
    own.add('kept');
    own.drop('refused');
    expect(own.since(mark)).toEqual(['kept']);
  });
});
