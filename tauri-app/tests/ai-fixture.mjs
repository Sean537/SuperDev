// Local-only mock for the integration build. No user credentials or remote AI calls.
import { createServer } from 'node:http'
const server = createServer(async (req, res) => {
  try {
    let body = ''
    for await (const chunk of req) body += chunk
    const { messages } = JSON.parse(body)
    const prompt = messages[0].content
    let content = 'return 42;'
    if (prompt.includes('workspace files')) {
      if (!messages[1].content.includes('agent-demo.cpp')) throw Error('missing context')
      content = JSON.stringify({
        files: [
          { path: 'agent-demo.cpp', text: 'int answer(){return 42;}\n' },
          { path: 'agent-added.hpp', text: 'int answer();\n' },
        ],
      })
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { content } }] }))
  } catch {
    res.writeHead(400).end()
  }
})
server.listen(15783, '127.0.0.1')
setTimeout(() => server.close(), 125000).unref()
