import {AxiosError} from 'axios'
import {expect} from 'chai'

import {HandledError} from '@cli/types/index.js'
import {
  getArchivedGameError,
  getErrorMessage,
  getNoGameError,
  getS3Error,
  isRetryable,
  toAppleHandledError,
  toHandledError,
} from '@cli/utils/errors.js'

// The shape Spaces really answers with, taken from a live failed request
const s3Error = (code: string, message: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message}</Message>` +
  `<Resource>bucket/key.zip</Resource><RequestId>not available</RequestId></Error>`

describe('getS3Error (utils/errors)', () => {
  it('names what failed and keeps the status', async () => {
    const error = await getS3Error(new Response('no', {status: 403, statusText: 'Forbidden'}), 'Part 3')

    expect(error).to.be.instanceOf(Error)
    expect(error.message).to.equal('Part 3 failed: 403 Forbidden')
    expect(error.status).to.equal(403)
  })

  it('says what S3 said, rather than the status text', async () => {
    const body = s3Error(
      'RequestTimeout',
      'Your socket connection to the server was not read from or written to within the timeout period.',
    )
    const error = await getS3Error(new Response(body, {status: 400, statusText: 'Bad Request'}), 'Part 8')

    expect(error.code).to.equal('RequestTimeout')
    expect(error.message).to.equal(
      'Part 8 failed: 400 RequestTimeout - Your socket connection to the server was not read from ' +
        'or written to within the timeout period.',
    )
  })
})

describe('isRetryable (utils/errors)', () => {
  it('retries an error that has no status', () => {
    expect(isRetryable(new Error('fetch failed'))).to.equal(true)
  })

  it('retries a server error and the two wait-and-see client errors', () => {
    expect(isRetryable({status: 503})).to.equal(true)
    expect(isRetryable({status: 408})).to.equal(true)
    expect(isRetryable({status: 429})).to.equal(true)
  })

  it('does not retry the other client errors', () => {
    expect(isRetryable({status: 400})).to.equal(false)
    expect(isRetryable({status: 401})).to.equal(false)
    expect(isRetryable({status: 404})).to.equal(false)
  })

  // An authenticated call cannot recover from a 403. A caller that can, such as
  // uploadPart with a stale signed URL, handles its own 403.
  it('does not retry a 403', () => {
    expect(isRetryable({status: 403})).to.equal(false)
  })

  it('reads the status axios sets on the errors it throws', async () => {
    expect(isRetryable(await getS3Error(new Response('', {status: 404}), 'Part 1'))).to.equal(false)
  })

  // A dropped network leaves a part half sent, and S3 answers 400 RequestTimeout.
  // Giving up there loses the whole upload, which is what a 700MB test did.
  it('retries a 400 that S3 named RequestTimeout', async () => {
    const body = s3Error('RequestTimeout', 'Your socket connection to the server was not read from or written to.')
    const error = await getS3Error(new Response(body, {status: 400, statusText: 'Bad Request'}), 'Part 8')

    expect(isRetryable(error)).to.equal(true)
  })

  it('does not retry a 400 that S3 named InvalidPart', async () => {
    const body = s3Error('InvalidPart', 'One or more of the specified parts could not be found.')
    const error = await getS3Error(new Response(body, {status: 400, statusText: 'Bad Request'}), 'Complete')

    expect(isRetryable(error)).to.equal(false)
  })

  it('falls back to the status when the body names nothing', async () => {
    const error = await getS3Error(new Response('not xml', {status: 503}), 'Part 1')

    expect(error.code).to.equal(undefined)
    expect(isRetryable(error)).to.equal(true)
  })
})

describe('getNoGameError (utils/errors)', () => {
  it('names both wizards when the command knows no platform', () => {
    const {suggestions} = getNoGameError('shipthis game status')

    expect(suggestions).to.include('shipthis game wizard android')
    expect(suggestions).to.include('shipthis game wizard ios')
  })

  it('names the android wizard alone for --platform android', () => {
    const {suggestions} = getNoGameError('shipthis game status', 'android')

    expect(suggestions).to.include('shipthis game wizard android')
    expect(suggestions).to.not.include('shipthis game wizard ios')
  })

  it('names the iOS wizard alone for --platform ios', () => {
    const {suggestions} = getNoGameError('shipthis game status', 'ios')

    expect(suggestions).to.include('shipthis game wizard ios')
    expect(suggestions).to.not.include('shipthis game wizard android')
  })

  it('names the command the user typed in the --gameId suggestion', () => {
    const {suggestions} = getNoGameError('shipthis game details')

    expect(suggestions).to.include('shipthis game details --gameId <id>')
  })

  // An empty name would build `shipthis --gameId <id>`, which is not a command.
  it('drops the --gameId suggestion when there is no command name', () => {
    const {suggestions} = getNoGameError('')

    expect(suggestions?.some((s) => s.includes('--gameId'))).to.equal(false)
    expect(suggestions).to.deep.equal([
      'shipthis game wizard android',
      'shipthis game wizard ios',
      'shipthis game create --name "My Game"',
    ])
  })

  // The fault issue 252 reports. `shipthis game wizard` alone fails on the missing arg.
  it('never suggests the wizard without a platform', () => {
    for (const platform of [undefined, 'android', 'ios']) {
      const {suggestions} = getNoGameError('shipthis game status', platform)
      expect(suggestions).to.not.include('shipthis game wizard')
    }
  })

  it('points at the docs page for setting a game up', () => {
    expect(getNoGameError('shipthis game status').ref).to.equal('https://shipth.is/docs/create-a-project')
  })
})

// The shape the Developer Portal really answers with, taken from a live failed request
const appleError = (status: number, errors: object[]) =>
  Object.assign(new Error('Apple 403 detected - Access forbidden.'), {response: {data: {errors}, status}})

const membershipDetail =
  "You currently don't have access to this membership resource. Contact your team's Account Holder, Example User, or an Admin."

describe('toAppleHandledError (utils/errors)', () => {
  it('explains the 403 Apple sends for the team membership', () => {
    const error = appleError(403, [
      {code: 'FORBIDDEN_ERROR', detail: membershipDetail, resultCode: 1200, status: '403'},
    ])
    const handled = toAppleHandledError(error)

    expect(handled).to.be.instanceOf(HandledError)
    expect(handled.message).to.include('https://developer.apple.com/account')
    expect(handled.message).to.include('agreement')
    expect(handled.message).to.include(`Apple said: ${membershipDetail}`)
  })

  it('knows the membership error by its detail when the resultCode is missing', () => {
    const error = appleError(403, [{code: 'FORBIDDEN_ERROR', detail: membershipDetail, status: '403'}])

    expect(toAppleHandledError(error)).to.be.instanceOf(HandledError)
  })

  it('explains the 403 App Store Connect sends for the same problem', () => {
    const error = appleError(403, [
      {code: 'FORBIDDEN_ERROR', detail: 'The API key in use does not allow this request', status: '403'},
    ])

    expect(toAppleHandledError(error)).to.be.instanceOf(HandledError)
  })

  it('leaves other 403s from Apple as they are', () => {
    const error = appleError(403, [{code: 'FORBIDDEN_ERROR', detail: 'Some other reason', status: '403'}])

    expect(toAppleHandledError(error)).to.equal(error)
  })

  it('leaves errors that are not a 403 as they are', () => {
    const error = appleError(500, [{detail: membershipDetail, resultCode: 1200}])

    expect(toAppleHandledError(error)).to.equal(error)
    const plain = new Error('boom')
    expect(toAppleHandledError(plain)).to.equal(plain)
  })
})

describe('archived game errors (utils/errors)', () => {
  const gameId = 'a1b2c3d4-0000-4000-8000-000000000000'

  it('names the game and suggests unarchive with its --gameId', () => {
    const {message, suggestions} = getArchivedGameError(gameId)

    expect(message).to.equal('Game "a1b2c3d4" is archived. You cannot ship an archived game.')
    expect(suggestions).to.deep.equal(['shipthis game unarchive --gameId a1b2c3d4'])
  })

  it('turns the 409 from the upload routes into the unarchive hint', () => {
    const error = {
      response: {
        data: {code: 'PROJECT_ARCHIVED', error: 'This game is archived. Unarchive it to ship it.'},
        status: 409,
      },
    }

    expect(getErrorMessage(error)).to.equal(
      'This game is archived. You cannot ship an archived game.\n' +
        'Please run `shipthis game unarchive` to unarchive it.',
    )
  })

  it('leaves other API errors as they are', () => {
    const error = {response: {data: {error: 'Upload not found'}, status: 404}}

    expect(getErrorMessage(error)).to.equal('Upload not found')
  })
})

describe('toHandledError (utils/errors)', () => {
  // The status command reads the code to tell an expired login from no internet
  it('keeps the 401 status code', () => {
    const error = Object.assign(new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST'), {
      response: {status: 401},
    })
    const handled = toHandledError(error)

    expect(handled).to.be.instanceOf(HandledError)
    expect(handled.message).to.include('shipthis login')
    expect(handled.statusCode).to.equal(401)
  })

  it('keeps the status code of the other errors it handles', () => {
    const error = Object.assign(new AxiosError('Request failed with status code 404', 'ERR_BAD_REQUEST'), {
      response: {status: 404},
    })

    expect(toHandledError(error).statusCode).to.equal(404)
  })

  it('gives no status code for a network error', () => {
    const handled = toHandledError(new AxiosError('Network Error', 'ERR_NETWORK'))

    expect(handled).to.be.instanceOf(HandledError)
    expect(handled.message).to.equal('Please check your internet connection.')
    expect(handled.statusCode).to.equal(undefined)
  })
})
