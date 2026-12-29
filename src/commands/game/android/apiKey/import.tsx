import * as fs from 'node:fs'

import {Args, Flags} from '@oclif/core'
import {render} from 'ink'

import {getProjectCredentials, importCredential} from '@cli/api/credentials/index.js'
import {BaseGameAndroidCommand} from '@cli/baseCommands/index.js'
import {Command, RunWithSpinner} from '@cli/components/index.js'
import {CredentialsType, Platform} from '@cli/types'
import {prepareAndroidApiKeyZip} from '@cli/utils/credentials/importZip.js'

export default class GameAndroidApiKeyImport extends BaseGameAndroidCommand<typeof GameAndroidApiKeyImport> {
  static override args = {
    file: Args.string({
      description: 'Path to the service account JSON key file, or a ZIP file with privateKey.json to upload unchanged',
      required: true,
    }),
  }

  static override description =
    'Imports an Android Service Account API Key to your ShipThis account for the specified game.'

  static override examples = [
    '<%= config.bin %> <%= command.id %> apiKey.zip',
    '<%= config.bin %> <%= command.id %> my-project-123456.json',
  ]

  static override flags = {
    force: Flags.boolean({char: 'f'}),
    gameId: Flags.string({char: 'g', description: 'The ID of the game'}),
  }

  public async run(): Promise<void> {
    const game = await this.getGame()
    const {args, flags} = this
    const {file} = args
    const {force} = flags

    const zipFound = fs.existsSync(file)
    if (!zipFound) {
      this.error(`The file ${file} does not exist.`)
    }

    const projectCredentials = await getProjectCredentials(game.id)
    const hasAndroidApiKey = projectCredentials.some(
      (cred) => cred.platform === Platform.ANDROID && cred.isActive && cred.type === CredentialsType.KEY,
    )

    if (hasAndroidApiKey && !force) {
      this.error('An Android Service Account API Key is already set on this game. Use --force to overwrite it.')
    }

    const handleComplete = async () => {
      await this.config.runCommand(`game:android:apiKey:status`, ['--gameId', game.id])
    }

    render(
      <Command command={this}>
        <RunWithSpinner
          executeMethod={async () => {
            const prepared = await prepareAndroidApiKeyZip(file)
            try {
              return await importCredential({
                platform: Platform.ANDROID,
                projectId: game.id,
                type: CredentialsType.KEY,
                zipPath: prepared.zipPath,
              })
            } finally {
              await prepared.cleanup()
            }
          }}
          msgComplete={`Android Service Account API Key imported from ${file}`}
          msgInProgress={`Importing Android Service Account API Key from ${file}...`}
          onComplete={handleComplete}
        />
      </Command>,
    )
  }
}
