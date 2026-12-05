module.exports = {
  rootDir: '.',
  testRegex: '.*\\.integration\\.ts$',
  transform: { '^.+\\.(t|j)s$': 'ts-jest' },
  testEnvironment: 'node',
};
