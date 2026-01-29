# Learnings - GEO B Page

## [2026-01-29] Build Configuration Fix
**Issue**: Tailwind CSS v4 requires `@tailwindcss/postcss` instead of direct `tailwindcss` plugin in PostCSS config.

**Solution**: 
- Install `@tailwindcss/postcss` package
- Update `postcss.config.cjs` to use `'@tailwindcss/postcss': {}` instead of `tailwindcss: {}`

**Result**: Build now succeeds with exit code 0.
