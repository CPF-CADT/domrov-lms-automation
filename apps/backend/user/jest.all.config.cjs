const { jest } = require('./package.json');

module.exports = {
  ...jest,
  testRegex: ['.*\\.spec\\.ts$', '.*\\.integration\\.ts$'],
};
