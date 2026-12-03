const compilers = {}
const waiting = { html: new Set(), css: new Set() }

async function process(language, raw) {
  if (!compilers[language]) {
    const registered = await new Promise((resolve) => {
      function ready() {
        clearTimeout(timeout)
        resolve(true)
      }
      const timeout = setTimeout(() => {
        waiting[language].delete(ready)
        resolve(false)
      }, 10_000)
      waiting[language].add(ready)
    })
    if (!registered) return { error: 'The preview compiler did not start.' }
  }
  return compilers[language](raw)
}

export const processors = {
  html: (raw) => process('html', raw),
  css: (raw) => process('css', raw),
  js: async (raw) => raw
}

export function registerProcessors(fns) {
  for (const [language, compiler] of Object.entries(fns)) {
    compilers[language] = compiler
    for (const notify of waiting[language] || []) notify()
    waiting[language]?.clear()
  }
}
