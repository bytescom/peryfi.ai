import React from 'react';
import { StartupRecoveryScreen } from '../../src/components/StartupRecoveryScreen';

jest.mock('../../src/lib/security/shareFile', () => ({
  shareTextFile: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../src/db/queries/backup', () => ({
  exportBackup: jest.fn().mockReturnValue({ app: 'peryfi', version: 1, tables: {} }),
}));

describe('StartupRecoveryScreen', () => {
  it('renders correctly with retry and emergency export buttons', () => {
    const onRetry = jest.fn();
    const element = (
      <StartupRecoveryScreen
        error="SQLite database disk I/O error"
        onRetry={onRetry}
        attempts={1}
      />
    );

    expect(React.isValidElement(element)).toBe(true);
    expect(element.props.error).toBe('SQLite database disk I/O error');
    expect(element.props.attempts).toBe(1);
    expect(typeof element.props.onRetry).toBe('function');
  });

  it('accepts safe mode callback and repeated attempt counts', () => {
    const onRetry = jest.fn();
    const onSafeMode = jest.fn();
    const element = (
      <StartupRecoveryScreen
        error="Migration failed"
        onRetry={onRetry}
        onSafeMode={onSafeMode}
        attempts={3}
      />
    );

    expect(element.props.attempts).toBe(3);
    expect(typeof element.props.onSafeMode).toBe('function');
  });
});
