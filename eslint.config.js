const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');
module.exports = defineConfig([expo, { ignores: ['archive/**','dist/**','android/**','ios/**','.data-cache/**','src/data/generated/**'] }]);
