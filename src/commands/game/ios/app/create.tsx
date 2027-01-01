import {Flags} from '@oclif/core'
import {render} from 'ink'

import {App as AppleApp, BundleId as AppleBundleId} from '@cli/apple/expo.js'
import {BaseGameCommand} from '@cli/baseCommands/index.js'
import {Command, RunWithSpinner} from '@cli/components/index.js'
import {getInput, getSuggestedIosBundleId, validateDetailsValues} from '@cli/utils/index.js'

export default class GameIosAppCreate extends BaseGameCommand<typeof GameIosAppCreate> {
  static override args = {}

  static override description = 'Creates an App and BundleId in the Apple Developer Portal.'

  static override examples = ['<%= config.bin %> <%= command.id %>']

  static override flags = {
    appName: Flags.string({char: 'n', description: 'The name of the App in the Apple Developer Portal'}),
    bundleId: Flags.string({char: 'b', description: 'The BundleId in the Apple Developer Portal'}),
    force: Flags.boolean({char: 'f'}), // not used but don't remove or the wizard breaks
    gameId: Flags.string({char: 'g', description: 'The ID of the game'}),
    quiet: Flags.boolean({char: 'q', description: 'Avoid output except for interactions and errors'}),
  }

  // sync reads the Godot project in this folder, so only run it in this game's folder
  public async syncCapabilities(gameId: string): Promise<void> {
    if (!this.isLocalProject(gameId)) {
      this.log(
        "Capabilities were not synced: this folder is not this game's. Run `shipthis game ios app sync` from the game's own folder.",
      )
      return
    }

    await this.config.runCommand('game:ios:app:sync')
  }

  public async run(): Promise<void> {
    const {appName, bundleId} = this.flags
    const error = validateDetailsValues({iosBundleId: bundleId})
    if (error) this.error(error.message, {exit: 1, ref: error.ref})

    const game = await this.getGame()
    const authState = await this.refreshAppleAuthState()
    const ctx = authState.context

    const getAppName = async (): Promise<string> => {
      if (appName) return appName
      const suggestedName = game.name
      const question = `Please enter the name of the App in the Apple Developer Portal, or press enter to use ${suggestedName}: `
      const enteredName = await getInput(question)
      return enteredName || suggestedName
    }

    const getBundleIdentifier = async (): Promise<string> => {
      const suggestedBundleId = await getSuggestedIosBundleId(game, this.isLocalProject(game.id))
      const question = `Please enter the BundleId in the Apple Developer Portal, or press enter to use ${suggestedBundleId}: `
      for (;;) {
        const iosBundleId = ((await getInput(question)) || suggestedBundleId).trim()
        const validationError = validateDetailsValues({iosBundleId})
        if (!validationError) return iosBundleId
        this.log(validationError.message)
      }
    }

    const name = await getAppName()
    const iosBundleId = bundleId?.trim() ?? (await getBundleIdentifier())

    const createApp = async () => {
      this.log(`Checking for ${iosBundleId} in apple portal...`)

      // TODO: handling for app already existing
      let bundleId = await AppleBundleId.findAsync(ctx, {identifier: iosBundleId})
      if (!bundleId) {
        this.log(`Creating BundleId ${iosBundleId} in apple portal...`)
        bundleId = await AppleBundleId.createAsync(ctx, {
          identifier: iosBundleId,
          name,
        })
      }

      // See if the app already exists
      let app = await AppleApp.findAsync(ctx, {
        bundleId: iosBundleId,
      })

      if (!app) {
        this.log(`Creating App ${iosBundleId} in apple portal...`)
        app = await AppleApp.createAsync(ctx, {
          bundleId: iosBundleId,
          name,
          primaryLocale: 'en-US', // TODO
        })
      }

      // Update the project with the iosBundleId
      await this.updateGame({details: {...game.details, iosBundleId}})

      // TODO: if the bundleId or name are different in the export_presets.cfg, update it
    }

    const handleComplete = async () => {
      // TODO: this doesn't work correctly?
      await this.syncCapabilities(game.id)
      // TODO: without this it hangs?
      process.exit(0)
    }

    if (this.flags.quiet) return await createApp()

    render(
      <Command command={this}>
        <RunWithSpinner
          executeMethod={createApp}
          msgComplete="App and BundleId created"
          msgInProgress="Creating App and BundleId in the Apple Developer Portal"
          onComplete={handleComplete}
        />
      </Command>,
    )
  }
}
