import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

import {expect} from 'chai'
import {ZipFile} from 'yazl'

import {ANDROID_API_KEY_FILE_NAME, prepareAndroidApiKeyZip} from '@cli/utils/credentials/importZip.js'

const KEY_JSON = JSON.stringify({private_key: 'secret-key', type: 'service_account'})

async function writeTestZip(filePath: string, files: Record<string, string>): Promise<void> {
  const zipFile = new ZipFile()
  for (const [name, contents] of Object.entries(files)) zipFile.addBuffer(Buffer.from(contents), name)
  await new Promise<void>((resolve, reject) => {
    const outputStream = fs.createWriteStream(filePath)
    outputStream.on('error', reject)
    outputStream.on('close', resolve)
    zipFile.outputStream.on('error', reject)
    zipFile.outputStream.pipe(outputStream)
    zipFile.end()
  })
}

// Minimal single-disk ZIP reader for the archives yazl writes (no data descriptors).
function readZip(filePath: string): Record<string, string> {
  const buffer = fs.readFileSync(filePath)
  const entries: Record<string, string> = {}
  let offset = 0
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8)
    const compressedSize = buffer.readUInt32LE(offset + 18)
    const fileNameLength = buffer.readUInt16LE(offset + 26)
    const extraLength = buffer.readUInt16LE(offset + 28)
    const name = buffer.toString('utf8', offset + 30, offset + 30 + fileNameLength)
    const dataStart = offset + 30 + fileNameLength + extraLength
    const data = buffer.subarray(dataStart, dataStart + compressedSize)
    if (method === 0) entries[name] = data.toString('utf8')
    else if (method === 8) entries[name] = zlib.inflateRawSync(data).toString('utf8')
    else throw new Error(`Unsupported ZIP compression method ${method}`)
    offset = dataStart + compressedSize
  }
  return entries
}

async function expectRejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise
  } catch (error) {
    return error as Error
  }
  expect.fail('Expected prepareAndroidApiKeyZip to reject')
}

describe('prepareAndroidApiKeyZip', () => {
  let workDir: string

  beforeEach(() => {
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shipthis-apikey-test-'))
  })

  afterEach(() => {
    fs.rmSync(workDir, {force: true, recursive: true})
  })

  it('wraps a JSON key file named by Google as privateKey.json and cleans up', async () => {
    const keyPath = path.join(workDir, 'my-project-123456-abcdef.json')
    fs.writeFileSync(keyPath, KEY_JSON)

    const prepared = await prepareAndroidApiKeyZip(keyPath)

    expect(fs.existsSync(prepared.zipPath)).to.equal(true)
    expect(readZip(prepared.zipPath)).to.deep.equal({[ANDROID_API_KEY_FILE_NAME]: KEY_JSON})
    if (process.platform !== 'win32') {
      expect(fs.statSync(prepared.zipPath).mode & 0o777).to.equal(0o600)
    }
    await prepared.cleanup()
    expect(fs.existsSync(prepared.zipPath)).to.equal(false)
  })

  it('passes a ZIP file through unchanged', async () => {
    const keyPath = path.join(workDir, 'apiKey.zip')
    await writeTestZip(keyPath, {
      '.DS_Store': 'junk',
      '__MACOSX/._privateKey.json': 'junk',
      'folder/privateKey.json': KEY_JSON,
    })
    const before = fs.readFileSync(keyPath)

    const prepared = await prepareAndroidApiKeyZip(keyPath)

    expect(prepared.zipPath).to.equal(keyPath)
    await prepared.cleanup()
    expect(fs.readFileSync(keyPath).equals(before)).to.equal(true)
  })

  it('rejects a JSON file whose type is not service_account', async () => {
    const keyPath = path.join(workDir, 'authorized_user.json')
    fs.writeFileSync(keyPath, JSON.stringify({private_key: 'secret-key', type: 'authorized_user'}))

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('"type": "service_account"')
  })

  it('rejects a JSON file without a private_key', async () => {
    const keyPath = path.join(workDir, 'no-key.json')
    fs.writeFileSync(keyPath, JSON.stringify({type: 'service_account'}))

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('missing "private_key"')
  })

  it('rejects a JSON file with an empty private_key', async () => {
    const keyPath = path.join(workDir, 'empty-key.json')
    fs.writeFileSync(keyPath, JSON.stringify({private_key: '', type: 'service_account'}))

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('missing "private_key"')
  })

  it('rejects a JSON file that is not an object', async () => {
    const keyPath = path.join(workDir, 'array.json')
    fs.writeFileSync(keyPath, '[]')

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('is not a JSON key file')
  })

  it('rejects a file that is neither a ZIP nor a JSON key', async () => {
    const keyPath = path.join(workDir, 'key.p8')
    fs.writeFileSync(keyPath, 'not a zip or json')

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('not a ZIP file or a valid JSON key file')
  })
})
