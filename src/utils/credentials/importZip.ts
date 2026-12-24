import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {v4 as uuid} from 'uuid'
import {ZipFile} from 'yazl'

// The backend reads the key from a ZIP with fixed file names. Google names a
// downloaded service account key after the project, so a single JSON key file
// is wrapped as privateKey.json before upload. ZIP files are uploaded
// unchanged: the backend handles their layout and reports bad archives.
export const ANDROID_API_KEY_FILE_NAME = 'privateKey.json'

export interface PreparedCredentialZip {
  cleanup: () => Promise<void>
  zipPath: string
}

const looksLikeZip = (buffer: Buffer): boolean => buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b

const parseJson = (buffer: Buffer): unknown => JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''))

const readServiceAccountKey = (buffer: Buffer, filePath: string): Buffer => {
  let parsed: unknown
  try {
    parsed = parseJson(buffer)
  } catch {
    throw new Error(`The file ${filePath} is not a ZIP file or a valid JSON key file.`)
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`The file ${filePath} is not a JSON key file.`)
  }
  const key = parsed as Record<string, unknown>
  if (key.type !== 'service_account') {
    throw new Error(`The file ${filePath} is not a service account key file: expected "type": "service_account".`)
  }
  if (typeof key.private_key !== 'string' || key.private_key.length === 0) {
    throw new Error(`The file ${filePath} is not a service account key file: missing "private_key".`)
  }
  return buffer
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
      // The archive holds a private key, so it is readable only by its owner.
      const outputStream = fs.createWriteStream(zipPath, {mode: 0o600})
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

// Accepts either the service account JSON key file downloaded from Google
// Cloud, which is wrapped as a ZIP containing privateKey.json, or an existing
// ZIP file, which is passed through unchanged.
export async function prepareAndroidApiKeyZip(filePath: string): Promise<PreparedCredentialZip> {
  const fileBuffer = await fs.promises.readFile(filePath)

  if (looksLikeZip(fileBuffer)) {
    return {cleanup: async () => {}, zipPath: filePath}
  }

  return writeApiKeyZip(readServiceAccountKey(fileBuffer, filePath))
}
