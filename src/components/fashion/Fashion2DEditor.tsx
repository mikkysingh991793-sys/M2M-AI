import React, { useCallback, useEffect, useRef, useState } from 'react';
import Konva from 'konva';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  Circle,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileDown,
  FlipHorizontal,
  Layers,
  Minus,
  MousePointer,
  Paintbrush,
  Pencil,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import type { FabricItem, FashionCategoryItem, SavedFashionDesign } from '../../data/fashionCatalog';

type ToolMode = 'select' | 'pencil' | 'brush' | 'eraser' | 'rect' | 'line' | 'text';

interface LayerSummary {
  id: string;
  label: string;
  visible: boolean;
}

interface Fashion2DEditorProps {
  activeCategory: FashionCategoryItem;
  activeFabric: FabricItem;
  activePrimaryColor: string;
  activeAccentColor: string;
  initialPromptNote?: string;
  onChangeColors: (primary: string, accent: string) => void;
  onSaveDesign: (design: SavedFashionDesign) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

function buildSilhouettePaths(
  shape: FashionCategoryItem['garmentBaseShape'],
  view: 'front' | 'back'
): { pathData: string; seamLines: number[][] }[] {
  const isBack = view === 'back';
  switch (shape) {
    case 'dress':
      return [
        {
          pathData: isBack
            ? 'M 205 95 L 250 112 L 295 95 L 335 128 L 315 215 L 395 450 Q 250 475 105 450 L 185 215 L 165 128 Z'
            : 'M 200 95 Q 250 148 300 95 L 340 128 L 315 215 L 395 450 Q 250 475 105 450 L 185 215 L 160 128 Z',
          seamLines: [
            [185, 215, 315, 215],
            [250, isBack ? 112 : 148, 250, 462],
          ],
        },
      ];
    case 'bottom':
      return [
        {
          pathData:
            'M 165 110 L 335 110 L 355 445 L 270 445 L 250 235 L 230 445 L 145 445 Z',
          seamLines: [
            [165, 138, 335, 138],
            [250, 110, 250, 235],
            [185, 145, 185, 195],
            [315, 145, 315, 195],
          ],
        },
      ];
    case 'outerwear':
      return [
        {
          pathData:
            'M 190 90 L 250 115 L 310 90 L 385 135 L 420 295 L 375 305 L 345 185 L 345 415 L 155 415 L 155 185 L 125 305 L 80 295 L 115 135 Z',
          seamLines: [
            [250, 115, 250, 415],
            [155, 290, 215, 290],
            [285, 290, 345, 290],
          ],
        },
      ];
    case 'ethnic':
      return [
        {
          pathData: isBack
            ? 'M 205 90 L 295 90 L 365 135 L 405 275 L 365 288 L 330 185 L 340 435 Q 250 455 160 435 L 170 185 L 135 288 L 95 275 L 135 135 Z'
            : 'M 205 90 L 250 132 L 295 90 L 365 135 L 405 275 L 365 288 L 330 185 L 345 435 Q 250 458 155 435 L 170 185 L 135 288 L 95 275 L 135 135 Z',
          seamLines: [
            [250, isBack ? 90 : 132, 250, 290],
            [162, 395, 338, 395],
          ],
        },
      ];
    case 'footwear':
      return [
        {
          pathData:
            'M 135 170 L 210 155 L 255 245 L 385 275 Q 415 290 400 330 L 115 330 L 115 265 Z',
          seamLines: [
            [115, 305, 405, 305],
            [205, 195, 285, 255],
          ],
        },
      ];
    case 'accessory':
      return [
        {
          pathData:
            'M 145 185 L 355 185 L 375 385 L 125 385 Z',
          seamLines: [
            [138, 240, 362, 240],
            [200, 185, 200, 125],
            [300, 185, 300, 125],
          ],
        },
      ];
    case 'top':
    default:
      return [
        {
          pathData: isBack
            ? 'M 200 95 Q 250 110 300 95 L 365 130 L 400 220 L 350 245 L 325 180 L 325 405 L 175 405 L 175 180 L 150 245 L 100 220 L 135 130 Z'
            : 'M 200 95 Q 250 138 300 95 L 365 130 L 400 220 L 350 245 L 325 180 L 325 405 L 175 405 L 175 180 L 150 245 L 100 220 L 135 130 Z',
          seamLines: [
            [175, 180, 175, 405],
            [325, 180, 325, 405],
            [175, 385, 325, 385],
          ],
        },
      ];
  }
}

export const Fashion2DEditor: React.FC<Fashion2DEditorProps> = ({
  activeCategory,
  activeFabric,
  activePrimaryColor,
  activeAccentColor,
  initialPromptNote,
  onChangeColors,
  onSaveDesign,
  onNotify,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const guideLayerRef = useRef<Konva.Layer | null>(null);
  const drawLayerRef = useRef<Konva.Layer | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);

  const [designTitle, setDesignTitle] = useState<string>(`${activeCategory.name} Studio Draft`);
  const [toolMode, setToolMode] = useState<ToolMode>('pencil');
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [viewSide, setViewSide] = useState<'front' | 'back'>('front');
  const [showGuide, setShowGuide] = useState<boolean>(true);
  const [showFabricWeave, setShowFabricWeave] = useState<boolean>(true);
  const [customTextLabel, setCustomTextLabel] = useState<string>('M2M Couture Detail');
  const [layersList, setLayersList] = useState<LayerSummary[]>([]);
  const [frontJson, setFrontJson] = useState<string | null>(null);
  const [backJson, setBackJson] = useState<string | null>(null);

  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const [historyTick, setHistoryTick] = useState(0);

  const activeToolRef = useRef<ToolMode>(toolMode);
  const activeColorRef = useRef<string>(activeAccentColor);
  const strokeWidthRef = useRef<number>(strokeWidth);

  useEffect(() => {
    activeToolRef.current = toolMode;
  }, [toolMode]);

  useEffect(() => {
    activeColorRef.current = activeAccentColor;
  }, [activeAccentColor]);

  useEffect(() => {
    strokeWidthRef.current = strokeWidth;
  }, [strokeWidth]);

  useEffect(() => {
    setDesignTitle(`${activeCategory.name} · ${activeFabric.name}`);
  }, [activeCategory.name, activeFabric.name]);

  const refreshLayersList = useCallback(() => {
    const layer = drawLayerRef.current;
    if (!layer) return;
    const children = layer.getChildren((node) => node !== transformerRef.current);
    setLayersList(
      children.map((node, idx) => ({
        id: node.id() || `node_${idx}`,
        label: node.name() || `Layer ${idx + 1}`,
        visible: node.visible(),
      }))
    );
  }, []);

  const pushSnapshot = useCallback(() => {
    const layer = drawLayerRef.current;
    if (!layer) return;
    const tr = transformerRef.current;
    if (tr) tr.nodes([]);
    const serialized = layer.toJSON();
    undoStackRef.current.push(serialized);
    if (undoStackRef.current.length > 30) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setHistoryTick((t) => t + 1);
    refreshLayersList();
  }, [refreshLayersList]);

  const renderSilhouetteGuide = useCallback(() => {
    const gLayer = guideLayerRef.current;
    if (!gLayer) return;
    gLayer.destroyChildren();

    const bg = new Konva.Rect({
      x: 0,
      y: 0,
      width: 500,
      height: 540,
      fill: '#ffffff',
      listening: false,
    });
    gLayer.add(bg);

    if (showFabricWeave) {
      const gap = activeFabric.weavePattern === 'twill' ? 14 : 18;
      for (let i = 0; i < 500; i += gap) {
        const line = new Konva.Line({
          points:
            activeFabric.weavePattern === 'twill'
              ? [i, 0, i - 140, 540]
              : [i, 0, i, 540],
          stroke: '#e2e8f0',
          strokeWidth: 0.6,
          opacity: 0.55,
          listening: false,
        });
        gLayer.add(line);
      }
      if (activeFabric.weavePattern === 'plain' || activeFabric.weavePattern === 'mesh') {
        for (let j = 0; j < 540; j += gap) {
          gLayer.add(
            new Konva.Line({
              points: [0, j, 500, j],
              stroke: '#e2e8f0',
              strokeWidth: 0.6,
              opacity: 0.45,
              listening: false,
            })
          );
        }
      }
    }

    if (showGuide) {
      gLayer.add(
        new Konva.Line({
          points: [250, 24, 250, 515],
          stroke: '#cbd5e1',
          strokeWidth: 1,
          dash: [5, 5],
          listening: false,
        })
      );

      const shapes = buildSilhouettePaths(activeCategory.garmentBaseShape, viewSide);
      shapes.forEach((s) => {
        const pathShape = new Konva.Path({
          data: s.pathData,
          fill: activePrimaryColor,
          opacity: activeFabric.weavePattern === 'mesh' ? 0.55 : 0.9,
          stroke: '#334155',
          strokeWidth: 2,
          listening: false,
        });
        gLayer.add(pathShape);

        s.seamLines.forEach((pts) => {
          gLayer.add(
            new Konva.Line({
              points: pts,
              stroke: activeAccentColor,
              strokeWidth: 1.3,
              dash: [4, 4],
              opacity: 0.75,
              listening: false,
            })
          );
        });
      });

      gLayer.add(
        new Konva.Text({
          x: 18,
          y: 16,
          text: `${viewSide.toUpperCase()} VIEW · ${activeCategory.name.toUpperCase()} · ${activeFabric.name.toUpperCase()} (${activeFabric.gsmRange})`,
          fontSize: 10,
          fontStyle: 'bold',
          fill: '#475569',
          listening: false,
        })
      );
    }

    gLayer.batchDraw();
  }, [
    activeCategory.garmentBaseShape,
    activeCategory.name,
    activeFabric.gsmRange,
    activeFabric.name,
    activeFabric.weavePattern,
    activePrimaryColor,
    activeAccentColor,
    showFabricWeave,
    showGuide,
    viewSide,
  ]);

  useEffect(() => {
    const mount = containerRef.current;
    if (!mount) return;

    const stage = new Konva.Stage({
      container: mount,
      width: 500,
      height: 540,
    });
    const guideLayer = new Konva.Layer();
    const drawLayer = new Konva.Layer();
    const transformer = new Konva.Transformer({
      rotateEnabled: true,
      enabledAnchors: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
    });
    drawLayer.add(transformer);

    stage.add(guideLayer);
    stage.add(drawLayer);

    stageRef.current = stage;
    guideLayerRef.current = guideLayer;
    drawLayerRef.current = drawLayer;
    transformerRef.current = transformer;

    let isDrawing = false;
    let activeShape: Konva.Shape | null = null;
    let startPos = { x: 0, y: 0 };

    stage.on('mousedown touchstart', (e) => {
      const mode = activeToolRef.current;
      const pos = stage.getPointerPosition();
      if (!pos) return;

      if (mode === 'select') {
        if (e.target === stage) {
          transformer.nodes([]);
          drawLayer.batchDraw();
          return;
        }
        if (e.target.getLayer() === drawLayer && e.target.getParent() !== transformer) {
          transformer.nodes([e.target]);
          drawLayer.batchDraw();
        }
        return;
      }

      if (mode === 'text') {
        const labelNode = new Konva.Text({
          id: `txt_${Date.now()}`,
          name: `Text: ${customTextLabel.slice(0, 18)}`,
          x: pos.x - 40,
          y: pos.y - 10,
          text: customTextLabel || 'Garment Note',
          fontSize: 15,
          fontStyle: 'bold',
          fill: activeColorRef.current,
          draggable: true,
        });
        drawLayer.add(labelNode);
        transformer.nodes([labelNode]);
        drawLayer.batchDraw();
        pushSnapshot();
        setToolMode('select');
        return;
      }

      isDrawing = true;
      startPos = pos;

      if (mode === 'pencil' || mode === 'brush' || mode === 'eraser') {
        const line = new Konva.Line({
          id: `stroke_${Date.now()}`,
          name: mode === 'eraser' ? 'Eraser Stroke' : mode === 'brush' ? 'Brush Paint' : 'Pencil Line',
          stroke: mode === 'eraser' ? '#ffffff' : activeColorRef.current,
          strokeWidth:
            mode === 'brush'
              ? strokeWidthRef.current * 2.5
              : mode === 'eraser'
              ? strokeWidthRef.current * 3
              : strokeWidthRef.current,
          lineCap: 'round',
          lineJoin: 'round',
          points: [pos.x, pos.y, pos.x, pos.y],
          draggable: mode !== 'eraser',
        });
        activeShape = line;
        drawLayer.add(line);
      } else if (mode === 'rect') {
        const rect = new Konva.Rect({
          id: `rect_${Date.now()}`,
          name: 'Panel / Pocket Box',
          x: pos.x,
          y: pos.y,
          width: 1,
          height: 1,
          stroke: activeColorRef.current,
          strokeWidth: strokeWidthRef.current,
          draggable: true,
        });
        activeShape = rect;
        drawLayer.add(rect);
      } else if (mode === 'line') {
        const seam = new Konva.Line({
          id: `seam_${Date.now()}`,
          name: 'Seam / Stitch Line',
          points: [pos.x, pos.y, pos.x, pos.y],
          stroke: activeColorRef.current,
          strokeWidth: strokeWidthRef.current,
          dash: [6, 4],
          draggable: true,
        });
        activeShape = seam;
        drawLayer.add(seam);
      }
      drawLayer.batchDraw();
    });

    stage.on('mousemove touchmove', () => {
      if (!isDrawing || !activeShape) return;
      const pos = stage.getPointerPosition();
      if (!pos) return;
      const mode = activeToolRef.current;

      if ((mode === 'pencil' || mode === 'brush' || mode === 'eraser') && activeShape instanceof Konva.Line) {
        const nextPts = activeShape.points().concat([pos.x, pos.y]);
        activeShape.points(nextPts);
      } else if (mode === 'rect' && activeShape instanceof Konva.Rect) {
        activeShape.setAttrs({
          x: Math.min(startPos.x, pos.x),
          y: Math.min(startPos.y, pos.y),
          width: Math.abs(pos.x - startPos.x),
          height: Math.abs(pos.y - startPos.y),
        });
      } else if (mode === 'line' && activeShape instanceof Konva.Line) {
        activeShape.points([startPos.x, startPos.y, pos.x, pos.y]);
      }
      drawLayer.batchDraw();
    });

    const endStroke = () => {
      if (!isDrawing) return;
      isDrawing = false;
      activeShape = null;
      pushSnapshot();
    };

    stage.on('mouseup touchend', endStroke);
    undoStackRef.current = [drawLayer.toJSON()];
    setHistoryTick(1);

    return () => {
      stage.destroy();
      stageRef.current = null;
      guideLayerRef.current = null;
      drawLayerRef.current = null;
      transformerRef.current = null;
    };
    // Mount Konva once cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    renderSilhouetteGuide();
  }, [renderSilhouetteGuide]);

  const applyDrawLayerJson = useCallback(
    (jsonStr: string) => {
      const layer = drawLayerRef.current;
      const stage = stageRef.current;
      if (!layer || !stage) return;
      const tr = transformerRef.current;
      if (tr) tr.nodes([]);
      const parsed = Konva.Node.create(jsonStr) as Konva.Layer;
      layer.destroyChildren();
      const nodes = parsed.getChildren((n) => n.className !== 'Transformer');
      nodes.forEach((n) => {
        layer.add(n as Konva.Shape);
      });
      if (tr) layer.add(tr);
      layer.batchDraw();
      refreshLayersList();
    },
    [refreshLayersList]
  );

  const handleSwitchView = (nextSide: 'front' | 'back') => {
    if (nextSide === viewSide) return;
    const layer = drawLayerRef.current;
    if (layer) {
      const tr = transformerRef.current;
      if (tr) tr.nodes([]);
      const currentJson = layer.toJSON();
      if (viewSide === 'front') {
        setFrontJson(currentJson);
      } else {
        setBackJson(currentJson);
      }
      layer.destroyChildren();
      if (tr) layer.add(tr);
      const targetJson = nextSide === 'front' ? frontJson : backJson;
      if (targetJson) {
        applyDrawLayerJson(targetJson);
      } else {
        layer.batchDraw();
        refreshLayersList();
      }
    }
    setViewSide(nextSide);
  };

  const handleUndo = () => {
    if (undoStackRef.current.length <= 1) return;
    const current = undoStackRef.current.pop();
    if (current) redoStackRef.current.push(current);
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    if (prev) applyDrawLayerJson(prev);
    setHistoryTick((t) => t + 1);
  };

  const handleRedo = () => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(next);
    applyDrawLayerJson(next);
    setHistoryTick((t) => t + 1);
  };

