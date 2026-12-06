import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from './helpers/fixture';

const SYSTEM_INFO_LABELS = [
  '平台架构',
  'Electron 版本',
  'Node.js 版本',
  'Chromium 版本',
  'CPU 核心 / 架构',
  '可用内存 / 总内存',
  '主进程堆内存占用',
  '系统运行时间',
  'V8 引擎版本',
];

test.describe('Feature interactions', () => {
  test('system info card keeps its data grid without a refresh control', async ({ page }) => {
    const systemCard = page.locator('.ant-card').filter({ hasText: '系统与运行环境' });
    await expect(systemCard).toBeVisible();

    // 无刷新入口：卡片内既没有按钮（含 header action），也没有刷新文案
    await expect(systemCard.getByRole('button')).toHaveCount(0);
    await expect(systemCard.getByText('刷新')).toHaveCount(0);

    // 九个数据项以用户可见的标签与值呈现
    for (const label of SYSTEM_INFO_LABELS) {
      const labelNode = systemCard.getByText(label, { exact: true });
      await expect(labelNode).toBeVisible();
      await expect(labelNode.locator('xpath=following-sibling::span[1]')).not.toBeEmpty();
    }
  });

  test('system info polling omits successful IPC spans from the trace log', async ({
    page,
    tempUserDataDir,
  }) => {
    const tracePath = path.join(tempUserDataDir, 'logs', 'traces.ndjson');
    const systemInfoSpan = 'ipc.receive:system:get-info';
    const calculatorSpan = 'ipc.receive:calculator:calculate';

    // NDJSON 逐行解析；末尾可能是尚未写完的半行，跳过而不是让整份文件解析失败
    const readSpans = (): Array<{ name?: string }> => {
      if (!fs.existsSync(tracePath)) return [];
      return fs
        .readFileSync(tracePath, 'utf8')
        .split('\n')
        .flatMap((line) => {
          if (!line.trim()) return [];
          try {
            return [JSON.parse(line) as { name?: string }];
          } catch {
            return [];
          }
        });
    };
    const countSpans = (name: string) => readSpans().filter((span) => span.name === name).length;

    // 等 trace 写入器就绪（已有记录落盘）再取基线，避免把启动期写入误判为轮询新增
    await expect.poll(() => readSpans().length, { timeout: 15_000 }).toBeGreaterThan(0);

    const systemCard = page.locator('.ant-card').filter({ hasText: '系统与运行环境' });
    await expect(systemCard.getByText('系统运行时间', { exact: true })).toBeVisible();

    const baseline = countSpans(systemInfoSpan);

    // 卡片文案含精确到秒的运行时间，每次轮询落地都会更新：
    // 观察到两次变化即证明至少完成了两个轮询周期，测试不会在轮询已停摆时误通过
    const initialText = await systemCard.innerText();
    await expect.poll(() => systemCard.innerText()).not.toBe(initialText);
    const afterFirstPoll = await systemCard.innerText();
    await expect.poll(() => systemCard.innerText()).not.toBe(afterFirstPoll);

    // 轮询之后发一条必定落盘的 traced 调用，等它出现在文件里：
    // 单写入器顺序追加，说明此前所有 span 都已刷盘，此时再核对计数才可信
    const calculatorBaseline = countSpans(calculatorSpan);
    const probe = await page.evaluate(async () => {
      const api = (
        window as unknown as {
          api: {
            calculator: {
              calculate: (input: {
                a: number;
                b: number;
                op: string;
              }) => Promise<{ success: boolean }>;
            };
          };
        }
      ).api;
      return api.calculator.calculate({ a: 1, b: 2, op: 'add' });
    });
    expect(probe.success).toBe(true);
    await expect
      .poll(() => countSpans(calculatorSpan), { timeout: 15_000 })
      .toBeGreaterThan(calculatorBaseline);

    expect(countSpans(systemInfoSpan)).toBe(baseline);
  });

  test('feature cards deepen their shadow without changing border color on hover', async ({
    page,
  }) => {
    const card = page.locator('.ant-card').filter({ hasText: '系统与运行环境' });
    await page.mouse.move(0, 0);
    const before = await card.evaluate((element) => {
      const style = getComputedStyle(element);
      return { borderColor: style.borderColor, boxShadow: style.boxShadow };
    });

    await card.hover();
    await expect
      .poll(() => card.evaluate((element) => getComputedStyle(element).boxShadow))
      .not.toBe(before.boxShadow);
    await expect
      .poll(() => card.evaluate((element) => getComputedStyle(element).borderColor))
      .toBe(before.borderColor);
  });

  test('call chain page runs a real ping and copies its traceId', async ({ page }) => {
    try {
      await page.getByRole('tab', { name: '调用链路' }).click();

      // 演示视图在 hero 右上角的 Segmented 里切（页面默认停在「调用链路」）；切进去即自动跑一次
      // （hook 的 runIfIdle），所以空态「尚未发起调用」不再是稳定状态，直接等那份真实回执
      await page.getByText('自己跑一遍').click();
      await expect(page.getByText('调用成功')).toBeVisible();

      // 手动触发路径：再点一次，预生成的 traceId 必须换新
      const traceIdPattern = /^[0-9a-f]{32}$/;
      const traceBefore = (await page.getByText(traceIdPattern).textContent()) ?? '';
      await page.getByRole('button', { name: '运行 system.ping' }).click();
      await expect
        .poll(async () => (await page.getByText(traceIdPattern).textContent()) ?? '')
        .not.toBe(traceBefore);

      // 结果井展示渲染端解包后的 data（不再是 Result 信封：信封在 lib 层已解成 data/异常）
      const resultBlock = page.locator('pre').filter({ hasText: '"message": "pong"' });
      await expect(resultBlock).toBeVisible();
      const resultText = await resultBlock.textContent();
      expect((JSON.parse(resultText ?? '{}') as { message?: string }).message).toBe('pong');

      // traceId 由调用元数据单独摆出来：成功侧也必须拿到真实的 32 位 hex
      const traceIdLocator = page.getByText(/^[0-9a-f]{32}$/);
      await expect(traceIdLocator).toBeVisible();
      const traceId = (await traceIdLocator.textContent()) ?? '';
      expect(traceId).toMatch(/^[0-9a-f]{32}$/);

      // traceId 是这页唯一可复制的文本：按钮必须把 traceId 本身送进剪贴板
      await page.evaluate(() => {
        const state = window as Window & { __copiedTraceId?: string };
        state.__copiedTraceId = '';
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (text: string) => {
              state.__copiedTraceId = text;
            },
          },
        });
      });

      await page.getByRole('button', { name: '复制 traceId' }).click();
      await expect(page.getByText('traceId 已复制')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(
            () => (window as Window & { __copiedTraceId?: string }).__copiedTraceId ?? '',
          ),
        )
        .toBe(traceId);
    } finally {
      await page.evaluate(() => {
        const state = window as Window & { __copiedTraceId?: string };
        Reflect.deleteProperty(navigator, 'clipboard');
        delete state.__copiedTraceId;
      });
      // 跨文件共用同一个 Electron 实例：收尾必须回到看板，避免后续 spec 找不到看板按钮
      await page.getByRole('tab', { name: '总览看板' }).click();
    }
  });

  test('docs tab embeds the documentation site and keeps the iframe mounted', async ({ page }) => {
    try {
      const docsTab = page.getByRole('tab', { name: '文档站' });
      await expect(docsTab).toBeVisible();

      await docsTab.click();
      await expect(page).toHaveURL(/#\/docs/);

      const iframe = page.locator('iframe[title="项目文档站"]');
      await expect(iframe).toHaveCount(1);
      await expect(iframe).toHaveAttribute(
        'src',
        'https://banshan-alec.github.io/electron-react-monorepo-template/',
      );
      await expect(iframe).toHaveAttribute('sandbox', /allow-scripts/);

      // 切回看板后 iframe 仍挂载（keep-alive），只是被隐藏
      await page.getByRole('tab', { name: '总览看板' }).click();
      await expect(page).toHaveURL(/#\/dashboard/);
      await expect(iframe).toHaveCount(1);

      // 再切回文档站，仍是同一个 iframe（没有因路由切换被卸载重建）
      await docsTab.click();
      await expect(page).toHaveURL(/#\/docs/);
      await expect(iframe).toHaveCount(1);
    } finally {
      // 跨文件共用同一个 Electron 实例：收尾必须回到看板，避免后续 spec 找不到看板按钮
      await page.getByRole('tab', { name: '总览看板' }).click();
    }
  });
});
