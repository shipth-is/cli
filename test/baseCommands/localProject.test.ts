import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import axios, {AxiosHeaders} from 'axios'
import {expect} from 'chai'

import {BaseGameCommand} from '@cli/baseCommands/baseGameCommand.js'

// Only getGameId and the config file use flags here - the command is never run through oclif.
class TestGameCommand extends BaseGameCommand<any> {
  constructor() {
    super([], {} as any)
  }

  public async run(): Promise<void> {
    // Nothing: the test calls updateGame directly.
  }

  public setGameId(gameId: string) {
    this.flags = {gameId} as any
  }
}

const projectResponse = (id: string) => ({
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  details: {},
  id,
  name: `Game ${id}`,
  updatedAt: '2026-01-02T00:00:00.000Z',
})

describe('updateGame with --gameId and the local shipthis.json', () => {
  const originalCwd = process.cwd()
  const originalAdapter = axios.defaults.adapter
  let tempDir: string
  let requests: {method: string; url: string}[] = []

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipthis-game-id-'))
    process.chdir(tempDir)
    requests = []
    axios.defaults.adapter = async (config) => {
      requests.push({method: `${config.method}`.toLowerCase(), url: config.url ?? ''})
      const id = `${config.url}`.split('/projects/')[1] ?? 'game-b'
      return {
        config,
        data: projectResponse(id),
        headers: new AxiosHeaders(),
        status: 200,
        statusText: 'OK',
      }
    }
  })

  afterEach(() => {
    process.chdir(originalCwd)
    axios.defaults.adapter = originalAdapter
    fs.rmSync(tempDir, {force: true, recursive: true})
  })

  it("keeps another game's shipthis.json when --gameId targets a different game", async () => {
    const original = {
      globs: {
        android: {exclude: [], include: []},
        base: {exclude: ['keep.me'], include: ['**/*']},
        ios: {exclude: [], include: []},
      },
      ignoredFilesGlobs: ['secret.txt'],
      project: {id: 'game-a'},
    }
    const configPath = path.join(tempDir, 'shipthis.json')
    fs.writeFileSync(configPath, JSON.stringify(original, null, 2))

    const command = new TestGameCommand()
    command.setGameId('game-b')
    const updated = await command.updateGame({details: {semanticVersion: '1.0.1'}})

    expect(updated.id).to.equal('game-b')
    expect(JSON.parse(fs.readFileSync(configPath, 'utf8'))).to.deep.equal(original)
    expect(requests.some((r) => r.method === 'put' && r.url.endsWith('/projects/game-b'))).to.equal(true)
  })

  it('does not fail or create shipthis.json in an empty folder', async () => {
    const command = new TestGameCommand()
    command.setGameId('game-b')

    const updated = await command.updateGame({details: {semanticVersion: '1.0.1'}})

    expect(updated.id).to.equal('game-b')
    expect(fs.existsSync(path.join(tempDir, 'shipthis.json'))).to.equal(false)
    expect(requests.some((r) => r.method === 'put' && r.url.endsWith('/projects/game-b'))).to.equal(true)
  })

  it('updates shipthis.json when it belongs to the same game', async () => {
    const original = {
      globs: {
        android: {exclude: [], include: []},
        base: {exclude: ['keep.me'], include: ['**/*']},
        ios: {exclude: [], include: []},
      },
      project: {id: 'game-b'},
    }
    const configPath = path.join(tempDir, 'shipthis.json')
    fs.writeFileSync(configPath, JSON.stringify(original, null, 2))

    const command = new TestGameCommand()
    command.setGameId('game-b')
    await command.updateGame({details: {semanticVersion: '1.0.1'}})

    const written = JSON.parse(fs.readFileSync(configPath, 'utf8'))
    expect(written.project).to.deep.equal({id: 'game-b'})
    expect(written.globs).to.deep.equal(original.globs)
  })
})
