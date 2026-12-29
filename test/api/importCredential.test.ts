import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import axios, {AxiosError, type InternalAxiosRequestConfig} from 'axios'
import {expect} from 'chai'

import {importCredential} from '@cli/api/credentials/import.js'
import {CredentialsType, HandledError, Platform} from '@cli/types/index.js'

describe('importCredential', () => {
  const originalAdapter = axios.defaults.adapter
  let zipPath: string

  beforeEach(() => {
    zipPath = path.join(os.tmpdir(), `shipthis-import-test-${process.pid}.zip`)
    fs.writeFileSync(zipPath, 'not-a-real-zip')
  })

  afterEach(() => {
    axios.defaults.adapter = originalAdapter
    fs.rmSync(zipPath, {force: true})
  })

  it('reports the error from the backend for a 400', async () => {
    const backendError =
      'Unexpected file "wrong-name.json". This ZIP must contain: privateKey.json (optional: serialNumber.txt)'

    axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      const ok = (data: unknown) => ({config, data, headers: {}, status: 200, statusText: 'OK'})
      if (config.url?.endsWith('/credentials/import/url')) return ok({url: 'https://upload.invalid', uuid: 'u'})
      if (config.method === 'put') return ok('')
      throw new AxiosError('Request failed with status code 400', 'ERR_BAD_REQUEST', config, {}, {
        config,
        data: {error: backendError},
        headers: {},
        status: 400,
        statusText: 'Bad Request',
      })
    }

    try {
      await importCredential({platform: Platform.IOS, type: CredentialsType.KEY, zipPath})
      expect.fail('Expected importCredential to reject')
    } catch (error) {
      // A HandledError is shown without a stack trace
      expect(error).to.be.instanceOf(HandledError)
      expect((error as HandledError).message).to.equal(backendError)
      expect((error as HandledError).statusCode).to.equal(400)
    }
  })
})
