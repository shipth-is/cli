import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {expect} from 'chai'
import fg from 'fast-glob'

import {
  DEFAULT_EXCLUDE_GLOBS,
  DEFAULT_PLATFORM_GLOBS,
  LEGACY_DEFAULT_IGNORED_FILES_GLOBS,
  LEGACY_DEFAULT_SHIPPED_FILES_GLOBS,
} from '@cli/constants/config.js'
import {Platform} from '@cli/types'
import {getFinalRuleset} from '@cli/utils/ship/glob.js'

const LEGACY_DEFAULTS_WARNING_MESSAGE =
  'Using legacy default globs - you should upgrade to the new globs. Learn more: https://shipth.is/docs/guides/controlling-uploaded-files'
const LEGACY_UPGRADE_WARNING_MESSAGE =
  'Using legacy custom file selection globs - you should upgrade to the new globs. Learn more: https://shipth.is/docs/guides/controlling-uploaded-files'
const OLD_DEFAULT_EXCLUDE_WARNING_MESSAGE =
  'The default exclude globs in shipthis.json are out of date - using the new defaults. Replace globs.base.exclude in shipthis.json to remove this warning. Learn more: https://shipth.is/docs/guides/controlling-uploaded-files'
const MISSING_GLOBS_WARNING_MESSAGE =
  'No file globs configured in shipthis.json; using defaults. Learn more: https://shipth.is/docs/guides/controlling-uploaded-files'

