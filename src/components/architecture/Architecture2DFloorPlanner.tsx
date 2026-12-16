import React, { useCallback, useEffect, useRef, useState } from 'react';
import Konva from 'konva';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AlertTriangle,
  Bath,
  BedDouble,
  DoorOpen,
  Download,
  Eye,
  EyeOff,
  FileDown,
  Grid,
  Layers,
  Minus,
  MousePointer,
  Plus,
  Redo2,
  Save,
  Sofa,
  Square,
  Trash2,
  Type,
  Undo2,
  Utensils,
} from 'lucide-react';
import type { ArchUnit, FurnitureCatalogItem, SavedArchDesign } from '../../data/architectureCatalog';

type FloorTool = 'select' | 'wall' | 'room' | 'door' | 'window' | 'stairs' | 'label';

interface LayerItem {
  id: string;
  label: string;
  visible: boolean;
}

interface FloorPlanProps {
  unit: ArchUnit;
  onChangeUnit: (u: ArchUnit) => void;
  pendingFurniture: FurnitureCatalogItem | null;
  onClearPendingFurniture: () => void;
  onSaveFloorPlan: (design: SavedArchDesign) => void;
  onNotify: (text: string, tone?: 'info' | 'error') => void;
}

const PLAN_TEMPLATES = [
  { id: 'blank', label: 'Blank Grid' },
  { id: 'studio', label: 'Studio Apt' },
  { id: '1bhk', label: '1BHK Layout' },
  { id: '2bhk', label: '2BHK Layout' },
  { id: '3bhk', label: '3BHK Layout' },
  { id: '4bhk_villa', label: '4BHK / Villa' },
  { id: 'office', label: 'Office Floor' },
  { id: 'cafe', label: 'Café / Bistro' },
] as const;

// 16 px = 1 ft scale on the 640x480 stage (~40ft x 30ft drafting sheet)
const PX_PER_FT = 16;

function formatDimFromPx(px: number, unit: ArchUnit): string {
  const feet = px / PX_PER_FT;
  switch (unit) {
    case 'm':
      return `${(feet * 0.3048).toFixed(2)} m`;
    case 'cm':
      return `${Math.round(feet * 30.48)} cm`;
    case 'in':
      return `${Math.round(feet * 12)} in`;
    case 'ft':
    default:
      return `${feet.toFixed(1)} ft`;
  }
}

