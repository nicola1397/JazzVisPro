import { describe, it, expect } from 'vitest'
import { parse, compileScript } from 'vue/compiler-sfc'
import { readFileSync, readdirSync } from 'node:fs'

const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.vue') ? [`${dir}/${e.name}`] : [])

// A name used in a template but never imported or declared builds without a warning and breaks the page
describe('templates', () => {
  it('use only names that their script knows', () => {
    const unknown = walk('src').flatMap(file => {
      const { descriptor } = parse(readFileSync(file, 'utf8'), { filename: file })
      if (!descriptor.scriptSetup) return []
      const { content } = compileScript(descriptor, { id: 'test', inlineTemplate: true })
      return [...new Set([...content.matchAll(/_ctx\.([\w$]+)/g)].map(m => m[1]))].filter(n => !n.startsWith('$')).map(n => `${file}: ${n}`)
    })
    expect(unknown).toEqual([])
  })
})
