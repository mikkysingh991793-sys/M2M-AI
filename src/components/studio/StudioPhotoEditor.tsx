import React, { useEffect, useMemo, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Brush,
  Check,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FolderPlus,
  ImagePlus,
  Lasso,
  Layers,
  Lock,
  MousePointer,
  Pipette,
  Plus,
  RotateCw,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_PHOTO_ADJUSTMENTS,
  STUDIO_EFFECTS_CATALOG,
  STUDIO_TEMPLATES,
  type LayerBlendMode,
  type StudioBrushStroke,
  type StudioBrushTool,
  type StudioEntitlements,
  type StudioLayer,
  type StudioPhotoAdjustments,
  type StudioProjectDocument,
  type StudioWorkspaceId,
} from '../../../shared/studioProject';
import { buildRealtimeCssFilter } from '../../lib/studio/colorPipeline';
import { saveLocalStudioAsset } from '../../lib/studio/localStore';
import { renderStillProjectCanvas } from '../../lib/studio/renderEngine';

interface StudioPhotoEditorProps {
  project: StudioProjectDocument;
  workspaceMode: StudioWorkspaceId;
  entitlements: StudioEntitlements;
  onChangeProject: (updater: (prev: StudioProjectDocument) => StudioProjectDocument) => void;
  onJumpToWorkspace: (ws: StudioWorkspaceId) => void;
  onNotify: (msg: string) => void;
}

const CANVAS_PRESETS: Array<{ label: string; width: number; height: number; ratio: string }> = [
  { label: '16:9 YouTube Thumbnail (1280×720)', width: 1280, height: 720, ratio: '16:9' },
  { label: '9:16 Reels / Shorts (1080×1920)', width: 1080, height: 1920, ratio: '9:16' },
  { label: '1:1 Square Post / Logo (1080×1080)', width: 1080, height: 1080, ratio: '1:1' },
  { label: '4:5 Instagram Portrait (1080×1350)', width: 1080, height: 1350, ratio: '4:5' },
  { label: 'X / LinkedIn Banner (1500×500)', width: 1500, height: 500, ratio: '3:1' },
];

const BLEND_MODES: Array<{ value: LayerBlendMode; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'soft-light', label: 'Soft Light' },
];

