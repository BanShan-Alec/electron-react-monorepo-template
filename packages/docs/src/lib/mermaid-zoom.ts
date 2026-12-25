import type { PanzoomObject } from '@panzoom/panzoom';

type PanzoomModule = typeof import('@panzoom/panzoom');

// Vocs 2.14+ 已将运行期 mermaid 切换为构建期 ondine 内联 SVG（.ondine-diagram）。
const WRAP_SELECTOR = '.ondine-diagram';
const DIALOG_CLASS = 'mermaid-zoom-dialog';
const STAGE_CLASS = 'mermaid-zoom-stage';
const MIN_SCALE = 0.2;
const MAX_SCALE = 4;
const EDGE_PADDING = 48;
// 内联缩放：窄图禁止放大超过自然 1:1（14px 字号），宽图按容器宽等比缩；
// 低于最小可读缩放下限（0.65，约 9px 字号）时回退固定缩放并框内横向滚动。
const MAX_INLINE_SCALE = 1;
const MIN_INLINE_SCALE = 0.65;
const BADGE_OFFSET = 8;

let started = false;
let dialog: HTMLDialogElement | null = null;
let stage: HTMLElement | null = null;
let currentSvg: SVGSVGElement | null = null;
let panzoom: PanzoomObject | null = null;
let panzoomModule: Promise<PanzoomModule> | null = null;
let wheelHandler: ((event: WheelEvent) => void) | null = null;
let inlineLayoutObserver: ResizeObserver | null = null;
const inlineBadges = new Map<HTMLElement, HTMLSpanElement>();
let badgeSize: { width: number; height: number } | null = null;
let badgeSyncRaf: number | null = null;

function loadPanzoom(): Promise<PanzoomModule> {
  panzoomModule ??= import('@panzoom/panzoom');
  return panzoomModule;
}

function onDialogClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target === dialog) {
    dialog?.close();
    return;
  }
  const button = target.closest<HTMLButtonElement>('button[data-zoom]');
  if (!button) return;
  const action = button.dataset.zoom;
  if (action === 'close') dialog?.close();
  else if (action === 'fit') fitView();
  else if (action === 'in') zoomBy(1.25);
  else if (action === 'out') zoomBy(0.8);
}

function onDialogKeyDown(event: KeyboardEvent): void {
  if (event.key === '+' || event.key === '=') {
    event.preventDefault();
    zoomBy(1.25);
  } else if (event.key === '-') {
    event.preventDefault();
    zoomBy(0.8);
  } else if (event.key === '0') {
    event.preventDefault();
    fitView();
  }
}

function onDialogClose(): void {
  document.documentElement.classList.remove('mermaid-zoom-open');
  if (stage && wheelHandler) stage.removeEventListener('wheel', wheelHandler);
  wheelHandler = null;
  panzoom?.destroy();
  panzoom = null;
  currentSvg = null;
  stage?.replaceChildren();
}

function ensureDialog(): void {
  if (dialog) return;
  dialog = document.createElement('dialog');
  dialog.className = DIALOG_CLASS;
  dialog.setAttribute('aria-label', '图表放大预览');
  dialog.innerHTML = [
    '<div class="mermaid-zoom-toolbar">',
    '<button type="button" data-zoom="fit">适应宽度</button>',
    '<button type="button" data-zoom="out" aria-label="缩小">−</button>',
    '<span class="mermaid-zoom-level" data-zoom-level>100%</span>',
    '<button type="button" data-zoom="in" aria-label="放大">+</button>',
    '<button type="button" data-zoom="close" aria-label="关闭">×</button>',
    '</div>',
    `<div class="${STAGE_CLASS} ondine-diagram"></div>`,
  ].join('');
  document.body.append(dialog);
  stage = dialog.querySelector<HTMLElement>(`.${STAGE_CLASS}`);
  dialog.addEventListener('click', onDialogClick);
  dialog.addEventListener('keydown', onDialogKeyDown);
  dialog.addEventListener('close', onDialogClose);
}

function naturalSize(svg: SVGSVGElement): { width: number; height: number } {
  const viewBox = svg.viewBox.baseVal;
  const rect = svg.getBoundingClientRect();
  return {
    width: viewBox.width || rect.width,
    height: viewBox.height || rect.height,
  };
}

function stageContentSize(): { width: number; height: number } | null {
  if (!stage) return null;
  const style = getComputedStyle(stage);
  const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
  const padY = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
  return { width: stage.clientWidth - padX, height: stage.clientHeight - padY };
}

