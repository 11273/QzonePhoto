import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import ffmpeg from 'ffmpeg-static'

// Real decodable media exercises offline playback and the production HLS merger.
export async function createArchiveMediaFixture(directory) {
  await fs.mkdir(directory, { recursive: true })
  const video = path.join(directory, 'sample.mp4')
  await promisify(execFile)(ffmpeg, [
    '-nostdin',
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:rate=12',
    '-t',
    '4',
    '-an',
    '-c:v',
    'libx264',
    '-threads',
    '1',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    '-g',
    '12',
    '-movflags',
    '+faststart',
    video
  ])
  await promisify(execFile)(ffmpeg, [
    '-nostdin',
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    video,
    '-c',
    'copy',
    '-f',
    'hls',
    '-hls_time',
    '1',
    '-hls_list_size',
    '0',
    '-hls_segment_filename',
    path.join(directory, 'segment-%d.ts'),
    path.join(directory, 'sample.m3u8')
  ])
  for (const [shape, size] of [
    ['landscape', '800x450'],
    ['portrait', '360x540'],
    ['square', '400x400']
  ]) {
    await promisify(execFile)(ffmpeg, [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `testsrc2=size=${size}`,
      '-frames:v',
      '1',
      path.join(directory, `${shape}.png`)
    ])
  }
  return video
}
