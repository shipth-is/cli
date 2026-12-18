import {detectGodotVersion, getGodotVersionDrift} from '@cli/utils/godot.js'

const getVersionMismatch = (detected: string, configured: string) =>
  `Your project.godot targets Godot ${detected}, but this game builds with Godot ${configured}.`

// The commands go on their own lines so they stand out - this.error() and console.warn
// both preserve newlines.
const getVersionFixHint = (detected: string) =>
  `To build with Godot ${detected}, update the game:\n\n` +
  `  shipthis game details --gameEngineVersion ${detected} --force\n\n` +
  `Or ship once without changing the game:\n\n` +
  `  shipthis game ship --gameEngineVersion ${detected}`

const getMajorDriftError = (detected: string, configured: string) =>
  `${getVersionMismatch(detected, configured)}\n` +
  `Building a Godot ${detected} project with Godot ${configured} does not produce a working game, ` +
  `so the build was not started.\n\n` +
  getVersionFixHint(detected)

const getMinorDriftWarning = (detected: string, configured: string) =>
  `${getVersionMismatch(detected, configured)}\n\n` + getVersionFixHint(detected)

// We only know that it is a Godot 4 project, so do not say that it targets the version we guessed
const getGuessedMajorDriftError = (guessed: string, configured: string) =>
  `This is a Godot ${guessed.split('.')[0]} project, but this game is set to build with Godot ${configured}.\n` +
  `Godot ${configured} cannot open a Godot ${guessed.split('.')[0]} project, so the build was not started.\n\n` +
  `${getVersionFixHint(guessed)}\n\n` +
  `Could not find the exact version in project.godot. ` +
  `If you use a different version of Godot, replace ${guessed} with your version.`

/**
 * gameEngineVersion is detected once at create time and drifts when the project is upgraded.
 * A major drift does not build correctly, so throw before we publish one. A minor drift only
 * warns, and says nothing when we guessed the minor.
 */
export function checkGodotVersion(configured: string | undefined, warnLog: (message: string) => void): void {
  const detected = detectGodotVersion()
  if (!detected || !configured) return
  const {isGuess, version} = detected
  const drift = getGodotVersionDrift(version, configured)
  if (drift === 'major') {
    throw new Error(isGuess ? getGuessedMajorDriftError(version, configured) : getMajorDriftError(version, configured))
  }

  if (drift === 'minor' && !isGuess) warnLog(getMinorDriftWarning(version, configured))
}
