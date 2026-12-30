import fs from 'node:fs'
import path from 'node:path'

import {
  ConfigFile,
  findPreset,
  getBasePreset,
  getMajorVersion,
  loadExportPresets,
  mergePresets,
  type Platform as GodotPlatform,
  type GodotMajorVersion,
  saveExportPresets,
  ExportPresetsFile,
} from 'godot-export-presets'

import {ENTITLEMENT_KEY_TO_CAPABILITY, parseEntitlementsAdditional} from '@cli/apple/entitlements.js'
import {CapabilityType} from '@cli/apple/expo.js'
import {SUPPORTED_GODOT_VERSIONS} from '@cli/constants/godot.js'
import {Platform} from '@cli/types'

// Check if the current working directory is a Godot game
// TODO: allow for cwd override
export function isCWDGodotGame(): boolean {
  const cwd = process.cwd()
  const godotProject = path.join(cwd, 'project.godot')
  return fs.existsSync(godotProject)
}

// Godot iOS export options (entitlements & capabilities):
// See EditorExportPlatformAppleEmbedded::get_export_options and
// $entitlements_full / $required_device_capabilities in:
// https://github.com/godotengine/godot/blob/master/editor/export/editor_export_platform_apple_embedded.cpp
// We support both entitlements/push_notifications (enum, Godot 4.6+) and legacy capabilities/push_notifications (bool).

export interface GodotSyncableCapability {
  key: string
  name: string
  type: (typeof CapabilityType)[keyof typeof CapabilityType]
  /** If true, enabled by entitlements/push_notifications or legacy capabilities/push_notifications */
  pushKey?: boolean
}

/** Syncable capabilities with a fixed preset key (bool or enum). Push is handled specially. */
export const GODOT_SYNCABLE_CAPABILITIES: GodotSyncableCapability[] = [
  {key: 'capabilities/access_wifi', name: 'Access WiFi', type: CapabilityType.ACCESS_WIFI},
  {key: 'entitlements/increased_memory_limit', name: 'Increased Memory Limit', type: CapabilityType.INCREASED_MEMORY_LIMIT},
  {key: 'entitlements/game_center', name: 'Game Center', type: CapabilityType.GAME_CENTER},
  {key: 'entitlements/push_notifications', name: 'Push Notifications', type: CapabilityType.PUSH_NOTIFICATIONS, pushKey: true},
]

const syncableTypes = new Set(GODOT_SYNCABLE_CAPABILITIES.map((c) => c.type))

/** All syncable capability entries for the Bundle ID table (fixed + from entitlements/additional, one row per type). */
export const GODOT_CAPABILITIES: GodotSyncableCapability[] = [
  ...GODOT_SYNCABLE_CAPABILITIES,
  ...Object.entries(ENTITLEMENT_KEY_TO_CAPABILITY)
    .filter(([, {type}]) => !syncableTypes.has(type))
    .map(([key, {name, type}]) => ({
      key: `entitlements/additional (${key})`,
      name,
      type,
    })),
]

const VALID_PUSH_NOTIFICATION_VALUES = new Set(['Disabled', 'Production', 'Development'])

function hasEntitlementsPush(options: Record<string, unknown>): boolean {
  return Object.prototype.hasOwnProperty.call(options, 'entitlements/push_notifications')
}

function isPushEnabled(options: Record<string, unknown>): boolean {
  // Godot treats every value other than exactly "Disabled" as enabled - including a blank value.
  if (hasEntitlementsPush(options)) {
    return options['entitlements/push_notifications'] !== 'Disabled'
  }
  const legacyPush = options['capabilities/push_notifications']
  if (legacyPush != null) {
    return `${legacyPush}`.toLowerCase() === 'true'
  }
  return false
}

