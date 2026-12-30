import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

import {expect} from 'chai'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

import {parseEntitlementsAdditional} from '../../src/apple/entitlements.js'
import {CapabilityType} from '../../src/apple/expo.js'
import {SUPPORTED_GODOT_VERSIONS} from '../../src/constants/godot.js'
import {Platform} from '../../src/types/index.js'
import {
  detectGodotVersion,
  getGodotAndroidPackageName,
  getGodotAppleBundleIdentifier,
  getGodotProjectCapabilities,
  getGodotPushNotificationsWarning,
  getGodotVersion,
  getGodotVersionDrift,
  getPushNotificationsWarning,
  readGodotVersion,
} from '../../src/utils/godot.js'
import {getSuggestedAndroidPackageName, getSuggestedIosBundleId} from '../../src/utils/index.js'

describe('getGodotProjectCapabilities', () => {
  it('returns PUSH_NOTIFICATIONS when entitlements/push_notifications is Production', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {'entitlements/push_notifications': 'Production'},
    })
    expect(caps).to.include(CapabilityType.PUSH_NOTIFICATIONS)
  })

  it('returns PUSH_NOTIFICATIONS when entitlements/push_notifications is Development', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {'entitlements/push_notifications': 'Development'},
    })
    expect(caps).to.include(CapabilityType.PUSH_NOTIFICATIONS)
  })

  it('does not include PUSH_NOTIFICATIONS when entitlements/push_notifications is Disabled', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {'entitlements/push_notifications': 'Disabled'},
    })
    expect(caps).not.to.include(CapabilityType.PUSH_NOTIFICATIONS)
  })

  it('returns PUSH_NOTIFICATIONS when legacy capabilities/push_notifications is true', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {'capabilities/push_notifications': true},
    })
    expect(caps).to.include(CapabilityType.PUSH_NOTIFICATIONS)
  })

  for (const value of ['', 'Unknown', 'disabled', ' Production ']) {
    it(`returns PUSH_NOTIFICATIONS when entitlements/push_notifications is ${JSON.stringify(value)}`, async () => {
      const caps = await getGodotProjectCapabilities(Platform.IOS, {
        options: {'entitlements/push_notifications': value},
      })
      expect(caps).to.include(CapabilityType.PUSH_NOTIFICATIONS)
    })
  }

  it('does not include PUSH_NOTIFICATIONS when entitlements/push_notifications is missing', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {'capabilities/push_notifications': false},
    })
    expect(caps).not.to.include(CapabilityType.PUSH_NOTIFICATIONS)
  })

  it('does not include PUSH_NOTIFICATIONS when Disabled overrides legacy push', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/push_notifications': 'Disabled',
        'capabilities/push_notifications': true,
      },
    })
    expect(caps).not.to.include(CapabilityType.PUSH_NOTIFICATIONS)
  })

  it('returns INCREASED_MEMORY_LIMIT and GAME_CENTER when enabled', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/increased_memory_limit': true,
        'entitlements/game_center': true,
      },
    })
    expect(caps).to.include(CapabilityType.INCREASED_MEMORY_LIMIT)
    expect(caps).to.include(CapabilityType.GAME_CENTER)
  })

  it('returns ACCESS_WIFI when capabilities/access_wifi is true', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {'capabilities/access_wifi': true},
    })
    expect(caps).to.include(CapabilityType.ACCESS_WIFI)
  })

  it('includes PUSH_NOTIFICATIONS only once when both push keys are set', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/push_notifications': 'Production',
        'capabilities/push_notifications': true,
      },
    })
    const pushCount = caps.filter((c) => c === CapabilityType.PUSH_NOTIFICATIONS).length
    expect(pushCount).to.equal(1)
  })

  it('includes APPLE_ID_AUTH when entitlements/additional contains com.apple.developer.applesignin', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/additional': `<key>com.apple.developer.applesignin</key>
<array>
    <string>Default</string>
</array>`,
      },
    })
    expect(caps).to.include(CapabilityType.APPLE_ID_AUTH)
  })

  it('includes HEALTH_KIT when entitlements/additional contains com.apple.developer.healthkit', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/additional': '<key>com.apple.developer.healthkit</key><true/>',
      },
    })
    expect(caps).to.include(CapabilityType.HEALTH_KIT)
  })

  it('includes HOME_KIT when entitlements/additional contains com.apple.developer.homekit', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/additional': '<key>com.apple.developer.homekit</key><true/>',
      },
    })
    expect(caps).to.include(CapabilityType.HOME_KIT)
  })

  it('includes APP_GROUP when entitlements/additional contains com.apple.security.application-groups', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/additional':
          '<key>com.apple.security.application-groups</key><array><string>group.com.example.app</string></array>',
      },
    })
    expect(caps).to.include(CapabilityType.APP_GROUP)
  })

  it('includes ASSOCIATED_DOMAINS when entitlements/additional contains com.apple.developer.associated-domains', async () => {
    const caps = await getGodotProjectCapabilities(Platform.IOS, {
      options: {
        'entitlements/additional':
          '<key>com.apple.developer.associated-domains</key><array><string>applinks:example.com</string></array>',
      },
    })
    expect(caps).to.include(CapabilityType.ASSOCIATED_DOMAINS)
  })
})

describe('getPushNotificationsWarning', () => {
  it('returns undefined when entitlements/push_notifications is missing', () => {
    expect(getPushNotificationsWarning({})).to.equal(undefined)
    expect(getPushNotificationsWarning({'capabilities/push_notifications': true})).to.equal(undefined)
  })

  for (const value of ['Disabled', 'Production', 'Development']) {
    it(`returns undefined when entitlements/push_notifications is ${value}`, () => {
      expect(getPushNotificationsWarning({'entitlements/push_notifications': value})).to.equal(undefined)
    })
  }

  it('warns when entitlements/push_notifications is blank', () => {
    const warning = getPushNotificationsWarning({'entitlements/push_notifications': ''})
    expect(warning).to.include('`entitlements/push_notifications` is blank in export_presets.cfg.')
    expect(warning).to.include('Godot treats this as on')
    expect(warning).to.include('Set it to `Disabled` or `Production`.')
  })

  for (const value of ['Unknown', 'disabled', 'Production ']) {
    it(`warns when entitlements/push_notifications is ${value}`, () => {
      const warning = getPushNotificationsWarning({'entitlements/push_notifications': value})
      expect(warning).to.include(`\`entitlements/push_notifications\` is set to ${JSON.stringify(value)}`)
      expect(warning).to.include('Godot treats this as on')
      expect(warning).to.include('Set it to `Disabled`, `Production` or `Development`.')
    })
  }
})

