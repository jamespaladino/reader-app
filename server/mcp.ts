// Holster's MCP server, over stdio. Register it with an MCP client as `node /path/to/holster/server/mcp.ts`.
//   node server/mcp.ts          serve the library (what the MCP client runs)
//   node server/mcp.ts login    sign in once with your Holster email and password
//   node server/mcp.ts logout   forget the saved session
// stdout carries the protocol, so messages for people go to stderr.
import { rm } from 'node:fs/promises'
import { createInterface } from 'node:readline/promises'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createClientWithSession, localSource, sessionFile, signIn } from './library-data.ts'
import { createLibraryServer } from './library-mcp.ts'
import { methodNamed } from './recommend-mcp.ts'

async function ask(question: string) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try { return (await prompt.question(question)).trim() } finally { prompt.close() }
}

// Reads a line without echoing it.
function askHidden(question: string) {
  const input = process.stdin
  if (!input.isTTY) return ask(question)
  process.stdout.write(question)
  return new Promise<string>((done, fail) => {
    let value = ''
    const finish = (error?: Error) => {
      input.setRawMode(false)
      input.pause()
      input.off('data', onData)
      process.stdout.write('\n')
      if (error) fail(error)
      else done(value)
    }
    const onData = (chunk: Buffer) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\r' || character === '\n') return finish()
        if (character === '\u0003') return finish(new Error('Cancelled.'))
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1)
        else value += character
      }
    }
    input.setRawMode(true)
    input.resume()
    input.on('data', onData)
  })
}

async function login() {
  const email = process.env.HOLSTER_EMAIL || await ask('Holster email: ')
  const password = await askHidden('Password: ')
  const signedIn = await signIn(email, password)
  console.log(`Signed in as ${signedIn}. The session is saved in ${sessionFile}; MCP clients can now read your library.`)
}

async function serve() {
  const source = localSource(await createClientWithSession())
  const handle = serveStdio(() => createLibraryServer(source, { method: methodNamed(process.env.HOLSTER_RECOMMENDATIONS) }), { onerror: error => console.error(error) })
  process.stdin.on('end', () => void handle.close().finally(() => process.exit(0)))
}

const command = process.argv[2]
try {
  if (command === 'login') await login()
  else if (command === 'logout') { await rm(sessionFile, { force: true }); console.log('Signed out.') }
  else if (!command) await serve()
  else throw new Error(`Unknown command "${command}". Use login, logout, or no command to serve.`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
