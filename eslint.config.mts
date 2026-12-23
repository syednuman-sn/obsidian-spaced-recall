import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'coverage',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	// Stricter than the recommended preset, to match the community plugin
	// review guidelines. Lint runs with --max-warnings 0 so warnings fail CI.
	{
		files: ['src/**/*.ts'],
		rules: {
			// Never ship default hotkeys; users assign their own.
			'obsidianmd/commands/no-default-hotkeys': 'error',
			// Build DOM with createEl/setText, never raw HTML strings.
			'no-restricted-properties': [
				'error',
				{ property: 'innerHTML', message: 'Use createEl/createDiv/setText instead of innerHTML.' },
				{ property: 'outerHTML', message: 'Use createEl/createDiv/setText instead of outerHTML.' },
				{ property: 'insertAdjacentHTML', message: 'Use createEl/createDiv instead of insertAdjacentHTML.' },
			],
			'no-restricted-syntax': [
				'error',
				{
					selector: "CallExpression[callee.property.name='addEventListener']",
					message: 'Use this.registerDomEvent (or a Component) so listeners are removed on unload.',
				},
				{
					selector: "CallExpression[callee.name=/^set(Interval|Timeout)$/]",
					message: 'Use window.setInterval wrapped in this.registerInterval, or window.setTimeout with cleanup.',
				},
			],
			'no-console': ['error', { allow: ['warn', 'error', 'debug'] }],
			// getSettingDefinitions() is Obsidian 1.13 API and is not in the installed
			// obsidian typings yet; revisit when they include it.
			'obsidianmd/settings-tab/prefer-setting-definitions': 'off',
			// "IDs" is the plural of the acronym ID, not a capitalized word.
			'obsidianmd/ui/sentence-case': ['warn', { enforceCamelCaseLower: true, ignoreWords: ['IDs'] }],
			'@typescript-eslint/no-floating-promises': 'error',
		},
	},
	// Tests and tool config run in Node, never in Obsidian.
	{
		files: ['tests/**/*.ts', 'vitest.config.ts'],
		rules: {
			'obsidianmd/no-nodejs-modules': 'off',
			// Tests run in Node with fixed fake paths, not in an Obsidian window.
			'obsidianmd/hardcoded-config-path': 'off',
			'obsidianmd/prefer-window-timers': 'off',
			'obsidianmd/no-global-this': 'off',
		},
	},
);
