import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {v4 as uuid} from 'uuid'
import {fromBufferPromise} from 'yauzl'
import {ZipFile} from 'yazl'

// The backend reads credentials from a ZIP with fixed file names. Google names
// a downloaded service account key after the project, so a single JSON file
// in a ZIP is rewritten to privateKey.json before upload. Repackaging also
// drops folders and macOS metadata that make the backend ZIP reader fail.
export const ANDROID_API_KEY_FILE_NAME = 'privateKey.json'

export interface PreparedCredentialZip {
  cleanup: () => Promise<void>
  zipPath: string
}

interface ZipEntry {
  buffer: Buffer
  fileName: string
}

const isJunkEntry = (fileName: string): boolean => {
  const segments = fileName.split('/')
  return segments[0] === '__MACOSX' || segments.at(-1) === '.DS_Store'
}

const looksLikeZip = (buffer: Buffer): boolean => buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b

const describeEntries = (entries: ZipEntry[]): string => {
  if (entries.length === 0) return 'no files'
  const names = entries.slice(0, 10).map((entry) => entry.fileName)
  if (entries.length > names.length) names.push(`and ${entries.length - names.length} more`)
  return names.join(', ')
}

const parseJson = (buffer: Buffer): unknown => JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''))

const readZipEntries = async (zipBuffer: Buffer, filePath: string): Promise<ZipEntry[]> => {
  try {
    const zipFile = await fromBufferPromise(zipBuffer)
    const entries: ZipEntry[] = []
    try {
      for await (const entry of zipFile.eachEntry()) {
        // Directories are entries too, and the backend reader trips over them
        if (entry.fileName.endsWith('/')) continue
        if (isJunkEntry(entry.fileName)) continue
        const stream = await zipFile.openReadStreamPromise(entry)
        const chunks: Buffer[] = []
        for await (const chunk of stream) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
        }
        entries.push({buffer: Buffer.concat(chunks), fileName: entry.fileName})
      }
    } finally {
      zipFile.close()
    }
    return entries
  } catch {
    throw new Error(
      `Could not read ${filePath} as a ZIP file. Use a ZIP containing ${ANDROID_API_KEY_FILE_NAME} or the JSON key file itself.`,
    )
  }
}

const writeApiKeyZip = async (keyBuffer: Buffer): Promise<PreparedCredentialZip> => {
  const zipPath = path.join(os.tmpdir(), `shipthis-apiKey-${uuid()}.zip`)
  const cleanup = async () => {
    await fs.promises.rm(zipPath, {force: true}).catch(() => {})
  }

  try {
    const zipFile = new ZipFile()
    zipFile.addBuffer(keyBuffer, ANDROID_API_KEY_FILE_NAME)
    await new Promise<void>((resolve, reject) => {
      const outputStream = fs.createWriteStream(zipPath)
      let failure: Error | null = null
      const fail = (error: Error) => {
        if (failure) return
        failure = error
        outputStream.destroy()
      }
      zipFile.on('error', fail)
      zipFile.outputStream.on('error', fail)
      outputStream.on('error', fail)
      outputStream.on('close', () => (failure ? reject(failure) : resolve()))
      zipFile.outputStream.pipe(outputStream)
      zipFile.end()
    })
  } catch (error) {
    await cleanup()
    throw error
  }

  return {cleanup, zipPath}
}

// Accepts either the JSON key file downloaded from Google Cloud or a ZIP
// containing it (under any name, at the top level or in a folder) and returns
// a ZIP with exactly privateKey.json at its root.
export async function prepareAndroidApiKeyZip(filePath: string): Promise<PreparedCredentialZip> {
  const fileBuffer = await fs.promises.readFile(filePath)

  if (looksLikeZip(fileBuffer)) {
    const entries = await readZipEntries(fileBuffer, filePath)
    const rootKey = entries.find((entry) => entry.fileName === ANDROID_API_KEY_FILE_NAME)
    const jsonEntries = entries.filter((entry) => entry.fileName.toLowerCase().endsWith('.json'))
    const keyEntry = rootKey ?? (jsonEntries.length === 1 ? jsonEntries[0] : undefined)

    if (!keyEntry) {
      if (entries.length === 0) {
        throw new Error(
          `The ZIP file ${filePath} does not contain any files. It must contain ${ANDROID_API_KEY_FILE_NAME}.`,
        )
      }
      if (jsonEntries.length === 0) {
        throw new Error(
          `The ZIP file ${filePath} does not contain a JSON key file. It must contain ${ANDROID_API_KEY_FILE_NAME} (found: ${describeEntries(entries)}).`,
        )
      }
      throw new Error(
        `The ZIP file ${filePath} contains more than one JSON file. It must contain only ${ANDROID_API_KEY_FILE_NAME} (found: ${describeEntries(entries)}).`,
      )
    }

    try {
      parseJson(keyEntry.buffer)
    } catch {
      throw new Error(`The file ${keyEntry.fileName} in ${filePath} is not valid JSON.`)
    }
    return writeApiKeyZip(keyEntry.buffer)
  }

  let parsed: unknown
  try {
    parsed = parseJson(fileBuffer)
  } catch {
    throw new Error(`The file ${filePath} is not a ZIP file or a valid JSON key file.`)
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`The file ${filePath} is not a JSON key file.`)
  }
  return writeApiKeyZip(fileBuffer)
}
