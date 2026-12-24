import fs from 'node:fs'
import path from 'node:path'

import {Command, Errors, Flags, Interfaces} from '@oclif/core'
import chalk from 'chalk'
import {SerializedCookieJar} from 'tough-cookie'

import {getSelf, setAuthToken} from '@cli/api/index.js'
import {Auth} from '@cli/apple/expo.js'
import {AUTH_ENV_VAR_NAME, DetailsFlags} from '@cli/constants/index.js'
import {AuthConfig, HandledError, ProjectConfig, SelfWithJWT} from '@cli/types'
import {getNoGameError, toAppleHandledError} from '@cli/utils/index.js'

export type Flags<T extends typeof Command> = Interfaces.InferredFlags<(typeof BaseCommand)['baseFlags'] & T['flags']>
export type Args<T extends typeof Command> = Interfaces.InferredArgs<T['args']>

export abstract class BaseCommand<T extends typeof Command> extends Command {
  // define flags that can be inherited by any command that extends BaseCommand
  static baseFlags = {}

  // add the --json flag
  static enableJsonFlag = false

  protected args!: Args<T>
  protected flags!: Flags<T>

  protected async catch(err: {exitCode?: number} & Error): Promise<any> {
    // An Apple 403 for the team membership gets a message that says what to do, without the stack
    const appleError = toAppleHandledError(err)
    if (appleError instanceof HandledError) return super.catch(new Errors.CLIError(appleError.message))
    return super.catch(err)
  }

  // `never` is load-bearing. Two callers read the game ID after this line, and TypeScript
  // narrows it out of `null` only because this returns `never`.
  protected errorNoGame(): never {
    const {platform} = this.flags as {platform?: string}
    const {message, ref, suggestions} = getNoGameError(this.getCommandName(), platform)
    this.error(message, {exit: 1, ref, suggestions})
  }

  protected ensureWeHaveAppleCookies(): void {
    if (!this.hasAuthConfigFile()) {
      this.error('You must be authenticated with Apple in to use this command. Please run shipthis apple login', {
        exit: 1,
      })
    }
  }

  protected async finally(_: Error | undefined): Promise<any> {
    // called after run and catch regardless of whether or not the command errored
    return super.finally(_)
  }

  // Used in the apple commands to get the cookies from the auth file
  protected async getAppleCookies(): Promise<SerializedCookieJar | null> {
    const authConfig = await this.getAuthConfig()
    if (!authConfig.appleCookies) return null
    return authConfig.appleCookies
  }

  // Returns the current auth config - prefers to use the env var for the ShipThis user.
  // The Apple cookies always come from the file, as there is no env var for them.
  // A token that fails getSelf() is still returned. BaseAuthenticatedCommand checks it
  // again and stops, and `status` checks it to show NO or "not checked".
  public async getAuthConfig(): Promise<AuthConfig> {
    const envVarValue = process.env[AUTH_ENV_VAR_NAME]
    const fileConfig = await this.getAuthConfigFromFile()
    if (!envVarValue) return fileConfig

    // Set after reading the file, as reading the file sets the token from the file
    setAuthToken(envVarValue)
    const self = await getSelf().catch(() => null)
    // With no self there is no email or id, only the token
    const selfWithJwt = {...self, jwt: envVarValue} as SelfWithJWT
    return {
      ...fileConfig,
      shipThisUser: selfWithJwt,
    }
  }

  // Loads the auth config from the file system
  public async getAuthConfigFromFile(): Promise<AuthConfig> {
    const baseConfig = {} as AuthConfig
    const configPath = this.getAuthConfigPath()
    if (!fs.existsSync(configPath)) return baseConfig
    const raw = await fs.promises.readFile(configPath, 'utf8')
    const parsed = JSON.parse(raw)

    if (parsed.shipThisUser) {
      setAuthToken(parsed.shipThisUser.jwt)
    }

    return {
      ...baseConfig,
      ...parsed,
    }
  }

  // This is used to expose the flags to the Android Wizard
  public getDetailsFlagsValues(): Record<string, string> {
    const keys = Object.keys(DetailsFlags)
    const values = {} as Record<string, string>
    for (const key of keys) {
      if (this.flags[key]) values[key] = this.flags[key]
    }

    return values
  }

