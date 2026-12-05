import { isAdhocCallKey } from './call-invitees.constants';
import { startAdhocCallSchema } from './call-invitees.schemas';

describe('startAdhocCallSchema', () => {
  it('exige au moins deux amis', () => {
    expect(startAdhocCallSchema.safeParse({ friendIds: ['a'] }).success).toBe(
      false,
    );
    expect(
      startAdhocCallSchema.safeParse({ friendIds: ['a', 'b'] }).success,
    ).toBe(true);
  });

  it('refuse les champs inconnus', () => {
    expect(
      startAdhocCallSchema.safeParse({
        friendIds: ['a', 'b'],
        groupId: 'x',
      }).success,
    ).toBe(false);
  });
});

describe('isAdhocCallKey', () => {
  it('reconnaît les salles éphémères', () => {
    expect(isAdhocCallKey('adhoc:abc')).toBe(true);
    expect(isAdhocCallKey('direct:a:b')).toBe(false);
  });
});
