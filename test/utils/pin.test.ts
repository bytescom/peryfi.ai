import { hashPin, lockDelayMs, pinMatches } from '../../src/utils/pin';
import { fromHex } from '../../src/utils/bytes';

describe('pin', () => {
  it('keeps the same hash for the same salt and changes with the salt', () => {
    const salt = fromHex('00112233445566778899aabbccddeeff');
    const other = fromHex('ffeeddccbbaa99887766554433221100');
    const hash = hashPin('1234', salt, 3);
    expect(hashPin('1234', salt, 3)).toBe(hash);
    expect(hashPin('1234', other, 3)).not.toBe(hash);
    expect(pinMatches('1234', '00112233445566778899aabbccddeeff', hash, 3)).toBe(true);
    expect(pinMatches('9999', '00112233445566778899aabbccddeeff', hash, 3)).toBe(false);
  });

  it('waits longer after repeated misses', () => {
    expect(lockDelayMs(1)).toBe(0);
    expect(lockDelayMs(2)).toBe(0);
    expect(lockDelayMs(3)).toBe(15_000);
    expect(lockDelayMs(4)).toBe(30_000);
    expect(lockDelayMs(5)).toBe(60_000);
    expect(lockDelayMs(8)).toBe(60_000);
  });
});
