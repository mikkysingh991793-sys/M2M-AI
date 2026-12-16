import React, { useEffect, useMemo, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Box,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileDown,
  FolderPlus,
  GraduationCap,
  Home,
  Layers,
  Loader2,
  Palette,
  PenTool,
  Plus,
  Ruler,
  Scale,
  Settings,
  ShieldCheck,
  Shirt,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { AppRoute } from '../Navbar';
import {
  FABRIC_LIBRARY_ITEMS,
  FASHION_CATEGORIES,
  FASHION_CONFIGURABLE_PLAN_SPECS,
  type FabricItem,
  type FashionCategoryItem,
  type FashionNavTab,
  type SavedFashionCollection,
  type SavedFashionDesign,
} from '../../data/fashionCatalog';
import { Fashion2DEditor } from './Fashion2DEditor';
import { Fashion3DPreview, FashionPatternMaker } from './FashionPatternAndPreview';
import {
  FashionAcademyPanel,
  FashionFabricLibrary,
  type CustomFabricUpload,
} from './FashionAcademyAndLibrary';

interface FashionStudioWorkspaceProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onNavigate: (route: AppRoute) => void;
}

const STORAGE_DESIGNS_KEY = 'm2m_fashion_designs_v1';
const STORAGE_COLLECTIONS_KEY = 'm2m_fashion_collections_v1';
const STORAGE_LESSONS_KEY = 'm2m_fashion_academy_done_v1';
const STORAGE_FAB_FAVS_KEY = 'm2m_fashion_fabric_favs_v1';
const STORAGE_CUSTOM_FABRICS_KEY = 'm2m_fashion_custom_fabrics_v1';
const STORAGE_PREFS_KEY = 'm2m_fashion_prefs_v1';

interface FashionPrefs {
  language: 'en' | 'hi';
  unit: 'cm' | 'in';
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
}

const NAV_ITEMS: Array<{
  id: FashionNavTab;
  label: string;
  labelHi: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', labelHi: 'होम', icon: Home },
  { id: 'ai_designer', label: 'AI Fashion Designer', labelHi: 'AI डिज़ाइनर', icon: Sparkles },
  { id: 'studio_2d', label: '2D Design Studio', labelHi: '2D स्टूडियो', icon: PenTool },
  { id: 'studio_3d', label: '3D Fashion Studio', labelHi: '3D स्टूडियो', icon: Box },
  { id: 'pattern_maker', label: 'Pattern Maker', labelHi: 'पैटर्न मेकर', icon: Ruler },
  { id: 'fabric_library', label: 'Fabric Library', labelHi: 'फैब्रिक लाइब्रेरी', icon: Layers },
  { id: 'academy', label: 'Fashion Academy', labelHi: 'फैशन अकादमी', icon: GraduationCap },
  { id: 'collections', label: 'My Collections', labelHi: 'माई कलेक्शन्स', icon: FolderPlus },
  { id: 'account', label: 'My Account', labelHi: 'मेरा अकाउंट', icon: User },
];

const SAMPLE_AI_PROMPTS = [
  "Create a premium black men's wedding suit with golden embroidery.",
  'Design a modern Indian bridal lehenga in red with detailed embroidery.',
  'Create a futuristic oversized streetwear hoodie.',
];

