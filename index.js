const { default: makeWASocket, useMultiFileAuthState, downloadMediaMessage, DisconnectReason } = require('@whiskeysockets/baileys')
const pino = require('pino')
const fs = require('fs')
const path = require('path')
const { exec } = require('child_process')
const ffmpegPath = require('ffmpeg-static')

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('session')
  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: true,
    browser: ['Bot Saudio', 'Chrome', '1.0']
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut
      console.log('Koneksi putus, reconnect:', shouldReconnect)
      if (shouldReconnect) start()
    } else if (connection === 'open') {
      console.log('BOT ONLINE')
    }
  })

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0]
    if (!msg.message || msg.key.fromMe) return

    const from = msg.key.remoteJid
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || msg.message.videoMessage?.caption || ""
    const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage
    const quotedMsg = msg.message.extendedTextMessage?.contextInfo

    if (text.trim().toLowerCase() === '.menu' || text.trim().toLowerCase() === '.help') {
      return sock.sendMessage(from, { text: `BOT SAUDIO\n\nCara pakai:\n1. Kirim VIDEO yang ada suaranya\n2. Reply video itu\n3. Ketik .saudio\n\nJangan kirim sebagai GIF, kirim sebagai VIDEO\nVideo max 10 detik` }, { quoted: msg })
    }

    if (text.trim().toLowerCase() === '.saudio') {
      try {
        await sock.sendMessage(from, { text: 'Lagi bikin saudio, tunggu...' }, { quoted: msg })

        let videoMsg = null

        if (quoted?.videoMessage) {
          videoMsg = { message: quoted }
        } else if (msg.message.videoMessage) {
          videoMsg = msg
        } else if (quoted?.imageMessage) {
          return sock.sendMessage(from, { text: 'Ini foto, bukan video!\nFoto tidak bisa jadi saudio. Ubah dulu fotonya jadi video di CapCut + kasih suara, baru kirim ke sini.' }, { quoted: msg })
        } else {
          return sock.sendMessage(from, { text: 'Caranya salah!\n\n1. Kirim VIDEO dulu\n2. Reply video itu\n3. Ketik .saudio\n\nJangan kirim foto, jangan kirim GIF.' }, { quoted: msg })
        }

        const buffer = await downloadMediaMessage(videoMsg, 'buffer', {})
        const inputPath = path.join(__dirname, `input_${Date.now()}.mp4`)
        const outputPath = path.join(__dirname, `output_${Date.now()}.webp`)
        fs.writeFileSync(inputPath, buffer)

        const cmd = `"${ffmpegPath}" -y -i "${inputPath}" -t 6 -vf "scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000" -c:v libwebp -pix_fmt yuva420p -c:a libopus -b:a 64k -shortest -f webp "${outputPath}"`

        exec(cmd, async (err, stdout, stderr) => {
          if (fs
