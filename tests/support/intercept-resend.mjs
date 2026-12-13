// Import only into a test server with synthetic credentials. Fail closed if
// the test transport cannot intercept the fixed Resend API endpoint.
const port = Number(process.env.TEST_RECOVERY_MAIL_PORT)
if (!Number.isInteger(port) || port < 1024 || port > 65535 || process.env.RESEND_API_KEY !== 'test-only-no-resend-key') {
  throw new Error('The test email interceptor must have a loopback port and a test-only key.')
}
const nativeFetch = globalThis.fetch
globalThis.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input, 'http://127.0.0.1')
  if (url.hostname !== 'api.resend.com') return nativeFetch(input, options)
  if (url.href !== 'https://api.resend.com/emails' || options?.method !== 'POST') {
    throw new Error('Unexpected Resend request in recovery tests.')
  }
  const headers = new Headers(options.headers)
  headers.delete('authorization')
  return nativeFetch('http://127.0.0.1:' + port + '/emails', { ...options, headers })
}
