import { clearContextCache } from "@/renderer/contextCache";
import {
  Application,
  Container,
  Graphics,
  GraphicsContext,
  Text,
  type FederatedPointerEvent,
} from "pixi.js";
import { Viewport } from "pixi-viewport";
import commentIconRaw from "@/assets/icons/comment.svg?raw";
import { CELL_SIZE, GAP, PART_SIZE, PASSAGE_WIDTH, rIcon } from "@/const/rendering";
import { clearIconCache, getIconContext } from "@/iconCache";
import { useBlocksStore } from "@/stores/blocks";
import { useCanvasContextStore } from "@/stores/canvasContext";
import { useCommentsStore } from "@/stores/comments";
import { useSettingsStore } from "@/stores/settings";
import { useTransitionsStore } from "@/stores/transitions";
import {
  PassagePositions,
  getMaxFloorSlot,
  getMinFloorSlot,
  isBlockVisible,
  validatePassage,
  type BlockUid,
  type PassagePosition,
  type PassageType,
} from "@/types/block";
import { getTransitionsCell, type TransitionId } from "@/types/transition";
import type { CommentId } from "@/types/comment";
import { NestedMap3 } from "@/utils";
import { clusterMapComments } from "@/utils/comments";
import { BlockView, type BlockViewCallbacks } from "./BlockView";

export const viewportSize = 30000;

/** Сколько пикселей слева занимают панели вида для ПК (`PCView.vue`) и справа — шкала слоёв. */
const CARD_WIDTH = 380;
const CARD_AND_COMMENTS_WIDTH = 750;
const SLIDER_WIDTH = 45;

const gridSize = PART_SIZE + 2 * GAP + PASSAGE_WIDTH;

/** Акцентный цвет маркера комментария (как --str-button-font-active / --bg-icon-button-active). */
const COMMENT_MARKER_FILL = "#60a7d6";

/**
 * creatable — переход между открытыми проходами;
 * openable — переход, для которого откроются закрытые (`noway`) проходы.
 */
type TransitionType = "exists" | "creatable" | "openable" | "deletable";

type possibleTransitionInfo = {
  blockId: BlockUid;
  floorIdx: number;
  /** Слой, на который ведёт проход (для лестниц — соседний). */
  layer: number;
  pos: PassagePosition;
  type: PassageType;
};

/** Два прохода разных блоков, которые соединит переход: [откуда, куда]. */
type TransitionPair = [possibleTransitionInfo, possibleTransitionInfo];

const closedCount = (pair: TransitionPair) => pair.filter((info) => info.type === "noway").length;

/**
 * Лучшая пара проходов для перехода в ячейке: проходы разных блоков, ведущие
 * на один слой. Закрытые проходы годятся (откроются при создании), но пара
 * с меньшим их числом предпочтительнее.
 *
 * Поэтому лестница с соседнего этажа блока важнее его закрытого прохода на
 * текущем этаже: лестница и выходит в эту ячейку, переход идёт по ней, а
 * закрытый проход остаётся закрытым — это правильно, не «чинить».
 */
const findTransitionPair = (infos: possibleTransitionInfo[]): TransitionPair | undefined => {
  let best: TransitionPair | undefined;
  for (let i = 0; i < infos.length; i++) {
    for (let j = i + 1; j < infos.length; j++) {
      const from = infos[i]!;
      const to = infos[j]!;
      if (from.blockId === to.blockId || from.layer !== to.layer) continue;
      const pair: TransitionPair = [from, to];
      if (!best || closedCount(pair) < closedCount(best)) best = pair;
    }
  }
  return best;
};

type existsTransitionInfo = {
  cell: [number, number];
  layer: number;
  ids: TransitionId[];
};

