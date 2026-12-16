import React, { useEffect, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AlertTriangle,
  Box,
  FileDown,
  Pause,
  Play,
  RotateCw,
  Ruler,
  Scissors,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FabricItem, FashionCategoryItem } from '../../data/fashionCatalog';

type UnitType = 'cm' | 'in';

interface BodyMeasurementsCm {
  chest: number;
  waist: number;
  hip: number;
  shoulder: number;
  sleeve: number;
  length: number;
  neck: number;
  seamAllowance: number;
}

const SIZE_PRESETS_CM: Record<'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL', BodyMeasurementsCm> = {
  XS: { chest: 84, waist: 66, hip: 90, shoulder: 38, sleeve: 58, length: 64, neck: 35, seamAllowance: 1.2 },
  S: { chest: 90, waist: 72, hip: 96, shoulder: 40, sleeve: 60, length: 67, neck: 37, seamAllowance: 1.2 },
  M: { chest: 98, waist: 80, hip: 102, shoulder: 43, sleeve: 62, length: 70, neck: 39, seamAllowance: 1.5 },
  L: { chest: 106, waist: 88, hip: 110, shoulder: 46, sleeve: 64, length: 73, neck: 41, seamAllowance: 1.5 },
  XL: { chest: 114, waist: 96, hip: 118, shoulder: 48, sleeve: 65, length: 76, neck: 43, seamAllowance: 1.5 },
  XXL: { chest: 122, waist: 106, hip: 126, shoulder: 51, sleeve: 66, length: 78, neck: 45, seamAllowance: 1.5 },
};

function toDisplay(cm: number, unit: UnitType): string {
  return unit === 'cm' ? cm.toFixed(1) : (cm / 2.54).toFixed(2);
}

function fromInput(val: number, unit: UnitType): number {
  return unit === 'cm' ? val : val * 2.54;
}

