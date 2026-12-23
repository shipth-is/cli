import {expect} from 'chai'

import {generatePackageName} from '../../src/utils/index.js'
import {isValidAndroidPackageName, isValidIosBundleId} from '../../src/utils/validation.js'

describe('generatePackageName', () => {
  it('keeps the existing result for names that were already valid', () => {
    expect(generatePackageName('Dodge the Creeps')).to.equal('com.dodge.the.creeps')
    expect(generatePackageName('My_Game-v2')).to.equal('com.my.game.v2')
    expect(generatePackageName('  Space   Invaders!! ')).to.equal('com.space.invaders')
  })

  // Game names from issue #332
  const fromIssue: [string, string][] = [
    ['Game 2', 'com.game2'],
    ['2048', 'com.app2048'],
    ['dev plugin review 5.4 control', 'com.dev.plugin.review54.control'],
  ]

  for (const [gameName, expected] of fromIssue) {
    it(`turns "${gameName}" into a valid package name`, () => {
      const generated = generatePackageName(gameName)
      expect(generated).to.equal(expected)
      expect(isValidAndroidPackageName(generated!)).to.equal(true)
      expect(isValidIosBundleId(generated!)).to.equal(true)
    })
  }

  it('returns a name accepted by Google Play and Apple for tricky game names', () => {
    const gameNames = [
      'Game 2',
      '2048',
      '9',
      'dev plugin review 5.4 control',
      'v5.4.control',
      'My Game 2.0',
      'Half-Life 3',
      '2000 - 2026',
      'a.1.2.3.b',
      'Game² 2',
      '!! Game 2 !!',
    ]

    for (const gameName of gameNames) {
      const generated = generatePackageName(gameName)
      expect(generated, `"${gameName}" should produce a name`).to.be.a('string')
      expect(isValidAndroidPackageName(generated!), `"${gameName}" -> "${generated}"`).to.equal(true)
      expect(isValidIosBundleId(generated!), `"${gameName}" -> "${generated}"`).to.equal(true)
    }
  })

  it('returns null when the game name has no letters or digits', () => {
    expect(generatePackageName('')).to.equal(null)
    expect(generatePackageName('  -_!!! ')).to.equal(null)
  })
})
