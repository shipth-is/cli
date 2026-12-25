import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {expect} from 'chai'

import GameIosAppCreate from '@cli/commands/game/ios/app/create.js'
import GameIosAppSync from '@cli/commands/game/ios/app/sync.js'

describe('the sync that follows `game ios app create --gameId`', () => {
  const originalCwd = process.cwd()
  let tempDir: string
  let ran: unknown[][]
  let logged: string[]

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipthis-sync-'))
    process.chdir(tempDir)
    ran = []
    logged = []
  })

  afterEach(() => {
    process.chdir(originalCwd)
    fs.rmSync(tempDir, {force: true, recursive: true})
  })

  // Runs only the step after create - the command is never run through oclif.
  async function syncAfterCreate(folderGameId?: string) {
    if (folderGameId) fs.writeFileSync('shipthis.json', JSON.stringify({project: {id: folderGameId}}))
    const command = new GameIosAppCreate([], {runCommand: async (...args: unknown[]) => ran.push(args)} as any)
    command.log = (message = '') => {
      logged.push(message)
    }

    await command.syncCapabilities('game-b')
  }

  it("runs sync in the game's own folder", async () => {
    await syncAfterCreate('game-b')

    expect(ran).to.deep.equal([['game:ios:app:sync']])
    expect(logged).to.deep.equal([])
  })

  for (const [folder, folderGameId] of [
    ["another game's folder", 'game-a'],
    ['a folder with no shipthis.json', undefined],
  ]) {
    it(`skips sync in ${folder} and says where to run it`, async () => {
      await syncAfterCreate(folderGameId)

      expect(ran).to.deep.equal([])
      expect(logged.join('\n')).to.include('shipthis game ios app sync')
    })
  }

  it('has no --gameId on sync', () => {
    expect(GameIosAppSync.flags).to.not.have.property('gameId')
  })
})