  const addTrimStamp = (stampType: 'buttons' | 'zipper' | 'pocket' | 'embroidery') => {
    const layer = drawLayerRef.current;
    const tr = transformerRef.current;
    if (!layer || !tr) return;

    const group = new Konva.Group({
      id: `trim_${stampType}_${Date.now()}`,
      name:
        stampType === 'buttons'
          ? 'Button Placket'
          : stampType === 'zipper'
          ? 'Metal Zipper'
          : stampType === 'pocket'
          ? 'Patch Pocket'
          : 'Zari Embroidery Motif',
      x: 225,
      y: 175,
      draggable: true,
    });

    if (stampType === 'buttons') {
      for (let i = 0; i < 4; i++) {
        group.add(
          new Konva.Circle({
            x: 25,
            y: i * 32,
            radius: 5.5,
            fill: activeAccentColor,
            stroke: '#1e293b',
            strokeWidth: 1.5,
          })
        );
      }
    } else if (stampType === 'zipper') {
      group.add(
        new Konva.Line({
          points: [25, 0, 25, 130],
          stroke: '#64748b',
          strokeWidth: 3.5,
          dash: [3, 2],
        })
      );
      group.add(
        new Konva.Rect({
          x: 20,
          y: -6,
          width: 10,
          height: 12,
          fill: activeAccentColor,
          stroke: '#0f172a',
          strokeWidth: 1,
        })
      );
    } else if (stampType === 'pocket') {
      group.add(
        new Konva.Rect({
          x: 0,
          y: 0,
          width: 58,
          height: 64,
          cornerRadius: [2, 2, 10, 10],
          stroke: activeAccentColor,
          strokeWidth: 2,
          dash: [4, 2],
        })
      );
    } else {
      for (let idx = 0; idx < 5; idx++) {
        group.add(
          new Konva.RegularPolygon({
            x: 25,
            y: idx * 24,
            sides: 4,
            radius: 8,
            fill: activeAccentColor,
            stroke: '#78350f',
            strokeWidth: 1,
          })
        );
      }
    }

    layer.add(group as unknown as Konva.Shape);
    tr.nodes([group]);
    layer.batchDraw();
    pushSnapshot();
    setToolMode('select');
  };