const transitionContexts: Record<TransitionType, GraphicsContext> = {
  creatable: new GraphicsContext()
    .rect(0, 0, PASSAGE_WIDTH, PASSAGE_WIDTH)
    .fill("00FF00")
    .stroke({ width: GAP, color: "#FFFFFF", alignment: 0 }),
  openable: new GraphicsContext()
    .rect(0, 0, PASSAGE_WIDTH, PASSAGE_WIDTH)
    .fill({ color: "#00FF00", alpha: 0.35 })
    .stroke({ width: GAP, color: "#FFFFFF", alpha: 0.6, alignment: 0 }),
  exists: new GraphicsContext()
    .rect(0, 0, PASSAGE_WIDTH, PASSAGE_WIDTH)
    .fill("#8E8E8E")
    .stroke({ width: GAP, color: "#FFFFFF", alignment: 0 }),
  deletable: new GraphicsContext()
    .rect(0, 0, PASSAGE_WIDTH, PASSAGE_WIDTH)
    .fill("#8E8E8E")
    .stroke({ width: GAP, color: "#00FF00", alignment: 0 }),
};

type TransitionNode = {
  graphics: Graphics;
};

type CommentMarkerNode = {
  graphics: Graphics;
  rootIds: CommentId[];
};

/**
 * Императивный рендерер карты.
 *
 * Вместо декларативной сцены (vue3-pixi) создаёт Pixi-граф напрямую:
 *  - блоки рендерятся классами BlockView (переиспользуются между слоями);
 *  - статичная геометрия этажа кешируется в GraphicsContext;
 *  - при смене слоя переиспользуются существующие узлы, а не пересоздаются.
 */
export class MapRenderer {
  private readonly holder: HTMLElement;
  private readonly app: Application;
  private viewport!: Viewport;
  private readonly worldContainer: Container;

  private readonly blocksStore = useBlocksStore();
  private readonly transitionsStore = useTransitionsStore();
  private readonly commentsStore = useCommentsStore();
  private readonly canvasContext = useCanvasContextStore();
  private readonly settings = useSettingsStore();

  private layer = 0;
  private readonly blockViews = new Map<BlockUid, BlockView>();
  private transitionNodes: TransitionNode[] = [];
  private commentNodes: CommentMarkerNode[] = [];
  /** Общий на все маркеры графический контекст иконки комментария. */
  private readonly commentIconContext = getIconContext(rIcon(commentIconRaw));
  private allTransitionsData = new NestedMap3<number, number, number, possibleTransitionInfo[]>();

  private selectedView: BlockView | null = null;
  private blinkInterval: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;

  private readonly callbacks: BlockViewCallbacks = {
    onSelect: (blockId) => this.handleBlockSelect(blockId),
    onChangePassageType: (blockId, floor, pos) =>
      this.blocksStore.changePassageType(blockId, floor, pos),
    onOpenFenceMenu: (blockId, floor, x, y) =>
      this.canvasContext.showFenceMenu({ blockId, floor, x, y }),
    onChangeFlightStatus: (blockId, floor, flightPos) =>
      this.blocksStore.changeFlightStatus(blockId, floor, flightPos),
  };

  private constructor(holder: HTMLElement) {
    this.holder = holder;
    this.layer = this.blocksStore.layer;
    this.app = new Application();
    this.worldContainer = new Container();
  }

  static async create(holder: HTMLElement): Promise<MapRenderer> {
    const renderer = new MapRenderer(holder);
    await renderer.init();
    return renderer;
  }

