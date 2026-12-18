import path from 'node:path'
import {fileURLToPath} from 'node:url'

import {expect} from 'chai'

import {checkGodotVersion} from '@cli/utils/ship/checkGodotVersion.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

describe('checkGodotVersion (ship/checkGodotVersion)', () => {
  const originalCwd = process.cwd()
  let warnings: string[] = []

  const check = (fixture: string, configured?: string) => {
    process.chdir(path.resolve(__dirname, '../../fixtures/godot', fixture))
    checkGodotVersion(configured, (message) => warnings.push(message))
  }

  beforeEach(() => {
    warnings = []
  })

  afterEach(() => {
    process.chdir(originalCwd)
  })

  it('ships any Godot 4 version with no warning when the project does not say which', () => {
    check('v4_no_features', '4.0')
    check('v4_no_features', '4.5')
    check('v4_no_features', '4.5.1')
    expect(warnings).to.deep.equal([])
  })

  it('stops a Godot 4 project set to 3.6 when the project does not say which', () => {
    expect(() => check('v4_no_features', '3.6'))
      .to.throw('This is a Godot 4 project, but this game is set to build with Godot 3.6.')
      .with.property('message')
      .that.matches(/shipthis game details --gameEngineVersion 4\.\d+ --force/)
      .and.not.contains('targets')
  })

  it('stops a major mismatch when the version is known', () => {
    expect(() => check('v4_2', '3.6')).to.throw('Your project.godot targets Godot 4.2')
    expect(() => check('v3_5', '4.2')).to.throw('Your project.godot targets Godot 3.6')
  })

  it('warns for a minor mismatch when the version is known', () => {
    check('v4_2', '4.5')
    expect(warnings).to.have.length(1)
    expect(warnings[0]).to.contain('targets Godot 4.2, but this game builds with Godot 4.5')
  })

  it('does nothing when the versions match, or the game has none', () => {
    check('v4_2', '4.2.1')
    check('v4_2')
    expect(warnings).to.deep.equal([])
  })
})
