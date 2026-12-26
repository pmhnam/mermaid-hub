import { emailOf, networkOf } from './auth-throttle.js';

describe('sign-in limits', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:aaaa::1', '2001:db8:1:2'],
    ['2001:0db8:0001:0002:bbbb:cccc:dddd:eeee', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
    [undefined, 'unknown'],
  ])('counts %s as %s', (ip, network) => {
    expect(networkOf(ip)).toBe(network);
  });

  it('counts spellings of one email together and ignores malformed bodies', () => {
    expect(emailOf({ body: { email: ' User@Example.test ' } })).toBe(
      'user@example.test',
    );
    expect(emailOf({ body: { email: ['a'] } })).toBe('');
    expect(emailOf({})).toBe('');
  });
});
