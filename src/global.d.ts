// TypeScript 6 requires an explicit module declaration even for side-effect-only
// CSS imports (e.g. `import "./globals.css"`) -- Next.js's bundled types only
// declare `*.module.css` (CSS Modules), not plain global stylesheets.
declare module '*.css';