  private async init() {
    await this.app.init({
      backgroundAlpha: 0,
      width: this.holder.clientWidth,
      height: this.holder.clientHeight,
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
      antialias: true,
    });
    this.holder.appendChild(this.app.canvas);

    // Viewport создаётся после инициализации Application: нужен renderer.events
    this.viewport = new Viewport({
      events: this.app.renderer.events,
      screenWidth: this.holder.clientWidth,
      screenHeight: this.holder.clientHeight,
      worldWidth: viewportSize,
      worldHeight: viewportSize,
    });

    this.app.stage.addChild(this.viewport);
    this.viewport.moveCenter(viewportSize / 2, viewportSize / 2);
    this.viewport
      .drag()
      .pinch()
      .wheel()
      .decelerate()
      .clamp({ direction: "all" })
      .clampZoom({ minScale: 0.1, maxScale: 1 });
    this.setupViewportEvents();

    this.worldContainer.position.set(viewportSize / 2, viewportSize / 2);
    this.viewport.addChild(this.worldContainer);

    this.recomputeTransitionsData();
    this.syncBlocks();
    this.syncTransitions();
    this.syncCommentMarkers();
    this.setSelected(this.blocksStore.selectedBlockId);
    this.setEditing(this.blocksStore.isEditing);
  }

  private setupViewportEvents() {
    this.viewport.on("rightclick", (event: FederatedPointerEvent) => {
      if (event.target !== this.viewport) return;
      event.preventDefault();
      const viewportPos = event.getLocalPosition(this.viewport);
      const localPos = {
        x: viewportPos.x - viewportSize / 2,
        y: viewportPos.y - viewportSize / 2,
      };
      this.canvasContext.showContextMenu(localPos.x, localPos.y, event.screenX, event.screenY);
    });

    this.viewport.on("tap", (event: FederatedPointerEvent) => {
      if (event.target !== this.viewport) return;
      const localPos = event.getLocalPosition(this.viewport);
      this.canvasContext.showCross(localPos.x, localPos.y);
    });

    this.viewport.on("pointerdown", () => {
      this.canvasContext.hideAll();
    });
  }

  // ---- Публичное API (вызывается из Vue-компонента) ----

  moveTo(x: number, y: number) {
    this.viewport.moveCenter(x + viewportSize / 2, y + viewportSize / 2);
  }

  /** Поставить в центр прямоугольник карты шириной width, по возможности не под панелями. */
  moveToVisible(x: number, y: number, width: number) {
    const { screenWidth, scale } = this.viewport;
    // Закрыты карточка с комментариями, только карточка или (на телефоне) ничего
    const covered = [CARD_AND_COMMENTS_WIDTH, CARD_WIDTH].find(
      (panels) => screenWidth - panels - SLIDER_WIDTH >= width * scale.x,
    );
    const isPhone = window.matchMedia("(max-width: 767px)").matches;
    const shift = isPhone || covered === undefined ? 0 : (covered - SLIDER_WIDTH) / 2;
    this.moveTo(x - shift / scale.x, y);
  }

  setLayer(layer: number) {
    if (this.destroyed) return;
    this.layer = layer;
    this.syncBlocks();
    this.syncTransitions();
    this.syncCommentMarkers();
    this.setSelected(this.blocksStore.selectedBlockId);
  }

  setData() {
    if (this.destroyed) return;
    this.recomputeTransitionsData();
    this.syncBlocks();
    this.syncTransitions();
    this.syncCommentMarkers();
  }

  /** Перекрасить блоки (вызывается при смене `settings.blockColoring`). */
  setColoring() {
    if (this.destroyed) return;
    this.syncBlocks();
  }

  /** Обновить только маркеры комментариев (вызывается при смене mapRoots). */
  setCommentMarkers() {
    if (this.destroyed) return;
    this.syncCommentMarkers();
  }

  setSelected(blockId: BlockUid | undefined) {
    if (this.destroyed) return;
    if (this.blinkInterval) {
      clearInterval(this.blinkInterval);
      this.blinkInterval = null;
    }
    if (this.selectedView) {
      this.selectedView.setSelected(false);
      this.selectedView = null;
    }
    if (blockId === undefined) return;
    const view = this.blockViews.get(blockId);
    if (!view || !view.root.visible) return;
    this.selectedView = view;
    view.setSelected(true);
    this.blinkInterval = setInterval(() => {
      view.toggleSelectionAlpha();
    }, 500);
  }

