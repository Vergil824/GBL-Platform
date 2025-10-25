const path = require('path');

const projectRoot = path.resolve(__dirname, '..', '..');
const istanbulPlugin = require.resolve('babel-plugin-istanbul');
const presetEnv = require.resolve('@babel/preset-env');
const presetReact = require.resolve('@babel/preset-react');
const presetTypescript = require.resolve('@babel/preset-typescript');
const transformViteMetaEnv = require.resolve('babel-plugin-transform-vite-meta-env');

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'jsdom',
  roots: [
    '<rootDir>/unit_test',
    '<rootDir>/../../frontend/src',
  ],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleDirectories: [
    'node_modules',
    '<rootDir>/../../frontend/node_modules',
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/../../frontend/src/$1',
    '\\.(css|less|scss|sass)$': 'identity-obj-proxy',
  },
  transform: {
    '^.+\\.[tj]sx?$': [
      'babel-jest',
      {
        cwd: projectRoot,
        presets: [
          [
            presetEnv,
            {
              targets: { node: 'current' },
            },
          ],
          [
            presetReact,
            {
              runtime: 'automatic',
            },
          ],
          presetTypescript,
        ],
        plugins: [
          // Replace Vite import.meta.env.* usages during tests
          [transformViteMetaEnv, { env: { BASE_URL: '/' } }, 'vite-meta-env'],
          [istanbulPlugin, { cwd: projectRoot, exclude: ['**/tests/frontend_test/**'] }, 'istanbul'],
        ],
      },
    ],
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(marked)/)'
  ],
  collectCoverage: true,
  collectCoverageFrom: [
    '<rootDir>/../../frontend/src/**/*.{ts,tsx}',
    '!<rootDir>/../../frontend/src/**/*.d.ts',
    '!<rootDir>/../../frontend/src/**/__tests__/**',
    '!<rootDir>/../../frontend/src/**/?(*.)+(spec|test).[tj]s?(x)',
    '!<rootDir>/unit_test/**/*',
  ],
  coveragePathIgnorePatterns: [
    '<rootDir>/jest.setup.ts',
    '<rootDir>/unit_test/',
    '<rootDir>/../../frontend/src/components/ui/**',
  ],
  coverageDirectory: '<rootDir>/../reports/frontend_unit',
  coverageProvider: 'babel',
  coverageReporters: [
    ['text', { includeReportedFiles: false }],
    'text-summary',
    'lcov',
    'html',
  ],
  testMatch: ['**/*_unit_test.tsx'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
};
