import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

import {expect} from 'chai'

import GameIosAppStatus from '@cli/commands/game/ios/app/status.js'
import GameIosAppSync from '@cli/commands/game/ios/app/sync.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

describe('iOS app push notification warnings', () => {
  const originalCwd = process.cwd()
  const projectFixture = path.resolve(__dirname, '../fixtures/godot/v4_2_export')
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipthis-ios-push-'))
    fs.copyFileSync(path.join(projectFixture, 'project.godot'), path.join(tempDir, 'project.godot'))
    process.chdir(tempDir)
  })

  afterEach(() => {
    process.chdir(originalCwd)
    fs.rmSync(tempDir, {force: true, recursive: true})
  })

  function writePreset(extraOptions?: string) {
    const source = fs.readFileSync(path.join(projectFixture, 'export_presets.cfg'), 'utf8')
    const presets = extraOptions
      ? source.replace('[preset.1.options]\n', `[preset.1.options]\n${extraOptions}\n`)
      : source
    fs.writeFileSync(path.join(tempDir, 'export_presets.cfg'), presets)
  }

  function makeSync(flags: Record<string, unknown> = {quiet: false}) {
    const warnings: string[] = []
    const command = new GameIosAppSync([], {} as any) as any
    command.flags = flags
    command.warn = (message: string) => warnings.push(message)
    return {command, warnings}
  }

  function makeStatus(flags: Record<string, unknown> = {skipPushNotificationsWarning: false}) {
    const warnings: string[] = []
    const command = new GameIosAppStatus([], {} as any) as any
    command.flags = flags
    command.warn = (message: string) => warnings.push(message)
    return {command, warnings}
  }

  it('warns once in sync and tells status to skip the duplicate warning', async () => {
    writePreset('entitlements/push_notifications=""')
    const {command, warnings} = makeSync()
    const ran: unknown[][] = []
    command.config = {runCommand: async (...args: unknown[]) => ran.push(args)}

    const warning = await command.warnAboutPushNotifications()
    expect(warnings).to.deep.equal([warning])
    expect(warning).to.include('is blank in export_presets.cfg')

    await command.showStatus('game-b', warning)
    expect(ran).to.deep.equal([['game:ios:app:status', ['--gameId', 'game-b', '--skipPushNotificationsWarning']]])
  })

  it('does not warn in sync when the setting is missing or valid', async () => {
    writePreset()
    const {command, warnings} = makeSync()
    expect(await command.warnAboutPushNotifications()).to.equal(undefined)
    expect(warnings).to.deep.equal([])

    writePreset('entitlements/push_notifications="Production"')
    expect(await command.warnAboutPushNotifications()).to.equal(undefined)
    expect(warnings).to.deep.equal([])
  })

  it('does not warn in sync when quiet', async () => {
    writePreset('entitlements/push_notifications="Unknown"')
    const {command, warnings} = makeSync({quiet: true})
    expect(await command.warnAboutPushNotifications()).to.equal(undefined)
    expect(warnings).to.deep.equal([])
  })

  it('warns in status about an unknown setting and skips the warning when called by sync', async () => {
    writePreset('entitlements/push_notifications="Unknown"')
    const {command, warnings} = makeStatus()
    await command.warnAboutPushNotifications()
    expect(warnings).to.have.length(1)
    expect(warnings[0]).to.include('is set to "Unknown"')

    const {command: skippedCommand, warnings: skippedWarnings} = makeStatus({skipPushNotificationsWarning: true})
    await skippedCommand.warnAboutPushNotifications()
    expect(skippedWarnings).to.deep.equal([])
  })

  it('does not warn in status when the setting is missing or valid', async () => {
    writePreset()
    const {command, warnings} = makeStatus()
    await command.warnAboutPushNotifications()
    expect(warnings).to.deep.equal([])

    writePreset('entitlements/push_notifications="Development"')
    await command.warnAboutPushNotifications()
    expect(warnings).to.deep.equal([])
  })
})
