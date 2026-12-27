const colorFunction = String.raw`\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|device-cmyk)\(`
const hexColor = String.raw`(?<!url\(["']?[^)]*)#[0-9a-f]{3,8}\b`
const useVariable = 'Define the color as a custom property in :root of index.css and use it with var(--name).'

export default {
  extends: 'stylelint-config-standard',
  ignoreDisables: true,
  rules: {
    'declaration-property-value-disallowed-list': [
      { '/^(?!--)/': [`/${hexColor}/i`, `/${colorFunction}/i`] },
      { message: useVariable },
    ],
    'color-named': ['never', { message: useVariable }],
    'declaration-no-important': [
      true,
      { message: 'Write a more specific selector, or change the order of the rules, instead of !important.' },
    ],
    'no-unknown-custom-properties': [
      true,
      { message: (name) => `${name} does not exist. Define it in :root of index.css, or fix the name.` },
    ],
    'at-rule-disallowed-list': [
      ['import'],
      {
        message:
          'Import a stylesheet of our own in TypeScript. Stylesheets of a package or from a URL are not allowed.',
      },
    ],
    'at-rule-empty-line-before': null,
    'custom-property-empty-line-before': null,
    'declaration-empty-line-before': null,
    'rule-empty-line-before': null,
  },
}