  // "shipthis game status" - the command the user typed, for a suggestion.
  // `id` is `string | undefined` on the oclif Command, and an empty name drops that suggestion.
  public getCommandName(): string {
    if (!this.id) return ''
    return [this.config.bin, ...this.id.split(':')].join(' ')
  }

  // Exposing it to the react components using the CommandContext
  public getFlags(): Flags<T> {
    return this.flags
  }

  public getGameId(): null | string {
    const {flags} = this
    if (flags.gameId) return flags.gameId
    const {project} = this.getProjectConfigSafe()
    if (!project) return null
    return project.id
  }

  public async getProjectConfig(): Promise<ProjectConfig> {
    if (!this.hasProjectConfig()) throw new Error('No project config found')
    return this.getProjectConfigSafe()
  }

  public getProjectConfigSafe(): ProjectConfig {
    if (!this.hasProjectConfig()) return {}
    const configPath = this.getProjectConfigPath()
    const raw = fs.readFileSync(configPath, 'utf8')
    return JSON.parse(raw)
  }

  public hasAuthConfigFile(): boolean {
    const configPath = this.getAuthConfigPath()
    return fs.existsSync(configPath)
  }

  public hasProjectConfig(): boolean {
    const configPath = this.getProjectConfigPath()
    return fs.existsSync(configPath)
  }

  // True when this folder's shipthis.json belongs to the given game. Commands run with
  // --gameId for another game must not read or write this folder's project files.
  public isLocalProject(gameId: string): boolean {
    return this.getProjectConfigSafe().project?.id === gameId
  }

  // Tests the apple cookies
  protected async hasValidAppleAuthState(): Promise<boolean> {
    try {
      await this.refreshAppleAuthState()
      return true
    } catch {
      return false
    }
  }

  public async init(): Promise<void> {
    await super.init()
    const {args, flags} = await this.parse({
      args: this.ctor.args,
      baseFlags: (super.ctor as typeof BaseCommand).baseFlags,
      enableJsonFlag: this.ctor.enableJsonFlag,
      flags: this.ctor.flags,
      strict: this.ctor.strict,
    })
    this.flags = flags as Flags<T>
    this.args = args as Args<T>

    // We get the auth config once here so that the JWT is loaded
    const authConfig = await this.getAuthConfig()
  }

  public async isAuthenticated(): Promise<boolean> {
    const authConfig = await this.getAuthConfig()
    return Boolean(authConfig.shipThisUser?.jwt)
  }

  protected async refreshAppleAuthState(): Promise<any> {
    const cookies = await this.getAppleCookies()

    const rerunMessage = `Please run ${chalk.bold('shipthis apple login')} to authenticate with Apple.`

    if (!cookies) throw new Error(`No Apple cookies found. ${rerunMessage}`)
    const authState = await Auth.loginWithCookiesAsync(
      {
        cookies,
      },
      {},
    )
    if (!authState) throw new Error(`Failed to refresh Apple auth state. ${rerunMessage}`)
    return authState
  }

  // Pass undefined to logout
  // Reads from the file (not getAuthConfig) so that a SHIPTHIS_TOKEN env var is not written to disk
  protected async setAppleCookies(cookies: SerializedCookieJar | undefined): Promise<void> {
    const authConfig = await this.getAuthConfigFromFile()
    await this.setAuthConfig({...authConfig, appleCookies: cookies})
  }

  // This is called after login to persist the JWT and user details
  public async setAuthConfig(config: AuthConfig): Promise<void> {
    const configPath = this.getAuthConfigPath()
    await fs.promises.writeFile(configPath, JSON.stringify(config, null, 2))
  }

  public async setProjectConfig(config: ProjectConfig): Promise<void> {
    const configPath = this.getProjectConfigPath()
    // We only want to store the project ID in the config file
    const clean : ProjectConfig = {
      ...config,
      project: config.project ? {id: config.project.id} : undefined,
    }
    await fs.promises.writeFile(configPath, JSON.stringify(clean, null, 2))
  }

  public async updateProjectConfig(update: Partial<ProjectConfig>): Promise<void> {
    const config = await this.getProjectConfig()
    await this.setProjectConfig({...config, ...update})
  }

  // Returns the values of the flags in DetailsFlags
  private getAuthConfigPath(): string {
    // Hidden file in the user's home directory
    return path.join(this.config.home, '.shipthis.auth.json')
  }

  private getProjectConfigPath(): string {
    // Non-hidden file in the current working directory
    return path.join(process.cwd(), 'shipthis.json')
  }
}
