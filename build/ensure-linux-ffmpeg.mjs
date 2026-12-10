import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import ffmpegPath from 'ffmpeg-static'

// The bundled John Van Sickle Linux build crashes when demuxing MPEG-TS on
// newer kernels. Pin the FFmpeg.org-linked BtbN 8.1 build; other platforms keep
// ffmpeg-static unchanged. Verify both the archive and the installed binary.
export const linuxBuild = Object.freeze({
  directory: 'ffmpeg-n8.1.4-6-gb017be31ff-linux64-gpl-8.1',
  url: 'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-09-12-43/ffmpeg-n8.1.4-6-gb017be31ff-linux64-gpl-8.1.tar.xz',
  archiveSha256: '616b22f7017f384edf585d54c52a9476015dc52cefa427a68a15106d67b6a63e',
  binarySha256: 'db4ef5136c056355c7fa3043a16b9e0812b6b8df44bd1bf5304413b2a53b7d93'
})

const sha256 = async (file) => {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

export async function ensureLinuxFfmpeg({
  platform = process.platform,
  arch = process.arch,
  destination = ffmpegPath,
  build = linuxBuild,
  fetchImpl = fetch
} = {}) {
  if (platform !== 'linux' || arch !== 'x64') return false
  if ((await sha256(destination).catch(() => '')) === build.binarySha256) return false
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qzone-linux-ffmpeg-'))
  const staged = `${destination}.${process.pid}.tmp`
  try {
    const response = await fetchImpl(build.url, { signal: AbortSignal.timeout(120000) })
    if (!response.ok || !response.body) throw new Error('Linux FFmpeg download failed')
    const archive = path.join(directory, 'ffmpeg.tar.xz')
    let size = 0
    await pipeline(
      Readable.fromWeb(response.body),
      async function* (source) {
        for await (const chunk of source) {
          size += chunk.length
          if (size > 100 * 1024 * 1024) throw new Error('Linux FFmpeg archive is too large')
          yield chunk
        }
      },
      createWriteStream(archive, { mode: 0o600 })
    )
    if ((await sha256(archive)) !== build.archiveSha256)
      throw new Error('Linux FFmpeg archive checksum mismatch')
    await promisify(execFile)('tar', [
      '-xJf',
      archive,
      '-C',
      directory,
      '--strip-components=2',
      `${build.directory}/bin/ffmpeg`
    ])
    const binary = path.join(directory, 'ffmpeg')
    if ((await sha256(binary)) !== build.binarySha256)
      throw new Error('Linux FFmpeg binary checksum mismatch')
    await fs.copyFile(binary, staged)
    await fs.chmod(staged, 0o755)
    await fs.rename(staged, destination)
    return true
  } finally {
    await fs.rm(staged, { force: true })
    await fs.rm(directory, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (await ensureLinuxFfmpeg()) console.log('Installed verified Linux FFmpeg 8.1 build')
}
