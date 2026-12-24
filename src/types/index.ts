import {SerializedCookieJar} from 'tough-cookie'

import {Project, SelfWithJWT} from './api.js'

// Structure of the auth (~/.shipthis.auth.json) file
export interface AuthConfig {
  appleCookies?: SerializedCookieJar
  shipThisUser?: SelfWithJWT
}

// Only saving the ID in the config file
export interface ProjectJustId {
  id: string
}

export interface GlobRuleSet {
  include: string[]
  exclude: string[]
}
export interface GlobsConfig {
  base: GlobRuleSet
  android: GlobRuleSet
  ios: GlobRuleSet
}

// Structure of the project (./shipthis.json) file
export interface ProjectConfig {
  globs?: GlobsConfig
  ignoredFilesGlobs?: string[]
  project?: ProjectJustId
  shippedFilesGlobs?: string[]
}

export type ShipGameFlags = {
  download?: string
  downloadAPK?: string
  follow?: boolean
  platform?: 'android' | 'ios'
  skipMultipart?: boolean
  skipPublish?: boolean
  verbose?: boolean
  useDemoCredentials?: boolean
  useEncryption?: boolean
  gameEngineVersion?: string
  dryRun?: boolean
  simulator?: boolean
}
export class HandledError extends Error {
  constructor(message: string, public readonly statusCode?: number) {
    super(message)
    this.name = 'HandledError'
  }
}

export * from './api.js'
export * from './request.js'