function syncZoomLabel(): void {
  if (!panzoom || !dialog) return;
  const level = dialog.querySelector<HTMLElement>('[data-zoom-level]');
  if (level) level.textContent = `${Math.round(panzoom.getScale() * 100)}%`;
}

type ViewTransform = { scale: number; x: number; y: number };

/** 适应窗口：整张图完整可见且不放大超过 100%，水平垂直居中。 */
function computeFitTransform(): ViewTransform | null {
  if (!currentSvg) return null;
  const { width, height } = naturalSize(currentSvg);
  const stageSize = stageContentSize();
  if (!width || !height || !stageSize) return null;
  const scale = Math.min(
    (stageSize.width - EDGE_PADDING) / width,
    (stageSize.height - EDGE_PADDING) / height,
    1,
  );
  // Panzoom 的 SVG transform-origin 实测是 50% 50%（不是文档说的 0 0）：
  // 缩放本身会把内容向右下挪 (1-s)*width/2，所以居中的本地位移要用完整宽高算，
  // 再除以 scale；用「已缩放宽高」会少算这一截，fit 后整体偏向右下。
  return {
    scale,
    x: (stageSize.width - width) / (2 * scale),
    y: (stageSize.height - height) / (2 * scale),
  };
}

function fitView(): void {
  if (!panzoom) return;
  const fit = computeFitTransform();
  if (!fit) return;
  panzoom.setOptions({
    startScale: fit.scale,
    startX: fit.x,
    startY: fit.y,
  });
  panzoom.reset({ animate: true });
  syncZoomLabel();
}

function zoomBy(factor: number): void {
  if (!panzoom || !stage) return;
  const rect = stage.getBoundingClientRect();
  const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, panzoom.getScale() * factor));
  panzoom.zoomToPoint(
    next,
    { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 },
    { animate: true },
  );
}

async function open(wrap: Element): Promise<void> {
  if (dialog?.open) return;
  const svg = wrap.querySelector('svg');
  if (!(svg instanceof SVGSVGElement)) return;
  const { width, height } = naturalSize(svg);
  if (!width || !height) return;

  ensureDialog();
  if (!dialog || !stage) return;

  currentSvg = svg.cloneNode(true) as SVGSVGElement;
  currentSvg.removeAttribute('height');
  currentSvg.style.width = `${width}px`;
  currentSvg.style.height = `${height}px`;
  currentSvg.style.maxWidth = 'none';
  // 弹窗内布局左上角固定为 0：computeFitTransform 的位移已含居中补偿，不能再叠加 auto 外边距
  currentSvg.style.margin = '0';
  stage.replaceChildren(currentSvg);
  if (!dialog.open) dialog.showModal();
  document.documentElement.classList.add('mermaid-zoom-open');

  let Panzoom: PanzoomModule['default'];
  try {
    Panzoom = (await loadPanzoom()).default;
  } catch {
    stage.style.overflow = 'auto';
    return;
  }
  if (!currentSvg || !stage) return;
  const stageSize = stageContentSize();
  if (!stageSize) return;

  panzoom?.destroy();
  const initial = computeFitTransform() ?? {
    scale: 1,
    x: (stageSize.width - width) / 2,
    y: (stageSize.height - height) / 2,
  };
  panzoom = Panzoom(currentSvg, {
    canvas: true,
    cursor: 'grab',
    startScale: initial.scale,
    startX: initial.x,
    startY: initial.y,
    minScale: MIN_SCALE,
    maxScale: MAX_SCALE,
    touchAction: 'none',
  });
  currentSvg.addEventListener('panzoomzoom', syncZoomLabel);
  currentSvg.addEventListener('panzoomreset', syncZoomLabel);
  syncZoomLabel();
  wheelHandler = (event) => panzoom?.zoomWithWheel(event);
  stage.addEventListener('wheel', wheelHandler, { passive: false });
  requestAnimationFrame(() => {
    dialog?.querySelector<HTMLButtonElement>('button[data-zoom="close"]')?.focus();
  });
}

function updateInlineLayout(wrap: HTMLElement): void {
  const svg = wrap.querySelector('svg');
  if (!(svg instanceof SVGSVGElement)) return;
  // viewBox 自然宽度不随已设 CSS 宽度漂移，resize 反复重算也稳定
  const { width } = naturalSize(svg);
  if (!width) return;
  const style = getComputedStyle(wrap);
  const padX = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
  const availableWidth = wrap.clientWidth - padX;
  if (availableWidth <= 0) return;

  const scale = Math.min(MAX_INLINE_SCALE, Math.max(MIN_INLINE_SCALE, availableWidth / width));
  const nextWidth = `${Math.round(width * scale)}px`;
  // 幂等写入：避免 ResizeObserver 回调中无意义的 DOM 写入触发尺寸抖动
  if (
    svg.style.width !== nextWidth ||
    svg.style.maxWidth !== 'none' ||
    svg.style.height !== 'auto'
  ) {
    svg.style.width = nextWidth;
    svg.style.maxWidth = 'none';
    svg.style.height = 'auto';
  }
}