/** Godot enables push for a value it does not understand, but the iOS build will likely fail. */
export function getPushNotificationsWarning(options: Record<string, unknown>): string | undefined {
  if (!hasEntitlementsPush(options)) return undefined
  const value = options['entitlements/push_notifications']
  if (typeof value === 'string' && VALID_PUSH_NOTIFICATION_VALUES.has(value)) return undefined

  const isBlank = value == null || (typeof value === 'string' && value.trim() === '')
  if (isBlank) {
    return (
      '`entitlements/push_notifications` is blank in export_presets.cfg. ' +
      'Godot treats this as on, but your iOS build will likely fail. ' +
      'Set it to `Disabled` or `Production`.'
    )
  }

  return (
    `\`entitlements/push_notifications\` is set to ${JSON.stringify(value)} in export_presets.cfg. ` +
    'Godot treats this as on, but your iOS build will likely fail. ' +
    'Set it to `Disabled`, `Production` or `Development`.'
  )
}

/** Reads the iOS export preset and warns when its push setting is blank or unknown. */
export async function getGodotPushNotificationsWarning(): Promise<string | undefined> {
  const exportPresetsPath = getExportPresetsPath()
  if (!fs.existsSync(exportPresetsPath)) return undefined
  try {
    const exportPresets = await loadExportPresets(exportPresetsPath)
    const preset = findPreset(exportPresets, {platform: 'iOS'})
    return getPushNotificationsWarning(preset?.options ?? {})
  } catch {
    // Malformed presets are reported when the capabilities are loaded.
    return undefined
  }
}

/** Optional override for testing; when set, skip getGodotExportPresets and use these options. */
export interface GetGodotProjectCapabilitiesOverrides {
  options?: Record<string, unknown>
}

// Tells us which capabilities are enabled in the Godot project (for syncing to Apple Bundle ID).
export async function getGodotProjectCapabilities(
  platform: Platform,
  overrides?: GetGodotProjectCapabilitiesOverrides,
) {
  const options: Record<string, unknown> =
    overrides?.options ?? (await getGodotExportPresets(platform)).options ?? {}
  const capabilities: (typeof CapabilityType)[keyof typeof CapabilityType][] = []

  for (const capability of GODOT_SYNCABLE_CAPABILITIES) {
    if (capability.pushKey) {
      if (isPushEnabled(options)) capabilities.push(capability.type)
      continue
    }
    if (!(capability.key in options)) continue
    if (`${options[capability.key]}`.toLowerCase() === 'true') capabilities.push(capability.type)
  }

  const additionalRaw = options['entitlements/additional']
  const fromAdditional = parseEntitlementsAdditional(
    typeof additionalRaw === 'string' ? additionalRaw : '',
  )
  for (const type of fromAdditional) {
    if (!capabilities.includes(type)) capabilities.push(type)
  }

  return capabilities
}

/** Display-only: options that go to plist/device capabilities; we do not sync these. */
export async function getGodotProjectDisplayOnlyCapabilities(platform: Platform): Promise<{
  performanceGamingTier: boolean
  performanceA12: boolean
  capabilitiesAdditional: string[]
}> {
  const exportPresets = await getGodotExportPresets(platform)
  const options: Record<string, unknown> = exportPresets.options ?? {}
  const arr = options['capabilities/additional']
  return {
    performanceGamingTier: `${options['capabilities/performance_gaming_tier']}`.toLowerCase() === 'true',
    performanceA12: `${options['capabilities/performance_a12']}`.toLowerCase() === 'true',
    capabilitiesAdditional: Array.isArray(arr) ? arr.map((x) => `${x}`) : [],
  }
}

export function getGodotProjectConfig(): ConfigFile {
  const cwd = process.cwd()
  const projectGodotPath = path.join(cwd, 'project.godot')
  const projectGodotContent = fs.readFileSync(projectGodotPath, 'utf8')
  const configFile = new ConfigFile()
  const error = configFile.parse(projectGodotContent)
  if (error) {
    throw error
  }
  return configFile
}

export function getGodotProjectName(): null | string {
  try {
    const projectGodotConfig = getGodotProjectConfig()
    return (projectGodotConfig.get_value('application', 'config/name') as string) || null
  } catch {
    return null
  }
}

