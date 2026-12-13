// Test-only mailbox for exercising the real route without sending external mail.
// Start on a loopback-only port: node tests/support/recovery-mailbox.mjs
import { createServer } from 'node:http'
const port = requiredPort()
const mail = new Map()

function requiredPort() {
  const value = Number(process.env.TEST_RECOVERY_MAIL_PORT)
  if (!Number.isInteger(value) || value < 1024 || value > 65535) throw new Error('Set TEST_RECOVERY_MAIL_PORT.')
  return value
}

createServer(async (req, res) => {
  if (req.url === '/emails' && req.method === 'POST') {
    let body = ''
    for await (const chunk of req) body += chunk
    const entry = JSON.parse(body)
    if (!entry.to?.[0]) { res.writeHead(400).end(); return }
    const mailbox = mail.get(entry.to[0]) ?? []
    mailbox.push(entry)
    mail.set(entry.to[0], mailbox)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: 'test-only' }))
    return
  }
  const email = new URL(req.url, 'http://127.0.0.1').searchParams.get('email')
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(mail.get(email) ?? []))
}).listen(port, '127.0.0.1')
