import {Flags} from '@oclif/core'
import {render} from 'ink'

import {BaseGameCommand} from '@cli/baseCommands/index.js'
import {AppleAppDetails, AppleBundleIdDetails, Command, NextSteps} from '@cli/components/index.js'
import {getGodotPushNotificationsWarning} from '@cli/utils/godot.js'

export default class GameIosAppStatus extends BaseGameCommand<typeof GameIosAppStatus> {
  static override args = {}

  static override description = 'Shows the Game iOS App status. '

  static override examples = ['<%= config.bin %> <%= command.id %>']

  static override flags = {
    gameId: Flags.string({char: 'g', description: 'The ID of the game'}),
    // sync warns before running status; skip the duplicate when sync calls us.
    skipPushNotificationsWarning: Flags.boolean({hidden: true}),
  }

  public async warnAboutPushNotifications(): Promise<void> {
    if (this.flags.skipPushNotificationsWarning) return
    const pushNotificationsWarning = await getGodotPushNotificationsWarning()
    if (pushNotificationsWarning) this.warn(pushNotificationsWarning)
  }

  public async run(): Promise<void> {
    const game = await this.getGame()
    const authState = await this.refreshAppleAuthState()
    const ctx = authState.context

    await this.warnAboutPushNotifications()

    // TODO
    const steps: string[] = []

    render(
      <Command command={this}>
        <AppleAppDetails ctx={ctx} iosBundleId={game.details?.iosBundleId} />
        <AppleBundleIdDetails ctx={ctx} iosBundleId={game.details?.iosBundleId} />

        <NextSteps steps={steps} />
      </Command>,
    )
  }
}