  setEditing(editing: boolean) {
    if (this.destroyed) return;
    for (const view of this.blockViews.values()) {
      if (!view.root.visible) continue;
      view.setEditing(editing);
    }
    this.syncTransitions();
  }

  resize(width: number, height: number) {
    if (this.destroyed) return;
    // Центр карты остаётся в центре: иначе выбранный блок уезжает, когда на телефоне
    // поднимается нижняя панель
    const { x, y } = this.viewport.center;
    this.app.renderer.resize(width, height);
    this.viewport.resize(width, height);
    this.viewport.moveCenter(x, y);
    // Смена размера очищает канвас — рисуем сразу, иначе карта мигает
    this.app.render();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.blinkInterval) {
      clearInterval(this.blinkInterval);
      this.blinkInterval = null;
    }
    for (const view of this.blockViews.values()) {
      view.destroy();
    }
    this.blockViews.clear();
    for (const node of this.transitionNodes) {
      node.graphics.destroy();
    }
    this.transitionNodes = [];
    for (const node of this.commentNodes) {
      node.graphics.destroy();
    }
    this.commentNodes = [];
    this.viewport.destroy({ children: true });
    this.app.destroy(true, { children: true, texture: true, context: true });
    // Общие фигуры построены для уничтоженного рендерера, и Pixi считает их готовыми:
    // следующая карта (вид ПК/телефон) не нарисовала бы блоки, значки и переходы
    clearContextCache();
    clearIconCache();
    for (const context of Object.values(transitionContexts)) context.dirty = true;
  }

  // ---- Синхронизация сцены ----

  private syncBlocks() {
    const layer = this.layer;
    const blocks = this.blocksStore.blocks;
    const blockIds = new Set<BlockUid>(blocks.map((block) => block.id));

    // Удаляем вью только для блоков, которых больше нет в данных
    for (const [id, view] of this.blockViews) {
      if (blockIds.has(id)) continue;
      if (this.selectedView === view) {
        this.selectedView = null;
        if (this.blinkInterval) {
          clearInterval(this.blinkInterval);
          this.blinkInterval = null;
        }
      }
      view.destroy();
      this.blockViews.delete(id);
    }

    // BlockView переиспользуются между слоями: просто показываем/прячем
    // и синхронизируем видимые. Это исключает пересоздание Text/Graphics,
    // которое было главным источником долгого flushJobs при смене слоя.
    for (const block of blocks) {
      const visible = isBlockVisible(block, layer);
      let view = this.blockViews.get(block.id);
      if (!view) {
        view = new BlockView(block, this.callbacks);
        this.blockViews.set(block.id, view);
        this.worldContainer.addChild(view.root);
      }
      view.root.visible = visible;
      if (!visible) continue;
      view.sync(block, layer, this.settings.blockColoring);
      // Блок мог появиться на экране уже после включения или выключения правки
      view.setEditing(this.blocksStore.isEditing);
    }

    // Скрываем выделение, если выбранный блок не виден на текущем слое
    if (this.selectedView && !this.selectedView.root.visible) {
      this.selectedView.setSelected(false);
      this.selectedView = null;
      if (this.blinkInterval) {
        clearInterval(this.blinkInterval);
        this.blinkInterval = null;
      }
    }
  }

  private syncTransitions() {
    for (const node of this.transitionNodes) {
      node.graphics.destroy();
    }
    this.transitionNodes = [];

    const editing = this.blocksStore.isEditing;

    // Сначала «создаваемые» переходы, затем существующие (они поверх)
    if (editing) {
      for (const [cellX, cellY, pair] of this.computePossibleTransitions()) {
        const type = closedCount(pair) > 0 ? "openable" : "creatable";
        this.addTransitionGraphics([cellX, cellY], type, pair);
      }
    }

    const exists = this.computeExistsTransitions();
    for (const transition of exists) {
      this.addTransitionGraphics(transition.cell, editing ? "deletable" : "exists", transition);
    }
  }

  private addTransitionGraphics(
    cell: [number, number],
    type: TransitionType,
    payload: TransitionPair | existsTransitionInfo,
  ) {
    const graphics = new Graphics(transitionContexts[type]);
    graphics.pivot.set(PASSAGE_WIDTH / 2, PASSAGE_WIDTH / 2);
    graphics.position.set(cell[0] * gridSize, cell[1] * gridSize);
    graphics.eventMode = "static";
    graphics.cursor = "pointer";
    graphics.on("pointertap", () => {
      if (type === "creatable" || type === "openable") {
        this.createTransition(payload as TransitionPair);
      } else {
        this.deleteTransition(payload as existsTransitionInfo);
      }
    });
    this.worldContainer.addChild(graphics);
    this.transitionNodes.push({ graphics });
  }

  // ---- Маркеры комментариев ----

  private syncCommentMarkers() {
    for (const node of this.commentNodes) {
      node.graphics.destroy();
    }
    this.commentNodes = [];

    const roots = this.commentsStore.mapRoots.filter(
      (root) => root.layer === this.layer && root.map_x !== null && root.map_y !== null,
    );
    for (const cloud of clusterMapComments(roots)) {
      const { anchor, members } = cloud;
      if (anchor.map_x === null || anchor.map_y === null) continue;
      this.commentNodes.push(
        this.createCommentMarker(
          anchor.map_x * CELL_SIZE,
          anchor.map_y * CELL_SIZE,
          members.length,
          members.map((member) => member.id),
        ),
      );
    }
  }

  private createCommentMarker(
    x: number,
    y: number,
    count: number,
    rootIds: CommentId[],
  ): CommentMarkerNode {
    const size = 72;
    const graphics = new Graphics()
      .roundRect(-size / 2, -size / 2, size, size, 10)
      .fill(COMMENT_MARKER_FILL)
      .stroke({ width: 3, color: "#FFFFFF", alignment: 0 });
    graphics.position.set(x, y);
    graphics.eventMode = "static";
    graphics.cursor = "pointer";
    graphics.on("pointertap", () => this.commentsStore.openThread(rootIds));
    this.worldContainer.addChild(graphics);

    // Иконка комментария по центру маркера.
    const iconSize = 60;
    const icon = new Graphics(this.commentIconContext);
    icon.eventMode = "none";
    icon.scale.set(iconSize / 24);
    icon.position.set(-iconSize / 2, -iconSize / 2);
    graphics.addChild(icon);

    if (count > 1) {
      // Счётчик группы в правом верхнем углу маркера.
      const badgeRadius = 9;
      const badgeCenterX = size / 2 - badgeRadius + 2;
      const badgeCenterY = -size / 2 + badgeRadius - 2;
      const badge = new Graphics()
        .circle(badgeCenterX, badgeCenterY, badgeRadius)
        .fill("#121212")
        .stroke({ width: 2, color: "#FFFFFF" });
      badge.eventMode = "none";
      const label = new Text({
        text: `${count}`,
        style: { fontSize: 11, fontWeight: "700", fill: "#FFFFFF" },
      });
      label.anchor.set(0.5);
      label.position.set(badgeCenterX, badgeCenterY);
      badge.addChild(label);
      graphics.addChild(badge);
    }

    return { graphics, rootIds };
  }

  // ---- Вычисления переходов (порт из старого PixiMap.vue) ----

  /**
   * Кандидаты в переходы по слоям и ячейкам. Закрытые (`noway`) проходы тоже
   * кандидаты — ведут на свой слой, как обычные, и откроются при создании перехода.
   * Проходы, уже занятые переходом, пропускаются.
   */
  private recomputeTransitionsData() {
    const allTransitions = new NestedMap3<number, number, number, possibleTransitionInfo[]>();
    const mappedTransitions = this.transitionsStore.mappedTransitions;
    for (const block of this.blocksStore.blocks) {
      const minFloorIdx = getMinFloorSlot(block);
      const maxFloorIdx = getMaxFloorSlot(block);
      for (let floor = minFloorIdx; floor <= maxFloorIdx; floor++) {
        const layer = block.layer + floor;
        for (const passagePosition of PassagePositions) {
          const passageType = validatePassage(
            block.floors_data?.[floor]?.passages_data?.[passagePosition],
            passagePosition,
          );
          const [transitionX, transitionY] = getTransitionsCell(block, passagePosition);
          if (mappedTransitions.get(layer, transitionX, transitionY)) continue;
          let toLayer: number;
          if (passageType === "stairs_down") {
            toLayer = layer - 1;
          } else if (passageType === "stairs_up") {
            toLayer = layer + 1;
          } else {
            toLayer = layer;
          }
          const list = allTransitions.get(toLayer, transitionX, transitionY) ?? [];
          const data: possibleTransitionInfo = {
            blockId: block.id,
            floorIdx: floor,
            layer: toLayer,
            pos: passagePosition,
            type: passageType,
          };
          list.push(data);
          allTransitions.set(toLayer, transitionX, transitionY, list);
          if (passageType === "stairs_down" || passageType === "stairs_up") {
            const anotherList = allTransitions.get(layer, transitionX, transitionY) ?? [];
            anotherList.push(data);
            allTransitions.set(layer, transitionX, transitionY, anotherList);
          }
        }
      }
    }
    this.allTransitionsData = allTransitions;
  }

  /** Ячейки текущего слоя, где можно создать переход, с лучшей парой проходов. */
  private computePossibleTransitions(): [number, number, TransitionPair][] {
    const layerTransitions = this.allTransitionsData.getInner(this.layer);
    const result: [number, number, TransitionPair][] = [];
    for (const [cellX, cellY, infos] of layerTransitions?.entries() ?? []) {
      const pair = findTransitionPair(infos);
      if (pair) result.push([cellX, cellY, pair]);
    }
    return result;
  }

  private computeExistsTransitions() {
    const result = new Map<string, existsTransitionInfo>();
    for (const transition of this.transitionsStore.transitions) {
      const block = this.blocksStore.getBlock(transition.from_block_id);
      const block2 = this.blocksStore.getBlock(transition.to_block_id);
      if (!block || !block2) continue;
      const layer = block.layer + transition.from_floor;
      const layer2 = block2.layer + transition.to_floor;
      if (layer !== this.layer && layer2 !== this.layer) continue;
      const cell = getTransitionsCell(block, transition.from_position);
      const key = `${layer}_${cell[0]}_${cell[1]}`;
      const existing = result.get(key);
      if (existing) {
        existing.ids.push(transition.id);
      } else {
        result.set(key, { cell, layer, ids: [transition.id] });
      }
    }
    return [...result.values()];
  }

  /** Создать переход; закрытые проходы пары становятся обычными (уйдут на сервер с блоком). */
  private createTransition([from, to]: TransitionPair) {
    if (!this.blocksStore.isEditing) return;
    for (const end of [from, to]) {
      if (end.type === "noway") this.blocksStore.openPassage(end.blockId, end.floorIdx, end.pos);
    }
    this.transitionsStore.addTransition({
      from_block_id: from.blockId,
      from_floor: from.floorIdx,
      from_position: from.pos,
      to_block_id: to.blockId,
      to_floor: to.floorIdx,
      to_position: to.pos,
    });
  }

  private deleteTransition(transition: existsTransitionInfo) {
    if (!this.blocksStore.isEditing) return;
    transition.ids.forEach((id) => {
      this.transitionsStore.removeTransition(id);
    });
  }

  private handleBlockSelect(blockId: BlockUid) {
    const store = this.blocksStore;
    const previous = store.selectedBlockId;
    if (previous && previous !== blockId) {
      void store.flushBlock(previous);
    }
    store.selectedBlockId = blockId;
  }
}
