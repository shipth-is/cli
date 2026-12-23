import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {expect} from 'chai'
import {fromBufferPromise} from 'yauzl'
import {ZipFile} from 'yazl'

import {ANDROID_API_KEY_FILE_NAME, prepareAndroidApiKeyZip} from '@cli/utils/credentials/importZip.js'

const KEY_JSON = JSON.stringify({private_key: 'secret-key', type: 'service_account'})

async function writeTestZip(
  filePath: string,
  files: Record<string, string>,
  directories: string[] = [],
): Promise<void> {
  const zipFile = new ZipFile()
  for (const directory of directories) zipFile.addEmptyDirectory(directory)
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

async function readZip(filePath: string): Promise<Record<string, string>> {
  const zipFile = await fromBufferPromise(await fs.promises.readFile(filePath))
  const entries: Record<string, string> = {}
  for await (const entry of zipFile.eachEntry()) {
    const stream = await zipFile.openReadStreamPromise(entry)
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    entries[entry.fileName] = Buffer.concat(chunks).toString('utf8')
  }
  zipFile.close()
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
    expect(await readZip(prepared.zipPath)).to.deep.equal({[ANDROID_API_KEY_FILE_NAME]: KEY_JSON})
    await prepared.cleanup()
    expect(fs.existsSync(prepared.zipPath)).to.equal(false)
  })

  it('renames a single JSON file inside a ZIP to privateKey.json', async () => {
    const keyPath = path.join(workDir, 'apiKey.zip')
    await writeTestZip(keyPath, {'my-project-123456-abcdef.json': KEY_JSON})

    const prepared = await prepareAndroidApiKeyZip(keyPath)

    expect(await readZip(prepared.zipPath)).to.deep.equal({[ANDROID_API_KEY_FILE_NAME]: KEY_JSON})
    await prepared.cleanup()
  })

  it('accepts a ZIP with a folder and macOS metadata, keeping only the key', async () => {
    const keyPath = path.join(workDir, 'apiKey.zip')
    await writeTestZip(
      keyPath,
      {
        '.DS_Store': 'junk',
        '__MACOSX/folder/._privateKey.json': 'junk',
        'folder/privateKey.json': KEY_JSON,
      },
      ['folder/'],
    )

    const prepared = await prepareAndroidApiKeyZip(keyPath)

    expect(await readZip(prepared.zipPath)).to.deep.equal({[ANDROID_API_KEY_FILE_NAME]: KEY_JSON})
    await prepared.cleanup()
  })

  it('rejects a ZIP without a JSON key file and names the files it found', async () => {
    const keyPath = path.join(workDir, 'apiKey.zip')
    await writeTestZip(keyPath, {'notes.txt': 'hello'}, ['folder/'])

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('does not contain a JSON key file')
    expect(error.message).to.include(ANDROID_API_KEY_FILE_NAME)
    expect(error.message).to.include('notes.txt')
  })

  it('rejects a ZIP with more than one JSON file', async () => {
    const keyPath = path.join(workDir, 'apiKey.zip')
    await writeTestZip(keyPath, {'first.json': KEY_JSON, 'second.json': KEY_JSON})

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('more than one JSON file')
    expect(error.message).to.include('first.json')
    expect(error.message).to.include('second.json')
  })

  it('rejects a ZIP whose JSON key is not valid JSON', async () => {
    const keyPath = path.join(workDir, 'apiKey.zip')
    await writeTestZip(keyPath, {'privateKey.json': 'not json'})

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('not valid JSON')
  })

  it('rejects a file that is neither a ZIP nor a JSON key', async () => {
    const keyPath = path.join(workDir, 'key.p8')
    fs.writeFileSync(keyPath, 'not a zip or json')

    const error = await expectRejection(prepareAndroidApiKeyZip(keyPath))

    expect(error.message).to.include('not a ZIP file or a valid JSON key file')
  })
})
