import assert from 'node:assert/strict'
import test from 'node:test'
import { groupFileLoginRequired, groupFileType } from '../src/shared/group-file.mjs'
import { normalizeGroupPage } from '../src/shared/group-space.js'

test('群文件只提供列表和详情所需的字段', () => {
  const page = normalizeGroupPage(
    {
      ec: 0,
      total_cnt: 51,
      next_index: 51,
      file_list: [
        {
          id: '/file-id',
          name: '活动计划.txt',
          size: 120,
          type: 1,
          download_times: 12,
          dead_time: 123,
          modify_time: 100,
          owner_uin: 20002,
          owner_name: '小林',
          extra: 'unused'
        }
      ]
    },
    { section: 'files', start: 50 }
  )
  assert.deepEqual(page.data.items, [
    {
      id: '/file-id',
      name: '活动计划.txt',
      folder: false,
      size: 120,
      time: 100,
      ownerUin: '20002',
      owner: '小林',
      downloads: 12,
      expires: 123
    }
  ])
})

test('群文件区分零次下载和未提供下载次数', () => {
  const page = normalizeGroupPage(
    { ec: 0, file_list: [{ id: '/first', download_times: 0 }, { id: '/second' }] },
    { section: 'files' }
  )
  assert.deepEqual(
    page.data.items.map((item) => item.downloads),
    [0, null]
  )
})

test('文件类型筛选根据完整扩展名区分文件和目录，不把图片名后缀的可执行程序作为图片', () => {
  assert.equal(groupFileType({ name: '原片.JPG', folder: true }), '文件夹')
  assert.equal(groupFileType({ name: '原片.JPG' }), '图片')
  assert.equal(groupFileType({ name: '说明.docx' }), '文档')
  assert.equal(groupFileType({ name: '视频.mov' }), '影音')
  assert.equal(groupFileType({ name: '照片.tar.gz' }), '压缩包')
  assert.equal(groupFileType({ name: '照片.png.exe' }), '其他')
})

test('群文件的登录错误、权限限制与空目录分开处理', () => {
  const read = (body) => normalizeGroupPage(body, { section: 'files' })
  assert.deepEqual(read({ ec: 1, em: 'not login' }), groupFileLoginRequired)
  assert.deepEqual(read({ ec: 1, em: '请重新登录' }), groupFileLoginRequired)
  assert.match(read({ ec: 1, em: 'permission denied' }).message, /无权/)
  assert.doesNotMatch(read({ ec: 1 }).message, /扫码/)
  assert.deepEqual(read({ ec: 0, total_cnt: 0 }).data.items, [])
})