export function StudioPhotoEditor({
  project,
  workspaceMode,
  entitlements,
  onChangeProject,
  onJumpToWorkspace,
  onNotify,
}: StudioPhotoEditorProps) {
  const stageMountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lutInputRef = useRef<HTMLInputElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const drawingStrokeIdRef = useRef<string | null>(null);
  const [imageReloadTick, setImageReloadTick] = useState(0);

  const [activeTool, setActiveTool] = useState<StudioBrushTool>('select');
  const [brushColor, setBrushColor] = useState('#38bdf8');
  const [brushSize, setBrushSize] = useState(14);
  const [brushOpacity, setBrushOpacity] = useState(0.9);
  const [cloneSource, setCloneSource] = useState<{ x: number; y: number } | null>(null);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(
    project.layers[project.layers.length - 1]?.id || null
  );
  const [rightTab, setRightTab] = useState<'layers' | 'adjust' | 'fx'>('layers');
  const [beforePreview, setBeforePreview] = useState(false);
  const [zoomPct, setZoomPct] = useState(65);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const selectedLayer = useMemo(
    () => project.layers.find((l) => l.id === selectedLayerId) || null,
    [project.layers, selectedLayerId]
  );

  // Sync Konva Stage dimensions & scale cleanly
  const displayWidth = Math.max(240, Math.round((project.canvasWidth * zoomPct) / 100));
  const displayHeight = Math.max(160, Math.round((project.canvasHeight * zoomPct) / 100));

  const realtimeFilter = useMemo(() => {
    if (beforePreview) return 'none';
    return buildRealtimeCssFilter(
      project.photoAdjustments,
      project.colorGrading,
      project.photoAdjustments.lutPresetId,
      project.photoAdjustments.lutIntensity
    );
  }, [beforePreview, project.photoAdjustments, project.colorGrading]);

  // Preload all layer images into HTMLImageElement cache
  useEffect(() => {
    let canceled = false;
    for (const layer of project.layers) {
      if (layer.kind === 'image' && layer.src && !layer.src.startsWith('asset://')) {
        if (!imageCacheRef.current.has(layer.src)) {
          const img = new Image();
          if (!layer.src.startsWith('data:') && !layer.src.startsWith('blob:')) {
            img.crossOrigin = 'anonymous';
          }
          img.onload = () => {
            if (!canceled) {
              imageCacheRef.current.set(layer.src!, img);
              setImageReloadTick((t) => t + 1);
            }
          };
          img.src = layer.src;
        }
      }
    }
    return () => {
      canceled = true;
    };
  }, [project.layers]);

  // Mount & redraw Konva Stage cleanly whenever layers/strokes/canvas change
  useEffect(() => {
    const container = stageMountRef.current;
    if (!container) return;

    const scale = zoomPct / 100;
    let stage = stageRef.current;
    if (!stage) {
      stage = new Konva.Stage({
        container,
        width: displayWidth,
        height: displayHeight,
        scaleX: scale,
        scaleY: scale,
      });
      stageRef.current = stage;
    } else {
      stage.width(displayWidth);
      stage.height(displayHeight);
      stage.scale({ x: scale, y: scale });
    }

    stage.destroyChildren();

    const bgLayer = new Konva.Layer();
    if (project.backgroundColor && project.backgroundColor !== 'transparent') {
      bgLayer.add(
        new Konva.Rect({
          x: 0,
          y: 0,
          width: project.canvasWidth,
          height: project.canvasHeight,
          fill: project.backgroundColor,
          listening: false,
        })
      );
    }
    stage.add(bgLayer);

    const contentLayer = new Konva.Layer();
    const tr = new Konva.Transformer({
      rotateEnabled: true,
      enabledAnchors: [
        'top-left',
        'top-right',
        'bottom-left',
        'bottom-right',
        'middle-left',
        'middle-right',
        'top-center',
        'bottom-center',
      ],
      borderStroke: '#38bdf8',
      anchorStroke: '#38bdf8',
      anchorFill: '#0f172a',
      anchorSize: 8,
    });
    transformerRef.current = tr;

    let selectedNode: Konva.Shape | null = null;

    for (const layer of project.layers) {
      if (!layer.visible || layer.kind === 'group') continue;
      // If layer belongs to hidden group, skip
      if (layer.parentId) {
        const parent = project.layers.find((p) => p.id === layer.parentId);
        if (parent && !parent.visible) continue;
      }

      const commonProps = {
        id: layer.id,
        name: layer.id,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        rotation: layer.rotation || 0,
        skewX: layer.skewX || 0,
        skewY: layer.skewY || 0,
        opacity: Math.max(0, Math.min(1, layer.opacity)),
        draggable: activeTool === 'select' && !layer.locked,
        globalCompositeOperation: (layer.blendMode || 'source-over') as GlobalCompositeOperation,
      };

      let node: Konva.Shape | null = null;

      if (layer.kind === 'image' && layer.src) {
        const cachedImg = imageCacheRef.current.get(layer.src);
        if (cachedImg) {
          node = new Konva.Image({
            ...commonProps,
            image: cachedImg,
            ...(layer.hasMask
              ? {
                  cornerRadius: Math.min(layer.width, layer.height) * 0.25,
                }
              : {}),
          });
        } else {
          node = new Konva.Rect({
            ...commonProps,
            fill: '#1e293b',
            stroke: '#475569',
            strokeWidth: 2,
          });
        }
      } else if (layer.kind === 'text') {
        node = new Konva.Text({
          ...commonProps,
          text: layer.text || 'Text Layer',
          fontSize: layer.fontSize || 48,
          fontFamily: layer.fontFamily || 'Inter, system-ui, sans-serif',
          fontStyle: layer.fontStyle || 'normal',
          fill: layer.fill || '#ffffff',
          stroke: layer.stroke,
          strokeWidth: layer.strokeWidth || 0,
          shadowBlur: layer.shadowBlur || 0,
          shadowColor: layer.shadowColor || 'transparent',
          align: layer.align || 'left',
        });
      } else if (layer.kind === 'shape') {
        if (layer.shapeType === 'circle') {
          node = new Konva.Circle({
            ...commonProps,
            radius: Math.min(layer.width, layer.height) / 2,
            fill: layer.fill || '#38bdf8',
            stroke: layer.stroke,
            strokeWidth: layer.strokeWidth || 0,
          });
        } else if (layer.shapeType === 'star') {
          node = new Konva.Star({
            ...commonProps,
            numPoints: 5,
            innerRadius: Math.min(layer.width, layer.height) * 0.22,
            outerRadius: Math.min(layer.width, layer.height) * 0.5,
            fill: layer.fill || '#f59e0b',
            stroke: layer.stroke,
            strokeWidth: layer.strokeWidth || 0,
          });
        } else if (layer.shapeType === 'polygon') {
          node = new Konva.RegularPolygon({
            ...commonProps,
            sides: 6,
            radius: Math.min(layer.width, layer.height) / 2,
            fill: layer.fill || '#0f172a',
            stroke: layer.stroke,
            strokeWidth: layer.strokeWidth || 0,
          });
        } else {
          node = new Konva.Rect({
            ...commonProps,
            fill: layer.fill || '#1e293b',
            stroke: layer.stroke,
            strokeWidth: layer.strokeWidth || 0,
            cornerRadius: layer.cornerRadius || 0,
          });
        }
      }

      if (node) {
        node.on('click tap', () => {
          setSelectedLayerId(layer.id);
        });
        node.on('dragend', (ev) => {
          const target = ev.target;
          onChangeProject((prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === layer.id
                ? { ...l, x: Math.round(target.x()), y: Math.round(target.y()) }
                : l
            ),
          }));
        });
        node.on('transformend', (ev) => {
          const target = ev.target;
          const sx = target.scaleX();
          const sy = target.scaleY();
          target.scaleX(1);
          target.scaleY(1);
          onChangeProject((prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === layer.id
                ? {
                    ...l,
                    x: Math.round(target.x()),
                    y: Math.round(target.y()),
                    rotation: Math.round(target.rotation()),
                    width: Math.max(20, Math.round(l.width * sx)),
                    height: Math.max(20, Math.round(l.height * sy)),
                    ...(l.kind === 'text'
                      ? { fontSize: Math.max(12, Math.round((l.fontSize || 48) * sy)) }
                      : {}),
                  }
                : l
            ),
          }));
        });

        contentLayer.add(node);
        if (layer.id === selectedLayerId && !layer.locked && activeTool === 'select') {
          selectedNode = node;
        }
      }
    }

    // Freehand brush / eraser / clone / healing / lasso strokes
    for (const stroke of project.brushStrokes) {
      const line = new Konva.Line({
        points: stroke.points,
        stroke: stroke.tool === 'eraser' ? '#000000' : stroke.color,
        strokeWidth: stroke.size,
        opacity: stroke.opacity,
        tension: 0.4,
        lineCap: 'round',
        lineJoin: 'round',
        dash: stroke.tool === 'lasso' ? [10, 6] : undefined,
        globalCompositeOperation: stroke.tool === 'eraser' ? 'destination-out' : 'source-over',
        listening: false,
      });
      contentLayer.add(line);
    }

    if (selectedNode) {
      tr.nodes([selectedNode]);
      contentLayer.add(tr);
    }

    stage.add(contentLayer);

    // Pointer drawing handlers for Brush, Eraser, Clone, Healing, Lasso
    stage.off('mousedown touchstart mousemove touchmove mouseup touchend');
    stage.on('mousedown touchstart', (ev) => {
      if (activeTool === 'select') {
        if (ev.target === stage) {
          setSelectedLayerId(null);
        }
        return;
      }
      const pointer = stage!.getPointerPosition();
      if (!pointer) return;
      const x = Math.round(pointer.x / scale);
      const y = Math.round(pointer.y / scale);

      if (activeTool === 'clone' && ev.evt && 'altKey' in ev.evt && (ev.evt as MouseEvent).altKey) {
        setCloneSource({ x, y });
        onNotify(`Clone sample anchor set at (${x}, ${y}).`);
        return;
      }

      if (activeTool === 'text') {
        const newLayer: StudioLayer = {
          id: `lyr_txt_${Date.now().toString(36)}`,
          name: 'Typography Layer',
          kind: 'text',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: Math.max(20, x - 120),
          y: Math.max(20, y - 30),
          width: 420,
          height: 120,
          rotation: 0,
          skewX: 0,
          skewY: 0,
          text: 'M2M STUDIO',
          fontSize: 54,
          fontFamily: 'Inter, system-ui, sans-serif',
          fontStyle: 'bold',
          fill: brushColor,
        };
        onChangeProject((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
        setSelectedLayerId(newLayer.id);
        setActiveTool('select');
        return;
      }

      if (activeTool === 'shape') {
        const newLayer: StudioLayer = {
          id: `lyr_shp_${Date.now().toString(36)}`,
          name: 'Vector Shape',
          kind: 'shape',
          shapeType: 'rect',
          visible: true,
          locked: false,
          opacity: 0.92,
          blendMode: 'source-over',
          x: Math.max(20, x - 90),
          y: Math.max(20, y - 90),
          width: 180,
          height: 180,
          rotation: 0,
          skewX: 0,
          skewY: 0,
          fill: brushColor,
          cornerRadius: 16,
        };
        onChangeProject((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
        setSelectedLayerId(newLayer.id);
        setActiveTool('select');
        return;
      }

      const strokeTool: StudioBrushStroke['tool'] =
        activeTool === 'eraser'
          ? 'eraser'
          : activeTool === 'clone'
            ? 'clone'
            : activeTool === 'healing'
              ? 'healing'
              : activeTool === 'lasso'
                ? 'lasso'
                : 'brush';

      const strokeId = `strk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      drawingStrokeIdRef.current = strokeId;
      const newStroke: StudioBrushStroke = {
        id: strokeId,
        tool: strokeTool,
        points: [x, y],
        color: strokeTool === 'healing' ? '#cbd5e1' : strokeTool === 'lasso' ? '#38bdf8' : brushColor,
        size: strokeTool === 'lasso' ? 2 : brushSize,
        opacity: strokeTool === 'healing' ? 0.35 : brushOpacity,
        hardness: 0.8,
        ...(cloneSource ? { cloneSource } : {}),
      };
      onChangeProject((prev) => ({
        ...prev,
        brushStrokes: [...prev.brushStrokes, newStroke],
      }));
    });

    stage.on('mousemove touchmove', () => {
      if (!drawingStrokeIdRef.current) return;
      const pointer = stage!.getPointerPosition();
      if (!pointer) return;
      const x = Math.round(pointer.x / scale);
      const y = Math.round(pointer.y / scale);
      const activeId = drawingStrokeIdRef.current;
      onChangeProject((prev) => ({
        ...prev,
        brushStrokes: prev.brushStrokes.map((s) =>
          s.id === activeId ? { ...s, points: [...s.points, x, y] } : s
        ),
      }));
    });

    stage.on('mouseup touchend', () => {
      drawingStrokeIdRef.current = null;
    });
  }, [
    project.layers,
    project.brushStrokes,
    project.backgroundColor,
    project.canvasWidth,
    project.canvasHeight,
    selectedLayerId,
    activeTool,
    brushColor,
    brushSize,
    brushOpacity,
    cloneSource,
    zoomPct,
    displayWidth,
    displayHeight,
    imageReloadTick,
    onChangeProject,
    onNotify,
  ]);

  useEffect(() => {
    return () => {
      stageRef.current?.destroy();
      stageRef.current = null;
    };
  }, []);

  const handleUploadPhotoOrRaw = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const isRawExt = /\.(dng|cr2|cr3|nef|arw|rw2|orf)$/i.test(file.name);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const assetId = `ast_${Date.now().toString(36)}`;
      await saveLocalStudioAsset({
        id: assetId,
        name: file.name,
        mimeType: file.type || 'image/png',
        kind: isRawExt ? 'raw' : 'image',
        sizeBytes: file.size,
        dataUrl,
        createdAtIso: new Date().toISOString(),
      });

      const img = new Image();
      img.onload = () => {
        imageCacheRef.current.set(dataUrl, img);
        const fitW = Math.min(project.canvasWidth * 0.85, img.naturalWidth || 720);
        const aspect = (img.naturalHeight || 540) / Math.max(1, img.naturalWidth || 720);
        const fitH = Math.round(fitW * aspect);
        const newLayer: StudioLayer = {
          id: `lyr_img_${Date.now().toString(36)}`,
          name: file.name.slice(0, 40),
          kind: 'image',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: Math.round((project.canvasWidth - fitW) / 2),
          y: Math.round((project.canvasHeight - fitH) / 2),
          width: Math.round(fitW),
          height: Math.round(fitH),
          rotation: 0,
          skewX: 0,
          skewY: 0,
          assetId,
          src: dataUrl,
        };
        onChangeProject((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
        setSelectedLayerId(newLayer.id);
        setImageReloadTick((t) => t + 1);
        onNotify(`Added "${file.name}" to canvas layers.`);
      };
      img.onerror = () => {
        onNotify(
          isRawExt
            ? `RAW container "${file.name}" saved in Asset Library. Browser image decoding requires embedded JPEG/PNG/DNG preview or converted PNG/JPEG.`
            : 'Unable to decode selected image file.'
        );
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleUploadCubeLut = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!entitlements.proLutsUnlocked) {
      onNotify('Custom .cube 3D LUT import is unlocked on M2M Pro/Enterprise. Standard LUT presets remain free!');
      return;
    }
    const text = await file.text();
    onChangeProject((prev) => ({
      ...prev,
      colorGrading: {
        ...prev.colorGrading,
        customCubeLutName: file.name,
      },
      photoAdjustments: {
        ...prev.photoAdjustments,
        lutPresetId: 'custom_cube',
      },
    }));
    try {
      window.sessionStorage.setItem('m2m_studio_active_cube_lut', text);
    } catch {
      // Ignore storage error
    }
    onNotify(`Loaded 3D LUT "${file.name}". Applied on full-resolution export & Color Studio.`);
  };

  const handleQuickExportStill = async (format: 'png' | 'jpeg' | 'webp' | 'svg') => {
    setExportingFormat(format);
    try {
      if (format === 'svg') {
        const svgParts: string[] = [
          `<svg xmlns="http://www.w3.org/2000/svg" width="${project.canvasWidth}" height="${project.canvasHeight}" viewBox="0 0 ${project.canvasWidth} ${project.canvasHeight}">`,
        ];
        if (project.backgroundColor && project.backgroundColor !== 'transparent') {
          svgParts.push(
            `<rect width="${project.canvasWidth}" height="${project.canvasHeight}" fill="${project.backgroundColor}" />`
          );
        }
        for (const layer of project.layers) {
          if (!layer.visible) continue;
          if (layer.kind === 'shape') {
            if (layer.shapeType === 'circle') {
              svgParts.push(
                `<circle cx="${layer.x}" cy="${layer.y}" r="${Math.min(layer.width, layer.height) / 2}" fill="${
                  layer.fill || '#38bdf8'
                }" opacity="${layer.opacity}" />`
              );
            } else {
              svgParts.push(
                `<rect x="${layer.x}" y="${layer.y}" width="${layer.width}" height="${layer.height}" rx="${
                  layer.cornerRadius || 0
                }" fill="${layer.fill || '#1e293b'}" stroke="${layer.stroke || 'none'}" stroke-width="${
                  layer.strokeWidth || 0
                }" opacity="${layer.opacity}" />`
              );
            }
          } else if (layer.kind === 'text' && layer.text) {
            const escaped = layer.text
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');
            svgParts.push(
              `<text x="${layer.x}" y="${layer.y + (layer.fontSize || 48)}" font-family="${
                layer.fontFamily || 'Inter, sans-serif'
              }" font-size="${layer.fontSize || 48}" font-weight="bold" fill="${
                layer.fill || '#ffffff'
              }" opacity="${layer.opacity}">${escaped}</text>`
            );
          }
        }
        svgParts.push('</svg>');
        const blob = new Blob([svgParts.join('\n')], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${project.name.replace(/[^a-z0-9_-]+/gi, '_')}.svg`;
        a.click();
        URL.revokeObjectURL(url);
        onNotify('Vector SVG exported.');
        return;
      }

      const canvas = await renderStillProjectCanvas(project, project.canvasWidth, project.canvasHeight, {
        transparentBg: format === 'png' && project.backgroundColor === 'transparent',
        cubeLutText: window.sessionStorage.getItem('m2m_studio_active_cube_lut') || undefined,
      });
      const mime = format === 'png' ? 'image/png' : format === 'webp' ? 'image/webp' : 'image/jpeg';
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Export returned empty file.'))),
          mime,
          0.94
        );
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.name.replace(/[^a-z0-9_-]+/gi, '_')}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify(`Exported ${format.toUpperCase()} (${project.canvasWidth}×${project.canvasHeight}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportingFormat(null);
    }
  };

  const applyTemplate = (tplId: string) => {
    const tpl = STUDIO_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    if (tpl.tier === 'pro' && !entitlements.proEffectsUnlocked) {
      onNotify('This Pro template requires M2M Pro/Enterprise. Free templates are ready to use!');
      return;
    }
    onChangeProject((prev) => ({
      ...prev,
      canvasWidth: tpl.width,
      canvasHeight: tpl.height,
      aspectRatio: tpl.aspectRatio,
      backgroundColor: tpl.backgroundColor,
      layers: tpl.layers.map((l, idx) => ({
        ...l,
        id: `lyr_tpl_${Date.now().toString(36)}_${idx}`,
      })),
    }));
    onNotify(`Applied template "${tpl.title}".`);
  };

  const updateSelectedLayer = (patch: Partial<StudioLayer>) => {
    if (!selectedLayerId) return;
    onChangeProject((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => (l.id === selectedLayerId ? { ...l, ...patch } : l)),
    }));
  };

  const updateAdj = <K extends keyof StudioPhotoAdjustments>(key: K, value: StudioPhotoAdjustments[K]) => {
    onChangeProject((prev) => ({
      ...prev,
      photoAdjustments: {
        ...prev.photoAdjustments,
        [key]: value,
      },
    }));
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#090d16] text-slate-100 overflow-hidden">
      {/* Contextual Header Strip (Canvas Size, Templates & Quick Export) */}
      <div className="px-3 py-2 border-b border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Canvas preset dimensions"
            value={`${project.canvasWidth}x${project.canvasHeight}`}
            onChange={(e) => {
              const found = CANVAS_PRESETS.find((p) => `${p.width}x${p.height}` === e.target.value);
              if (!found) return;
              onChangeProject((prev) => ({
                ...prev,
                canvasWidth: found.width,
                canvasHeight: found.height,
                aspectRatio: found.ratio,
              }));
            }}
            className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-200"
          >
            {CANVAS_PRESETS.map((p) => (
              <option key={p.label} value={`${p.width}x${p.height}`}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-blue-700 hover:bg-blue-600 text-xs font-semibold text-white"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Import Photo / RAW</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.dng,.cr2,.nef,.arw"
            className="hidden"
            onChange={(e) => void handleUploadPhotoOrRaw(e.target.files)}
          />

          <button
            type="button"
            onClick={() => onJumpToWorkspace('ai_photo_editor')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-violet-700/80 hover:bg-violet-600 text-xs font-semibold text-white"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>AI BG &amp; Object Remove</span>
          </button>

          {(workspaceMode === 'thumbnail_maker' ||
            workspaceMode === 'logo_designer' ||
            workspaceMode === 'social_design') && (
            <div className="flex items-center gap-1">
              {STUDIO_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className="px-2 py-1 rounded border border-slate-700 hover:border-sky-500 text-[11px] font-medium text-slate-300 bg-slate-900"
                >
                  {tpl.title} {tpl.tier === 'pro' ? '· Pro' : ''}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onMouseDown={() => setBeforePreview(true)}
            onMouseUp={() => setBeforePreview(false)}
            onMouseLeave={() => setBeforePreview(false)}
            onClick={() => setBeforePreview((v) => !v)}
            className={`px-2.5 py-1.5 rounded border text-xs font-medium ${
              beforePreview
                ? 'border-amber-500 bg-amber-950/60 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            {beforePreview ? 'Original (Hold)' : 'Before / After'}
          </button>

          <select
            aria-label="Zoom percentage"
            value={zoomPct}
            onChange={(e) => setZoomPct(Number(e.target.value))}
            className="px-2 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs font-mono tabular-nums text-slate-200"
          >
            {[35, 50, 65, 85, 100, 125].map((z) => (
              <option key={z} value={z}>
                {z}%
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => void handleQuickExportStill('png')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => void handleQuickExportStill('jpeg')}
            className="px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200"
          >
            JPEG
          </button>
          <button
            type="button"
            disabled={exportingFormat !== null}
            onClick={() => void handleQuickExportStill('webp')}
            className="px-2.5 py-1.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200"
          >
            WebP
          </button>
          {workspaceMode === 'logo_designer' && (
            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() => void handleQuickExportStill('svg')}
              className="px-2.5 py-1.5 rounded bg-sky-700 hover:bg-sky-600 text-xs font-semibold text-white"
            >
              SVG Vector
            </button>
          )}
        </div>
      </div>

      {/* Main 3-Column Workstation */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left Vertical Tool Dock */}
        <div className="lg:w-14 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-950 p-1.5 flex lg:flex-col items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'select', label: 'Select & Transform', icon: MousePointer },
              { id: 'brush', label: 'Brush', icon: Brush },
              { id: 'eraser', label: 'Eraser', icon: Eraser },
              { id: 'clone', label: 'Clone Stamp (Alt+Click source)', icon: Pipette },
              { id: 'healing', label: 'Healing Retouch', icon: Sparkles },
              { id: 'lasso', label: 'Lasso Selection', icon: Lasso },
              { id: 'crop', label: 'Crop & Perspective', icon: Crop },
              { id: 'text', label: 'Add Text (Click Canvas)', icon: Type },
              { id: 'shape', label: 'Add Shape (Click Canvas)', icon: Shapes },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                onClick={() => setActiveTool(item.id)}
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  active
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}

          <div className="lg:mt-auto flex lg:flex-col items-center gap-1.5 pt-1 border-l lg:border-l-0 lg:border-t border-slate-800 pl-2 lg:pl-0 lg:pt-2">
            <input
              type="color"
              aria-label="Brush or fill color"
              value={brushColor}
              onChange={(e) => setBrushColor(e.target.value)}
              className="w-8 h-8 rounded cursor-pointer bg-transparent border border-slate-700"
            />
            {project.brushStrokes.length > 0 && (
              <button
                type="button"
                title="Clear freehand strokes"
                onClick={() =>
                  onChangeProject((prev) => ({
                    ...prev,
                    brushStrokes: [],
                  }))
                }
                className="w-8 h-8 rounded text-slate-400 hover:text-red-400 hover:bg-slate-800 flex items-center justify-center"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Center Interactive Konva Viewport */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#060911] overflow-hidden">
          {/* Sub-tool Strip (Brush Size / Crop / Perspective) */}
          <div className="px-3 py-1.5 border-b border-slate-800/80 bg-slate-900/50 flex flex-wrap items-center gap-3 text-xs shrink-0">
            <span className="font-semibold text-sky-400 uppercase tracking-wider text-[11px]">
              Tool: {activeTool}
            </span>
            {(activeTool === 'brush' ||
              activeTool === 'eraser' ||
              activeTool === 'clone' ||
              activeTool === 'healing') && (
              <>
                <label className="inline-flex items-center gap-1.5 text-slate-300">
                  <span>Size</span>
                  <input
                    type="range"
                    min={2}
                    max={80}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-24 accent-sky-500"
                  />
                  <span className="font-mono tabular-nums w-7">{brushSize}px</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-300">
                  <span>Opacity</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round(brushOpacity * 100)}
                    onChange={(e) => setBrushOpacity(Number(e.target.value) / 100)}
                    className="w-20 accent-sky-500"
                  />
                </label>
              </>
            )}

            {activeTool === 'crop' && selectedLayer && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateSelectedLayer({ rotation: (selectedLayer.rotation + 90) % 360 })}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate 90°</span>
                </button>
                <label className="inline-flex items-center gap-1.5 text-slate-300">
                  <span>Perspective Skew X</span>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={Math.round((selectedLayer.skewX || 0) * 100)}
                    onChange={(e) => updateSelectedLayer({ skewX: Number(e.target.value) / 100 })}
                    className="w-24 accent-sky-500"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-300">
                  <span>Skew Y</span>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={Math.round((selectedLayer.skewY || 0) * 100)}
                    onChange={(e) => updateSelectedLayer({ skewY: Number(e.target.value) / 100 })}
                    className="w-24 accent-sky-500"
                  />
                </label>
              </div>
            )}

            <label className="ml-auto inline-flex items-center gap-1.5 text-slate-400">
              <span>Canvas BG</span>
              <input
                type="color"
                value={project.backgroundColor === 'transparent' ? '#0f172a' : project.backgroundColor}
                onChange={(e) =>
                  onChangeProject((prev) => ({ ...prev, backgroundColor: e.target.value }))
                }
                className="w-6 h-6 rounded bg-transparent border border-slate-700"
              />
              <button
                type="button"
                onClick={() =>
                  onChangeProject((prev) => ({
                    ...prev,
                    backgroundColor: prev.backgroundColor === 'transparent' ? '#0f172a' : 'transparent',
                  }))
                }
                className={`px-2 py-0.5 rounded border text-[11px] ${
                  project.backgroundColor === 'transparent'
                    ? 'border-emerald-500 text-emerald-300 bg-emerald-950/40'
                    : 'border-slate-700 text-slate-400'
                }`}
              >
                {project.backgroundColor === 'transparent' ? 'Transparent ON' : 'Make Transparent'}
              </button>
            </label>
          </div>

          <div className="flex-1 min-h-0 overflow-auto p-6 flex items-center justify-center">
            <div
              className="relative shadow-2xl border border-slate-700/80 rounded-sm overflow-hidden"
              style={{
                width: displayWidth,
                height: displayHeight,
                backgroundImage:
                  project.backgroundColor === 'transparent'
                    ? 'linear-gradient(45deg, #1e293b 25%, transparent 25%), linear-gradient(-45deg, #1e293b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1e293b 75%), linear-gradient(-45deg, transparent 75%, #1e293b 75%)'
                    : undefined,
                backgroundSize: '20px 20px',
                backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                filter: realtimeFilter,
              }}
            >
              <div ref={stageMountRef} />
            </div>
          </div>
        </div>

        {/* Right Inspector Panel: Layers / Adjustments / LUTs & Effects */}
        <aside className="lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-950 flex flex-col min-h-[260px] lg:min-h-0 overflow-hidden">
          <div className="grid grid-cols-3 border-b border-slate-800 shrink-0">
            {(
              [
                { id: 'layers', label: 'Layers' },
                { id: 'adjust', label: 'Adjust' },
                { id: 'fx', label: 'LUT & FX' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  rightTab === t.id
                    ? 'border-sky-500 text-white bg-slate-900/70'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {rightTab === 'layers' && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const lyr: StudioLayer = {
                        id: `lyr_txt_${Date.now().toString(36)}`,
                        name: 'Headline Text',
                        kind: 'text',
                        visible: true,
                        locked: false,
                        opacity: 1,
                        blendMode: 'source-over',
                        x: 140,
                        y: 140,
                        width: 480,
                        height: 120,
                        rotation: 0,
                        skewX: 0,
                        skewY: 0,
                        text: 'NEW TITLE',
                        fontSize: 56,
                        fontFamily: 'Inter, system-ui, sans-serif',
                        fontStyle: 'bold',
                        fill: '#ffffff',
                      };
                      onChangeProject((p) => ({ ...p, layers: [...p.layers, lyr] }));
                      setSelectedLayerId(lyr.id);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 hover:border-sky-500 text-[11px] font-medium"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lyr: StudioLayer = {
                        id: `lyr_shp_${Date.now().toString(36)}`,
                        name: 'Shape Badge',
                        kind: 'shape',
                        shapeType: 'rect',
                        visible: true,
                        locked: false,
                        opacity: 0.9,
                        blendMode: 'source-over',
                        x: 200,
                        y: 180,
                        width: 240,
                        height: 160,
                        rotation: 0,
                        skewX: 0,
                        skewY: 0,
                        fill: '#0284c7',
                        cornerRadius: 16,
                      };
                      onChangeProject((p) => ({ ...p, layers: [...p.layers, lyr] }));
                      setSelectedLayerId(lyr.id);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 hover:border-sky-500 text-[11px] font-medium"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Shape</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const grp: StudioLayer = {
                        id: `lyr_grp_${Date.now().toString(36)}`,
                        name: 'Layer Group',
                        kind: 'group',
                        visible: true,
                        locked: false,
                        opacity: 1,
                        blendMode: 'source-over',
                        x: 0,
                        y: 0,
                        width: 100,
                        height: 100,
                        rotation: 0,
                        skewX: 0,
                        skewY: 0,
                      };
                      onChangeProject((p) => ({ ...p, layers: [...p.layers, grp] }));
                      setSelectedLayerId(grp.id);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 hover:border-sky-500 text-[11px] font-medium"
                  >
                    <FolderPlus className="w-3 h-3" />
                    <span>Group</span>
                  </button>
                </div>

                {/* Selected Layer Properties */}
                {selectedLayer && (
                  <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/70 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={selectedLayer.name}
                        onChange={(e) => updateSelectedLayer({ name: e.target.value })}
                        className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs font-semibold text-white"
                      />
                      <button
                        type="button"
                        title="Duplicate layer"
                        onClick={() => {
                          const dup: StudioLayer = {
                            ...selectedLayer,
                            id: `lyr_dup_${Date.now().toString(36)}`,
                            name: `${selectedLayer.name} Copy`,
                            x: selectedLayer.x + 24,
                            y: selectedLayer.y + 24,
                          };
                          onChangeProject((p) => ({ ...p, layers: [...p.layers, dup] }));
                          setSelectedLayerId(dup.id);
                        }}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete layer"
                        onClick={() => {
                          onChangeProject((p) => ({
                            ...p,
                            layers: p.layers.filter((l) => l.id !== selectedLayer.id),
                          }));
                          setSelectedLayerId(null);
                        }}
                        className="p-1.5 rounded bg-slate-800 hover:bg-red-900/60 text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <label className="space-y-1">
                        <span className="text-slate-400">Blend Mode</span>
                        <select
                          value={selectedLayer.blendMode}
                          onChange={(e) =>
                            updateSelectedLayer({ blendMode: e.target.value as LayerBlendMode })
                          }
                          className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
                        >
                          {BLEND_MODES.map((b) => (
                            <option key={b.value} value={b.value}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-slate-400">
                          Opacity ({Math.round(selectedLayer.opacity * 100)}%)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(selectedLayer.opacity * 100)}
                          onChange={(e) =>
                            updateSelectedLayer({ opacity: Number(e.target.value) / 100 })
                          }
                          className="w-full accent-sky-500 mt-1.5"
                        />
                      </label>
                    </div>

                    {selectedLayer.kind === 'text' && (
                      <div className="space-y-2 pt-1 border-t border-slate-800">
                        <textarea
                          rows={2}
                          value={selectedLayer.text || ''}
                          onChange={(e) => updateSelectedLayer({ text: e.target.value })}
                          className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs text-white"
                        />
                        <div className="flex items-center gap-2 text-[11px]">
                          <input
                            type="color"
                            value={selectedLayer.fill || '#ffffff'}
                            onChange={(e) => updateSelectedLayer({ fill: e.target.value })}
                            className="w-7 h-7 rounded bg-transparent border border-slate-700"
                          />
                          <input
                            type="number"
                            min={12}
                            max={240}
                            value={selectedLayer.fontSize || 48}
                            onChange={(e) =>
                              updateSelectedLayer({ fontSize: Number(e.target.value) || 48 })
                            }
                            className="w-16 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-xs font-mono tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedLayer({
                                fontStyle:
                                  selectedLayer.fontStyle === 'bold' ? 'normal' : 'bold',
                              })
                            }
                            className={`px-2 py-1 rounded border text-xs font-bold ${
                              selectedLayer.fontStyle?.includes('bold')
                                ? 'border-sky-500 text-sky-300 bg-sky-950/40'
                                : 'border-slate-700 text-slate-400'
                            }`}
                          >
                            B
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedLayer.kind === 'shape' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800 text-[11px]">
                        <select
                          value={selectedLayer.shapeType || 'rect'}
                          onChange={(e) =>
                            updateSelectedLayer({
                              shapeType: e.target.value as StudioLayer['shapeType'],
                            })
                          }
                          className="px-2 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
                        >
                          <option value="rect">Rectangle</option>
                          <option value="circle">Circle</option>
                          <option value="polygon">Hexagon</option>
                          <option value="star">Star</option>
                          <option value="badge">Badge</option>
                        </select>
                        <input
                          type="color"
                          value={selectedLayer.fill || '#38bdf8'}
                          onChange={(e) => updateSelectedLayer({ fill: e.target.value })}
                          className="w-7 h-7 rounded bg-transparent border border-slate-700"
                        />
                      </div>
                    )}

                    <label className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800">
                      <span className="text-slate-300">Rounded Layer Mask</span>
                      <button
                        type="button"
                        onClick={() => updateSelectedLayer({ hasMask: !selectedLayer.hasMask })}
                        className={`px-2 py-0.5 rounded border ${
                          selectedLayer.hasMask
                            ? 'border-emerald-500 text-emerald-300 bg-emerald-950/40'
                            : 'border-slate-700 text-slate-400'
                        }`}
                      >
                        {selectedLayer.hasMask ? 'Mask Active' : 'Enable Mask'}
                      </button>
                    </label>
                  </div>
                )}

                {/* Layer Stack List (Topmost first) */}
                <div className="space-y-1">
                  {[...project.layers].reverse().map((layer) => {
                    const active = layer.id === selectedLayerId;
                    return (
                      <div
                        key={layer.id}
                        onClick={() => setSelectedLayerId(layer.id)}
                        className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer text-xs ${
                          active
                            ? 'border-sky-500 bg-sky-950/30 text-white'
                            : 'border-slate-800/90 bg-slate-900/40 text-slate-300 hover:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="truncate font-medium">{layer.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChangeProject((p) => ({
                                ...p,
                                layers: p.layers.map((l) =>
                                  l.id === layer.id ? { ...l, visible: !l.visible } : l
                                ),
                              }));
                            }}
                            className="p-1 text-slate-400 hover:text-white"
                          >
                            {layer.visible ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onChangeProject((p) => ({
                                ...p,
                                layers: p.layers.map((l) =>
                                  l.id === layer.id ? { ...l, locked: !l.locked } : l
                                ),
                              }));
                            }}
                            className="p-1 text-slate-400 hover:text-white"
                          >
                            {layer.locked ? (
                              <Lock className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <Unlock className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {rightTab === 'adjust' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Non-Destructive Tone &amp; Retouch
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeProject((p) => ({
                        ...p,
                        photoAdjustments: { ...DEFAULT_PHOTO_ADJUSTMENTS },
                      }))
                    }
                    className="text-[11px] text-sky-400 hover:underline"
                  >
                    Reset All
                  </button>
                </div>

                {(
                  [
                    ['exposure', 'Exposure', -100, 100],
                    ['brightness', 'Brightness', -100, 100],
                    ['contrast', 'Contrast', -100, 100],
                    ['saturation', 'Saturation', -100, 100],
                    ['temperature', 'Temperature', -100, 100],
                    ['tint', 'Tint', -100, 100],
                    ['highlights', 'Highlights', -100, 100],
                    ['shadows', 'Shadows', -100, 100],
                    ['hdrStrength', 'HDR Tone Map', 0, 100],
                    ['skinSmooth', 'Skin Retouch', 0, 100],
                    ['sharpen', 'Sharpen', 0, 100],
                    ['blur', 'Blur (px)', 0, 30],
                    ['vignette', 'Vignette', 0, 100],
                  ] as const
                ).map(([key, label, min, max]) => (
                  <label key={key} className="block space-y-0.5 text-[11px]">
                    <div className="flex justify-between text-slate-300">
                      <span>{label}</span>
                      <span className="font-mono tabular-nums text-sky-400">
                        {project.photoAdjustments[key]}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      value={project.photoAdjustments[key]}
                      onChange={(e) => updateAdj(key, Number(e.target.value))}
                      className="w-full accent-sky-500"
                    />
                  </label>
                ))}
              </div>
            )}

            {rightTab === 'fx' && (
              <div className="space-y-3">
                <div className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/70 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">3D .cube LUT Import</span>
                    {!entitlements.proLutsUnlocked && (
                      <span className="text-[10px] font-semibold text-amber-400">Pro</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => lutInputRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {project.colorGrading.customCubeLutName
                        ? `LUT: ${project.colorGrading.customCubeLutName}`
                        : 'Load .cube 3D LUT File'}
                    </span>
                  </button>
                  <input
                    ref={lutInputRef}
                    type="file"
                    accept=".cube"
                    className="hidden"
                    onChange={(e) => void handleUploadCubeLut(e.target.files)}
                  />
                </div>

                <label className="block space-y-1 text-xs">
                  <div className="flex justify-between text-slate-300">
                    <span>Effect / LUT Intensity</span>
                    <span className="font-mono tabular-nums text-sky-400">
                      {project.photoAdjustments.lutIntensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={project.photoAdjustments.lutIntensity}
                    onChange={(e) => updateAdj('lutIntensity', Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </label>

                <div className="space-y-1.5">
                  {STUDIO_EFFECTS_CATALOG.map((fx) => {
                    const locked = fx.tier === 'pro' && !entitlements.proEffectsUnlocked;
                    const active = project.photoAdjustments.lutPresetId === fx.id;
                    return (
                      <button
                        key={fx.id}
                        type="button"
                        onClick={() => {
                          if (locked) {
                            onNotify(`"${fx.name}" is a Pro preset. Upgrade to Pro or choose a Free preset.`);
                            return;
                          }
                          updateAdj('lutPresetId', fx.id);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                          active
                            ? 'border-sky-500 bg-sky-950/40 text-white'
                            : 'border-slate-800 bg-slate-900/40 text-slate-300 hover:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{fx.name}</span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {active ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : locked ? (
                              'PRO'
                            ) : (
                              'FREE'
                            )}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                          {fx.categoryLabel}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
