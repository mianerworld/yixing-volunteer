import { expect, it } from 'vitest'
import { confirmationBody } from '../src/api/participation'

it.each([1, 120])('出勤接受 %i 分钟并去除首尾空格', (minutes) => {
  expect(confirmationBody('PRESENT', minutes, ' 导读 ', 120)).toEqual({
    attendance: 'PRESENT',
    minutes,
    content: '导读',
  })
})
it.each([0, 121, 1.5, null, '60'])('拒绝无效分钟数 %s', (minutes) => {
  expect(confirmationBody('PRESENT', minutes, '导读', 120)).toBeNull()
})
it('拒绝空白内容，切换到缺席后不发送旧输入', () => {
  expect(confirmationBody('PRESENT', 1, ' ', 120)).toBeNull()
  expect(confirmationBody('ABSENT', 60, '导读', 120)).toEqual({ attendance: 'ABSENT' })
})
