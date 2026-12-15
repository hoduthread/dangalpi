import { test, expect } from '@playwright/test'

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 740 } })

test('feedback is optional, opt-in and keeps text on a delivery error', async ({ page }) => {
  const requests: Record<string, string>[] = []
  await page.route('https://api.web3forms.com/**', async (route) => {
    const request = route.request()
    expect(request.method()).toBe('POST')
    requests.push(request.postDataJSON())
    if (requests.length === 1) return route.fulfill({ status: 429, json: { success: false } })
    return route.fulfill({ json: { success: true } })
  })
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.goto('/')
  await click('설정 및 백업')
  const open = page.getByRole('button', { name: '의견 보내기', exact: true })
  const key = process.env.VITE_WEB3FORMS_ACCESS_KEY?.trim()
  if (!key) {
    await expect(open).toHaveCount(0)
    return
  }
  await open.click()
  const form = page.locator('.feedbackForm')
  await expect(form).toBeVisible()
  await expect(form).toContainText('최대 30일')
  await expect(form).not.toContainText('IP 주소')
  await expect(form.getByRole('link', { name: '개인정보 처리 안내' })).toHaveAttribute(
    'href',
    './privacy.html#feedback',
  )
  expect(await form.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await click('기능 제안')
  const message = page.getByLabel('의견 내용')
  await message.fill('   ')
  await expect(form.getByRole('button', { name: '의견 보내기' })).toBeDisabled()
  await message.fill('  다음 단 안내 🧶  ')
  const email = page.getByLabel('답변받을 이메일 (선택)')
  await email.fill('bad-email')
  await click('의견 보내기')
  expect(requests).toHaveLength(0)
  await email.fill('')
  await click('의견 보내기')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(message).toHaveValue('  다음 단 안내 🧶  ')
  const payload = { access_key: key, subject: '[Dangalpi] 기능 제안', message: '다음 단 안내 🧶' }
  expect(requests).toEqual([payload])
  await email.fill('tester@example.org')
  await click('다시 시도')
  await expect(page.locator('.feedbackThanks')).toBeVisible()
  expect(requests).toEqual([payload, { ...payload, email: 'tester@example.org' }])
  await click('완료')
  await open.click()
  await expect(message).toHaveValue('')
  await expect(email).toHaveValue('')
  await page.goto('/privacy.html#feedback')
  const storage = page.locator('[data-copy="feedbackStorage"]')
  await expect(storage).toContainText('최대 30일')
  await expect(storage).toContainText('IP 주소가 표시되지 않으며')
  await expect(storage).toContainText('메일은 별도로 보관됩니다')
  await expect(storage).toContainText('스팸 필터링 서비스')
})
