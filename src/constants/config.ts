import type { GlobsConfig } from '@cli/types'

export const AUTH_ENV_VAR_NAME = 'SHIPTHIS_TOKEN'
export const DOMAIN_ENV_VAR_NAME = 'SHIPTHIS_DOMAIN'

// Legacy defaults used by shippedFilesGlobs/ignoredFilesGlobs
export const LEGACY_DEFAULT_SHIPPED_FILES_GLOBS = ['**/*']

// Generated from the Godot gitignore https://github.com/github/gitignore/blob/main/Godot.gitignore
// And included the shipthis.json and shipthis-*.zip
// Do not edit - this is also the old default globs.base.exclude, used to detect it in shipthis.json
export const LEGACY_DEFAULT_IGNORED_FILES_GLOBS = [
  '.git',
  '.gitignore',
  'shipthis.json',
  'shipthis-*.zip',
  '.godot/**',
  '.nomedia',
  '.import/**',
  'export.cfg',
  'export_credentials.cfg',
  '*.translation',
  '.mono/**',
  'data_*/**',
  'mono_crash.*.json',
  '*.apk',
  '*.aab',
  // OS cruft
  '.DS_Store',
  'Thumbs.db',
  // IDE project files
  '*.iml',
  '.idea/',
  '.vscode/',
  // Gradle + build outputs
  '.gradle/',
  '**/build/',
  // Android local config
  'local.properties',
  // Signing (keep secrets out of git)
  '*.jks',
  '*.keystore',
  'keystore.properties',
  // NDK
  '.cxx/',
  '.externalNativeBuild/',
  // Misc temp
  '*.log',
  '*.tmp',
  '*.temp',
  '*.swp',
  '*.swo',
  '*~',
  '.env',
]

// Default excludes for `globs.base.exclude`. These are globs, not .gitignore patterns:
// a pattern with no `/` matches only in the project root, so `**/` matches at any depth,
// and a folder needs `folder/**` (a trailing slash matches nothing).
export const DEFAULT_EXCLUDE_GLOBS = [
  '.git',
  '.gitignore',
  'shipthis.json',
  'shipthis-*.zip',
  '.godot/**',
  '.nomedia',
  '.import/**',
  'export.cfg',
  'export_credentials.cfg',
  '**/*.translation',
  '.mono/**',
  // Do not exclude `data_*/**`: user-created folders like `data_tables/` share
  // that prefix. Generated C# export folders are specific to the project name
  // and platform, so a generic glob would hide user files.
  'mono_crash.*.json',
  '**/*.apk',
  '**/*.aab',
  // OS cruft
  '**/.DS_Store',
  '**/Thumbs.db',
  // IDE project files
  '**/*.iml',
  '**/.idea/**',
  '**/.vscode/**',
  // Gradle + build outputs. Not all of android/build: that is the Android build template.
  // Each Gradle module of the template writes its intermediates to its own build/ folder.
  '**/.gradle/**',
  'android/build/build/**',
  'android/build/*/build/**',
  // Android local config
  '**/local.properties',
  // Signing (keep secrets out of git)
  '**/*.jks',
  '**/*.keystore',
  '**/keystore.properties',
  // NDK
  '**/.cxx/**',
  '**/.externalNativeBuild/**',
  // Misc temp
  '**/*.log',
  '**/*.tmp',
  '**/*.temp',
  '**/*.swp',
  '**/*.swo',
  '**/*~',
  '**/.env',
]

// Canonical platform-aware defaults for `projectConfig.globs`
export const DEFAULT_PLATFORM_GLOBS: GlobsConfig = {
  android: {
    exclude: ['ios/**', '*.ipa', '*.xcarchive'],
    include: [],
  },
  base: {
    exclude: DEFAULT_EXCLUDE_GLOBS,
    include: LEGACY_DEFAULT_SHIPPED_FILES_GLOBS,
  },
  ios: {
    exclude: ['android/**', '*.apk', '*.aab', '.gradle/**'],
    include: [],
  },
}

// Simulator session length bounds, in seconds. These mirror the backend
// (POST /simulator/start): omitting maxDurationSeconds gets the default, and
// anything above the hard cap is rejected with a 400.
export const SIMULATOR_DEFAULT_DURATION_SECONDS = 10 * 60 // 10 minutes
export const SIMULATOR_MAX_DURATION_SECONDS = 60 * 60 // 1 hour

const PRIMARY_DOMAIN = 'shipth.is'
interface BackendUrls {
  api: string
  web: string
  ws: string
}

function getUrlsForDomain(domain: string): BackendUrls {
  const isPublic = domain.includes(PRIMARY_DOMAIN)
  const apiDomain = (isPublic ? `api.` : '') + domain // develop.shipth.is -> api.develop.shipth.is
  const wsDomain = (isPublic ? `ws.` : '') + domain // develop.shipth.is -> ws.develop.shipth.is
  return {
    api: `https://${apiDomain}/api/1.0.0`,
    web: `https://${domain}/`,
    ws: `wss://${wsDomain}`,
  }
}

export const DOMAIN = process.env[DOMAIN_ENV_VAR_NAME] || PRIMARY_DOMAIN
export const BACKEND_URLS = getUrlsForDomain(DOMAIN)

export const API_URL = BACKEND_URLS.api
export const WS_URL = BACKEND_URLS.ws
export const WEB_URL = BACKEND_URLS.web
