const testCode = '^src/test/|[.]test[.]tsx?$'

export default {
  forbidden: [
    {
      name: 'api-only-through-index',
      severity: 'error',
      comment: "src/api/index.ts is the public API of src/api. Import from '../api' and export what you need there.",
      from: { path: '^src/', pathNot: '^src/api/' },
      to: { path: '^src/api/', pathNot: '^src/api/index[.]ts$' },
    },
    {
      name: 'one-http-client',
      severity: 'error',
      comment:
        'Only src/api/client.ts knows openapi-fetch and the generated schema. Use `client`, `unwrap` and `Schemas` from it.',
      from: { path: '^src/', pathNot: '^src/api/client[.]ts$' },
      to: { path: ['(^|/)node_modules/openapi-fetch/', '^src/api/schema[.]d[.]ts$'] },
    },
    {
      name: 'api-knows-no-ui',
      severity: 'error',
      comment:
        'src/api only talks to the backend. Pass what it needs as an argument, or move the shared code into src/api.',
      from: { path: '^src/api/' },
      to: { path: '^src/', pathNot: '^src/(api|test)/' },
    },
    {
      name: 'pages-are-independent',
      severity: 'error',
      comment:
        'A page does not import another page. Move the shared part to src/components, or to a module in src such as navigation.ts.',
      from: { path: '^src/pages/(.+?)([.]test)?[.]tsx?$' },
      to: { path: '^src/pages/', pathNot: '^src/pages/$1[.]' },
    },
    {
      name: 'components-know-no-pages',
      severity: 'error',
      comment: 'A component is reusable, so it knows no page and not the app. Pass data and callbacks as props.',
      from: { path: '^src/components/' },
      to: { path: '^src/(pages/|App[.]|main[.])' },
    },
    {
      name: 'no-cycles',
      severity: 'error',
      comment: 'These modules import each other. Move the shared part to a module that both import.',
      from: { path: '^src/' },
      to: { circular: true },
    },
    {
      name: 'no-test-code-in-production',
      severity: 'error',
      comment: 'Production code does not use test code. Move what both need out of src/test and the *.test files.',
      from: { path: '^src/', pathNot: testCode },
      to: { path: testCode },
    },
    {
      name: 'no-dev-dependencies-in-production',
      severity: 'error',
      comment:
        'This package is a devDependency, so it is not part of the app. Use a runtime dependency or write it yourself.',
      from: { path: '^src/', pathNot: testCode },
      to: { dependencyTypes: ['npm-dev'] },
    },
    {
      name: 'approved-packages',
      severity: 'error',
      comment:
        'Every runtime package needs approval, and a UI library is not allowed. Solve it with the approved packages, or ask the user before you extend this list.',
      from: { path: '^src/', pathNot: testCode },
      to: { path: '(^|/)node_modules/', pathNot: '(^|/)node_modules/(react|react-dom|react-router|openapi-fetch)/' },
    },
    {
      name: 'no-unresolvable',
      severity: 'error',
      comment: 'This import does not exist. Fix the path, or run `npm run generate` when it is src/api/schema.d.ts.',
      from: { path: '^src/' },
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.app.json' },
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'browser', 'types', 'default'] },
  },
}
