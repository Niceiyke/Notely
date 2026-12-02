import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSearchRegExp,
  countMatches,
  findMatches,
  nextMatchIndex,
  prevMatchIndex,
  replaceAllWithOptions,
  replaceOneWithOptions,
  type SearchOptions,
} from '../src/lib/search.ts'

const CI: SearchOptions = { caseSensitive: false, regex: false, wholeWord: false }
const CS: SearchOptions = { caseSensitive: true, regex: false, wholeWord: false }
const RE: SearchOptions = { caseSensitive: false, regex: true, wholeWord: false }
const WW: SearchOptions = { caseSensitive: false, regex: false, wholeWord: true }

describe('search engine', () => {
  it('toggles case sensitivity', () => {
    const content = 'Hello hello HELLO'
    assert.equal(countMatches(content, 'hello', CI), 3)
    assert.equal(countMatches(content, 'hello', CS), 1)
    assert.deepEqual(
      findMatches(content, 'Hello', CS).map((m) => m.from),
      [0],
    )
  })

  it('supports regex with safe invalid handling', () => {
    const content = 'ab12 cd34 ef'
    const matches = findMatches(content, '[a-z]+\\d+', RE)
    assert.equal(matches.length, 2)
    assert.equal(matches[0].text, 'ab12')
    assert.equal(buildSearchRegExp('([unclosed', RE), null)
    assert.deepEqual(findMatches(content, '([unclosed', RE), [])
    assert.equal(countMatches(content, '([unclosed', RE), 0)
  })

  it('supports whole-word matching', () => {
    const content = 'cat cats catty cat'
    const matches = findMatches(content, 'cat', WW)
    assert.deepEqual(
      matches.map((m) => [m.from, m.to]),
      [
        [0, 3],
        [15, 18],
      ],
    )
    assert.equal(countMatches(content, 'cat', { ...WW, caseSensitive: true }), 2)
  })

  it('navigates next/previous with wrap', () => {
    const content = 'aa bb aa bb aa'
    const matches = findMatches(content, 'aa', CI)
    assert.equal(matches.length, 3)
    assert.equal(nextMatchIndex(matches, 0), 0)
    assert.equal(nextMatchIndex(matches, 1), 1)
    assert.equal(nextMatchIndex(matches, 100), 0)
    assert.equal(prevMatchIndex(matches, 100), 2)
    assert.equal(prevMatchIndex(matches, 0), 2)
    assert.equal(nextMatchIndex([], 0), -1)
    assert.equal(prevMatchIndex([], 0), -1)
  })

  it('replace-one respects options', () => {
    const content = 'Hello hello HELLO'
    const matches = findMatches(content, 'hello', CI)
    assert.equal(matches.length, 3)
    const { text, replaced } = replaceOneWithOptions(content, 'hello', 'hi', CI, 1)
    assert.equal(replaced, true)
    assert.equal(text, 'Hello hi HELLO')
    const csOnly = replaceOneWithOptions(content, 'hello', 'hi', CS, 0)
    assert.equal(csOnly.text, 'Hello hi HELLO')
  })

  it('replace-all respects options and reports count', () => {
    const content = 'cat cats catty cat'
    const { text, count } = replaceAllWithOptions(content, 'cat', 'dog', WW)
    assert.equal(count, 2)
    assert.equal(text, 'dog cats catty dog')
    const ci = replaceAllWithOptions('Hello hello HELLO', 'hello', 'hi', CI)
    assert.equal(ci.count, 3)
    assert.equal(ci.text, 'hi hi hi')
  })
})
