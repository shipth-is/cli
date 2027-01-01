import {rejects} from 'node:assert/strict'
import {promises as readline} from 'node:readline'
import {mock} from 'node:test'

import {Config} from '@oclif/core'
import {expect} from 'chai'

import {BundleId} from '@cli/apple/expo.js'
import GameIosAppCreate from '@cli/commands/game/ios/app/create.js'
import {Project} from '@cli/types'

class TestIosAppCreate extends GameIosAppCreate {
  public messages: string[] = []

  constructor(bundleId?: string, private readonly savedId?: string) {
    super([], {} as Config)
    this.flags = {appName: 'Game 2', bundleId, force: false, gameId: undefined, json: undefined, quiet: true}
  }

  public override async getGame(): Promise<Project> {
    return {id: 'game-id', name: 'Game 2', details: {iosBundleId: this.savedId}} as Project
  }

  protected override async refreshAppleAuthState() {
    return {context: {}}
  }

  public override log(message = '') {
    this.messages.push(message)
  }
}

describe('the iOS wizard bundle ID prompt', () => {
  const stop = new Error('stop at the first Apple lookup')
  let answers: string[]
  let lookups: string[]

  beforeEach(() => {
    answers = []
    lookups = []
    mock.method(readline.Interface.prototype, 'question', async () => {
      if (!answers.length) throw new Error('Unexpected prompt')
      return answers.shift()
    })
    mock.method(BundleId, 'findAsync', async (_ctx: unknown, {identifier}: {identifier: string}) => {
      lookups.push(identifier)
      throw stop
    })
  })

  afterEach(() => mock.restoreAll())

  it('explains invalid input and asks again before sending a trimmed iOS ID', async () => {
    const command = new TestIosAppCreate()
    answers = ['com.bad_id', 'game', '  com.my-studio.game  ']
    await rejects(command.run(), stop)
    expect(command.messages[0]).to.include('An underscore is not allowed.')
    expect(command.messages[1]).to.include('"game" is not a valid iOS bundle ID')
    expect(lookups).to.deep.equal(['com.my-studio.game'])
  })

  it('offers a valid default on Enter even if the saved ID is invalid', async () => {
    answers = ['']
    await rejects(new TestIosAppCreate(undefined, 'com.bad_id').run(), stop)
    expect(lookups).to.deep.equal(['com.game2'])
  })

  it('rejects an invalid --bundleId without prompting or contacting Apple', async () => {
    await rejects(new TestIosAppCreate('com.bad_id').run(), /An underscore is not allowed/)
    expect(lookups).to.be.empty
  })

  it('trims a valid --bundleId without prompting', async () => {
    await rejects(new TestIosAppCreate(' com.example.app ').run(), stop)
    expect(lookups).to.deep.equal(['com.example.app'])
  })
})
