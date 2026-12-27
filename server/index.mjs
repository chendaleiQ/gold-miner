import { createApp } from './app.mjs'

const port = Number(process.env.PORT || 3000)
const server = createApp()
server.listen(port, process.env.HOST || '0.0.0.0', () => {
  console.log(`Gold Miner listening on port ${port}`)
})
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close())