describe('getGodotPushNotificationsWarning', () => {
  const originalCwd = process.cwd()
  const projectFixture = path.resolve(__dirname, '../fixtures/godot/v4_2_export')
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipthis-godot-push-'))
    fs.copyFileSync(path.join(projectFixture, 'project.godot'), path.join(tempDir, 'project.godot'))
    process.chdir(tempDir)
  })

  afterEach(() => {
    process.chdir(originalCwd)
    fs.rmSync(tempDir, {force: true, recursive: true})
  })

  function writePreset(extraOptions: string) {
    const presets = fs
      .readFileSync(path.join(projectFixture, 'export_presets.cfg'), 'utf8')
      .replace('[preset.1.options]\n', `[preset.1.options]\n${extraOptions}\n`)
    fs.writeFileSync(path.join(tempDir, 'export_presets.cfg'), presets)
  }

  it('returns undefined when there is no export_presets.cfg', async () => {
    expect(await getGodotPushNotificationsWarning()).to.equal(undefined)
  })

  it('returns undefined when the iOS preset has a valid push setting', async () => {
    writePreset('entitlements/push_notifications="Production"')
    expect(await getGodotPushNotificationsWarning()).to.equal(undefined)
  })

  it('warns about a blank push setting in the iOS preset', async () => {
    writePreset('entitlements/push_notifications=""')
    expect(await getGodotPushNotificationsWarning()).to.include('is blank in export_presets.cfg')
  })

  it('warns about an unknown push setting in the iOS preset', async () => {
    writePreset('entitlements/push_notifications="Unknown"')
    expect(await getGodotPushNotificationsWarning()).to.include('is set to "Unknown"')
  })
})

describe('getGodotVersion', () => {
  const originalCwd = process.cwd()

  afterEach(() => {
    process.chdir(originalCwd)
  })

  it('returns 3.6 for a Godot 3.x project without config/features', () => {
    const projectDir = path.resolve(__dirname, '../fixtures/godot/v3_5')
    process.chdir(projectDir)
    const version = getGodotVersion()
    expect(version).to.equal('3.6')
  })

  it('returns 4.2 for a Godot 4.2 project with config/features', () => {
    const projectDir = path.resolve(__dirname, '../fixtures/godot/v4_2')
    process.chdir(projectDir)
    const version = getGodotVersion()
    expect(version).to.equal('4.2')
  })
})

