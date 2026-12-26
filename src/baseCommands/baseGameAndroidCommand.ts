import {Command} from '@oclif/core'

import {getGoogleStatus} from '@cli/api/index.js'
import {getInput, getSuggestedAndroidPackageName} from '@cli/utils/index.js'
import {validateDetailsValues} from '@cli/utils/validation.js'

import {BaseGameCommand} from './baseGameCommand.js'

export abstract class BaseGameAndroidCommand<T extends typeof Command> extends BaseGameCommand<T> {
  protected async checkGoogleAuth(waitForAuth = false): Promise<void> {
    let status = await getGoogleStatus()
    if (status.isAuthenticated) return

    if (!waitForAuth)
      this.error('You must connect to Google first. Run `shipthis game android apiKey connect`', {exit: 1})

    this.log('Waiting for Google authentication...')
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

    for (let i = 0; i < 60; i++) {
      process.stdout.write('.')
      await sleep(1000 * 10)
      status = await getGoogleStatus()
      if (status.isAuthenticated) return
    }

    this.error('Google authentication failed. Please try again.', {exit: 1})
  }

  // Forces us to have the androidPackageName in the game details
  protected async ensureWeHaveAndroidPackageName(): Promise<void> {
    const game = await this.getGame()
    if (!game.details?.androidPackageName) {
      const androidPackageName = await this.getAndroidPackageName(game.id)
      await this.updateGame({details: {...game.details, androidPackageName}})
    }
  }

  // Prompts the user for the Android package name
  protected async getAndroidPackageName(gameId: string): Promise<string> {
    const game = await this.getGame()
    const suggested = await getSuggestedAndroidPackageName(game, this.isLocalProject(game.id))
    const question = `Please enter the Android Package Name, or press enter to use ${suggested}: `
    this.log("You can't change the package name after you publish to Google Play.")

    for (;;) {
      const entered = await this.askForAndroidPackageName(question)
      const packageName = (entered || suggested).trim()
      const error = validateDetailsValues({androidPackageName: packageName})
      if (!error) return packageName
      this.log(error.message)
    }
  }

  // Separated so tests can answer prompts without a terminal
  protected async askForAndroidPackageName(question: string): Promise<string> {
    return getInput(question)
  }

  public async init(): Promise<void> {
    await super.init()
    // TODO: when is the right time to confirm this with the user?
    // Do users change this at all?
    await this.ensureWeHaveAndroidPackageName()
  }
}