export const FashionPatternMaker: React.FC<{
  activeCategory: FashionCategoryItem;
  unit: UnitType;
  onChangeUnit: (u: UnitType) => void;
  onNotify: (msg: string) => void;
}> = ({ activeCategory, unit, onChangeUnit, onNotify }) => {
  const [selectedSize, setSelectedSize] = useState<keyof typeof SIZE_PRESETS_CM>('M');
  const [measCm, setMeasCm] = useState<BodyMeasurementsCm>(SIZE_PRESETS_CM.M);
  const [fitEaseCm, setFitEaseCm] = useState<number>(6);

  const applyPreset = (size: keyof typeof SIZE_PRESETS_CM) => {
    setSelectedSize(size);
    setMeasCm(SIZE_PRESETS_CM[size]);
  };

  const updateField = (key: keyof BodyMeasurementsCm, rawVal: number) => {
    const safe = Number.isFinite(rawVal) && rawVal > 0 ? rawVal : 1;
    setMeasCm((prev) => ({ ...prev, [key]: fromInput(safe, unit) }));
  };

  // Draft mathematical calculations (half-bodice blocks + seam allowance)
  const halfChestWithEase = (measCm.chest + fitEaseCm) / 2;
  const halfWaistWithEase = (measCm.waist + fitEaseCm) / 2;
  const halfHipWithEase = (measCm.hip + fitEaseCm) / 2;
  const frontNeckWidth = measCm.neck / 5.2;
  const frontNeckDrop = measCm.neck / 4.8;
  const backNeckDrop = 2.2;
  const armholeDepth = measCm.chest / 6 + 6.5;

  const handleExportPatternPdf = async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

    page.drawText('M2M FASHION STUDIO · SEWING PATTERN DRAFT SHEET', {
      x: 40,
      y: 794,
      size: 13,
      font: fontBold,
      color: rgb(0.09, 0.1, 0.14),
    });
    page.drawText(
      `Garment: ${activeCategory.name} · Size Base: ${selectedSize} · Units: ${unit.toUpperCase()}`,
      {
        x: 40,
        y: 774,
        size: 10,
        font: fontReg,
        color: rgb(0.3, 0.33, 0.4),
      }
    );

    const rows = [
      `Chest: ${toDisplay(measCm.chest, unit)} ${unit}   |   Half-Bodice + Ease: ${toDisplay(halfChestWithEase, unit)} ${unit}`,
      `Waist: ${toDisplay(measCm.waist, unit)} ${unit}   |   Half-Waist + Ease: ${toDisplay(halfWaistWithEase, unit)} ${unit}`,
      `Hip: ${toDisplay(measCm.hip, unit)} ${unit}       |   Half-Hip + Ease: ${toDisplay(halfHipWithEase, unit)} ${unit}`,
      `Shoulder Width: ${toDisplay(measCm.shoulder, unit)} ${unit}   |   Armhole Drop: ${toDisplay(armholeDepth, unit)} ${unit}`,
      `Sleeve Length: ${toDisplay(measCm.sleeve, unit)} ${unit}    |   Garment Length: ${toDisplay(measCm.length, unit)} ${unit}`,
      `Neck Circ: ${toDisplay(measCm.neck, unit)} ${unit}        |   Seam Allowance: ${toDisplay(measCm.seamAllowance, unit)} ${unit}`,
    ];

    rows.forEach((line, idx) => {
      page.drawText(line, {
        x: 40,
        y: 742 - idx * 17,
        size: 9.5,
        font: fontReg,
        color: rgb(0.16, 0.18, 0.24),
      });
    });

    // Scaled schematic Front & Back blocks on PDF
    page.drawText('FRONT SLOPER DRAFT (WITH SEAM ALLOWANCE)', {
      x: 44,
      y: 610,
      size: 9.5,
      font: fontBold,
      color: rgb(0.25, 0.15, 0.55),
    });
    page.drawRectangle({
      x: 44,
      y: 290,
      width: 220,
      height: 300,
      borderColor: rgb(0.15, 0.17, 0.24),
      borderWidth: 1.5,
    });
    page.drawText(`Width: ${toDisplay(halfChestWithEase / 2 + measCm.seamAllowance, unit)} ${unit}`, {
      x: 60,
      y: 445,
      size: 9,
      font: fontReg,
      color: rgb(0.2, 0.2, 0.26),
    });
    page.drawText(`Length: ${toDisplay(measCm.length + measCm.seamAllowance * 2, unit)} ${unit}`, {
      x: 60,
      y: 428,
      size: 9,
      font: fontReg,
      color: rgb(0.2, 0.2, 0.26),
    });

    page.drawText('BACK SLOPER DRAFT (WITH SEAM ALLOWANCE)', {
      x: 315,
      y: 610,
      size: 9.5,
      font: fontBold,
      color: rgb(0.25, 0.15, 0.55),
    });
    page.drawRectangle({
      x: 315,
      y: 290,
      width: 220,
      height: 300,
      borderColor: rgb(0.15, 0.17, 0.24),
      borderWidth: 1.5,
    });
    page.drawText(`Back Neck Drop: ${toDisplay(backNeckDrop, unit)} ${unit}`, {
      x: 330,
      y: 445,
      size: 9,
      font: fontReg,
      color: rgb(0.2, 0.2, 0.26),
    });
    page.drawText(`Sleeve Length: ${toDisplay(measCm.sleeve + measCm.seamAllowance * 2, unit)} ${unit}`, {
      x: 330,
      y: 428,
      size: 9,
      font: fontReg,
      color: rgb(0.2, 0.2, 0.26),
    });

    page.drawText(
      'IMPORTANT DRAFT DISCLAIMER: Generated measurements produce a mathematical starter pattern draft only.',
      {
        x: 40,
        y: 120,
        size: 9,
        font: fontBold,
        color: rgb(0.65, 0.25, 0.08),
      }
    );
    page.drawText(
      'Always test-fit with sample muslin/toile fabric and verify ease before cutting final production cloth.',
      {
        x: 40,
        y: 104,
        size: 9,
        font: fontReg,
        color: rgb(0.35, 0.35, 0.4),
      }
    );

    const bytes = await pdf.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pattern-draft-${selectedSize.toLowerCase()}-${unit}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify(`Downloaded printable pattern draft PDF (${selectedSize} · ${unit}).`);
  };

  return (
    <div className="space-y-5">
      {/* Notice Banner */}
      <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-200 leading-relaxed">
          <span className="font-bold">Draft Pattern Notice:</span> Generated sewing blocks are mathematical starter pattern drafts based on standard garment formulas. Always verify posture/fit ease on a test muslin sample before cutting final fabric.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Measurement Controls */}
        <div className="lg:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Ruler className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>Body &amp; Garment Measurements</span>
            </h3>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
              {(['cm', 'in'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => onChangeUnit(u)}
                  className={`px-3 py-1 rounded-md text-xs font-bold uppercase ${
                    unit === u
                      ? 'bg-slate-900 dark:bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Size Chart Presets
            </span>
            <div className="grid grid-cols-6 gap-1.5">
              {(Object.keys(SIZE_PRESETS_CM) as Array<keyof typeof SIZE_PRESETS_CM>).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => applyPreset(sz)}
                  className={`py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                    selectedSize === sz
                      ? 'border-violet-700 bg-violet-700 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {(
              [
                { key: 'chest', label: 'Chest / Bust' },
                { key: 'waist', label: 'Waist' },
                { key: 'hip', label: 'Hip' },
                { key: 'shoulder', label: 'Shoulder Width' },
                { key: 'sleeve', label: 'Sleeve Length' },
                { key: 'length', label: 'Garment Length' },
                { key: 'neck', label: 'Neck Circ.' },
                { key: 'seamAllowance', label: 'Seam Allowance' },
              ] as const
            ).map((f) => (
              <label key={f.key} className="block">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {f.label} ({unit})
                </span>
                <input
                  type="number"
                  step={unit === 'cm' ? '0.5' : '0.1'}
                  min={0.2}
                  value={toDisplay(measCm[f.key], unit)}
                  onChange={(e) => updateField(f.key, Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
            ))}
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              <span>Garment Fit Ease</span>
              <span className="font-mono tabular-nums">
                +{toDisplay(fitEaseCm, unit)} {unit} ({fitEaseCm <= 4 ? 'Slim' : fitEaseCm <= 8 ? 'Regular' : 'Oversized'})
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={16}
              step={1}
              value={fitEaseCm}
              onChange={(e) => setFitEaseCm(Number(e.target.value))}
              className="w-full accent-violet-700"
            />
          </div>

          <button
            type="button"
            onClick={handleExportPatternPdf}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-sm font-semibold transition-colors"
          >
            <FileDown className="w-4 h-4" />
            <span>Export Printable Pattern PDF ({unit.toUpperCase()})</span>
          </button>
        </div>

        {/* Pattern Block Preview */}
        <div className="lg:col-span-7 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Scissors className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                <span>Calculated Sloper Drafts · {activeCategory.name}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Front &amp; Back quarter-block geometry with dashed seam allowance &amp; grainline arrows.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              Seam: +{toDisplay(measCm.seamAllowance, unit)} {unit}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Front Block SVG */}
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                FRONT QUARTER BLOCK (FOLD LINE)
              </div>
              <svg viewBox="0 0 240 280" className="w-full h-64">
                <path
                  d="M 40 35 Q 72 62 92 32 L 152 46 Q 145 102 184 112 L 176 190 L 186 250 L 40 250 Z"
                  fill="none"
                  stroke="#6d28d9"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <path
                  d="M 48 42 Q 74 66 94 40 L 146 52 Q 140 105 176 115 L 168 190 L 177 242 L 48 242 Z"
                  fill="rgba(124, 58, 237, 0.08)"
                  stroke="currentColor"
                  className="text-slate-900 dark:text-slate-100"
                  strokeWidth="2"
                />
                <line x1="90" y1="85" x2="90" y2="215" stroke="#64748b" strokeWidth="1" strokeDasharray="3 3" />
                <text x="55" y="232" className="fill-slate-600 dark:fill-slate-400 text-[9px] font-mono">
                  1/2 Chest: {toDisplay(halfChestWithEase / 2, unit)} {unit}
                </text>
                <text x="55" y="135" className="fill-slate-600 dark:fill-slate-400 text-[9px] font-mono">
                  Drop: {toDisplay(frontNeckDrop, unit)} {unit} · W: {toDisplay(frontNeckWidth, unit)} {unit}
                </text>
              </svg>
            </div>

            {/* Back Block SVG */}
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
                BACK QUARTER BLOCK (CENTER BACK)
              </div>
              <svg viewBox="0 0 240 280" className="w-full h-64">
                <path
                  d="M 40 24 Q 72 34 92 26 L 154 42 Q 150 98 184 112 L 176 190 L 186 250 L 40 250 Z"
                  fill="none"
                  stroke="#6d28d9"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
                <path
                  d="M 48 32 Q 74 40 94 34 L 148 48 Q 144 101 176 115 L 168 190 L 177 242 L 48 242 Z"
                  fill="rgba(15, 23, 42, 0.06)"
                  stroke="currentColor"
                  className="text-slate-900 dark:text-slate-100"
                  strokeWidth="2"
                />
                <line x1="90" y1="75" x2="90" y2="215" stroke="#64748b" strokeWidth="1" strokeDasharray="3 3" />
                <text x="55" y="232" className="fill-slate-600 dark:fill-slate-400 text-[9px] font-mono">
                  Length: {toDisplay(measCm.length, unit)} {unit}
                </text>
                <text x="55" y="135" className="fill-slate-600 dark:fill-slate-400 text-[9px] font-mono">
                  Sleeve: {toDisplay(measCm.sleeve, unit)} {unit} · Armhole: {toDisplay(armholeDepth, unit)} {unit}
                </text>
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Half Chest + Ease</div>
              <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {toDisplay(halfChestWithEase, unit)} {unit}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Half Waist + Ease</div>
              <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {toDisplay(halfWaistWithEase, unit)} {unit}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Half Hip + Ease</div>
              <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {toDisplay(halfHipWithEase, unit)} {unit}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Armhole Drop</div>
              <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {toDisplay(armholeDepth, unit)} {unit}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const Fashion3DPreview: React.FC<{
  activeCategory: FashionCategoryItem;
  activeFabric: FabricItem;
  primaryColor: string;
  accentColor: string;
  onChangeColors: (primary: string, accent: string) => void;
}> = ({ activeCategory, activeFabric, primaryColor, accentColor, onChangeColors }) => {
  const [modelGender, setModelGender] = useState<'women' | 'men'>(
    activeCategory.segment === 'mens' ? 'men' : 'women'
  );
  const [garmentSilhouette, setGarmentSilhouette] = useState<'suit' | 'gown' | 'hoodie' | 'kurta'>(
    activeCategory.garmentBaseShape === 'dress'
      ? 'gown'
      : activeCategory.garmentBaseShape === 'ethnic'
      ? 'kurta'
      : activeCategory.garmentBaseShape === 'outerwear'
      ? 'suit'
      : 'hoodie'
  );
  const [angleDeg, setAngleDeg] = useState<number>(20);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [finishMode, setFinishMode] = useState<'matte' | 'silk_gloss' | 'velvet' | 'leather'>(
    activeFabric.id === 'satin' || activeFabric.id === 'silk'
      ? 'silk_gloss'
      : activeFabric.id === 'velvet'
      ? 'velvet'
      : activeFabric.id === 'leather'
      ? 'leather'
      : 'matte'
  );
  const [fitEase, setFitEase] = useState<'Slim' | 'Regular' | 'Oversized'>('Regular');

  useEffect(() => {
    if (!autoRotate) return;
    const timer = setInterval(() => {
      setAngleDeg((a) => (a + 3) % 360);
    }, 50);
    return () => clearInterval(timer);
  }, [autoRotate]);

  const rad = (angleDeg * Math.PI) / 180;
  const widthProjection = Math.max(0.28, Math.abs(Math.cos(rad)));
  const isBackFacing = angleDeg > 95 && angleDeg < 265;
  const easeFactor = fitEase === 'Slim' ? 0.94 : fitEase === 'Oversized' ? 1.16 : 1;

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-start gap-3">
        <Box className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <span className="font-bold text-slate-900 dark:text-white">
            Stage 1 Interactive 360° Turntable Mannequin Preview:
          </span>{' '}
          Inspect front/side/back placement, color contrast, and surface sheen on Men&apos;s and Women&apos;s forms. Real-time interactive Three.js WebGL mesh inspection installs in Stage 5 (this turntable preview does not claim physical cloth simulation).
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Virtual Model &amp; Material Controls
          </h3>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Virtual Model Form
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'women', label: "Women's Form" },
                  { id: 'men', label: "Men's Form" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModelGender(m.id)}
                  className={`py-2 rounded-lg border text-xs font-semibold ${
                    modelGender === m.id
                      ? 'border-violet-700 bg-violet-700 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Garment Silhouette
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'suit', label: 'Suit / Blazer' },
                  { id: 'gown', label: 'Gown / Lehenga' },
                  { id: 'hoodie', label: 'Hoodie / Jacket' },
                  { id: 'kurta', label: 'Kurta / Sherwani' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setGarmentSilhouette(s.id)}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium ${
                    garmentSilhouette === s.id
                      ? 'border-slate-900 dark:border-violet-600 bg-slate-900 dark:bg-violet-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Garment Color
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => onChangeColors(e.target.value, accentColor)}
                className="mt-1 block w-full h-9 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
              />
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Trim / Zari Color
              <input
                type="color"
                value={accentColor}
                onChange={(e) => onChangeColors(primaryColor, e.target.value)}
                className="mt-1 block w-full h-9 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
              />
            </label>
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Surface Finish ({activeFabric.name})
            </span>
            <select
              value={finishMode}
              onChange={(e) =>
                setFinishMode(e.target.value as 'matte' | 'silk_gloss' | 'velvet' | 'leather')
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-white"
            >
              <option value="matte">Matte Cotton / Linen</option>
              <option value="silk_gloss">Glossy Silk / Satin Sheen</option>
              <option value="velvet">Plush Deep Velvet</option>
              <option value="leather">Structured Leather Specular</option>
            </select>
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Silhouette Fit
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Slim', 'Regular', 'Oversized'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFitEase(f)}
                  className={`py-1.5 rounded-lg border text-xs font-semibold ${
                    fitEase === f
                      ? 'border-violet-700 bg-violet-700 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive Turntable Stage */}
        <div className="lg:col-span-8 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div className="text-xs font-mono tabular-nums text-slate-300">
              {modelGender === 'men' ? "MEN'S FORM" : "WOMEN'S FORM"} ·{' '}
              {isBackFacing ? 'BACK VIEW' : 'FRONT / 3Q VIEW'} · {angleDeg}°
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoRotate((a) => !a)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 text-xs font-semibold text-white"
              >
                {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{autoRotate ? 'Pause Turn' : '360° Turntable'}</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(80, z - 10))}
                className="p-1.5 rounded-lg border border-slate-700 hover:bg-slate-800"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono tabular-nums w-10 text-center">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(130, z + 10))}
                className="p-1.5 rounded-lg border border-slate-700 hover:bg-slate-800"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="py-6 flex items-center justify-center overflow-hidden min-h-[380px]">
            <svg
              viewBox="0 0 320 420"
              className="w-72 h-96 transition-transform duration-150"
              style={{ transform: `scale(${zoomPct / 100})` }}
            >
              <defs>
                <linearGradient id="fabricSheen" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={primaryColor} stopOpacity="0.88" />
                  <stop
                    offset="48%"
                    stopColor={
                      finishMode === 'silk_gloss' || finishMode === 'leather'
                        ? '#ffffff'
                        : primaryColor
                    }
                    stopOpacity={finishMode === 'silk_gloss' ? '0.45' : finishMode === 'leather' ? '0.28' : '1'}
                  />
                  <stop offset="100%" stopColor={primaryColor} stopOpacity="0.92" />
                </linearGradient>
              </defs>

              {/* Turntable Disc */}
              <ellipse
                cx="160"
                cy="388"
                rx="96"
                ry="16"
                fill="none"
                stroke="#475569"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />

              {/* Mannequin Base Stand & Head */}
              <line x1="160" y1="310" x2="160" y2="386" stroke="#64748b" strokeWidth="4" />
              <ellipse cx="160" cy="54" rx={18 * Math.max(0.75, widthProjection)} ry="22" fill="#cbd5e1" />
              <rect x="152" y="74" width="16" height="16" fill="#cbd5e1" />

              {/* Projected Garment Form */}
              <g
                transform={`translate(160, 0) scale(${widthProjection * easeFactor}, 1) translate(-160, 0)`}
              >
                {garmentSilhouette === 'gown' ? (
                  <path
                    d="M 118 92 Q 160 118 202 92 L 222 145 L 200 185 L 248 358 Q 160 374 72 358 L 120 185 L 98 145 Z"
                    fill={finishMode === 'matte' ? primaryColor : 'url(#fabricSheen)'}
                    stroke={accentColor}
                    strokeWidth="2.5"
                  />
                ) : garmentSilhouette === 'kurta' ? (
                  <path
                    d="M 110 90 L 160 105 L 210 90 L 245 142 L 258 240 L 232 246 L 212 165 L 214 330 Q 160 342 106 330 L 108 165 L 88 246 L 62 240 L 75 142 Z"
                    fill={finishMode === 'matte' ? primaryColor : 'url(#fabricSheen)'}
                    stroke={accentColor}
                    strokeWidth="2"
                  />
                ) : (
                  <path
                    d={
                      modelGender === 'men'
                        ? 'M 102 90 L 160 108 L 218 90 L 255 135 L 265 255 L 236 262 L 220 165 L 215 295 L 105 295 L 100 165 L 84 262 L 55 255 L 65 135 Z'
                        : 'M 112 90 L 160 112 L 208 90 L 242 135 L 252 248 L 226 255 L 208 165 L 204 285 L 116 285 L 112 165 L 94 255 L 68 248 L 78 135 Z'
                    }
                    fill={finishMode === 'matte' ? primaryColor : 'url(#fabricSheen)'}
                    stroke={accentColor}
                    strokeWidth="2.2"
                  />
                )}

                {/* Center Placket or Back Dart Seams */}
                {isBackFacing ? (
                  <>
                    <line x1="142" y1="125" x2="146" y2="255" stroke={accentColor} strokeWidth="1.4" strokeDasharray="3 3" />
                    <line x1="178" y1="125" x2="174" y2="255" stroke={accentColor} strokeWidth="1.4" strokeDasharray="3 3" />
                  </>
                ) : (
                  <line x1="160" y1="112" x2="160" y2="285" stroke={accentColor} strokeWidth="2" />
                )}
              </g>
            </svg>
          </div>

          <div className="pt-3 border-t border-slate-800 flex items-center gap-3">
            <RotateCw className="w-4 h-4 text-violet-400 shrink-0" />
            <input
              type="range"
              min={0}
              max={359}
              value={angleDeg}
              onChange={(e) => {
                setAutoRotate(false);
                setAngleDeg(Number(e.target.value));
              }}
              aria-label="Rotate 360 degrees"
              className="flex-1 accent-violet-500"
            />
            <span className="text-xs font-mono tabular-nums w-12 text-right">{angleDeg}°</span>
          </div>
        </div>
      </div>
    </div>
  );
};
