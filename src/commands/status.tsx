import chalk from 'chalk'
import {render} from 'ink'

import {getSelf} from '@cli/api/index.js'
import {BaseCommand} from '@cli/baseCommands/index.js'
import {Command, NextSteps, StatusTable} from '@cli/components/index.js'
import {WIZARD_COMMANDS} from '@cli/constants/commands.js'
import {AUTH_ENV_VAR_NAME} from '@cli/constants/index.js'
import {AuthConfig, HandledError} from '@cli/types'
import {isCWDGitRepo, isCWDGodotGame} from '@cli/utils/index.js'

type LoginCheck = 'no' | 'unknown' | 'yes'

// Asks the API if the saved login still works. Only a 401 means the login has expired.
// Any other error (no internet, a 5xx) does not show that the user is logged out.
async function checkLogin(authConfig: AuthConfig): Promise<LoginCheck> {
  if (!authConfig.shipThisUser) return 'no'
  // With SHIPTHIS_TOKEN, getAuthConfig() has already asked the API. An email means it worked.
  if (process.env[AUTH_ENV_VAR_NAME] && authConfig.shipThisUser.email) return 'yes'
  try {
    await getSelf()
    return 'yes'
  } catch (error) {
    if (error instanceof HandledError && error.statusCode === 401) return 'no'
    return 'unknown'
  }
}

export default class Status extends BaseCommand<typeof Status> {
  static override args = {}

  static override description = 'Displays the current overall status.'

  static override examples = ['<%= config.bin %> <%= command.id %>']

  static override flags = {}

  public async run(): Promise<void> {
    const authConfig: AuthConfig = await this.getAuthConfig()

    const loginCheck = await checkLogin(authConfig)
    const email = authConfig.shipThisUser?.email
    const isGodotGame = isCWDGodotGame()
    const isShipThisConfigured = await this.hasProjectConfig()
    const isGitRepo = await isCWDGitRepo()

    let steps = []

    if (loginCheck === 'no') steps.push('shipthis login --email my.email@address.nowhere')
    if (!isGodotGame) steps.push('Run this command in a Godot project directory')
    // The wizard needs a platform, so both commands go in the list.
    if (!isShipThisConfigured) steps.push(...WIZARD_COMMANDS)

    const exitCode = steps.length > 0 ? 1 : 0

    if (steps.length === 0) steps = ['shipthis game status']

    const loginLabel = email ? `Logged in ${chalk.bold(email)}` : 'Logged in'
    const loginText = {no: 'NO', unknown: 'YES (not checked)', yes: 'YES'}[loginCheck]
    const loginColor = {no: 'red', unknown: 'yellow', yes: 'green'}[loginCheck]

    const statuses: Record<string, boolean | string> = {}
    statuses[loginLabel] = loginText
    statuses['Godot project detected'] = isGodotGame
    statuses['ShipThis project configured'] = isShipThisConfigured
    statuses['Git repository detected (not required)'] = isGitRepo
    const statusProps = {colors: {[loginLabel]: loginColor}, statuses, title: 'Status'}

    render(
      <Command command={this}>
        <StatusTable {...statusProps} />
        <NextSteps steps={steps} />
      </Command>,
    )

    return process.exit(exitCode)
  }
}