function updateAllInlineLayouts(): void {
  for (const wrap of document.querySelectorAll<HTMLElement>(WRAP_SELECTOR)) {
    if (wrap.closest(`.${DIALOG_CLASS}`)) continue;
    updateInlineLayout(wrap);
  }
  scheduleBadgeSync();
}

function ensureBadge(wrap: HTMLElement): void {
  if (inlineBadges.has(wrap) || !document.body) return;
  const badge = document.createElement('span');
  badge.className = 'mermaid-zoom-badge';
  badge.textContent = '点击放大';
  badge.setAttribute('aria-hidden', 'true');
  document.body.append(badge);
  inlineBadges.set(wrap, badge);
  if (!badgeSize) {
    badgeSize = {
      width: badge.offsetWidth || 72,
      height: badge.offsetHeight || 24,
    };
  }
}

function syncBadgePosition(wrap: HTMLElement): void {
  const badge = inlineBadges.get(wrap);
  if (!badge) return;
  if (!wrap.isConnected || wrap.closest(`.${DIALOG_CLASS}`)) {
    badge.remove();
    inlineBadges.delete(wrap);
    return;
  }
  const rect = wrap.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    badge.style.display = 'none';
    return;
  }
  const top = rect.top + BADGE_OFFSET;
  const size = badgeSize ?? { width: 72, height: 24 };
  const headerHeight =
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--vocs-spacing-topNav'),
    ) || 56;
  if (top < headerHeight || top + size.height > window.innerHeight) {
    badge.style.display = 'none';
    return;
  }
  const left = rect.right - size.width - BADGE_OFFSET;
  badge.style.display = 'block';
  badge.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function scheduleBadgeSync(): void {
  if (badgeSyncRaf !== null) return;
  badgeSyncRaf = requestAnimationFrame(() => {
    badgeSyncRaf = null;
    for (const wrap of Array.from(inlineBadges.keys())) syncBadgePosition(wrap);
  });
}

function decorate(): void {
  const wraps = document.querySelectorAll<HTMLElement>(WRAP_SELECTOR);
  for (const wrap of wraps) {
    if (wrap.closest(`.${DIALOG_CLASS}`)) continue;
    ensureBadge(wrap);
    if (wrap.dataset.mermaidZoomReady === 'true') continue;
    const svg = wrap.querySelector('svg');
    if (!(svg instanceof SVGSVGElement)) continue;
    wrap.dataset.mermaidZoomReady = 'true';
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'button');
    wrap.setAttribute('aria-label', '放大图表');
    wrap.title = '点击放大';
    wrap.addEventListener('pointerenter', () => {
      const badge = inlineBadges.get(wrap);
      if (badge) badge.style.opacity = '1';
    });
    wrap.addEventListener('pointerleave', () => {
      const badge = inlineBadges.get(wrap);
      if (badge) badge.style.opacity = '';
    });
    updateInlineLayout(wrap);
    inlineLayoutObserver?.observe(wrap);
  }
  scheduleBadgeSync();
}

function onClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.closest(`.${DIALOG_CLASS}`)) return;
  const wrap = target.closest(WRAP_SELECTOR);
  if (!wrap) return;
  void open(wrap).catch((error) => console.error('[mermaid-zoom] open failed', error));
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const wrap = target.closest(WRAP_SELECTOR);
  if (!wrap) return;
  event.preventDefault();
  void open(wrap).catch((error) => console.error('[mermaid-zoom] open failed', error));
}

export function setupMermaidZoom(): void {
  if (started || !document.body) return;
  started = true;
  // ResizeObserver 覆盖 display:none 恢复可见与 <details> open 切换（不冒泡 childList 的场景）
  if (typeof ResizeObserver !== 'undefined') {
    inlineLayoutObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target instanceof HTMLElement) updateInlineLayout(entry.target);
      }
      scheduleBadgeSync();
    });
  }
  decorate();
  new MutationObserver(decorate).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  // capture: true 以便同时捕获内层图表滚动与窗口滚动，统一节流重算胶囊位置
  window.addEventListener('scroll', scheduleBadgeSync, { capture: true, passive: true });
  document.addEventListener('toggle', scheduleBadgeSync, true);
  window.addEventListener('resize', updateAllInlineLayouts);
}