export const FashionStudioWorkspace: React.FC<FashionStudioWorkspaceProps> = ({
  onOpenAuth,
  onNavigate,
}) => {
  const { firebaseUser, userProfile, isAdmin, getIdToken } = useAuth();

  const [activeTab, setActiveTab] = useState<FashionNavTab>('home');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(FASHION_CATEGORIES[2].id);
  const [selectedFabricId, setSelectedFabricId] = useState<string>('wool');
  const [primaryColor, setPrimaryColor] = useState<string>('#18181b');
  const [accentColor, setAccentColor] = useState<string>('#d4af37');
  const [bannerMsg, setBannerMsg] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  // Preferences
  const [prefs, setPrefs] = useState<FashionPrefs>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PREFS_KEY);
      if (raw) return JSON.parse(raw) as FashionPrefs;
    } catch {
      // ignore storage errors
    }
    return { language: 'en', unit: 'cm', currency: 'INR' };
  });

  // Saved designs & collections (Stage 1 localStorage; Stage 2 migrates to Firestore + Storage)
  const [savedDesigns, setSavedDesigns] = useState<SavedFashionDesign[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_DESIGNS_KEY);
      if (raw) return JSON.parse(raw) as SavedFashionDesign[];
    } catch {
      // ignore
    }
    return [];
  });

  const [collections, setCollections] = useState<SavedFashionCollection[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_COLLECTIONS_KEY);
      if (raw) return JSON.parse(raw) as SavedFashionCollection[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'col_starter_1',
        name: 'Royal Heritage Capsule',
        category: "Men's & Bridal Ethnic",
        season: 'Autumn / Winter',
        themeColors: ['#18181b', '#7f1d1d', '#d4af37'],
        fabricSummary: 'Velvet, Silk & Zari trims',
        designIds: [],
        updatedAtIso: new Date().toISOString(),
      },
    ];
  });

  const [completedLessons, setCompletedLessons] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_LESSONS_KEY);
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      // ignore
    }
    return [];
  });

  const [favFabrics, setFavFabrics] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_FAB_FAVS_KEY);
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      // ignore
    }
    return ['silk', 'wool', 'denim'];
  });

  const [customFabrics, setCustomFabrics] = useState<CustomFabricUpload[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_FABRICS_KEY);
      if (raw) return JSON.parse(raw) as CustomFabricUpload[];
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DESIGNS_KEY, JSON.stringify(savedDesigns));
    } catch {
      // ignore
    }
  }, [savedDesigns]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_COLLECTIONS_KEY, JSON.stringify(collections));
    } catch {
      // ignore
    }
  }, [collections]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LESSONS_KEY, JSON.stringify(completedLessons));
    } catch {
      // ignore
    }
  }, [completedLessons]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FAB_FAVS_KEY, JSON.stringify(favFabrics));
    } catch {
      // ignore
    }
  }, [favFabrics]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_FABRICS_KEY, JSON.stringify(customFabrics));
    } catch {
      // ignore
    }
  }, [customFabrics]);

  const activeCategory: FashionCategoryItem = useMemo(
    () => FASHION_CATEGORIES.find((c) => c.id === selectedCategoryId) || FASHION_CATEGORIES[0],
    [selectedCategoryId]
  );

  const activeFabric: FabricItem = useMemo(
    () => FABRIC_LIBRARY_ITEMS.find((f) => f.id === selectedFabricId) || FABRIC_LIBRARY_ITEMS[0],
    [selectedFabricId]
  );

  const notify = (text: string, tone: 'info' | 'error' = 'info') => {
    setBannerMsg({ text, tone });
  };

  // AI Fashion Designer state
  const [aiPrompt, setAiPrompt] = useState<string>(SAMPLE_AI_PROMPTS[0]);
  const [aiGenderAge, setAiGenderAge] = useState<string>('Adult Men');
  const [aiStyle, setAiStyle] = useState<string>('Savile Bespoke');
  const [aiEmbroidery, setAiEmbroidery] = useState<string>('Zari Gold Threadwork');
  const [aiSleeveCollar, setAiSleeveCollar] = useState<string>('Full Sleeve · Mandarin / Peak Lapel');
  const [aiNeckFit, setAiNeckFit] = useState<string>('Structured Tailored Fit');
  const [aiSize, setAiSize] = useState<string>('M (Chest 98 cm)');
  const [aiView, setAiView] = useState<'front' | 'back' | 'side'>('front');
  const [aiPresentation, setAiPresentation] = useState<string>('Clean Studio Mannequin');
  const [aiVariationsCount, setAiVariationsCount] = useState<1 | 2 | 3>(1);
  const [aiEditNote, setAiEditNote] = useState<string>('');
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [aiResults, setAiResults] = useState<
    Array<{ id: string; brief: string; imageDataUrl?: string; specText?: string }>
  >([]);

  // Collection Builder form
  const [newColName, setNewColName] = useState('');
  const [newColCat, setNewColCat] = useState("Women's Luxury");
  const [newColSeason, setNewColSeason] =
    useState<SavedFashionCollection['season']>('Spring / Summer');
  const [newColFabricSummary, setNewColFabricSummary] = useState('Silk, Organza & Zari Accents');

  // Legal / Report tab inside My Account
  const [legalSubTab, setLegalSubTab] = useState<
    'copyright' | 'terms' | 'privacy' | 'refund' | 'report'
  >('copyright');
  const [reportText, setReportText] = useState('');
  const [reportSubmitted, setReportSubmitted] = useState(false);

  const handleLaunchCategory = (cat: FashionCategoryItem, target: 'ai_designer' | 'studio_2d') => {
    setSelectedCategoryId(cat.id);
    setSelectedFabricId(cat.defaultFabricId);
    const matchingFabric = FABRIC_LIBRARY_ITEMS.find((f) => f.id === cat.defaultFabricId);
    if (matchingFabric) {
      setPrimaryColor(matchingFabric.defaultHex);
      setAccentColor(matchingFabric.accentHex);
    }
    setAiGenderAge(
      cat.segment === 'mens' ? 'Adult Men' : cat.segment === 'womens' ? 'Adult Women' : 'Unisex / Kids'
    );
    setAiStyle(cat.defaultStyle);
    setAiPrompt(
      `Original ${cat.segmentLabel} design for ${cat.name} in ${matchingFabric?.name || 'Cotton'}, ${cat.defaultStyle} styling, clean tailoring and balanced finish.`
    );
    setActiveTab(target);
  };

  const composedAiBrief = useMemo(() => {
    const editClause = aiEditNote.trim() ? ` Refinement instruction: ${aiEditNote.trim()}.` : '';
    return [
      `Design brief: ${aiPrompt.trim()}.`,
      `Category: ${activeCategory.name} (${aiGenderAge}).`,
      `Style: ${aiStyle}.`,
      `Fabric: ${activeFabric.name} (${activeFabric.gsmRange}, ${activeFabric.drape}).`,
      `Colors: Primary ${primaryColor}, Accent/Embroidery ${accentColor}.`,
      `Pattern/Embroidery: ${aiEmbroidery}.`,
      `Construction: ${aiSleeveCollar}, ${aiNeckFit}, Size ${aiSize}.`,
      `View & Presentation: ${aiView.toUpperCase()} view on ${aiPresentation}.`,
      `Originality rule: strictly original garment silhouette with zero third-party luxury brand logos or counterfeit trademarks.${editClause}`,
    ].join(' ');
  }, [
    accentColor,
    activeCategory.name,
    activeFabric.drape,
    activeFabric.gsmRange,
    activeFabric.name,
    aiEditNote,
    aiEmbroidery,
    aiGenderAge,
    aiNeckFit,
    aiPresentation,
    aiPrompt,
    aiSize,
    aiSleeveCollar,
    aiStyle,
    aiView,
    primaryColor,
  ]);

  const handleRunAiConcept = async (mode: 'image_gen' | 'script') => {
    if (!firebaseUser) {
      notify(
        'Sign in with your M2M AI account to generate AI fashion artwork & specs, or click "Open Brief in 2D Studio" anytime for offline free drafting.',
        'info'
      );
      onOpenAuth('login');
      return;
    }

    setAiBusy(true);
    setBannerMsg(null);
    try {
      const token = await getIdToken();
      if (!token) {
        onOpenAuth('login');
        return;
      }

      const generatedList: Array<{ id: string; brief: string; imageDataUrl?: string; specText?: string }> = [];
      const count = mode === 'image_gen' ? aiVariationsCount : 1;

      for (let i = 0; i < count; i++) {
        const variationSuffix = count > 1 ? ` Variation #${i + 1} with distinct seam trim & proportion balance.` : '';
        const res = await fetch('/api/studio/ai-assist', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: mode,
            prompt: `${composedAiBrief}${variationSuffix}`,
            aspectRatio: '3:4',
            style: aiStyle,
          }),
        });

        const data = (await res.json()) as {
          imageUrl?: string;
          imageDataUrl?: string;
          text?: string;
          outputText?: string;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(
            data.error || 'AI generation is currently rate-limited or awaiting API configuration. Your structured brief is still ready for the 2D Studio.'
          );
        }

        const resolvedImage = data.imageDataUrl || data.imageUrl;
        const resolvedText = data.text || data.outputText;
        generatedList.push({
          id: `ai_res_${Date.now()}_${i}`,
          brief: composedAiBrief,
          imageDataUrl: resolvedImage,
          specText: resolvedText,
        });

        // Automatically record saved AI concept in Stage 1 history
        const savedConcept: SavedFashionDesign = {
          id: `des_ai_${Date.now()}_${i}`,
          title: `${activeCategory.name} AI Concept #${i + 1}`,
          categoryId: activeCategory.id,
          categoryName: activeCategory.name,
          genderAge: aiGenderAge,
          style: aiStyle,
          fabricId: activeFabric.id,
          primaryColor,
          accentColor,
          viewMode: aiView,
          visibility: 'private',
          source: 'ai_concept',
          promptText: composedAiBrief,
          previewDataUrl: resolvedImage,
          updatedAtIso: new Date().toISOString(),
        };
        setSavedDesigns((prev) => [savedConcept, ...prev]);
      }

      setAiResults((prev) => [...generatedList, ...prev]);
      notify(
        mode === 'image_gen'
          ? `Generated ${generatedList.length} original AI fashion concept(s) and saved to your history.`
          : 'Generated AI construction & tailoring spec breakdown.'
      );
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Unable to reach AI generator right now. You can continue drafting freely in the 2D Studio.',
        'error'
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleCreateCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) {
      notify('Please enter a collection name.', 'error');
      return;
    }
    const created: SavedFashionCollection = {
      id: `col_${Date.now()}`,
      name: newColName.trim(),
      category: newColCat,
      season: newColSeason,
      themeColors: [primaryColor, accentColor, '#94a3b8'],
      fabricSummary: newColFabricSummary.trim() || activeFabric.name,
      designIds: [],
      updatedAtIso: new Date().toISOString(),
    };
    setCollections((prev) => [created, ...prev]);
    setNewColName('');
    notify(`Created collection "${created.name}".`);
  };

  const handleAssignDesignToCollection = (colId: string, designId: string) => {
    if (!designId) return;
    setCollections((prev) =>
      prev.map((col) => {
        if (col.id !== colId) return col;
        if (col.designIds.includes(designId)) return col;
        return {
          ...col,
          designIds: [...col.designIds, designId],
          updatedAtIso: new Date().toISOString(),
        };
      })
    );
  };

  const handleExportPortfolioPdf = async (col: SavedFashionCollection) => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

    page.drawText('M2M FASHION STUDIO · COLLECTION PORTFOLIO', {
      x: 42,
      y: 792,
      size: 14,
      font: fontBold,
      color: rgb(0.1, 0.1, 0.14),
    });
    page.drawText(`Collection: ${col.name}`, {
      x: 42,
      y: 762,
      size: 13,
      font: fontBold,
      color: rgb(0.38, 0.16, 0.78),
    });
    page.drawText(`Category: ${col.category} · Season: ${col.season}`, {
      x: 42,
      y: 742,
      size: 10,
      font: fontReg,
      color: rgb(0.28, 0.3, 0.36),
    });
    page.drawText(`Fabric Focus: ${col.fabricSummary}`, {
      x: 42,
      y: 726,
      size: 10,
      font: fontReg,
      color: rgb(0.28, 0.3, 0.36),
    });
    page.drawText(`Palette Swatches: ${col.themeColors.join(' · ')}`, {
      x: 42,
      y: 710,
      size: 10,
      font: fontReg,
      color: rgb(0.28, 0.3, 0.36),
    });

    const linked = savedDesigns.filter((d) => col.designIds.includes(d.id));
    if (linked.length === 0) {
      page.drawText('No designs linked yet. Assign saved 2D or AI designs to populate this lookbook.', {
        x: 42,
        y: 660,
        size: 10,
        font: fontReg,
        color: rgb(0.4, 0.42, 0.48),
      });
    } else {
      linked.slice(0, 12).forEach((d, idx) => {
        page.drawText(
          `${idx + 1}. ${d.title} (${d.categoryName} · ${d.viewMode.toUpperCase()} · ${d.fabricId})`,
          {
            x: 42,
            y: 668 - idx * 24,
            size: 10,
            font: fontReg,
            color: rgb(0.15, 0.17, 0.22),
          }
        );
      });
    }

    const bytes = await pdf.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${col.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-portfolio.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported portfolio PDF for "${col.name}".`);
  };

  const displayName =
    userProfile?.displayName ||
    firebaseUser?.displayName ||
    userProfile?.email ||
    firebaseUser?.email ||
    'Guest Designer';

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Studio Sub-Navigation Rail (9 Main Sections) */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-5 py-2.5 shrink-0">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-violet-700 text-white flex items-center justify-center shrink-0">
              <Shirt className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                M2M Fashion Studio
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {activeCategory.name} · {activeFabric.name} ({activeFabric.gsmRange}) · Stage 1 Interactive UI
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setPrefs((p) => ({ ...p, language: p.language === 'en' ? 'hi' : 'en' }))
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {prefs.language === 'en' ? 'EN / हिं' : 'हिं / EN'}
            </button>
            <button
              type="button"
              onClick={() => setPrefs((p) => ({ ...p, unit: p.unit === 'cm' ? 'in' : 'cm' }))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold uppercase text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {prefs.unit}
            </button>
          </div>
        </div>

        <nav
          aria-label="M2M Fashion Studio Sections"
          className="flex items-center gap-1 overflow-x-auto pb-0.5"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 dark:bg-violet-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{prefs.language === 'hi' ? item.labelHi : item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {bannerMsg && (
            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs sm:text-sm ${
                bannerMsg.tone === 'error'
                  ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                  : 'border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/40 text-violet-950 dark:text-violet-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{bannerMsg.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerMsg(null)}
                className="text-xs font-bold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* 1. HOME */}
          {activeTab === 'home' && (
            <div className="space-y-8">
              {/* Hero */}
              <section className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-950 via-slate-900 to-violet-950 text-white">
                <div className="max-w-3xl space-y-4">
                  <div className="text-xs font-mono uppercase tracking-widest text-violet-300">
                    M2M Fashion Studio · Atelier &amp; AI Creation Suite
                  </div>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
                    Design Original Apparel, Ethnic Couture, Footwear &amp; Patterns from Scratch
                  </h1>
                  <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                    Built for beginners, fashion students, boutique tailors, and original clothing labels inside M2M AI. Sketch in the 2D Canvas, draft precision patterns in cm/inches, explore 13 textiles, inspect 360° silhouettes, and train in English &amp; Hindi.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai_designer')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Open AI Fashion Designer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('studio_2d')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-600 bg-slate-900/80 hover:bg-slate-800 text-white text-sm font-semibold transition-colors"
                    >
                      <PenTool className="w-4 h-4" />
                      <span>Launch 2D Design Studio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('pattern_maker')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-600 bg-transparent hover:bg-slate-800 text-slate-200 text-sm font-semibold transition-colors"
                    >
                      <Ruler className="w-4 h-4" />
                      <span>Pattern Maker</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Quick Tool Launch Cards */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {(
                  [
                    {
                      tab: 'studio_2d',
                      title: '2D Design Studio',
                      desc: 'Front/Back Konva canvas, layers, trims, fabrics, PNG/JPG/PDF exports.',
                      icon: PenTool,
                    },
                    {
                      tab: 'studio_3d',
                      title: '3D Fashion Studio',
                      desc: '360° Men’s & Women’s turntable inspection with fabric sheen & fit controls.',
                      icon: Box,
                    },
                    {
                      tab: 'fabric_library',
                      title: 'Fabric Library (13)',
                      desc: 'Cotton, Silk, Velvet, Organza, Denim, Leather & custom swatch uploads.',
                      icon: Layers,
                    },
                    {
                      tab: 'academy',
                      title: 'Academy (EN / हिं)',
                      desc: '16 structured modules across Levels 1–3 with quizzes & PDF certificates.',
                      icon: GraduationCap,
                    },
                  ] as const
                ).map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.tab}
                      type="button"
                      onClick={() => setActiveTab(card.tab)}
                      className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-violet-500 dark:hover:border-violet-500 transition-colors space-y-2"
                    >
                      <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-violet-700 dark:text-violet-400 flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {card.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {card.desc}
                      </p>
                    </button>
                  );
                })}
              </section>

              {/* 3 Fashion Design Segments (20 Categories) */}
              {(
                [
                  { segment: 'mens', title: "Men's Fashion (7 Categories)" },
                  { segment: 'womens', title: "Women's Fashion (7 Categories)" },
                  { segment: 'other', title: 'Kids, Footwear, Bags & Jewellery (6 Categories)' },
                ] as const
              ).map((group) => {
                const items = FASHION_CATEGORIES.filter((c) => c.segment === group.segment);
                return (
                  <section key={group.segment} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        {group.title}
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Click any category to launch AI or 2D Studio
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                      {items.map((cat) => (
                        <div
                          key={cat.id}
                          className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                            cat.id === selectedCategoryId
                              ? 'border-violet-600 bg-violet-50/40 dark:bg-violet-950/20 dark:border-violet-500'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {prefs.language === 'hi' ? cat.nameHi : cat.name}
                            </div>
                            <div className="text-[11px] font-mono text-violet-700 dark:text-violet-400 mt-0.5">
                              {cat.defaultStyle} · {cat.defaultFabricId}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                              {cat.summary}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => handleLaunchCategory(cat, 'ai_designer')}
                              className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-900 dark:bg-violet-700 hover:bg-slate-800 dark:hover:bg-violet-600 text-white text-xs font-semibold"
                            >
                              AI Concept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLaunchCategory(cat, 'studio_2d')}
                              className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200"
                            >
                              2D Canvas
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* 2. AI FASHION DESIGNER */}
          {activeTab === 'ai_designer' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                    <span>Original AI Fashion Design Prompt Studio</span>
                  </h2>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    M2M Server Proxy · Gemini Adapter
                  </span>
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Quick Inspiration Prompts
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SAMPLE_AI_PROMPTS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setAiPrompt(sp)}
                        className="text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-700 dark:text-slate-300"
                      >
                        {sp}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Describe Your Original Fashion Design
                  </span>
                  <textarea
                    rows={3}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Describe silhouette, drape, seams, fabric texture, embroidery, and occasion..."
                    className="mt-1 w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Clothing Category
                    <select
                      value={selectedCategoryId}
                      onChange={(e) => setSelectedCategoryId(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      {FASHION_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.segmentLabel} — {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Gender &amp; Age Group
                    <select
                      value={aiGenderAge}
                      onChange={(e) => setAiGenderAge(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      <option>Adult Men</option>
                      <option>Adult Women</option>
                      <option>Unisex Adult</option>
                      <option>Young Teen</option>
                      <option>Kids (4–12 yrs)</option>
                    </select>
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Fashion Style
                    <input
                      type="text"
                      value={aiStyle}
                      onChange={(e) => setAiStyle(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Fabric Selection
                    <select
                      value={selectedFabricId}
                      onChange={(e) => setSelectedFabricId(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white"
                    >
                      {FABRIC_LIBRARY_ITEMS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({f.gsmRange})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pattern &amp; Embroidery
                    <input
                      type="text"
                      value={aiEmbroidery}
                      onChange={(e) => setAiEmbroidery(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Sleeve &amp; Collar Style
                    <input
                      type="text"
                      value={aiSleeveCollar}
                      onChange={(e) => setAiSleeveCollar(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Neckline &amp; Fitting
                    <input
                      type="text"
                      value={aiNeckFit}
                      onChange={(e) => setAiNeckFit(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    />
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Size &amp; Presentation
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <select
                        value={aiSize}
                        onChange={(e) => setAiSize(e.target.value)}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      >
                        <option>XS (Chest 84 cm)</option>
                        <option>S (Chest 90 cm)</option>
                        <option>M (Chest 98 cm)</option>
                        <option>L (Chest 106 cm)</option>
                        <option>XL (Chest 114 cm)</option>
                        <option>XXL (Chest 122 cm)</option>
                      </select>
                      <select
                        value={aiView}
                        onChange={(e) => setAiView(e.target.value as 'front' | 'back' | 'side')}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="front">Front View</option>
                        <option value="back">Back View</option>
                        <option value="side">Side View</option>
                      </select>
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Primary / Trim Colors
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="w-9 h-9 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                      />
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="w-9 h-9 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                      />
                    </div>
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Background &amp; Display
                    <select
                      value={aiPresentation}
                      onChange={(e) => setAiPresentation(e.target.value)}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    >
                      <option>Clean Studio Mannequin</option>
                      <option>Runway Editorial Backdrop</option>
                      <option>Flat Lay White Tech Sheet</option>
                    </select>
                  </label>

                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Concept Variations
                    <select
                      value={aiVariationsCount}
                      onChange={(e) => setAiVariationsCount(Number(e.target.value) as 1 | 2 | 3)}
                      className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                    >
                      <option value={1}>1 Concept</option>
                      <option value={2}>2 Variations</option>
                      <option value={3}>3 Variations</option>
                    </select>
                  </label>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Optional Edit / Variation Instructions
                  </span>
                  <input
                    type="text"
                    value={aiEditNote}
                    onChange={(e) => setAiEditNote(e.target.value)}
                    placeholder="e.g., Change lapel to velvet, add matching trouser and pocket square"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleRunAiConcept('image_gen')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs sm:text-sm font-semibold disabled:opacity-50"
                  >
                    {aiBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>Generate AI Design Artwork</span>
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleRunAiConcept('script')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold"
                  >
                    <span>Generate Tailoring Spec Brief</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('studio_2d')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-semibold"
                  >
                    <span>Open Brief in 2D Studio</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Structured Brief & Output */}
              <div className="lg:col-span-5 space-y-4">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Compiled Design Specification
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-mono bg-slate-50 dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    {composedAiBrief}
                  </p>
                </div>

                {aiResults.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                    <Palette className="w-7 h-7 mx-auto text-violet-600 dark:text-violet-400" />
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      Ready to Generate or Draft
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Signed-in M2M AI users can generate concept artwork or tailoring breakdowns via our server-side Gemini adapter (Stage 4 expands per-plan Fashion credit metering), or launch directly into the 2D Studio for free offline sketching.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {aiResults.map((res) => (
                      <div
                        key={res.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                      >
                        {res.imageDataUrl && (
                          <img
                            src={res.imageDataUrl}
                            alt="Generated fashion concept"
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-800 object-cover max-h-96"
                          />
                        )}
                        {res.specText && (
                          <div className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                            {res.specText}
                          </div>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveTab('studio_2d')}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-violet-700 text-white text-xs font-semibold"
                          >
                            Refine in 2D Studio
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. 2D DESIGN STUDIO */}
          {activeTab === 'studio_2d' && (
            <Fashion2DEditor
              activeCategory={activeCategory}
              activeFabric={activeFabric}
              activePrimaryColor={primaryColor}
              activeAccentColor={accentColor}
              initialPromptNote={aiPrompt}
              onChangeColors={(p, a) => {
                setPrimaryColor(p);
                setAccentColor(a);
              }}
              onSaveDesign={(d) => setSavedDesigns((prev) => [d, ...prev])}
              onNotify={notify}
            />
          )}

          {/* 4. 3D FASHION STUDIO */}
          {activeTab === 'studio_3d' && (
            <Fashion3DPreview
              activeCategory={activeCategory}
              activeFabric={activeFabric}
              primaryColor={primaryColor}
              accentColor={accentColor}
              onChangeColors={(p, a) => {
                setPrimaryColor(p);
                setAccentColor(a);
              }}
            />
          )}

          {/* 5. PATTERN MAKER */}
          {activeTab === 'pattern_maker' && (
            <FashionPatternMaker
              activeCategory={activeCategory}
              unit={prefs.unit}
              onChangeUnit={(u) => setPrefs((p) => ({ ...p, unit: u }))}
              onNotify={notify}
            />
          )}

          {/* 6. FABRIC LIBRARY */}
          {activeTab === 'fabric_library' && (
            <FashionFabricLibrary
              selectedFabricId={selectedFabricId}
              favoriteIds={favFabrics}
              customUploads={customFabrics}
              onToggleFavorite={(id) =>
                setFavFabrics((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
              onAddCustomUpload={(item) => setCustomFabrics((prev) => [item, ...prev])}
              onApplyFabricToStudio={(fab, customHex) => {
                setSelectedFabricId(fab.id);
                setPrimaryColor(customHex || fab.defaultHex);
                setAccentColor(fab.accentHex);
                notify(`Applied ${fab.name} (${fab.gsmRange}) to 2D & 3D studios.`);
                setActiveTab('studio_2d');
              }}
              onNotify={notify}
            />
          )}

          {/* 7. FASHION ACADEMY */}
          {activeTab === 'academy' && (
            <FashionAcademyPanel
              language={prefs.language}
              onChangeLanguage={(language) => setPrefs((p) => ({ ...p, language }))}
              completedLessonIds={completedLessons}
              onToggleLessonComplete={(id) =>
                setCompletedLessons((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                )
              }
              studentName={displayName}
              onNotify={notify}
            />
          )}

          {/* 8. MY COLLECTIONS */}
          {activeTab === 'collections' && (
            <div className="space-y-6">
              {/* Create Collection Form */}
              <form
                onSubmit={handleCreateCollection}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
              >
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Collection Name
                  <input
                    type="text"
                    value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    placeholder="e.g. Monsoon Couture 2026"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category Focus
                  <input
                    type="text"
                    value={newColCat}
                    onChange={(e) => setNewColCat(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Season
                  <select
                    value={newColSeason}
                    onChange={(e) =>
                      setNewColSeason(e.target.value as SavedFashionCollection['season'])
                    }
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="Spring / Summer">Spring / Summer</option>
                    <option value="Autumn / Winter">Autumn / Winter</option>
                    <option value="Resort / Festive">Resort / Festive</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Fabric Direction
                  <input
                    type="text"
                    value={newColFabricSummary}
                    onChange={(e) => setNewColFabricSummary(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold h-[36px]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Collection</span>
                </button>
              </form>

              {/* Collection Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {collections.map((col) => {
                  const linkedDesigns = savedDesigns.filter((d) => col.designIds.includes(d.id));
                  return (
                    <div
                      key={col.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white">
                            {col.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {col.category} · {col.season} · {linkedDesigns.length} look(s)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleExportPortfolioPdf(col)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-violet-700 text-white text-xs font-semibold"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>Portfolio PDF</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span>Theme:</span>
                        {col.themeColors.map((hex, i) => (
                          <span
                            key={i}
                            className="w-5 h-5 rounded border border-slate-300 dark:border-slate-700 inline-block"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                        <span className="truncate">· {col.fabricSummary}</span>
                      </div>

                      {savedDesigns.length > 0 && (
                        <div className="flex items-center gap-2">
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              handleAssignDesignToCollection(col.id, e.target.value);
                              e.target.value = '';
                            }}
                            aria-label="Assign saved design"
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="">+ Assign saved design to {col.name}...</option>
                            {savedDesigns.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.title} ({d.viewMode})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Saved Designs Vault */}
              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Saved Designs Vault ({savedDesigns.length})
                </h3>
                {savedDesigns.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    No saved designs yet. Sketch in the 2D Design Studio and click &ldquo;Save Design&rdquo; to populate your portfolio.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {savedDesigns.map((d) => (
                      <div
                        key={d.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
                      >
                        {d.previewDataUrl ? (
                          <img
                            src={d.previewDataUrl}
                            alt={d.title}
                            className="w-full h-44 object-contain rounded-lg bg-slate-50 border border-slate-200 dark:border-slate-800"
                          />
                        ) : (
                          <div
                            className="w-full h-44 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-xs font-mono text-white"
                            style={{ backgroundColor: d.primaryColor }}
                          >
                            {d.categoryName} · {d.viewMode.toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {d.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {d.categoryName} · {d.fabricId} · {d.visibility.toUpperCase()}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              setSavedDesigns((prev) =>
                                prev.map((x) =>
                                  x.id === d.id
                                    ? {
                                        ...x,
                                        visibility: x.visibility === 'private' ? 'public' : 'private',
                                      }
                                    : x
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                          >
                            {d.visibility === 'public' ? (
                              <Eye className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <EyeOff className="w-3 h-3" />
                            )}
                            <span>{d.visibility === 'public' ? 'Public' : 'Private'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setSavedDesigns((prev) => [
                                {
                                  ...d,
                                  id: `des_copy_${Date.now()}`,
                                  title: `${d.title} (Copy)`,
                                  updatedAtIso: new Date().toISOString(),
                                },
                                ...prev,
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Duplicate</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setSavedDesigns((prev) => prev.filter((x) => x.id !== d.id))
                            }
                            className="p-1 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                            title="Delete design"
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
          )}

          {/* 9. MY ACCOUNT & SUBSCRIPTIONS & LEGAL */}
          {activeTab === 'account' && (
            <div className="space-y-6">
              {/* Profile & Preferences */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono uppercase tracking-wider text-violet-700 dark:text-violet-400">
                    M2M Fashion Studio Profile
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {displayName}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {firebaseUser
                      ? `Linked to M2M AI Account (${userProfile?.plan?.toUpperCase() || 'FREE'}) · Saved Designs: ${savedDesigns.length}`
                      : 'Guest Session (Local Stage 1 storage). Sign in with M2M AI for AI generation & upcoming Stage 2 Cloud Sync.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={prefs.currency}
                    onChange={(e) =>
                      setPrefs((p) => ({
                        ...p,
                        currency: e.target.value as FashionPrefs['currency'],
                      }))
                    }
                    aria-label="Preferred currency"
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="INR">Currency: INR (₹)</option>
                    <option value="USD">Currency: USD ($)</option>
                    <option value="EUR">Currency: EUR (€)</option>
                    <option value="GBP">Currency: GBP (£)</option>
                  </select>

                  {!firebaseUser ? (
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="px-4 py-2 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-xs font-semibold"
                    >
                      Sign In / Create Account
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'dashboard' })}
                      className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Open M2M Account Center
                    </button>
                  )}
                </div>
              </div>

              {/* Admin-Configurable Subscription Plans Preview (No hardcoded prices) */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Settings className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                    <span>Fashion Studio Plans (Admin-Configurable Pricing in Stage 7)</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'billing' })}
                    className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline"
                  >
                    View Existing M2M AI Billing →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {FASHION_CONFIGURABLE_PLAN_SPECS.map((plan) => (
                    <div
                      key={plan.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="text-[11px] font-mono uppercase text-violet-700 dark:text-violet-400">
                          {plan.audience}
                        </div>
                        <div className="text-base font-bold text-slate-900 dark:text-white">
                          {plan.name}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {plan.limitsSummary}
                        </p>
                        <ul className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                          {plan.features.map((feat) => (
                            <li
                              key={feat}
                              className="flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                        {plan.adminNote} ({prefs.currency})
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Legal, Copyright & Content Moderation */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Scale className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                    <span>Copyright, Originality, AI Disclosure &amp; Policies</span>
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'copyright', label: 'Originality & Copyright' },
                        { id: 'terms', label: 'Terms' },
                        { id: 'privacy', label: 'Privacy' },
                        { id: 'refund', label: 'Refunds' },
                        { id: 'report', label: 'Report Infringement' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setLegalSubTab(t.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                          legalSubTab === t.id
                            ? 'bg-slate-900 dark:bg-violet-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {legalSubTab === 'copyright' && (
                  <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 space-y-2 leading-relaxed">
                    <p>
                      <span className="font-bold">Original Creations Only:</span> M2M Fashion Studio is built strictly for original garment design, student learning, and independent label creation. Copying registered luxury brand logos, counterfeit monograms, or copyrighted studio assets is prohibited.
                    </p>
                    <p>
                      <span className="font-bold">AI Generated Concept Disclosure:</span> Concepts created via AI Fashion Designer are synthetic digital garment visuals intended as creative reference. Custom uploaded textures remain the responsibility of the uploader to own or license properly.
                    </p>
                  </div>
                )}

                {legalSubTab === 'terms' && (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    Pattern Maker outputs are mathematical draft blocks and must be verified with test muslin/toile samples prior to production cutting. Abuse, counterfeit generation attempts, or unauthorized scraping will result in account suspension under M2M AI Terms of Service.
                  </p>
                )}

                {legalSubTab === 'privacy' && (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    In Stage 1, 2D canvas drafts, saved fabrics, measurements, and academy progress are stored locally in your browser. Signing in links your existing M2M AI Firebase Auth identity; Stage 2 introduces explicit Firestore &amp; Firebase Storage rules scoped strictly per user UID.
                  </p>
                )}

                {legalSubTab === 'refund' && (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    All Fashion Studio paid subscription billing follows transparent M2M AI Billing terms configurable by the platform administrator (monthly/annual cycles, cancel anytime, regional tax rules displayed before payment confirmation in Stage 7).
                  </p>
                )}

                {legalSubTab === 'report' && (
                  <div className="space-y-3">
                    <textarea
                      rows={3}
                      value={reportText}
                      onChange={(e) => {
                        setReportSubmitted(false);
                        setReportText(e.target.value);
                      }}
                      placeholder="Describe suspected trademark, counterfeit, or copyright infringement details..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!reportText.trim()) return;
                        setReportSubmitted(true);
                        setReportText('');
                        notify('Logged infringement review request locally (Admin review queue launches in Stage 8).');
                      }}
                      className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-violet-700 text-white text-xs font-semibold"
                    >
                      Submit Review Request
                    </button>
                    {reportSubmitted && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">
                        Report recorded for compliance moderation.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Admin-Only Stage 2-8 Integration Readiness Overview */}
              {isAdmin && (
                <div className="p-5 rounded-xl border border-violet-300 dark:border-violet-800 bg-violet-50/60 dark:bg-violet-950/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-violet-950 dark:text-violet-200 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Admin Roadmap Status · Stage 1 UI Complete</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'admin' })}
                      className="px-3 py-1.5 rounded-lg bg-violet-700 text-white text-xs font-semibold"
                    >
                      Open M2M Admin Dashboard
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    Next Stage (Stage 2) will provision the 13 Firestore Fashion Studio collections (`fashion_users`, `fashion_designs`, `fashion_ai_generations`, `fashion_2d_projects`, `fashion_3d_projects`, `fashion_patterns`, `fashion_fabrics`, `fashion_academy_progress`, `fashion_collections`, `fashion_subscriptions`, `fashion_payments`, `fashion_admin_settings`, `fashion_reports`) and Storage folders inside your Firebase project cleanly without touching existing M2M AI collections.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 text-xs text-slate-500 dark:text-slate-400">
                <BookOpen className="w-3.5 h-3.5" />
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'terms' })}
                  className="hover:underline"
                >
                  Open Full M2M AI Platform Terms &amp; Policies
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
