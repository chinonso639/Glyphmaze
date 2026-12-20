// Lets node --experimental-strip-types load src/ files, which import each other
// without the .ts extension (Metro/TypeScript style). Usage: node --import ./scripts/ts-resolve.mjs ...
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  try { return await next(spec, ctx); }
  catch (e) {
    if ((spec.startsWith('./') || spec.startsWith('../')) && !/\\.[mc]?[jt]sx?$/.test(spec)) return next(spec + '.ts', ctx);
    throw e;
  }
}`));