export const Architecture2DFloorPlanner: React.FC<FloorPlanProps> = ({
  unit,
  onChangeUnit,
  pendingFurniture,
  onClearPendingFurniture,
  onSaveFloorPlan,
  onNotify,
}) => {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const gridLayerRef = useRef<Konva.Layer | null>(null);
  const planLayerRef = useRef<Konva.Layer | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);

  const [planTitle, setPlanTitle] = useState<string>('2BHK Modern Residence Concept');
  const [buildingType, setBuildingType] = useState<string>('2BHK Apartment');
  const [tool, setTool] = useState<FloorTool>('wall');
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapToGrid, setSnapToGrid] = useState<boolean>(true);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [roomLabelText, setRoomLabelText] = useState<string>('Living Room (16×14 ft)');
  const [customRoomW, setCustomRoomW] = useState<number>(14);
  const [customRoomD, setCustomRoomD] = useState<number>(12);
  const [layers, setLayers] = useState<LayerItem[]>([]);

  const undoRef = useRef<string[]>([]);
  const redoRef = useRef<string[]>([]);
  const [histTick, setHistTick] = useState(0);

  const toolRef = useRef<FloorTool>(tool);
  const snapRef = useRef<boolean>(snapToGrid);
  const unitRef = useRef<ArchUnit>(unit);
  const labelRef = useRef<string>(roomLabelText);

  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);
  useEffect(() => {
    snapRef.current = snapToGrid;
  }, [snapToGrid]);
  useEffect(() => {
    unitRef.current = unit;
  }, [unit]);
  useEffect(() => {
    labelRef.current = roomLabelText;
  }, [roomLabelText]);

  const snapCoord = (v: number): number => (snapRef.current ? Math.round(v / 16) * 16 : v);

  const refreshLayers = useCallback(() => {
    const layer = planLayerRef.current;
    if (!layer) return;
    const kids = layer.getChildren((n) => n !== transformerRef.current);
    setLayers(
      kids.map((n, i) => ({
        id: n.id() || `fp_node_${i}`,
        label: n.name() || `Element ${i + 1}`,
        visible: n.visible(),
      }))
    );
  }, []);

  const pushHistory = useCallback(() => {
    const layer = planLayerRef.current;
    const tr = transformerRef.current;
    if (!layer) return;
    if (tr) tr.nodes([]);
    undoRef.current.push(layer.toJSON());
    if (undoRef.current.length > 30) undoRef.current.shift();
    redoRef.current = [];
    setHistTick((t) => t + 1);
    refreshLayers();
  }, [refreshLayers]);

  const renderBackgroundGrid = useCallback(() => {
    const gLayer = gridLayerRef.current;
    if (!gLayer) return;
    gLayer.destroyChildren();

    gLayer.add(
      new Konva.Rect({
        x: 0,
        y: 0,
        width: 640,
        height: 460,
        fill: '#f8fafc',
        listening: false,
      })
    );

    if (showGrid) {
      for (let x = 0; x <= 640; x += 16) {
        gLayer.add(
          new Konva.Line({
            points: [x, 0, x, 460],
            stroke: x % 80 === 0 ? '#cbd5e1' : '#e2e8f0',
            strokeWidth: x % 80 === 0 ? 1 : 0.6,
            listening: false,
          })
        );
      }
      for (let y = 0; y <= 460; y += 16) {
        gLayer.add(
          new Konva.Line({
            points: [0, y, 640, y],
            stroke: y % 80 === 0 ? '#cbd5e1' : '#e2e8f0',
            strokeWidth: y % 80 === 0 ? 1 : 0.6,
            listening: false,
          })
        );
      }
    }

    gLayer.add(
      new Konva.Text({
        x: 12,
        y: 10,
        text: `SCHEMATIC FLOOR PLAN DRAFT · SCALE 1 GRID = 1 FT (${formatDimFromPx(16, unit)}) · NOT A STRUCTURAL ENGINEERING DRAWING`,
        fontSize: 9,
        fontStyle: 'bold',
        fill: '#475569',
        listening: false,
      })
    );

    gLayer.batchDraw();
  }, [showGrid, unit]);

  const loadTemplateLayout = useCallback(
    (templateId: (typeof PLAN_TEMPLATES)[number]['id']) => {
      const layer = planLayerRef.current;
      const tr = transformerRef.current;
      if (!layer) return;
      if (tr) tr.nodes([]);
      layer.destroyChildren();
      if (tr) layer.add(tr);

      const addRoomBox = (name: string, x: number, y: number, wFt: number, dFt: number, fill: string) => {
        const grp = new Konva.Group({
          id: `room_${name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: `${name} (${wFt}×${dFt} ft)`,
          x,
          y,
          draggable: true,
        });
        const w = wFt * PX_PER_FT;
        const h = dFt * PX_PER_FT;
        grp.add(
          new Konva.Rect({
            width: w,
            height: h,
            fill,
            stroke: '#11152B',
            strokeWidth: 4,
          })
        );
        grp.add(
          new Konva.Text({
            x: 8,
            y: 10,
            text: `${name}\n${formatDimFromPx(w, unitRef.current)} × ${formatDimFromPx(h, unitRef.current)}`,
            fontSize: 10,
            fontStyle: 'bold',
            fill: '#0f172a',
          })
        );
        layer.add(grp as unknown as Konva.Shape);
      };

      if (templateId === 'studio') {
        addRoomBox('Studio Living + Bed', 96, 64, 18, 16, 'rgba(14, 165, 233, 0.12)');
        addRoomBox('Kitchenette', 384, 64, 8, 9, 'rgba(212, 175, 55, 0.14)');
        addRoomBox('Bath / WC', 384, 208, 8, 7, 'rgba(19, 200, 232, 0.14)');
      } else if (templateId === '1bhk') {
        addRoomBox('Living & Dining', 64, 64, 16, 14, 'rgba(14, 165, 233, 0.12)');
        addRoomBox('Bedroom 1', 320, 64, 12, 14, 'rgba(113, 60, 255, 0.10)');
        addRoomBox('Kitchen', 64, 288, 10, 8, 'rgba(212, 175, 55, 0.14)');
        addRoomBox('Bathroom', 224, 288, 6, 8, 'rgba(19, 200, 232, 0.14)');
      } else if (templateId === '2bhk') {
        addRoomBox('Living / Dining', 64, 56, 16, 14, 'rgba(14, 165, 233, 0.12)');
        addRoomBox('Master Bedroom', 320, 56, 13, 12, 'rgba(113, 60, 255, 0.10)');
        addRoomBox('Bedroom 2', 320, 248, 13, 11, 'rgba(113, 60, 255, 0.08)');
        addRoomBox('Modular Kitchen', 64, 280, 10, 9, 'rgba(212, 175, 55, 0.14)');
        addRoomBox('Bath 1', 224, 280, 6, 6, 'rgba(19, 200, 232, 0.14)');
      } else if (templateId === '3bhk' || templateId === '4bhk_villa') {
        addRoomBox('Grand Living Hall', 48, 48, 16, 14, 'rgba(14, 165, 233, 0.12)');
        addRoomBox('Master Suite', 304, 48, 14, 12, 'rgba(113, 60, 255, 0.10)');
        addRoomBox('Bedroom 2', 304, 240, 12, 11, 'rgba(113, 60, 255, 0.08)');
        addRoomBox(templateId === '4bhk_villa' ? 'Guest Suite & Deck' : 'Bedroom 3', 48, 272, 12, 11, 'rgba(15, 118, 110, 0.12)');
        addRoomBox('Kitchen & Utility', 240, 272, 8, 9, 'rgba(212, 175, 55, 0.14)');
      } else if (templateId === 'office') {
        addRoomBox('Reception & Lobby', 48, 48, 14, 10, 'rgba(14, 165, 233, 0.12)');
        addRoomBox('Conference Hall', 272, 48, 16, 12, 'rgba(113, 60, 255, 0.12)');
        addRoomBox('Workstation Bay', 48, 208, 22, 12, 'rgba(15, 118, 110, 0.10)');
        addRoomBox('Executive Cabin', 400, 240, 10, 10, 'rgba(212, 175, 55, 0.14)');
      } else if (templateId === 'cafe') {
        addRoomBox('Café Seating Lounge', 48, 56, 20, 16, 'rgba(212, 175, 55, 0.14)');
        addRoomBox('Espresso Bar Counter', 368, 56, 11, 8, 'rgba(14, 165, 233, 0.15)');
        addRoomBox('Bakery Kitchen', 368, 184, 11, 10, 'rgba(15, 118, 110, 0.14)');
        addRoomBox('Restroom', 368, 344, 6, 5, 'rgba(19, 200, 232, 0.14)');
      }

      setBuildingType(PLAN_TEMPLATES.find((t) => t.id === templateId)?.label || 'Custom Plan');
      layer.batchDraw();
      pushHistory();
    },
    [pushHistory]
  );

  useEffect(() => {
    const mount = stageContainerRef.current;
    if (!mount) return;

    const stage = new Konva.Stage({
      container: mount,
      width: 640,
      height: 460,
    });
    const gridLayer = new Konva.Layer();
    const planLayer = new Konva.Layer();
    const transformer = new Konva.Transformer({
      rotateEnabled: true,
      enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
    });
    planLayer.add(transformer);
    stage.add(gridLayer);
    stage.add(planLayer);

    stageRef.current = stage;
    gridLayerRef.current = gridLayer;
    planLayerRef.current = planLayer;
    transformerRef.current = transformer;

    let drawing = false;
    let activeShape: Konva.Shape | null = null;
    let startPt = { x: 0, y: 0 };

    stage.on('mousedown touchstart', (e) => {
      const mode = toolRef.current;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;
      const x = snapCoord(pointer.x);
      const y = snapCoord(pointer.y);

      if (mode === 'select') {
        if (e.target === stage) {
          transformer.nodes([]);
          planLayer.batchDraw();
          return;
        }
        const topParent =
          e.target.getParent() && e.target.getParent() !== planLayer && e.target.getParent() !== transformer
            ? e.target.getParent()
            : e.target;
        if (topParent && topParent.getLayer() === planLayer && topParent !== transformer) {
          transformer.nodes([topParent]);
          planLayer.batchDraw();
        }
        return;
      }

      if (mode === 'door') {
        const doorGrp = new Konva.Group({
          id: `door_${Date.now()}`,
          name: 'Door (3 ft swing)',
          x,
          y,
          draggable: true,
        });
        doorGrp.add(
          new Konva.Line({ points: [0, 0, 0, -48], stroke: '#0f766e', strokeWidth: 3 })
        );
        doorGrp.add(
          new Konva.Arc({
            x: 0,
            y: 0,
            innerRadius: 46,
            outerRadius: 48,
            angle: 90,
            rotation: -90,
            stroke: '#0f766e',
            strokeWidth: 1.5,
            dash: [4, 3],
          })
        );
        planLayer.add(doorGrp as unknown as Konva.Shape);
        transformer.nodes([doorGrp]);
        planLayer.batchDraw();
        pushHistory();
        setTool('select');
        return;
      }

      if (mode === 'window') {
        const win = new Konva.Rect({
          id: `win_${Date.now()}`,
          name: 'Window (5 ft glazing)',
          x: x - 40,
          y: y - 4,
          width: 80,
          height: 8,
          fill: '#bae6fd',
          stroke: '#0284c7',
          strokeWidth: 2,
          draggable: true,
        });
        planLayer.add(win);
        transformer.nodes([win]);
        planLayer.batchDraw();
        pushHistory();
        setTool('select');
        return;
      }

      if (mode === 'stairs') {
        const stairGrp = new Konva.Group({
          id: `stairs_${Date.now()}`,
          name: 'Staircase Block',
          x,
          y,
          draggable: true,
        });
        stairGrp.add(
          new Konva.Rect({ width: 96, height: 48, fill: '#f1f5f9', stroke: '#11152B', strokeWidth: 2 })
        );
        for (let sx = 12; sx < 96; sx += 12) {
          stairGrp.add(
            new Konva.Line({ points: [sx, 0, sx, 48], stroke: '#475569', strokeWidth: 1 })
          );
        }
        planLayer.add(stairGrp as unknown as Konva.Shape);
        transformer.nodes([stairGrp]);
        planLayer.batchDraw();
        pushHistory();
        setTool('select');
        return;
      }

      if (mode === 'label') {
        const lbl = new Konva.Text({
          id: `lbl_${Date.now()}`,
          name: `Label: ${labelRef.current.slice(0, 16)}`,
          x,
          y,
          text: labelRef.current || 'Room Zone',
          fontSize: 12,
          fontStyle: 'bold',
          fill: '#11152B',
          draggable: true,
        });
        planLayer.add(lbl);
        transformer.nodes([lbl]);
        planLayer.batchDraw();
        pushHistory();
        setTool('select');
        return;
      }

      drawing = true;
      startPt = { x, y };

      if (mode === 'wall') {
        const wall = new Konva.Line({
          id: `wall_${Date.now()}`,
          name: 'Structural / Partition Wall',
          points: [x, y, x, y],
          stroke: '#11152B',
          strokeWidth: 6,
          lineCap: 'square',
          draggable: true,
        });
        activeShape = wall;
        planLayer.add(wall);
      } else if (mode === 'room') {
        const roomRect = new Konva.Rect({
          id: `roomrect_${Date.now()}`,
          name: 'Room Footprint',
          x,
          y,
          width: 16,
          height: 16,
          fill: 'rgba(14, 165, 233, 0.14)',
          stroke: '#11152B',
          strokeWidth: 4,
          draggable: true,
        });
        activeShape = roomRect;
        planLayer.add(roomRect);
      }
      planLayer.batchDraw();
    });

    stage.on('mousemove touchmove', () => {
      if (!drawing || !activeShape) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;
      const x = snapCoord(pointer.x);
      const y = snapCoord(pointer.y);
      const mode = toolRef.current;

      if (mode === 'wall' && activeShape instanceof Konva.Line) {
        activeShape.points([startPt.x, startPt.y, x, y]);
      } else if (mode === 'room' && activeShape instanceof Konva.Rect) {
        activeShape.setAttrs({
          x: Math.min(startPt.x, x),
          y: Math.min(startPt.y, y),
          width: Math.max(16, Math.abs(x - startPt.x)),
          height: Math.max(16, Math.abs(y - startPt.y)),
        });
      }
      planLayer.batchDraw();
    });

    stage.on('mouseup touchend', () => {
      if (!drawing) return;
      drawing = false;
      if (activeShape instanceof Konva.Rect) {
        const w = activeShape.width();
        const h = activeShape.height();
        activeShape.name(
          `Room (${formatDimFromPx(w, unitRef.current)} × ${formatDimFromPx(h, unitRef.current)})`
        );
      } else if (activeShape instanceof Konva.Line) {
        const pts = activeShape.points();
        const lenPx = Math.hypot(pts[2] - pts[0], pts[3] - pts[1]);
        activeShape.name(`Wall (${formatDimFromPx(lenPx, unitRef.current)})`);
      }
      activeShape = null;
      pushHistory();
    });

    loadTemplateLayout('2bhk');

    return () => {
      stage.destroy();
      stageRef.current = null;
      gridLayerRef.current = null;
      planLayerRef.current = null;
      transformerRef.current = null;
    };
    // Mount stage once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    renderBackgroundGrid();
  }, [renderBackgroundGrid]);

  const placeFixtureSymbol = useCallback(
    (name: string, widthFt: number, depthFt: number, colorHex: string) => {
      const layer = planLayerRef.current;
      const tr = transformerRef.current;
      if (!layer || !tr) return;

      const w = Math.max(20, Math.round(widthFt * PX_PER_FT));
      const d = Math.max(16, Math.round(depthFt * PX_PER_FT));
      const grp = new Konva.Group({
        id: `fix_${Date.now()}`,
        name: `${name} (${widthFt}×${depthFt} ft)`,
        x: 240,
        y: 180,
        draggable: true,
      });
      grp.add(
        new Konva.Rect({
          width: w,
          height: d,
          cornerRadius: 4,
          fill: colorHex,
          opacity: 0.85,
          stroke: '#0f172a',
          strokeWidth: 1.5,
        })
      );
      grp.add(
        new Konva.Text({
          x: 4,
          y: 4,
          width: Math.max(16, w - 8),
          text: name,
          fontSize: 8.5,
          fontStyle: 'bold',
          fill: '#ffffff',
        })
      );
      layer.add(grp as unknown as Konva.Shape);
      tr.nodes([grp]);
      layer.batchDraw();
      pushHistory();
      setTool('select');
    },
    [pushHistory]
  );

  // Place item passed directly from Furniture Library
  useEffect(() => {
    if (!pendingFurniture) return;
    placeFixtureSymbol(
      pendingFurniture.name,
      pendingFurniture.widthFt,
      pendingFurniture.depthFt,
      pendingFurniture.defaultColor
    );
    onNotify(`Placed "${pendingFurniture.name}" onto 2D Floor Plan.`);
    onClearPendingFurniture();
  }, [onClearPendingFurniture, onNotify, pendingFurniture, placeFixtureSymbol]);

  const handleAddCustomRoom = () => {
    const layer = planLayerRef.current;
    const tr = transformerRef.current;
    if (!layer || !tr) return;
    const wPx = Math.max(32, Math.min(480, Math.round(customRoomW * PX_PER_FT)));
    const hPx = Math.max(32, Math.min(360, Math.round(customRoomD * PX_PER_FT)));

    const grp = new Konva.Group({
      id: `custroom_${Date.now()}`,
      name: `${roomLabelText || 'Custom Room'} (${customRoomW}×${customRoomD} ft)`,
      x: 64,
      y: 64,
      draggable: true,
    });
    grp.add(
      new Konva.Rect({
        width: wPx,
        height: hPx,
        fill: 'rgba(14, 165, 233, 0.14)',
        stroke: '#11152B',
        strokeWidth: 4,
      })
    );
    grp.add(
      new Konva.Text({
        x: 8,
        y: 10,
        text: `${roomLabelText || 'Room'}\n${formatDimFromPx(wPx, unit)} × ${formatDimFromPx(hPx, unit)}`,
        fontSize: 10,
        fontStyle: 'bold',
        fill: '#0f172a',
      })
    );
    layer.add(grp as unknown as Konva.Shape);
    tr.nodes([grp]);
    layer.batchDraw();
    pushHistory();
    setTool('select');
  };

  const applyLayerJson = (json: string) => {
    const layer = planLayerRef.current;
    const tr = transformerRef.current;
    if (!layer) return;
    if (tr) tr.nodes([]);
    const parsed = Konva.Node.create(json) as Konva.Layer;
    layer.destroyChildren();
    parsed
      .getChildren((n) => n.className !== 'Transformer')
      .forEach((n) => {
        layer.add(n as Konva.Shape);
      });
    if (tr) layer.add(tr);
    layer.batchDraw();
    refreshLayers();
  };

  const handleUndo = () => {
    if (undoRef.current.length <= 1) return;
    const current = undoRef.current.pop();
    if (current) redoRef.current.push(current);
    const prev = undoRef.current[undoRef.current.length - 1];
    if (prev) applyLayerJson(prev);
    setHistTick((t) => t + 1);
  };

  const handleRedo = () => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(next);
    applyLayerJson(next);
    setHistTick((t) => t + 1);
  };

  const exportImage = (fmt: 'png' | 'jpg') => {
    const stage = stageRef.current;
    const tr = transformerRef.current;
    if (!stage) return;
    if (tr) tr.nodes([]);
    planLayerRef.current?.batchDraw();

    const dataUrl = stage.toDataURL({
      mimeType: fmt === 'png' ? 'image/png' : 'image/jpeg',
      pixelRatio: 2,
    });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${planTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${fmt}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onNotify(`Exported 2D floor plan as ${fmt.toUpperCase()}.`);
  };

  const exportPdf = async () => {
    const stage = stageRef.current;
    const tr = transformerRef.current;
    if (!stage) return;
    if (tr) tr.nodes([]);
    planLayerRef.current?.batchDraw();

    const pngUrl = stage.toDataURL({ mimeType: 'image/png', pixelRatio: 2 });
    const pngBytes = await fetch(pngUrl).then((r) => r.arrayBuffer());

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([842, 595]);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

    page.drawText('M2M ARCHITECTURE STUDIO · 2D FLOOR PLAN DRAFT', {
      x: 38,
      y: 556,
      size: 14,
      font: fontBold,
      color: rgb(0.07, 0.08, 0.17),
    });
    page.drawText(`Project: ${planTitle} · Building Type: ${buildingType} · Units: ${unit.toUpperCase()}`, {
      x: 38,
      y: 538,
      size: 10,
      font: fontReg,
      color: rgb(0.28, 0.32, 0.4),
    });

    const embedded = await pdf.embedPng(pngBytes);
    page.drawImage(embedded, {
      x: 72,
      y: 76,
      width: 696,
      height: 444,
    });

    page.drawText(
      'SCHEMATIC NOTICE: Conceptual layout only. Not a code-compliant structural, electrical, or plumbing construction drawing.',
      {
        x: 38,
        y: 44,
        size: 9,
        font: fontBold,
        color: rgb(0.65, 0.25, 0.08),
      }
    );

    const bytes = await pdf.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${planTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-floorplan.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Downloaded schematic Floor Plan PDF.');
  };

  const saveToProjects = () => {
    const stage = stageRef.current;
    const tr = transformerRef.current;
    if (tr) tr.nodes([]);
    const preview = stage ? stage.toDataURL({ mimeType: 'image/png', pixelRatio: 1 }) : undefined;
    onSaveFloorPlan({
      id: `arch_fp_${Date.now()}`,
      title: planTitle.trim() || '2D Floor Plan Draft',
      type: 'floor_plan_2d',
      categoryName: buildingType,
      styleName: 'Schematic 2D CAD',
      dimensionsText: `Units: ${unit.toUpperCase()} · ${layers.length} element(s)`,
      imageDataUrl: preview,
      updatedAtIso: new Date().toISOString(),
    });
    onNotify('Saved 2D Floor Plan to My Design Projects.');
  };

  const canUndo = histTick > 0 && undoRef.current.length > 1;
  const canRedo = histTick >= 0 && redoRef.current.length > 0;

  return (
    <div className="space-y-4">
      {/* Code-Compliance Notice */}
      <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-2.5 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
        <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <span>
          <span className="font-bold">Schematic Layout Disclaimer:</span> 2D floor plan concepts are planning drafts only and do not constitute code-compliant structural, electrical, plumbing, or fire-safety construction blueprints. Qualified licensed architects/engineers must verify construction drawings.
        </span>
      </div>

      {/* Top Controls Bar */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={planTitle}
            onChange={(e) => setPlanTitle(e.target.value)}
            aria-label="Floor Plan Title"
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-white w-56 sm:w-64"
          />

          <select
            value={unit}
            onChange={(e) => onChangeUnit(e.target.value as ArchUnit)}
            aria-label="Measurement Unit"
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono font-bold uppercase"
          >
            <option value="ft">Feet (ft)</option>
            <option value="in">Inches (in)</option>
            <option value="m">Metres (m)</option>
            <option value="cm">Centimetres (cm)</option>
          </select>

          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
              showGrid
                ? 'border-sky-400 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Grid</span>
          </button>

          <button
            type="button"
            onClick={() => setSnapToGrid((s) => !s)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
              snapToGrid
                ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {snapToGrid ? 'Snap On' : 'Snap Off'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exportImage('png')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={() => exportImage('jpg')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JPG</span>
          </button>
          <button
            type="button"
            onClick={exportPdf}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={saveToProjects}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Plan</span>
          </button>
        </div>
      </div>

      {/* Quick Layout Templates */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 mr-1">
          Starter Floor Templates:
        </span>
        {PLAN_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => loadTemplateLayout(tpl.id)}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            {tpl.label}
          </button>
        ))}
      </div>

      {/* Main Floor Planner Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Drafting Tools + Fixtures */}
        <div className="lg:col-span-3 space-y-4">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Architectural Drafting Tools
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'select', label: 'Move / Edit', icon: MousePointer },
                  { id: 'wall', label: 'Draw Wall', icon: Minus },
                  { id: 'room', label: 'Draw Room', icon: Square },
                  { id: 'door', label: 'Add Door', icon: DoorOpen },
                  { id: 'window', label: 'Add Window', icon: Grid },
                  { id: 'stairs', label: 'Add Stairs', icon: Layers },
                  { id: 'label', label: 'Room Label', icon: Type },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = tool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTool(t.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-sky-700 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Add Custom Dimension Room (ft)
              </div>
              <input
                type="text"
                value={roomLabelText}
                onChange={(e) => setRoomLabelText(e.target.value)}
                placeholder="Room Label"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={4}
                  max={30}
                  value={customRoomW}
                  onChange={(e) => setCustomRoomW(Number(e.target.value) || 10)}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums"
                  title="Width (ft)"
                />
                <input
                  type="number"
                  min={4}
                  max={25}
                  value={customRoomD}
                  onChange={(e) => setCustomRoomD(Number(e.target.value) || 10)}
                  className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums"
                  title="Length (ft)"
                />
              </div>
              <button
                type="button"
                onClick={handleAddCustomRoom}
                className="w-full py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                + Drop Room Block ({customRoomW}×{customRoomD} ft)
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Quick Furniture Stamps
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => placeFixtureSymbol('Sofa Set', 8, 3.5, '#334155')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Sofa className="w-3.5 h-3.5 text-sky-600" />
                <span>Sofa</span>
              </button>
              <button
                type="button"
                onClick={() => placeFixtureSymbol('King Bed', 6.5, 7, '#475569')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <BedDouble className="w-3.5 h-3.5 text-sky-600" />
                <span>Bed</span>
              </button>
              <button
                type="button"
                onClick={() => placeFixtureSymbol('Kitchen Island', 7, 3, '#78350f')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Utensils className="w-3.5 h-3.5 text-amber-600" />
                <span>Kitchen</span>
              </button>
              <button
                type="button"
                onClick={() => placeFixtureSymbol('Bath / WC', 5, 3, '#0e7490')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Bath className="w-3.5 h-3.5 text-teal-600" />
                <span>Bath</span>
              </button>
            </div>
          </div>
        </div>

        {/* Center Interactive Blueprint Board */}
        <div className="lg:col-span-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex flex-col items-center">
          <div className="w-full flex items-center justify-between mb-2.5 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              Board Scale: 16px = 1 ft ({formatDimFromPx(16, unit)})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(60, z - 10))}
                className="p-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono tabular-nums w-11 text-center">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(130, z + 10))}
                className="p-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-auto max-w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white shadow-sm">
            <div
              style={{
                transform: `scale(${zoomPct / 100})`,
                transformOrigin: 'top left',
                transition: 'transform 160ms ease',
              }}
            >
              <div ref={stageContainerRef} className="w-[640px] h-[460px] touch-none" />
            </div>
          </div>
        </div>

        {/* Right Plan Objects Panel */}
        <div className="lg:col-span-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Plan Elements ({layers.length})
            </h3>
            <button
              type="button"
              onClick={() => loadTemplateLayout('blank')}
              className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline"
            >
              Clear All
            </button>
          </div>
          {layers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select a tool on the left or pick a starter layout (1BHK, 2BHK, Office, Café) above.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
              {layers
                .slice()
                .reverse()
                .map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60"
                  >
                    <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {l.label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const node = planLayerRef.current?.findOne(`#${l.id}`);
                          if (node) {
                            node.visible(!node.visible());
                            planLayerRef.current?.batchDraw();
                            refreshLayers();
                          }
                        }}
                        className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        {l.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const node = planLayerRef.current?.findOne(`#${l.id}`);
                          if (node) {
                            transformerRef.current?.nodes([]);
                            node.destroy();
                            planLayerRef.current?.batchDraw();
                            pushHistory();
                          }
                        }}
                        className="p-1 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
