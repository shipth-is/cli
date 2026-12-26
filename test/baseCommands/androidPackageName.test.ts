import path from 'node:path'
import {fileURLToPath} from 'node:url'

import {expect} from 'chai'

import {BaseGameAndroidCommand} from '@cli/baseCommands/baseGameAndroidCommand.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const godotFixture = path.join(__dirname, '..', 'fixtures', 'godot', 'v4_2')
const GAME_ID = '350897fe-1111-4222-8333-444455556666'
const FALLBACK = 'com.shipthis.game350897fe'
const PLAY_WARNING = "You can't change the package name after you publish to Google Play."

class TestAndroidCommand extends BaseGameAndroidCommand<any> {
  public answers: string[] = []
  public messages: string[] = []
  public questions: string[] = []
  public game: any = {details: {}, id: GAME_ID, name: 'Game 2'}

  constructor() {
    super([], {} as any)
  }

  public override async getGame(): Promise<any> {
    return this.game
  }

  public override log(message?: string): void {
    this.messages.push(message ?? '')
  }

  public async run(): Promise<void> {
    // Nothing: the test calls getAndroidPackageName directly.
  }

  public async prompt(): Promise<string> {
    return this.getAndroidPackageName(GAME_ID)
  }

  protected override async askForAndroidPackageName(question: string): Promise<string> {
    this.questions.push(question)
    return this.answers.shift() ?? ''
  }
}

describe('getAndroidPackageName prompt', () => {
  const originalCwd = process.cwd()
  const originalWarn = console.warn

  beforeEach(() => {
    process.chdir(godotFixture)
    // getGodotExportPresets warns that this fixture has no export_presets.cfg
    console.warn = () => {}
  })

  afterEach(() => {
    console.warn = originalWarn
    process.chdir(originalCwd)
  })

  it('asks again with the reason until the entered package name is valid', async () => {
    const command = new TestAndroidCommand()
    command.answers = ['com.my.2game', 'game', 'com.mystudio.mygame']

    expect(await command.prompt()).to.equal('com.mystudio.mygame')
    expect(command.questions).to.have.length(3)
    expect(command.questions[0]).to.equal(`Please enter the Android Package Name, or press enter to use ${FALLBACK}: `)
    expect(command.messages).to.have.length(3)
    expect(command.messages[0]).to.equal(PLAY_WARNING)
    expect(command.messages[1]).to.contain('"com.my.2game" is not a valid Android package name')
    expect(command.messages[2]).to.contain('"game" is not a valid Android package name')
  })

  it('uses the game ID fallback when the answer is empty', async () => {
    const command = new TestAndroidCommand()
    command.answers = ['']

    expect(await command.prompt()).to.equal(FALLBACK)
    expect(command.questions).to.have.length(1)
    expect(command.messages).to.deep.equal([PLAY_WARNING])
  })

  it('rejects a com.example. package name and asks again', async () => {
    const command = new TestAndroidCommand()
    command.answers = ['com.example.mygame', 'com.mystudio.mygame']

    expect(await command.prompt()).to.equal('com.mystudio.mygame')
    expect(command.questions).to.have.length(2)
    expect(command.messages).to.have.length(2)
    expect(command.messages[0]).to.equal(PLAY_WARNING)
    expect(command.messages[1]).to.contain('"com.example.mygame" starts with com.example.')
    expect(command.messages[1]).to.contain('Google Play')
  })

  it('suggests a valid iOS bundle ID for Android and accepts it on enter', async () => {
    const command = new TestAndroidCommand()
    command.game = {details: {iosBundleId: 'com.mystudio.game'}, id: GAME_ID, name: 'Game 2'}
    command.answers = ['']

    expect(await command.prompt()).to.equal('com.mystudio.game')
    expect(command.questions).to.have.length(1)
    expect(command.questions[0]).to.equal(
      'Please enter the Android Package Name, or press enter to use com.mystudio.game: ',
    )
  })

  for (const iosBundleId of ['com.my-studio.game', 'com.example.game', 'game']) {
    it(`does not suggest the iOS bundle ID "${iosBundleId}" for Android`, async () => {
      const command = new TestAndroidCommand()
      command.game = {details: {iosBundleId}, id: GAME_ID, name: 'Game 2'}
      command.answers = ['']

      expect(await command.prompt()).to.equal(FALLBACK)
      expect(command.questions[0]).to.equal(
        `Please enter the Android Package Name, or press enter to use ${FALLBACK}: `,
      )
    })
  }

  it('trims whitespace around the entered package name', async () => {
    const command = new TestAndroidCommand()
    command.answers = ['  com.mystudio.game  ']

    expect(await command.prompt()).to.equal('com.mystudio.game')
  })
})
