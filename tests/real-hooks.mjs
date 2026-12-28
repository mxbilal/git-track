import { registerHooks } from 'node:module'
// Lets plain Node run the TypeScript sources, whose imports have no file ending.
registerHooks({
  resolve(specifier, context, next) {
    return next(/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context)
  }
})