describe('readGodotVersion', () => {
  const originalCwd = process.cwd()
  const versions = ['3.6', '4.9', '4.10', '4.8']

  const read = (fixture: string, list?: string[]) => {
    process.chdir(path.resolve(__dirname, '../fixtures/godot', fixture))
    return readGodotVersion(list)
  }

  afterEach(() => {
    process.chdir(originalCwd)
  })

  it('reads the version from config/features', () => {
    expect(read('v4_2')).to.deep.equal({isGuess: false, version: '4.2'})
  })

  it('finds the version when it is not the first feature', () => {
    expect(read('v4_version_not_first')).to.deep.equal({isGuess: false, version: '4.5'})
  })

  for (const fixture of ['v4_no_features', 'v4_empty_features', 'v4_features_no_version']) {
    it(`guesses the latest supported Godot 4 for ${fixture}`, () => {
      expect(read(fixture, versions)).to.deep.equal({isGuess: true, version: '4.10'})
    })
  }

  it('uses the built-in list when it is given none, or one with no Godot 4', () => {
    const latest = SUPPORTED_GODOT_VERSIONS.at(-1)
    expect(read('v4_no_features')).to.deep.equal({isGuess: true, version: latest})
    expect(read('v4_no_features', ['3.6'])).to.deep.equal({isGuess: true, version: latest})
  })

  it('keeps 3.6 for a Godot 3 project', () => {
    expect(read('v3_5')).to.deep.equal({isGuess: false, version: '3.6'})
  })

  it('keeps 3.6 when there is no config_version', () => {
    expect(read('no_config_version')).to.deep.equal({isGuess: false, version: '3.6'})
  })
})

describe('detectGodotVersion', () => {
  const originalCwd = process.cwd()

  afterEach(() => {
    process.chdir(originalCwd)
  })

  it('returns 3.6 for a Godot 3.x project without config/features', () => {
    process.chdir(path.resolve(__dirname, '../fixtures/godot/v3_5'))
    expect(detectGodotVersion()).to.deep.equal({isGuess: false, version: '3.6'})
  })

  it('returns 4.2 for a Godot 4.2 project with config/features', () => {
    process.chdir(path.resolve(__dirname, '../fixtures/godot/v4_2'))
    expect(detectGodotVersion()).to.deep.equal({isGuess: false, version: '4.2'})
  })

  it('returns null when there is no project.godot', () => {
    process.chdir(path.resolve(__dirname, '../fixtures'))
    expect(detectGodotVersion()).to.equal(null)
  })
})

describe('getGodotVersionDrift', () => {
  it('returns major when the majors differ', () => {
    expect(getGodotVersionDrift('4.2', '3.6')).to.equal('major')
  })

  it('returns major for a downgrade, which is equally broken', () => {
    expect(getGodotVersionDrift('3.6', '4.2')).to.equal('major')
  })

  it('returns minor when only the minors differ', () => {
    expect(getGodotVersionDrift('4.7', '4.6')).to.equal('minor')
  })

  it('returns null when only the patch differs', () => {
    expect(getGodotVersionDrift('4.5', '4.5.1')).to.equal(null)
  })

  it('returns null when a version has no minor', () => {
    expect(getGodotVersionDrift('4', '4.7')).to.equal(null)
  })

  it('returns null for empty or garbage input', () => {
    expect(getGodotVersionDrift('', '4.7')).to.equal(null)
    expect(getGodotVersionDrift('4.7', '')).to.equal(null)
    expect(getGodotVersionDrift('not-a-version', '4.7')).to.equal(null)
    expect(getGodotVersionDrift('4.7', 'latest')).to.equal(null)
  })
})

describe('parseEntitlementsAdditional', () => {
  it('returns APPLE_ID_AUTH for content containing com.apple.developer.applesignin', () => {
    const raw = '<key>com.apple.developer.applesignin</key><array><string>Default</string></array>'
    expect(parseEntitlementsAdditional(raw)).to.include(CapabilityType.APPLE_ID_AUTH)
  })

  it('returns HEALTH_KIT for content containing com.apple.developer.healthkit', () => {
    expect(parseEntitlementsAdditional('<key>com.apple.developer.healthkit</key><true/>')).to.include(
      CapabilityType.HEALTH_KIT,
    )
  })

  it('returns HOME_KIT for content containing com.apple.developer.homekit', () => {
    expect(parseEntitlementsAdditional('<key>com.apple.developer.homekit</key><true/>')).to.include(
      CapabilityType.HOME_KIT,
    )
  })

  it('returns APP_GROUP for content containing com.apple.security.application-groups', () => {
    expect(
      parseEntitlementsAdditional(
        '<key>com.apple.security.application-groups</key><array><string>group.foo</string></array>',
      ),
    ).to.include(CapabilityType.APP_GROUP)
  })

  it('returns all corresponding types with no duplicates when multiple known keys present', () => {
    const raw =
      '<key>com.apple.developer.applesignin</key><array/><key>com.apple.developer.healthkit</key><true/><key>com.apple.developer.applesignin</key>'
    const result = parseEntitlementsAdditional(raw)
    expect(result).to.include(CapabilityType.APPLE_ID_AUTH)
    expect(result).to.include(CapabilityType.HEALTH_KIT)
    expect(result.filter((c) => c === CapabilityType.APPLE_ID_AUTH).length).to.equal(1)
    expect(result.length).to.equal(2)
  })

  it('returns empty array for empty or non-string input', () => {
    expect(parseEntitlementsAdditional('')).to.deep.equal([])
    expect(parseEntitlementsAdditional(null as unknown as string)).to.deep.equal([])
  })

  it('returns empty array when no known keys present', () => {
    expect(parseEntitlementsAdditional('<key>com.example.other</key><true/>')).to.deep.equal([])
  })

  it('returns only known keys when mixed with unknown key', () => {
    const raw =
      '<key>com.example.unknown</key><true/><key>com.apple.developer.homekit</key><true/>'
    expect(parseEntitlementsAdditional(raw)).to.deep.equal([CapabilityType.HOME_KIT])
  })
})

