import { expect, test } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

for (const width of [1350, 390]) {
  test(
    'rulers stay at the viewport edges and track the printed cells at ' + width,
    async ({ page: p }, info) => {
      await p.setViewportSize({ width, height: 840 })
      await openWorkspace(p, '/')
      const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
      const svg = p.locator('.chartRulers')
      await expect(svg).toHaveCount(0)
      await click('집중 모드')
      // The example starts with 120 stitches but prints just 30 columns.
      await expect(p.locator('.rulerOptions')).toHaveText('30')
      for (const side of ['left', 'right'])
        await expect(svg.locator('[data-edge=' + side + '] .now')).toHaveText('12')
      await click('전체')
      for (const side of ['top', 'bottom'])
        await expect(svg.locator('[data-edge=' + side + '] text')).toHaveText([
          '1',
          '30',
          '5',
          '10',
          '15',
          '20',
          '25',
        ])
      const scroll = p.locator('.paperScroll')
      const crop = p.locator('.crop')
      for (let i = 0; i < 12; i++) {
        const before = (await crop.boundingBox())!.width
        await scroll.dispatchEvent('wheel', { ctrlKey: true, deltaY: -100 })
        await expect.poll(async () => (await crop.boundingBox())!.width).toBeGreaterThan(before)
      }
      await scroll.evaluate((el) =>
        el.scrollTo(
          (el.scrollWidth - el.clientWidth) / 2 - 20,
          (el.scrollHeight - el.clientHeight) / 2 - 20,
        ),
      )
      const coords = () =>
        svg.evaluate((el) =>
          ['top', 'bottom', 'left', 'right'].flatMap((side) => {
            const axis = side === 'top' || side === 'bottom'
            const label = Array.from(el.querySelectorAll('[data-edge=' + side + '] text')).find(
              (t) => t.textContent === (axis ? '15' : '12'),
            )!
            return ['x', 'y'].map((k) => Number(label.getAttribute(k)))
          }),
        )
      const aligned = async () => {
        const box = (await crop.boundingBox())!
        const layer = (await svg.boundingBox())!
        const [x, , , , , y] = await coords()
        return Math.max(
          Math.abs(layer.x + x - box.x - (box.width * 15.5) / 30),
          Math.abs(layer.y + y - box.y - (box.height * 12.5) / 24),
        )
      }
      await expect.poll(aligned).toBeLessThan(1)
      const initial = await coords()
      await scroll.evaluate((el) => el.scrollBy(40, 40))
      await expect.poll(aligned).toBeLessThan(1)
      expect((await coords()).map((n, i) => Math.round(n - initial[i]))).toEqual([
        -40, 0, -40, 0, 0, -40, 0, -40,
      ])
      await p.screenshot({ path: info.outputPath('rulers.png') })
      await click('차트 눈금')
      await p.getByLabel('차트 가로 칸 수').fill('40')
      await click('적용')
      await expect(p.locator('.rulerOptions')).toHaveText('40')
      await click('차트 눈금')
      await p.getByLabel('눈금과 격자 표시').uncheck()
      await click('적용')
      await expect(svg).toHaveCount(0)
      await click('차트 눈금')
      await p.getByLabel('눈금과 격자 표시').check()
      await p.getByLabel('차트 가로 칸 수').clear()
      await click('적용')
      await expect(p.locator('.rulerOptions')).toHaveText('30')
      await click('원문 보기')
      await expect(svg).toHaveCount(0)
    },
  )
}
