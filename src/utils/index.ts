import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {promises as readline} from 'node:readline'
import {fileURLToPath} from 'node:url'

import readlineSync from 'readline-sync'

import {JobStage, JobStatus, LogLevel, Platform, Project, ScalarDict} from '@cli/types'

import {getGodotAndroidPackageName, getGodotAppleBundleIdentifier} from './godot.js'
import {getShortUUID} from './uuid.js'
import {isUsableAndroidPackageName, isValidIosBundleId} from './validation.js'

export * from './dates.js'
export * from './dictionary.js'
export * from './errors.js'
export * from './git.js'
export * from './godot.js'
export * from './help.js'
export * from './hooks/index.js'
export * from './query/index.js'
export * from './ship/index.js'
export * from './uuid.js'
export * from './validation.js'

export function getStageColor(stage: JobStage) {
  switch (stage) {
    case JobStage.SETUP: {
      return '#FFB3B3'
    } // pastel red

    case JobStage.CONFIGURE: {
      return '#FFD9B3'
    } // pastel orange

    case JobStage.EXPORT: {
      return '#FFFACD'
    } // pastel yellow

    case JobStage.BUILD: {
      return '#B3FFB3'
    } // pastel green

    case JobStage.PUBLISH: {
      return '#B3D9FF'
    } // pastel blue
  }
}

export function getMessageColor(level: LogLevel) {
  switch (level) {
    case LogLevel.INFO: {
      return 'white'
    }

    case LogLevel.WARN: {
      return 'yellow'
    }

    case LogLevel.ERROR: {
      return 'red'
    }
  }
}

export function getJobStatusColor(status: JobStatus) {
  switch (status) {
    case JobStatus.PENDING: {
      return 'yellow'
    }

    case JobStatus.PROCESSING: {
      return 'blue'
    }

    case JobStatus.COMPLETED: {
      return 'green'
    }

    case JobStatus.FAILED: {
      return 'red'
    }
  }
}

export async function getFileHash(filename: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const rs = fs.createReadStream(filename)
    rs.on('error', reject)
    rs.on('data', (chunk) => hash.update(chunk))
    rs.on('end', () => resolve(hash.digest('hex')))
  })
}

/**
 * Validates a Semantic Version Number string.
 * https://dev.to/receter/parsing-semver-in-javascript-with-the-official-regex-4e0e
 */
export function isValidSemVer(versionString: string): boolean {
  const [semVer, major, minor, patch, prerelease, buildmetadata] =
    versionString.match(
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][\dA-Za-z-]*))*))?(?:\+([\dA-Za-z-]+(?:\.[\dA-Za-z-]+)*))?$/,
    ) ?? []

  return Boolean(semVer)
}

/**
 * Converts the keys of an object to a more human-readable format.
 * This function takes an object with camelCase keys and transforms them into
 * space-separated words with the first letter of each word capitalized.
 * For example, 'someKey' becomes 'Some Key'. The function returns a new
 * object with the transformed keys, while preserving the original values.
 */
export function makeHumanReadable(rawObject: ScalarDict): ScalarDict {
  // Make the keys human readable
  const getLabel = (key: string) => {
    const words = key.split(/(?=[A-Z])/)
    return words
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(' ')
      .replaceAll('  ', ' ')
  }

  const withLabels = Object.entries(rawObject).reduce((acc: ScalarDict, [key, value]) => {
    acc[getLabel(key)] = value
    return acc
  }, {})

  return withLabels as ScalarDict
}

/**
 * Converts a platform to a human-readable name.
 */
export function getPlatformName(platform: Platform): string {
  switch (platform) {
    case Platform.IOS: {
      return 'iOS'
    }

    case Platform.ANDROID: {
      return 'Android'
    }

    default: {
      throw new Error(`Unknown platform: ${platform}`)
    }
  }
}

// Used when we don't want keyboard input to be visible
export async function getMaskedInput(message: string): Promise<string> {
  const password = readlineSync.question(message, {
    hideEchoBack: true, // This will hide the input as the user types
  })
  return password
}

// Prompts and closes input so we can use the masked input before / after
export async function getInput(message: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const answer = await rl.question(message)
  rl.close()
  return answer
}

/**
 * Generates a valid package name (bundle ID for iOS or package name for Android)
 * from a given game name by applying the most restrictive naming rules.
 *
 * Rules:
 * - Converts the game name to lowercase.
 * - Replaces spaces, hyphens, and underscores with dots.
 * - Removes any characters that are not alphanumeric or dots.
 * - Ensures no leading, trailing, or consecutive dots.
 * - Every dot-separated segment starts with a letter, as Android requires: a segment
 *   starting with a digit is appended to the previous segment ("Game 2" becomes
 *   "com.game2"), or gets an "app" prefix when it is the first segment ("2048"
 *   becomes "com.app2048").
 * - Returns 'com.<normalized-game-name>' or null if the name has no letters or digits.
 */
export function generatePackageName(gameName: string): null | string {
  const normalizedGameName = gameName
    .trim()
    .toLowerCase()
    .replaceAll(/[\s_-]+/g, '.')
    .replaceAll(/[^\d.a-z]/g, '')
    .replaceAll(/\.+/g, '.')
    .replace(/^\./, '')
    .replace(/\.$/, '')

  if (normalizedGameName === '') {
    return null
  }

  const segments: string[] = []
  for (const part of normalizedGameName.split('.')) {
    if (/^[a-z]/.test(part)) {
      segments.push(part)
    } else if (segments.length > 0) {
      segments[segments.length - 1] += part
    } else {
      segments.push(`app${part}`)
    }
  }

  return `com.${segments.join('.')}`
}

// Suggests the Android package name for a game. An iOS bundle ID or Godot package name is
// only suggested when Android accepts it - Google Play rejects names under com.example. or
// with hyphens. Otherwise the fallback uses the game's short ID, which is unique within the
// account. The Godot project in the current folder is only a valid source when that folder
// belongs to the same game - with --gameId for another game it would suggest that game's
// package name.
export async function getSuggestedAndroidPackageName(
  game: Pick<Project, 'details' | 'id' | 'name'>,
  useLocalGodotProject: boolean,
): Promise<string> {
  const godotPackageName = useLocalGodotProject ? await getGodotAndroidPackageName() : null
  const iosBundleId = game.details?.iosBundleId
  if (isUsableAndroidPackageName(iosBundleId)) return iosBundleId.trim()
  if (isUsableAndroidPackageName(godotPackageName)) return godotPackageName.trim()
  return `com.shipthis.game${getShortUUID(game.id)}`
}

// Suggests the iOS bundle ID for a game, with the same rule as the Android suggestion:
// the Godot project in this folder is only used when it belongs to the same game.
export async function getSuggestedIosBundleId(
  game: Pick<Project, 'details' | 'name'>,
  useLocalGodotProject: boolean,
): Promise<string> {
  const saved = game.details?.iosBundleId
  if (saved && isValidIosBundleId(saved)) return saved.trim()
  const godotBundleId = useLocalGodotProject ? await getGodotAppleBundleIdentifier() : null
  if (godotBundleId && isValidIosBundleId(godotBundleId)) return godotBundleId.trim()
  return generatePackageName(game.name) || 'com.example.game'
}

// __dirname and import.meta.dirname are not things :(
// This saves 2 imports
export function scriptDir(importMeta: ImportMeta): string {
  const filename = fileURLToPath(importMeta.url)
  const dirname = path.dirname(filename)
  return dirname
}
