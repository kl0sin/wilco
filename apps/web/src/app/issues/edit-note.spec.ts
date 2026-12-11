import { editNote } from './edit-note';

const PIOTR = { id: 'p', name: 'Piotr', image: null };
const MAJA = { id: 'm', name: 'Maja W.', image: null };

describe('editNote (live updates design, "Conflicts")', () => {
  it('says who changed the field and what each way out does', () => {
    expect(editNote('title', { person: PIOTR, client: null })).toBe(
      'Piotr changed the title while you were writing. Enter puts yours in its place; Escape shows theirs.',
    );
    expect(editNote('description', { person: MAJA, client: 'Claude Code' })).toBe(
      'Maja W. changed the description over MCP · Claude Code while you were writing. Save puts yours in its place; Cancel shows theirs.',
    );
  });
});
