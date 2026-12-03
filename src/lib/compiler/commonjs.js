import { parse } from 'acorn'
import { walk } from 'estree-walker'

// Convert package entry points that expose CommonJS exports to modules for Rollup.
export default {
  name: 'primo-commonjs',
  transform(source, id) {
    if (!/^https?:/.test(id) || id.endsWith('.svelte')) return
    const code = source.replace(/\bprocess\.env\.NODE_ENV\b/g, '"production"')
    if (!/\b(require|module\.exports|exports\.)\b/.test(code)) return code === source ? null : code
    let ast
    try {
      ast = parse(code, { ecmaVersion: 'latest', allowHashBang: true })
    } catch {
      return code === source ? null : code
    }

    const requires = new Set()
    const exports = new Set()
    walk(ast, {
      enter(node) {
        if (node.type === 'CallExpression' && node.callee.name === 'require' && node.arguments.length === 1) {
          const [specifier] = node.arguments
          if (specifier.type === 'Literal' && typeof specifier.value === 'string') requires.add(specifier.value)
        }
        if (node.type !== 'AssignmentExpression' || node.left.type !== 'MemberExpression') return
        const { object, property, computed } = node.left
        if (object.name === 'exports' && !computed && property.name !== 'default') exports.add(property.name)
      }
    })
    const imports = [...requires].map((name, i) => `import * as p${i} from ${JSON.stringify(name)};`).join('\n')
    const cases = [...requires].map((name, i) => `case ${JSON.stringify(name)}: return p${i}.default ?? p${i};`).join('\n')
    const named = [...exports].map((name, i) =>
      `const exported${i} = module.exports[${JSON.stringify(name)}]; export { exported${i} as ${name} };`
    ).join('\n')
    return `${imports}
      const exports = {}; const module = { exports };
      function require(name) { switch (name) { ${cases} default: throw new Error('Unsupported require: ' + name); } }
      (function (require, module, exports) { ${code.replace(/^#![^\n]*\n/, '')}\n })(require, module, exports);
      export default module.exports;
      ${named}`
  }
}