describe('getFinalRuleset (ship/glob)', () => {
  it('switches to new mode + warns when legacy globs match historical defaults', () => {
    const legacyHistoricalIgnored = ['.git', '.gitignore', 'shipthis.json', 'shipthis-*.zip']

    const projectConfig = {
      shippedFilesGlobs: LEGACY_DEFAULT_SHIPPED_FILES_GLOBS,
      ignoredFilesGlobs: legacyHistoricalIgnored,
    }

    const resolved = getFinalRuleset(projectConfig, [Platform.IOS])

    expect(resolved.warning).to.equal(LEGACY_DEFAULTS_WARNING_MESSAGE)
    // iOS-only new defaults should exclude android folder
    expect(resolved.exclude).to.include('android/**')
    expect(resolved.exclude).to.include('**/.idea/**')
  })

  it('keeps legacy mode and warns when legacy globs are customized, even if `globs` is present', () => {
    const projectConfig = {
      shippedFilesGlobs: ['**/*.ts'],
      ignoredFilesGlobs: ['some/legacy-ignore/**'],
      globs: {
        android: {exclude: [], include: []},
        base: {exclude: [], include: ['**/*']},
        ios: {exclude: ['android/**'], include: []},
      },
    }

    const resolved = getFinalRuleset(projectConfig, [Platform.IOS])

    expect(resolved.warning).to.equal(LEGACY_UPGRADE_WARNING_MESSAGE)
    expect(resolved.include).to.deep.equal(['**/*.ts'])
    expect(resolved.exclude).to.deep.equal(['some/legacy-ignore/**'])
  })

  it('uses the new default excludes when legacy `shippedFilesGlobs` is customized and `ignoredFilesGlobs` is missing', () => {
    const projectConfig = {
      shippedFilesGlobs: ['**/*.ts'],
    }

    const resolved = getFinalRuleset(projectConfig, [Platform.ANDROID])

    expect(resolved.warning).to.equal(LEGACY_UPGRADE_WARNING_MESSAGE)
    expect(resolved.include).to.deep.equal(['**/*.ts'])
    expect(resolved.exclude).to.deep.equal(DEFAULT_EXCLUDE_GLOBS)
  })

  it('in new mode, applies platform cross-excludes only when shipping exactly one platform', () => {
    const projectConfig = {
      shippedFilesGlobs: LEGACY_DEFAULT_SHIPPED_FILES_GLOBS,
      ignoredFilesGlobs: LEGACY_DEFAULT_IGNORED_FILES_GLOBS,
      globs: {
        android: {exclude: ['ios/**'], include: []},
        base: {exclude: [], include: LEGACY_DEFAULT_SHIPPED_FILES_GLOBS},
        ios: {exclude: ['android/**'], include: []},
      },
    }

    const resolved = getFinalRuleset(projectConfig, [Platform.IOS, Platform.ANDROID])

    expect(resolved.warning).to.equal(LEGACY_DEFAULTS_WARNING_MESSAGE)
    expect(resolved.exclude).to.deep.equal([])
  })

  it('does not warn when using new globs', () => {
    const projectConfig = {
      globs: DEFAULT_PLATFORM_GLOBS,
    }

    const resolved = getFinalRuleset(projectConfig, [Platform.IOS, Platform.ANDROID])

    expect(resolved.warning).to.equal(undefined)
    expect(resolved.exclude).to.deep.equal(DEFAULT_PLATFORM_GLOBS.base.exclude)
  })

  it('warns when no globs or legacy fields are provided', () => {
    const projectConfig = {}

    const resolved = getFinalRuleset(projectConfig, [Platform.IOS])

    expect(resolved.warning).to.equal(MISSING_GLOBS_WARNING_MESSAGE)
    expect(resolved.include).to.deep.equal(DEFAULT_PLATFORM_GLOBS.base.include)
    expect(resolved.exclude).to.include.members(DEFAULT_PLATFORM_GLOBS.base.exclude)
    expect(resolved.exclude).to.include('android/**')
  })

  // `game ship --gameId` runs without a shipthis.json, so there is no file to add globs to.
  it('uses the defaults without a warning when there is no shipthis.json', () => {
    const resolved = getFinalRuleset(null, [Platform.IOS])

    expect(resolved.warning).to.equal(undefined)
    expect(resolved.include).to.deep.equal(DEFAULT_PLATFORM_GLOBS.base.include)
    expect(resolved.exclude).to.include.members(DEFAULT_PLATFORM_GLOBS.base.exclude)
    expect(resolved.exclude).to.include('android/**')
  })

  it('merges `base.include` with the active platform `include` when shipping a single platform', () => {
    const projectConfig = {
      globs: {
        android: {exclude: [], include: ['android/extra/**']},
        base: {exclude: [], include: ['**/*.res']},
        ios: {exclude: [], include: ['ios/extra/**']},
      },
    }

    const iosResolved = getFinalRuleset(projectConfig, [Platform.IOS])
    expect(iosResolved.include).to.deep.equal(['**/*.res', 'ios/extra/**'])

    const androidResolved = getFinalRuleset(projectConfig, [Platform.ANDROID])
    expect(androidResolved.include).to.deep.equal(['**/*.res', 'android/extra/**'])

    const bothResolved = getFinalRuleset(projectConfig, [Platform.IOS, Platform.ANDROID])
    expect(bothResolved.include).to.deep.equal(['**/*.res'])
  })

  // `game create`, `game export` and the Android wizard wrote the old default list into shipthis.json.
  it('uses the new excludes and warns when `globs.base.exclude` is the old default list', () => {
    const projectConfig = {
      globs: {
        ...DEFAULT_PLATFORM_GLOBS,
        base: {exclude: LEGACY_DEFAULT_IGNORED_FILES_GLOBS, include: ['**/*']},
        ios: {exclude: ['custom/**'], include: []},
      },
    }

    const resolved = getFinalRuleset(projectConfig, [Platform.IOS])

    expect(resolved.warning).to.equal(OLD_DEFAULT_EXCLUDE_WARNING_MESSAGE)
    expect(resolved.exclude).to.deep.equal([...DEFAULT_EXCLUDE_GLOBS, 'custom/**'])
  })

  it('uses a changed `globs.base.exclude` as it is, with no warning', () => {
    const customExclude = [...LEGACY_DEFAULT_IGNORED_FILES_GLOBS, 'extra/**']
    const projectConfig = {
      globs: {...DEFAULT_PLATFORM_GLOBS, base: {exclude: customExclude, include: ['**/*']}},
    }

    const resolved = getFinalRuleset(projectConfig, [Platform.IOS, Platform.ANDROID])

    expect(resolved.warning).to.equal(undefined)
    expect(resolved.exclude).to.deep.equal(customExclude)
  })

  describe('the default globs on real files', () => {
    let dir: string

    before(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipthis-glob-'))
      const files = [
        '.git/objects/a',
        '.idea/workspace.xml',
        '.vscode/settings.json',
        'sub/.gradle/cache.bin',
        'sub/debug.log',
        'art/sprite.png~',
        'translations/text.en.translation',
        'sub/old.aab',
        'android/release.keystore',
        'sub/.env',
        'android/build/build/intermediates/classes.dex',
        'android/build/dataLib/build/output.bin',
        // Kept
        'android/build/build.gradle',
        'android/build/dataLib/build.gradle',
        'addons/tool/build/output.txt',
        'data_tables/items.json',
        'game_data/items.json',
        'levels/data_enemies/items.json',
        'project.godot',
      ]
      for (const file of files) {
        fs.mkdirSync(path.dirname(path.join(dir, file)), {recursive: true})
        fs.writeFileSync(path.join(dir, file), '')
      }
    })

    after(() => {
      fs.rmSync(dir, {force: true, recursive: true})
    })

    it('keeps the Android build template and drops build intermediates, IDE, temp and secret files', async () => {
      const {exclude, include} = getFinalRuleset({globs: DEFAULT_PLATFORM_GLOBS}, [Platform.ANDROID])

      // The same options as getFilesToShip, with cwd
      const files = await fg(include, {cwd: dir, dot: true, ignore: exclude})

      expect(files.sort()).to.deep.equal([
        'addons/tool/build/output.txt',
        'android/build/build.gradle',
        'android/build/dataLib/build.gradle',
        'data_tables/items.json',
        'game_data/items.json',
        'levels/data_enemies/items.json',
        'project.godot',
      ])
    })
  })
})