  const handleToggleLayerVisibility = (id: string) => {
    const layer = drawLayerRef.current;
    if (!layer) return;
    const target = layer.findOne(`#${id}`);
    if (target) {
      target.visible(!target.visible());
      layer.batchDraw();
      refreshLayersList();
    }
  };

  const handleDeleteLayer = (id: string) => {
    const layer = drawLayerRef.current;
    const tr = transformerRef.current;
    if (!layer) return;
    const target = layer.findOne(`#${id}`);
    if (target) {
      if (tr) tr.nodes([]);
      target.destroy();
      layer.batchDraw();
      pushSnapshot();
    }
  };

  const handleClearCanvas = () => {
    const layer = drawLayerRef.current;
    const tr = transformerRef.current;
    if (!layer) return;
    if (tr) tr.nodes([]);
    layer.destroyChildren();
    if (tr) layer.add(tr);
    layer.batchDraw();
    pushSnapshot();
    onNotify('Cleared current 2D canvas drawing strokes.');
  };

  const exportRaster = (format: 'png' | 'jpg') => {
    const stage = stageRef.current;
    const tr = transformerRef.current;
    if (!stage) return;
    if (tr) tr.nodes([]);
    drawLayerRef.current?.batchDraw();

    const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
    const dataUrl = stage.toDataURL({ mimeType, pixelRatio: 2 });
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${designTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${viewSide}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    onNotify(`Downloaded ${format.toUpperCase()} design (${viewSide} view).`);
  };

  const exportSpecPdf = async () => {
    const stage = stageRef.current;
    const tr = transformerRef.current;
    if (!stage) return;
    if (tr) tr.nodes([]);
    drawLayerRef.current?.batchDraw();

    const pngUrl = stage.toDataURL({ mimeType: 'image/png', pixelRatio: 2 });
    const pngBytes = await fetch(pngUrl).then((r) => r.arrayBuffer());

    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

    page.drawText('M2M FASHION STUDIO · 2D GARMENT SPEC SHEET', {
      x: 42,
      y: 792,
      size: 14,
      font: fontBold,
      color: rgb(0.08, 0.08, 0.12),
    });
    page.drawText(`Title: ${designTitle}`, {
      x: 42,
      y: 768,
      size: 11,
      font: fontReg,
      color: rgb(0.2, 0.22, 0.28),
    });
    page.drawText(
      `Category: ${activeCategory.name} (${viewSide.toUpperCase()} View) · Fabric: ${activeFabric.name} (${activeFabric.gsmRange})`,
      {
        x: 42,
        y: 750,
        size: 10,
        font: fontReg,
        color: rgb(0.35, 0.38, 0.44),
      }
    );
    page.drawText(`Palette: Primary ${activePrimaryColor} · Accent/Trim ${activeAccentColor}`, {
      x: 42,
      y: 734,
      size: 10,
      font: fontReg,
      color: rgb(0.35, 0.38, 0.44),
    });

    const embeddedPng = await pdf.embedPng(pngBytes);
    page.drawImage(embeddedPng, {
      x: 72,
      y: 195,
      width: 450,
      height: 486,
    });

    page.drawText(
      initialPromptNote
        ? `Brief: ${initialPromptNote.slice(0, 96)}`
        : 'Original design draft created in M2M Fashion Studio 2D Canvas.',
      {
        x: 42,
        y: 120,
        size: 9,
        font: fontReg,
        color: rgb(0.4, 0.42, 0.48),
      }
    );

    const bytes = await pdf.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${designTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-spec.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('Downloaded 2D Design Spec PDF.');
  };

  const handleSave = () => {
    const stage = stageRef.current;
    const tr = transformerRef.current;
    if (tr) tr.nodes([]);
    const previewDataUrl = stage ? stage.toDataURL({ mimeType: 'image/png', pixelRatio: 1 }) : undefined;

    onSaveDesign({
      id: `des_${Date.now()}`,
      title: designTitle.trim() || `${activeCategory.name} Draft`,
      categoryId: activeCategory.id,
      categoryName: activeCategory.name,
      genderAge: activeCategory.segmentLabel,
      style: activeCategory.defaultStyle,
      fabricId: activeFabric.id,
      primaryColor: activePrimaryColor,
      accentColor: activeAccentColor,
      viewMode: viewSide,
      visibility: 'private',
      source: 'manual_2d',
      promptText: initialPromptNote,
      previewDataUrl,
      updatedAtIso: new Date().toISOString(),
    });
    onNotify('Saved design to My Collections & Account history.');
  };

  const canUndo = historyTick > 0 && undoStackRef.current.length > 1;
  const canRedo = historyTick >= 0 && redoStackRef.current.length > 0;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={designTitle}
            onChange={(e) => setDesignTitle(e.target.value)}
            aria-label="Design Title"
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-semibold text-slate-900 dark:text-white w-56 sm:w-64"
          />
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
            {(['front', 'back'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => handleSwitchView(side)}
                className={`px-3 py-1 rounded-md text-xs font-semibold capitalize transition-colors ${
                  viewSide === side
                    ? 'bg-slate-900 dark:bg-violet-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {side} View
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowGuide((g) => !g)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              showGuide
                ? 'border-violet-300 dark:border-violet-700 bg-violet-50 dark:bg-violet-950/50 text-violet-800 dark:text-violet-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
            <span>{showGuide ? 'Template On' : 'Blank Canvas'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exportRaster('png')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={() => exportRaster('jpg')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>JPG</span>
          </button>
          <button
            type="button"
            onClick={exportSpecPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Design</span>
          </button>
        </div>
      </div>

      {/* Main Editor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Tools & Hardware */}
        <div className="lg:col-span-3 space-y-4">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Drawing Tools
            </h3>
            <div className="grid grid-cols-4 sm:grid-cols-7 lg:grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'select', label: 'Move', icon: MousePointer },
                  { id: 'pencil', label: 'Pencil', icon: Pencil },
                  { id: 'brush', label: 'Brush', icon: Paintbrush },
                  { id: 'eraser', label: 'Eraser', icon: Eraser },
                  { id: 'rect', label: 'Box/Panel', icon: Square },
                  { id: 'line', label: 'Seam Line', icon: Minus },
                  { id: 'text', label: 'Text Label', icon: Type },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = toolMode === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setToolMode(t.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-violet-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </button>
                );
              })}
            </div>

            {toolMode === 'text' && (
              <div className="pt-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Click canvas to stamp text:
                </label>
                <input
                  type="text"
                  value={customTextLabel}
                  onChange={(e) => setCustomTextLabel(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Base Cloth
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={activePrimaryColor}
                      onChange={(e) => onChangeColors(e.target.value, activeAccentColor)}
                      className="w-8 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {activePrimaryColor}
                    </span>
                  </div>
                </label>
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Ink / Trim
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="color"
                      value={activeAccentColor}
                      onChange={(e) => onChangeColors(activePrimaryColor, e.target.value)}
                      className="w-8 h-8 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {activeAccentColor}
                    </span>
                  </div>
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  <span>Stroke Thickness</span>
                  <span className="tabular-nums font-mono">{strokeWidth}px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={14}
                  value={strokeWidth}
                  onChange={(e) => setStrokeWidth(Number(e.target.value))}
                  className="w-full accent-violet-700"
                />
              </div>

              <label className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>Fabric Weave Texture</span>
                <input
                  type="checkbox"
                  checked={showFabricWeave}
                  onChange={(e) => setShowFabricWeave(e.target.checked)}
                  className="accent-violet-700"
                />
              </label>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Garment Hardware &amp; Embroidery
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => addTrimStamp('buttons')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
              >
                <Circle className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Buttons</span>
              </button>
              <button
                type="button"
                onClick={() => addTrimStamp('zipper')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
              >
                <Minus className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Zipper</span>
              </button>
              <button
                type="button"
                onClick={() => addTrimStamp('pocket')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>Pocket</span>
              </button>
              <button
                type="button"
                onClick={() => addTrimStamp('embroidery')}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Embroidery</span>
              </button>
            </div>
          </div>
        </div>

        {/* Center Konva Canvas */}
        <div className="lg:col-span-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex flex-col items-center">
          <div className="w-full flex items-center justify-between mb-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium">
              {activeFabric.name} · {activeFabric.drape}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(60, z - 10))}
                className="p-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                title="Zoom Out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="tabular-nums font-mono w-11 text-center">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(140, z + 10))}
                className="p-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                title="Zoom In"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                title="Rotate Board"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>{rotationDeg}°</span>
              </button>
            </div>
          </div>

          <div className="overflow-auto max-w-full rounded-lg border border-slate-300 dark:border-slate-700 shadow-sm bg-white">
            <div
              style={{
                transform: `scale(${zoomPct / 100}) rotate(${rotationDeg}deg)`,
                transformOrigin: 'center center',
                transition: 'transform 180ms ease',
              }}
            >
              <div ref={containerRef} className="w-[500px] h-[540px] touch-none" />
            </div>
          </div>
        </div>

        {/* Right Layers Panel */}
        <div className="lg:col-span-3 space-y-4">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                <span>Layers ({layersList.length})</span>
              </h3>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline"
              >
                Clear Board
              </button>
            </div>

            {layersList.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Draw with Pencil/Brush or add Buttons, Zippers, Pockets, or Embroidery stamps to create editable layers.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {layersList
                  .slice()
                  .reverse()
                  .map((layer) => (
                    <div
                      key={layer.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60"
                    >
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {layer.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleLayerVisibility(layer.id)}
                          className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          title={layer.visible ? 'Hide layer' : 'Show layer'}
                        >
                          {layer.visible ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLayer(layer.id)}
                          className="p-1 text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                          title="Delete layer"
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
    </div>
  );
};