export async function getGodotAppleBundleIdentifier(): Promise<null | string> {
  // Without a project.godot in this folder there is nothing to read - return quietly
  // instead of printing an ENOENT stack trace in front of the prompt.
  if (!isCWDGodotGame()) return null
  try {
    const preset = await getGodotExportPresets(Platform.IOS)
    return (preset.options?.['application/bundle_identifier'] as string) || null
  } catch (error) {
    console.warn(`Could not read the Godot iOS bundle ID: ${getErrorMessage(error)}`)
    return null
  }
}

export async function getGodotAndroidPackageName(): Promise<null | string> {
  if (!isCWDGodotGame()) return null
  try {
    const preset = await getGodotExportPresets(Platform.ANDROID)
    return (preset.options?.['package/unique_name'] as string) || null
  } catch (error) {
    console.warn(`Could not read the Godot Android package name: ${getErrorMessage(error)}`)
    return null
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : `${error}`
}

export interface DetectedGodotVersion {
  /** True for a Godot 4 project that does not say which 4.x it uses */
  isGuess: boolean
  version: string
}

// config_version is the format of project.godot. Every Godot 4 release uses 5, Godot 3 uses 4 or lower.
const GODOT_4_CONFIG_VERSION = 5

function getLatestGodot4Version(versions: string[]): string {
  const minors = (list: string[]) =>
    list.filter((version) => /^4\.\d+$/.test(version)).map((version) => Number(version.split('.')[1]))
  const found = minors(versions)
  return `4.${Math.max(...(found.length > 0 ? found : minors(SUPPORTED_GODOT_VERSIONS)))}`
}

/**
 * Reads the Godot version from project.godot. config/features holds it, but the line can be
 * missing from a Godot 4 project, for example one that the editor never saved. We then use
 * the latest 4.x in the list and say that it is a guess.
 */
export function readGodotVersion(versions: string[] = SUPPORTED_GODOT_VERSIONS): DetectedGodotVersion {
  const projectGodotConfig = getGodotProjectConfig()
  const features = projectGodotConfig.get_value('application', 'config/features', [])
  // The other entries are names, such as "Mobile" or "C#"
  const version = Array.isArray(features) ? features.find((feature) => /^\d+\.\d+/.test(`${feature}`)) : undefined
  if (version) return {isGuess: false, version: `${version}`}

  const configVersion = Number(projectGodotConfig.get_value('', 'config_version', 0))
  if (configVersion >= GODOT_4_CONFIG_VERSION) return {isGuess: true, version: getLatestGodot4Version(versions)}
  // Godot 3 never writes config/features
  return {isGuess: false, version: '3.6'}
}

// Shown when a game is created with a version that we guessed
export const getGuessedVersionWarning = (version: string) =>
  `Could not find the Godot version in project.godot. Using Godot ${version}.\n` +
  `If you use a different version of Godot, run this command after the game is created:\n\n` +
  `  shipthis game details --gameEngineVersion <version> --force\n\n` +
  `See https://shipth.is/docs/guides/godot-versioning`

export function getGodotVersion(): string {
  return readGodotVersion().version
}

/** Detects the Godot version from project.godot. Returns null when we can't tell. */
export function detectGodotVersion(): DetectedGodotVersion | null {
  try {
    return readGodotVersion()
  } catch {
    return null
  }
}

export type GodotVersionDrift = 'major' | 'minor'

function parseMajorMinor(version: string): null | {major: number; minor: number} {
  const match = version.trim().match(/^(\d+)\.(\d+)/)
  if (!match) return null
  return {major: Number(match[1]), minor: Number(match[2])}
}

/** Compares on major.minor, ignoring the patch. Null when equal or either is unparseable. */
export function getGodotVersionDrift(detected: string, configured: string): GodotVersionDrift | null {
  const a = parseMajorMinor(detected)
  const b = parseMajorMinor(configured)
  if (!a || !b) return null
  if (a.major !== b.major) return 'major'
  if (a.minor !== b.minor) return 'minor'
  return null
}

export function getExportPresetsPath(): string {
  // Get the preset options from any export_presets.cfg if found
  const cwd = process.cwd()
  const filename = 'export_presets.cfg'
  const exportPresetsPath = path.join(cwd, filename)
  return exportPresetsPath
}

// TODO: any differences in the presets between v 3.X and 4.X?
export async function getGodotExportPresets(platform: Platform) {
  const {warn} = console

  // Get Godot version to determine which base preset to use
  const godotVersion = getGodotVersion()
  const majorVersion = getMajorVersion(godotVersion) as GodotMajorVersion

  // Convert Platform enum to Godot platform string
  const godotPlatform: GodotPlatform = platform === Platform.IOS ? 'iOS' : 'Android'

  // Get the base preset for this platform and version
  let presetConfig = getBasePreset(godotPlatform, majorVersion)

  // Get the preset options from any export_presets.cfg if found
  const exportPresetsPath = getExportPresetsPath()

  const isFound = fs.existsSync(exportPresetsPath)
  if (isFound) {
    try {
      const exportPresets = await loadExportPresets(exportPresetsPath)
      // Find the preset with the same platform
      const foundPreset = findPreset(exportPresets, {platform: godotPlatform})

      if (foundPreset) {
        // Merge the preset with base config
        presetConfig = mergePresets(presetConfig, foundPreset)
      } else {
        warn(`Preset ${platform} not found in ${exportPresetsPath} - will use defaults`)
      }
    } catch (error) {
      warn(`Error loading ${exportPresetsPath}: ${error} - will use defaults`)
    }
  } else {
    warn(`Export presets not found at ${exportPresetsPath} - will use defaults`)
  }

  return presetConfig
}

export function getGradleBuildOptionKey(majorVersion: GodotMajorVersion): string {
  return majorVersion === 4 ? 'gradle_build/use_gradle_build' : 'custom_build/use_custom_build'
}

export function getExportFormatOptionKey(majorVersion: GodotMajorVersion): string {
  return majorVersion === 4 ? 'gradle_build/export_format' : 'custom_build/export_format'
}

// Tells us if Gradle build is enabled in export_presets.cfg
// This uses getGodotExportPresets which uses the base preset if no config file
// The base preset has Gradle enabled by default
export async function isGradleBuildEnabled(): Promise<boolean> {
  const godotVersion = getGodotVersion()
  const majorVersion = getMajorVersion(godotVersion) as GodotMajorVersion
  const preset = await getGodotExportPresets(Platform.ANDROID)
  const buildOptionKey = getGradleBuildOptionKey(majorVersion)
  const isEnabled = preset.options?.[buildOptionKey]
  return isEnabled === true || isEnabled === 'true'
}

// Sets the Gradle build option in export_presets.cfg
// If the file does not exist, it will be created
export async function setGradleBuildEnabled(value: boolean): Promise<void> {
  const exportPresetsPath = getExportPresetsPath()
  let exportPresets: ExportPresetsFile = {presets: []}
  if (fs.existsSync(exportPresetsPath)) {
    exportPresets = await loadExportPresets(exportPresetsPath)
  } else {
    console.warn(`Export presets not found at ${exportPresetsPath} - creating new file`)
  }
  const godotVersion = getGodotVersion()
  const majorVersion = getMajorVersion(godotVersion) as GodotMajorVersion
  let androidPreset = findPreset(exportPresets, {platform: 'Android'})
  if (!androidPreset) {
    androidPreset = getBasePreset('Android', majorVersion)
    exportPresets.presets.push(androidPreset)
  }
  const buildOptionKey = getGradleBuildOptionKey(majorVersion)
  androidPreset.options = androidPreset.options || {}
  androidPreset.options[buildOptionKey] = value
  // If we are setting to false (legacy build), also change the export format to APK
  const exportFormatOptionKey = getExportFormatOptionKey(majorVersion)
  if (value === false) {
    androidPreset.options[exportFormatOptionKey] = 0; // APK
  }
  await saveExportPresets(exportPresetsPath, exportPresets)
}