describe('Godot package name and bundle ID suggestions', () => {
  const originalCwd = process.cwd()
  const exportFixture = path.resolve(__dirname, '../fixtures/godot/v4_2_export')
  const emptyFixture = path.resolve(__dirname, '../fixtures')
  const game = {id: '350897fe-1111-4222-8333-444455556666', name: 'Dodge the Creeps', details: {}}
  const fallback = 'com.shipthis.game350897fe'

  afterEach(() => {
    process.chdir(originalCwd)
  })

  it('reads the package name and bundle ID from the Godot project in this folder', async () => {
    process.chdir(exportFixture)
    expect(await getGodotAndroidPackageName()).to.equal('com.example.fromgodot')
    expect(await getGodotAppleBundleIdentifier()).to.equal('com.example.iosgodot')
  })

  it('returns null without logging anything when there is no project.godot', async () => {
    process.chdir(emptyFixture)
    const output: unknown[] = []
    const originalLog = console.log
    const originalWarn = console.warn
    const originalError = console.error
    console.log = (...args: unknown[]) => output.push(args)
    console.warn = (...args: unknown[]) => output.push(args)
    console.error = (...args: unknown[]) => output.push(args)
    try {
      expect(await getGodotAndroidPackageName()).to.equal(null)
      expect(await getGodotAppleBundleIdentifier()).to.equal(null)
    } finally {
      console.log = originalLog
      console.warn = originalWarn
      console.error = originalError
    }
    expect(output).to.deep.equal([])
  })

  it('ignores the example Godot package name for Android but still suggests the bundle ID for iOS', async () => {
    process.chdir(exportFixture)
    expect(await getSuggestedAndroidPackageName(game, true)).to.equal(fallback)
    expect(await getSuggestedIosBundleId(game, true)).to.equal('com.example.iosgodot')
  })

  it('suggests a valid Godot package name for Android', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipthis-godot-package-'))
    try {
      fs.copyFileSync(path.join(exportFixture, 'project.godot'), path.join(tempDir, 'project.godot'))
      const presets = fs
        .readFileSync(path.join(exportFixture, 'export_presets.cfg'), 'utf8')
        .replace('com.example.fromgodot', 'com.mystudio.dodge')
      fs.writeFileSync(path.join(tempDir, 'export_presets.cfg'), presets)
      process.chdir(tempDir)
      expect(await getSuggestedAndroidPackageName(game, true)).to.equal('com.mystudio.dodge')
    } finally {
      process.chdir(originalCwd)
      fs.rmSync(tempDir, {force: true, recursive: true})
    }
  })

  it('ignores the local Godot project when --gameId is another game', async () => {
    process.chdir(exportFixture)
    expect(await getSuggestedAndroidPackageName(game, false)).to.equal(fallback)
    expect(await getSuggestedIosBundleId(game, false)).to.equal('com.dodge.the.creeps')
  })

  it('suggests the game ID fallback for Android in an empty folder without a project.godot', async () => {
    process.chdir(emptyFixture)
    expect(await getSuggestedAndroidPackageName(game, true)).to.equal(fallback)
    expect(await getSuggestedIosBundleId(game, true)).to.equal('com.dodge.the.creeps')
  })

  it('prefers the bundle ID already set on the game', async () => {
    process.chdir(exportFixture)
    const existing = {id: game.id, name: 'Dodge the Creeps', details: {iosBundleId: 'com.existing.game'}}
    expect(await getSuggestedAndroidPackageName(existing, true)).to.equal('com.existing.game')
    expect(await getSuggestedIosBundleId(existing, true)).to.equal('com.existing.game')
  })

  for (const iosBundleId of ['com.my-studio.game', 'com.example.game']) {
    it(`does not suggest the iOS bundle ID "${iosBundleId}" for Android`, async () => {
      process.chdir(exportFixture)
      const existing = {id: game.id, name: 'Dodge the Creeps', details: {iosBundleId}}
      expect(await getSuggestedAndroidPackageName(existing, true)).to.equal(fallback)
      expect(await getSuggestedIosBundleId(existing, true)).to.equal(iosBundleId)
    })
  }
})
