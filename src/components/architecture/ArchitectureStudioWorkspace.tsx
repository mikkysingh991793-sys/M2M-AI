import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  Compass,
  FileDown,
  FolderPlus,
  Heart,
  Home,
  ImagePlus,
  Layers,
  Loader2,
  MessageSquare,
  Moon,
  PenTool,
  Plus,
  Ruler,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Sofa,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { AppRoute } from '../Navbar';
import {
  ARCH_CONFIGURABLE_PLANS,
  ARCH_SPACE_CATEGORIES,
  ARCHITECTURAL_MATERIALS,
  ARCHITECTURAL_PALETTES,
  FURNITURE_DECOR_LIBRARY,
  INTERIOR_DESIGN_STYLES,
  type ArchNavTab,
  type ArchSpaceCategory,
  type ArchUnit,
  type FurnitureCatalogItem,
  type SavedArchDesign,
  type SavedArchProject,
} from '../../data/architectureCatalog';
import { Architecture2DFloorPlanner } from './Architecture2DFloorPlanner';

interface ArchWorkspaceProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onNavigate: (route: AppRoute) => void;
}

const LS_DESIGNS = 'm2m_arch_designs_v1';
const LS_PROJECTS = 'm2m_arch_projects_v1';
const LS_MAT_FAVS = 'm2m_arch_mat_favs_v1';
const LS_FURN_FAVS = 'm2m_arch_furn_favs_v1';
const LS_CUSTOM_MATS = 'm2m_arch_custom_mats_v1';
const LS_PREFS = 'm2m_arch_prefs_v1';

interface ArchPrefs {
  language: 'en' | 'hi';
  unit: ArchUnit;
  currency: 'INR' | 'USD' | 'EUR' | 'GBP';
}

interface CustomMaterialSwatch {
  id: string;
  name: string;
  dataUrl: string;
}

const INTERIOR_SAMPLES = [
  'Transform my small bedroom into a premium modern luxury bedroom.',
  'Create a beautiful Indian modular kitchen with wooden cabinets and marble countertops.',
  'Design a modern living room with a luxury sofa, false ceiling and warm lighting.',
  'Create a premium coffee shop interior with wooden furniture and warm lighting.',
];

const EXTERIOR_SAMPLES = [
  'Transform this simple Indian house into a modern luxury two-storey villa with elegant exterior lighting, glass balconies and landscaped gardens.',
  'Modern contemporary bungalow front elevation with sandstone cladding, warm soffit lighting, and landscaped driveway.',
  'Minimalist double-height commercial café building façade with timber slats and glass storefront.',
];

const NAV_TABS: Array<{
  id: ArchNavTab;
  label: string;
  labelHi: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', labelHi: 'होम', icon: Home },
  { id: 'ai_interior', label: 'AI Interior & Redesign', labelHi: 'AI इंटीरियर', icon: Sparkles },
  { id: 'ai_exterior', label: 'AI Exterior Studio', labelHi: 'AI एक्सटीरियर', icon: Building2 },
  { id: 'ai_assistant', label: 'AI Architect Chat', labelHi: 'AI आर्किटेक्ट', icon: MessageSquare },
  { id: 'floor_plan_2d', label: '2D Floor Planner', labelHi: '2D फ्लोर प्लान', icon: PenTool },
  { id: 'libraries', label: 'Furniture & Materials', labelHi: 'फर्नीचर और मटेरियल', icon: Sofa },
  { id: 'projects', label: 'Projects & Portfolio', labelHi: 'प्रोजेक्ट्स', icon: FolderPlus },
  { id: 'account', label: 'Plans & Account', labelHi: 'प्लान और अकाउंट', icon: User },
];

function BeforeAfterComparison({
  beforeUrl,
  afterUrl,
  altLabel,
}: {
  beforeUrl: string;
  afterUrl: string;
  altLabel: string;
}) {
  const [splitPct, setSplitPct] = useState<number>(52);
  return (
    <div className="space-y-2">
      <div className="relative w-full h-64 sm:h-80 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-950 select-none">
        <img
          src={beforeUrl}
          alt={`Original before redesign: ${altLabel}`}
          className="absolute inset-0 w-full h-full object-cover"
        />
        <img
          src={afterUrl}
          alt={`AI redesigned concept: ${altLabel}`}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-white shadow-md pointer-events-none"
          style={{ left: `${splitPct}%` }}
        />
        <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-slate-950/80 text-white text-[11px] font-semibold">
          Before (Original)
        </div>
        <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-sky-700/90 text-white text-[11px] font-semibold">
          After (AI Concept)
        </div>
      </div>
      <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
        <span>Before</span>
        <input
          type="range"
          min={0}
          max={100}
          value={splitPct}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          aria-label="Before and after comparison slider"
          className="flex-1 accent-sky-600"
        />
        <span>After</span>
      </div>
    </div>
  );
}

export const ArchitectureStudioWorkspace: React.FC<ArchWorkspaceProps> = ({
  onOpenAuth,
  onNavigate,
}) => {
  const { firebaseUser, userProfile, isAdmin, getIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<ArchNavTab>('home');
  const [banner, setBanner] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  const [prefs, setPrefs] = useState<ArchPrefs>(() => {
    try {
      const raw = localStorage.getItem(LS_PREFS);
      if (raw) return JSON.parse(raw) as ArchPrefs;
    } catch {
      // ignore
    }
    return { language: 'en', unit: 'ft', currency: 'INR' };
  });

  const [savedDesigns, setSavedDesigns] = useState<SavedArchDesign[]>(() => {
    try {
      const raw = localStorage.getItem(LS_DESIGNS);
      if (raw) return JSON.parse(raw) as SavedArchDesign[];
    } catch {
      // ignore
    }
    return [];
  });

  const [projects, setProjects] = useState<SavedArchProject[]>(() => {
    try {
      const raw = localStorage.getItem(LS_PROJECTS);
      if (raw) return JSON.parse(raw) as SavedArchProject[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'proj_starter_residence',
        name: 'Modern Horizon Residence',
        category: 'Home Interior & Elevation',
        clientName: 'Personal Concept',
        location: 'New Delhi / Custom Plot',
        dimensions: '30 × 50 ft',
        status: 'Concept',
        notes: 'Balanced natural oak, warm cove lighting, and stone façade framing.',
        designIds: [],
        updatedAtIso: new Date().toISOString(),
      },
    ];
  });

  const [favMaterials, setFavMaterials] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(LS_MAT_FAVS);
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      // ignore
    }
    return ['mat_marble', 'mat_wood_floor', 'mat_natural_stone'];
  });

  const [favFurniture, setFavFurniture] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(LS_FURN_FAVS);
      if (raw) return JSON.parse(raw) as string[];
    } catch {
      // ignore
    }
    return ['furn_l_sofa', 'furn_kitchen_island'];
  });

  const [customMaterials, setCustomMaterials] = useState<CustomMaterialSwatch[]>(() => {
    try {
      const raw = localStorage.getItem(LS_CUSTOM_MATS);
      if (raw) return JSON.parse(raw) as CustomMaterialSwatch[];
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(LS_PREFS, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_DESIGNS, JSON.stringify(savedDesigns));
    } catch {
      // ignore
    }
  }, [savedDesigns]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_PROJECTS, JSON.stringify(projects));
    } catch {
      // ignore
    }
  }, [projects]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_MAT_FAVS, JSON.stringify(favMaterials));
    } catch {
      // ignore
    }
  }, [favMaterials]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_FURN_FAVS, JSON.stringify(favFurniture));
    } catch {
      // ignore
    }
  }, [favFurniture]);
  useEffect(() => {
    try {
      localStorage.setItem(LS_CUSTOM_MATS, JSON.stringify(customMaterials));
    } catch {
      // ignore
    }
  }, [customMaterials]);

  const notify = (text: string, tone: 'info' | 'error' = 'info') => setBanner({ text, tone });

  // Home segment filter
  const [homeSegmentFilter, setHomeSegmentFilter] = useState<'all' | ArchSpaceCategory['segment']>('all');

  // Shared 2D Furniture drop handoff
  const [pending2DFurniture, setPending2DFurniture] = useState<FurnitureCatalogItem | null>(null);

  // AI INTERIOR STATE
  const [intCategoryId, setIntCategoryId] = useState<string>('home_living_room');
  const [intStyle, setIntStyle] = useState<string>('Modern');
  const [intPrompt, setIntPrompt] = useState<string>(INTERIOR_SAMPLES[2]);
  const [intWallColor, setIntWallColor] = useState<string>('Warm Alabaster White');
  const [intFlooring, setIntFlooring] = useState<string>('Italian Statuario Marble');
  const [intLighting, setIntLighting] = useState<string>('Warm 2700K Cove + Pendant');
  const [intCeiling, setIntCeiling] = useState<string>('Recessed Gypsum False Ceiling');
  const [intCuratedDecor, setIntCuratedDecor] = useState<string>('Minimalist Rugs, Linen Curtains & Plants');
  const [intEditNote, setIntEditNote] = useState<string>('');
  const [intVariations, setIntVariations] = useState<1 | 2 | 3>(1);
  const [intPhotoDataUrl, setIntPhotoDataUrl] = useState<string>('');
  const [intPhotoMime, setIntPhotoMime] = useState<string>('image/jpeg');
  const [intBusy, setIntBusy] = useState<boolean>(false);
  const [intResults, setIntResults] = useState<
    Array<{ id: string; brief: string; afterUrl?: string; beforeUrl?: string; textNote?: string }>
  >([]);
  const intFileRef = useRef<HTMLInputElement | null>(null);

  // AI EXTERIOR STATE
  const [extCategoryId, setExtCategoryId] = useState<string>('ext_modern_villa');
  const [extElevation, setExtElevation] = useState<string>('Front Elevation');
  const [extTimeOfDay, setExtTimeOfDay] = useState<'Daytime' | 'Evening Warm Lights'>('Evening Warm Lights');
  const [extMaterial, setExtMaterial] = useState<string>('Travertine Stone + Glass + Teak');
  const [extStyle, setExtStyle] = useState<string>('Modern Luxury');
  const [extPrompt, setExtPrompt] = useState<string>(EXTERIOR_SAMPLES[0]);
  const [extVariations, setExtVariations] = useState<1 | 2 | 3>(1);
  const [extPhotoDataUrl, setExtPhotoDataUrl] = useState<string>('');
  const [extPhotoMime, setExtPhotoMime] = useState<string>('image/jpeg');
  const [extBusy, setExtBusy] = useState<boolean>(false);
  const [extResults, setExtResults] = useState<
    Array<{ id: string; brief: string; afterUrl?: string; beforeUrl?: string; textNote?: string }>
  >([]);
  const extFileRef = useRef<HTMLInputElement | null>(null);

  // AI ARCHITECTURE ASSISTANT STATE
  const [chatInput, setChatInput] = useState<string>('');
  const [chatAttachmentUrl, setChatAttachmentUrl] = useState<string>('');
  const [chatAttachmentMime, setChatAttachmentMime] = useState<string>('image/jpeg');
  const [chatBusy, setChatBusy] = useState<boolean>(false);
  const [chatMessages, setChatMessages] = useState<
    Array<{ id: string; role: 'user' | 'assistant'; text: string; attachmentUrl?: string }>
  >([
    {
      id: 'welcome_arch',
      role: 'assistant',
      text: 'Welcome to the M2M Architecture Assistant. Ask about room layout dimensions, lighting warmth, furniture spacing, color palettes, or upload a room/building photo or floor plan draft for conceptual feedback. (Conceptual planning only — always engage a licensed architect or structural engineer for construction approval.)',
    },
  ]);
  const chatFileRef = useRef<HTMLInputElement | null>(null);

  // LIBRARY STATE
  const [libSearch, setLibSearch] = useState('');
  const [libSubTab, setLibSubTab] = useState<'furniture' | 'materials' | 'palettes'>('furniture');
  const [selectedColorTint, setSelectedColorTint] = useState('#0e7490');
  const matFileRef = useRef<HTMLInputElement | null>(null);

  // PROJECT BUILDER STATE
  const [newProjName, setNewProjName] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');
  const [newProjDim, setNewProjDim] = useState('30 × 45 ft');
  const [newProjCat, setNewProjCat] = useState('Home Interior & Remodel');

  const handlePhotoSelect = (
    file: File | undefined,
    setUrl: (u: string) => void,
    setMime: (m: string) => void
  ) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
      notify('Please upload a PNG, JPG, or WebP photograph.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      setUrl(result);
      setMime(file.type === 'image/jpg' ? 'image/jpeg' : file.type);
    };
    reader.readAsDataURL(file);
  };

  const runStudioBackendAi = async ({
    kind,
    prompt,
    style,
    photoDataUrl,
    photoMime,
    variations,
    categoryName,
  }: {
    kind: 'interior' | 'exterior';
    prompt: string;
    style: string;
    photoDataUrl: string;
    photoMime: string;
    variations: number;
    categoryName: string;
  }) => {
    if (!firebaseUser) {
      notify('Sign in with your M2M AI account to generate AI architectural visualizations.', 'info');
      onOpenAuth('login');
      return;
    }

    if (kind === 'interior') setIntBusy(true);
    else setExtBusy(true);
    setBanner(null);

    try {
      const token = await getIdToken();
      if (!token) {
        onOpenAuth('login');
        return;
      }

      const collected: Array<{
        id: string;
        brief: string;
        afterUrl?: string;
        beforeUrl?: string;
        textNote?: string;
      }> = [];

      const actionType = photoDataUrl ? 'image_edit' : 'image_gen';

      for (let i = 0; i < variations; i++) {
        const res = await fetch('/api/studio/ai-assist', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: actionType,
            prompt: `${prompt}${variations > 1 ? ` Concept variation #${i + 1}.` : ''}`,
            aspectRatio: '16:9',
            style,
            ...(photoDataUrl
              ? {
                  imageBase64: photoDataUrl.replace(/^data:[^;]+;base64,/, ''),
                  imageMimeType: photoMime,
                }
              : {}),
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
            data.error || 'AI visualization service reached its limit or is awaiting configuration. You can continue working in the 2D Floor Planner.'
          );
        }

        const resolvedImg = data.imageDataUrl || data.imageUrl;
        const resolvedNote = data.text || data.outputText;
        collected.push({
          id: `${kind}_${Date.now()}_${i}`,
          brief: prompt,
          afterUrl: resolvedImg,
          beforeUrl: photoDataUrl || undefined,
          textNote: resolvedNote,
        });

        setSavedDesigns((prev) => [
          {
            id: `arch_ai_${Date.now()}_${i}`,
            title: `${categoryName} (${style})`,
            type: kind === 'interior' ? 'interior_ai' : 'exterior_ai',
            categoryName,
            styleName: style,
            dimensionsText: 'Visual Proposal (Not Construction Drawing)',
            promptText: prompt,
            imageDataUrl: resolvedImg,
            beforeImageDataUrl: photoDataUrl || undefined,
            updatedAtIso: new Date().toISOString(),
          },
          ...prev,
        ]);
      }

      if (kind === 'interior') {
        setIntResults((prev) => [...collected, ...prev]);
      } else {
        setExtResults((prev) => [...collected, ...prev]);
      }
      notify(`Generated ${collected.length} ${kind} design concept(s) and saved to Projects.`);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to complete AI architectural generation right now.',
        'error'
      );
    } finally {
      if (kind === 'interior') setIntBusy(false);
      else setExtBusy(false);
    }
  };

  const handleGenerateInterior = () => {
    const space = ARCH_SPACE_CATEGORIES.find((c) => c.id === intCategoryId) || ARCH_SPACE_CATEGORIES[0];
    const structuredPrompt = [
      `Conceptual interior architecture visualization for ${space.name}.`,
      `Style: ${intStyle}.`,
      `Description: ${intPrompt.trim()}.`,
      `Walls: ${intWallColor}. Flooring: ${intFlooring}. Lighting: ${intLighting}. Ceiling: ${intCeiling}.`,
      `Decor & textiles: ${intCuratedDecor}.`,
      intPhotoDataUrl ? 'Preserve the original room structural walls, ceiling angle, and window positions from the uploaded photograph.' : '',
      intEditNote.trim() ? `Refinement note: ${intEditNote.trim()}.` : '',
      'Visual concept render only.',
    ]
      .filter(Boolean)
      .join(' ');

    void runStudioBackendAi({
      kind: 'interior',
      prompt: structuredPrompt,
      style: intStyle,
      photoDataUrl: intPhotoDataUrl,
      photoMime: intPhotoMime,
      variations: intVariations,
      categoryName: space.name,
    });
  };

  const handleGenerateExterior = () => {
    const bldg = ARCH_SPACE_CATEGORIES.find((c) => c.id === extCategoryId) || ARCH_SPACE_CATEGORIES[19];
    const structuredPrompt = [
      `Conceptual exterior architectural elevation for ${bldg.name} (${extElevation}).`,
      `Architectural Style: ${extStyle}. Lighting Atmosphere: ${extTimeOfDay}.`,
      `Exterior Materials: ${extMaterial}.`,
      `Instructions: ${extPrompt.trim()}.`,
      extPhotoDataUrl ? 'Preserve existing building proportions, window bays, and storey height from the uploaded photograph.' : '',
      'Visual concept proposal only — not a verified construction blueprint.',
    ]
      .filter(Boolean)
      .join(' ');

    void runStudioBackendAi({
      kind: 'exterior',
      prompt: structuredPrompt,
      style: extStyle,
      photoDataUrl: extPhotoDataUrl,
      photoMime: extPhotoMime,
      variations: extVariations,
      categoryName: `${bldg.name} · ${extElevation}`,
    });
  };

  const handleSendArchitectChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() && !chatAttachmentUrl) return;
    if (!firebaseUser) {
      notify('Sign in with your M2M AI account to chat with the AI Architecture Assistant.', 'info');
      onOpenAuth('login');
      return;
    }

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user' as const,
      text: chatInput.trim() || 'Please review this architectural upload and suggest spatial/material improvements.',
      attachmentUrl: chatAttachmentUrl || undefined,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    const promptToSend = userMsg.text;
    const attachToSend = chatAttachmentUrl;
    const mimeToSend = chatAttachmentMime;
    setChatInput('');
    setChatAttachmentUrl('');
    setChatBusy(true);

    try {
      const token = await getIdToken();
      if (!token) {
        onOpenAuth('login');
        return;
      }

      const res = await fetch('/api/studio/ai-assist', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'script',
          prompt: `Act as an architectural & interior design advisor (never claiming structural engineering certification). Answer clearly with dimensions, materials, lighting warmth, and circulation tips:\n\n${promptToSend}`,
          ...(attachToSend
            ? {
                imageBase64: attachToSend.replace(/^data:[^;]+;base64,/, ''),
                imageMimeType: mimeToSend,
              }
            : {}),
        }),
      });

      const data = (await res.json()) as { text?: string; outputText?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Architecture assistant request failed.');

      setChatMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text:
            data.text ||
            data.outputText ||
            'Received guidance. Remember to verify final clearances, ventilation, and load-bearing specs with a licensed architect.',
        },
      ]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to reach AI Architecture Assistant.', 'error');
    } finally {
      setChatBusy(false);
    }
  };

  const handleLaunchSpace = (space: ArchSpaceCategory) => {
    if (space.segment === 'exterior' || space.segment === 'landscape') {
      setExtCategoryId(space.id);
      setExtPrompt(
        `Original conceptual exterior visualization for ${space.name} (${space.defaultDimensionsFt}). Include ${space.summary}`
      );
      setActiveTab('ai_exterior');
    } else {
      setIntCategoryId(space.id);
      setIntPrompt(
        `Original interior design concept for ${space.name} (${space.defaultDimensionsFt}). Focus on ${space.summary}`
      );
      setActiveTab('ai_interior');
    }
  };

  const filteredHomeSpaces = useMemo(() => {
    if (homeSegmentFilter === 'all') return ARCH_SPACE_CATEGORIES;
    return ARCH_SPACE_CATEGORIES.filter((s) => s.segment === homeSegmentFilter);
  }, [homeSegmentFilter]);

  const filteredFurniture = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    if (!q) return FURNITURE_DECOR_LIBRARY;
    return FURNITURE_DECOR_LIBRARY.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.materialNote.toLowerCase().includes(q)
    );
  }, [libSearch]);

  const filteredMaterials = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    if (!q) return ARCHITECTURAL_MATERIALS;
    return ARCHITECTURAL_MATERIALS.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.group.toLowerCase().includes(q) ||
        m.recommendedFor.toLowerCase().includes(q)
    );
  }, [libSearch]);

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) {
      notify('Enter a project name.', 'error');
      return;
    }
    const created: SavedArchProject = {
      id: `proj_${Date.now()}`,
      name: newProjName.trim(),
      category: newProjCat,
      clientName: newProjClient.trim() || 'Private Client',
      location: newProjLocation.trim() || 'Site TBD',
      dimensions: newProjDim.trim() || 'Custom Plot',
      status: 'Concept',
      notes: 'Created in M2M Architecture & Design Studio.',
      designIds: [],
      updatedAtIso: new Date().toISOString(),
    };
    setProjects((prev) => [created, ...prev]);
    setNewProjName('');
    setNewProjClient('');
    notify(`Created project "${created.name}".`);
  };

  const handleExportProjectPdf = async (proj: SavedArchProject) => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const fontReg = await pdf.embedFont(StandardFonts.Helvetica);

    page.drawText('M2M ARCHITECTURE & DESIGN STUDIO · CLIENT PROPOSAL', {
      x: 40,
      y: 790,
      size: 13,
      font: fontBold,
      color: rgb(0.07, 0.08, 0.17),
    });
    page.drawText(`Project: ${proj.name} (${proj.status})`, {
      x: 40,
      y: 760,
      size: 13,
      font: fontBold,
      color: rgb(0.05, 0.45, 0.72),
    });
    page.drawText(`Client: ${proj.clientName} · Location: ${proj.location}`, {
      x: 40,
      y: 740,
      size: 10,
      font: fontReg,
      color: rgb(0.28, 0.32, 0.38),
    });
    page.drawText(`Category: ${proj.category} · Site/Room Size: ${proj.dimensions}`, {
      x: 40,
      y: 724,
      size: 10,
      font: fontReg,
      color: rgb(0.28, 0.32, 0.38),
    });

    const linked = savedDesigns.filter((d) => proj.designIds.includes(d.id));
    if (linked.length === 0) {
      page.drawText('No visual renders or 2D floor plans linked yet.', {
        x: 40,
        y: 675,
        size: 10,
        font: fontReg,
        color: rgb(0.4, 0.42, 0.48),
      });
    } else {
      linked.slice(0, 14).forEach((d, idx) => {
        page.drawText(
          `${idx + 1}. ${d.title} [${d.type.toUpperCase()}] · ${d.styleName}`,
          {
            x: 40,
            y: 675 - idx * 24,
            size: 10,
            font: fontReg,
            color: rgb(0.14, 0.17, 0.23),
          }
        );
      });
    }

    page.drawText(
      'Notice: Conceptual visualizations and schematic layouts only. Professional architect/engineer verification required prior to construction.',
      {
        x: 40,
        y: 52,
        size: 8.5,
        font: fontReg,
        color: rgb(0.55, 0.24, 0.08),
      }
    );

    const bytes = await pdf.save();
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-proposal.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`Exported Client Proposal PDF for "${proj.name}".`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Architecture Studio Sub-Header & 8-Tab Rail */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11152B] px-3 sm:px-5 py-2.5 shrink-0">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-sky-700 dark:bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                M2M Architecture &amp; Design Studio
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-300 truncate">
                Interior · Exterior · 2D Floor Planner · Material &amp; Furniture Ecosystem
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
            <select
              value={prefs.unit}
              onChange={(e) => setPrefs((p) => ({ ...p, unit: e.target.value as ArchUnit }))}
              aria-label="Global dimension unit"
              className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono font-bold uppercase text-slate-800 dark:text-slate-200"
            >
              <option value="ft">ft</option>
              <option value="in">in</option>
              <option value="m">m</option>
              <option value="cm">cm</option>
            </select>
          </div>
        </div>

        <nav
          aria-label="Architecture Studio Navigation"
          className="flex items-center gap-1 overflow-x-auto pb-0.5"
        >
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-700 dark:bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{prefs.language === 'hi' ? tab.labelHi : tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main Content Scrollable Viewport */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {banner && (
            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs sm:text-sm ${
                banner.tone === 'error'
                  ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                  : 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-950 dark:text-sky-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{banner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-xs font-bold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* 1. HOME */}
          {activeTab === 'home' && (
            <div className="space-y-8">
              <section className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-[#11152B] via-[#122645] to-[#0F4C5C] text-white">
                <div className="max-w-3xl space-y-4">
                  <div className="text-xs font-mono uppercase tracking-widest text-amber-300">
                    M2M Architecture &amp; Design Studio · Electric Blue · Teal · Champagne Gold
                  </div>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight leading-tight">
                    AI Interior, Exterior, Room Redesign &amp; 2D Floor Plan Ecosystem
                  </h1>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                    Designed for homeowners, architects, interior designers, builders, cafés, and real-estate professionals. Upload existing room or house photographs for instant concept redesigns, draft multi-unit 2D floor plans, curate furniture &amp; stones, and export client proposals.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai_interior')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>AI Interior &amp; Room Redesign</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai_exterior')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-amber-400/50 bg-slate-900/60 hover:bg-slate-900 text-amber-200 text-sm font-semibold transition-colors"
                    >
                      <Building2 className="w-4 h-4" />
                      <span>AI Exterior Elevation</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('floor_plan_2d')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-500 bg-transparent hover:bg-slate-800/70 text-white text-sm font-semibold transition-colors"
                    >
                      <PenTool className="w-4 h-4" />
                      <span>2D Floor Planner</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* MVP Core Quick Access */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {(
                  [
                    { tab: 'ai_interior', title: '1. Interior & Photo Redesign', desc: 'Upload existing rooms + before/after comparison across 17 styles.', icon: Sparkles },
                    { tab: 'ai_exterior', title: '2. Exterior & Façade Studio', desc: 'Day & night house elevations, gates, balconies & gardens.', icon: Building2 },
                    { tab: 'floor_plan_2d', title: '3. 2D Floor Plan Designer', desc: 'Walls, doors, windows, 1BHK–4BHK presets & PDF sheets.', icon: PenTool },
                    { tab: 'libraries', title: '4. Furniture & Materials', desc: 'Place scaled furniture in 2D + explore 15 stones, woods & tiles.', icon: Layers },
                  ] as const
                ).map((c) => {
                  const Icon = c.icon;
                  return (
                    <button
                      key={c.tab}
                      type="button"
                      onClick={() => setActiveTab(c.tab)}
                      className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-500 dark:hover:border-sky-500 transition-colors space-y-2"
                    >
                      <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-400 flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {c.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {c.desc}
                      </p>
                    </button>
                  );
                })}
              </section>

              {/* 4 Architectural Design Segments Explorer */}
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      Design Workspaces by Space Category
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Choose any residential, commercial, exterior elevation, or landscape space to pre-configure the AI Studio.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All Spaces' },
                        { id: 'home_interior', label: 'Home Interior' },
                        { id: 'commercial_interior', label: 'Commercial' },
                        { id: 'exterior', label: 'Exterior & Building' },
                        { id: 'landscape', label: 'Landscape' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setHomeSegmentFilter(f.id)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                          homeSegmentFilter === f.id
                            ? 'border-sky-700 bg-sky-700 text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {filteredHomeSpaces.map((space) => (
                    <div
                      key={space.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                          {space.segmentLabel} · {space.defaultDimensionsFt}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                          {prefs.language === 'hi' ? space.nameHi : space.name}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                          {space.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLaunchSpace(space)}
                        className="w-full py-2 rounded-lg bg-slate-900 dark:bg-sky-700 hover:bg-slate-800 dark:hover:bg-sky-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <span>Open in AI Studio</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* 2. AI INTERIOR & ROOM PHOTO REDESIGN */}
          {activeTab === 'ai_interior' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Compass className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  <span className="font-bold text-slate-900 dark:text-white">Conceptual Design Preview:</span> AI interior renders illustrate aesthetics, furniture, wall paints, and lighting ideas; they are not engineering drawings.
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-sky-600" />
                    <span>AI Interior Design &amp; Photo Redesign</span>
                  </h2>

                  {/* Room Photo Upload */}
                  <div className="p-3.5 rounded-xl border border-dashed border-sky-400/70 dark:border-sky-700 bg-sky-50/40 dark:bg-sky-950/20 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          Upload Existing Room Photo (Optional · Enables Before/After Redesign)
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">
                          Preserves room walls, ceiling height, and window positions while restyling finishes.
                        </div>
                      </div>
                      <input
                        ref={intFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) =>
                          handlePhotoSelect(e.target.files?.[0], setIntPhotoDataUrl, setIntPhotoMime)
                        }
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => intFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{intPhotoDataUrl ? 'Change Photo' : 'Upload Room Photo'}</span>
                      </button>
                    </div>
                    {intPhotoDataUrl && (
                      <div className="flex items-center gap-3">
                        <img
                          src={intPhotoDataUrl}
                          alt="Uploaded existing room"
                          className="w-24 h-16 object-cover rounded border border-slate-300 dark:border-slate-700"
                        />
                        <button
                          type="button"
                          onClick={() => setIntPhotoDataUrl('')}
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          Remove photo (Text-only generation)
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Quick Prompts */}
                  <div className="flex flex-wrap gap-1.5">
                    {INTERIOR_SAMPLES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setIntPrompt(s)}
                        className="text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                      >
                        {s}
                      </button>
                    ))}
                  </div>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Design Vision Prompt
                    </span>
                    <textarea
                      rows={3}
                      value={intPrompt}
                      onChange={(e) => setIntPrompt(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Room / Commercial Space
                      <select
                        value={intCategoryId}
                        onChange={(e) => setIntCategoryId(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                      >
                        {ARCH_SPACE_CATEGORIES.filter(
                          (c) => c.segment === 'home_interior' || c.segment === 'commercial_interior'
                        ).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.segmentLabel} — {c.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Interior Style (17 Options)
                      <select
                        value={intStyle}
                        onChange={(e) => setIntStyle(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                      >
                        {INTERIOR_DESIGN_STYLES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Wall Colour &amp; Paint
                      <input
                        type="text"
                        value={intWallColor}
                        onChange={(e) => setIntWallColor(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Flooring Finish
                      <input
                        type="text"
                        value={intFlooring}
                        onChange={(e) => setIntFlooring(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Lighting Atmosphere
                      <input
                        type="text"
                        value={intLighting}
                        onChange={(e) => setIntLighting(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Ceiling Design
                      <input
                        type="text"
                        value={intCeiling}
                        onChange={(e) => setIntCeiling(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="sm:col-span-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                      Curtains, Rugs &amp; Follow-up Edit Instructions
                      <input
                        type="text"
                        value={intEditNote || intCuratedDecor}
                        onChange={(e) => {
                          setIntCuratedDecor(e.target.value);
                          setIntEditNote(e.target.value);
                        }}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Variations
                      <select
                        value={intVariations}
                        onChange={(e) => setIntVariations(Number(e.target.value) as 1 | 2 | 3)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                      >
                        <option value={1}>1 Concept</option>
                        <option value={2}>2 Variations</option>
                        <option value={3}>3 Variations</option>
                      </select>
                    </label>
                  </div>

                  <button
                    type="button"
                    disabled={intBusy}
                    onClick={handleGenerateInterior}
                    className="w-full py-2.5 px-4 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {intBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{intPhotoDataUrl ? 'Redesign Uploaded Room' : 'Generate AI Interior Concept'}</span>
                  </button>
                </div>

                {/* Output Column */}
                <div className="lg:col-span-6 space-y-4">
                  {intResults.length === 0 ? (
                    <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                      <Sparkles className="w-7 h-7 mx-auto text-sky-600" />
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        Ready for AI Interior Visualization
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
                        Generate high-resolution interior concept boards or upload an existing room photo to view an interactive Before-and-After comparison slider. If AI credits are exhausted, switch to the 2D Floor Planner anytime.
                      </p>
                    </div>
                  ) : (
                    intResults.map((res) => (
                      <div
                        key={res.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                      >
                        {res.beforeUrl && res.afterUrl ? (
                          <BeforeAfterComparison
                            beforeUrl={res.beforeUrl}
                            afterUrl={res.afterUrl}
                            altLabel="Interior redesign"
                          />
                        ) : (
                          res.afterUrl && (
                            <img
                              src={res.afterUrl}
                              alt="AI interior concept"
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 object-cover max-h-96"
                            />
                          )
                        )}
                        {res.textNote && (
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                            {res.textNote}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 3. AI EXTERIOR & ARCHITECTURAL STUDIO */}
          {activeTab === 'ai_exterior' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <span className="font-bold">Visual Proposal Notice:</span> AI exterior concepts depict façade styling, materials, and lighting for creative exploration. They are not verified construction drawings or structural engineering approvals.
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-6 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-teal-600" />
                    <span>AI Exterior Elevation &amp; Landscape Studio</span>
                  </h2>

                  <div className="p-3.5 rounded-xl border border-dashed border-teal-400/70 dark:border-teal-700 bg-teal-50/40 dark:bg-teal-950/20 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Upload Existing House / Building Photo
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Preserves building proportions while updating façade materials, roof &amp; outdoor lights.
                      </div>
                    </div>
                    <input
                      ref={extFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) =>
                        handlePhotoSelect(e.target.files?.[0], setExtPhotoDataUrl, setExtPhotoMime)
                      }
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => extFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{extPhotoDataUrl ? 'Replace Photo' : 'Upload Building Photo'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {EXTERIOR_SAMPLES.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setExtPrompt(s)}
                        className="text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs"
                      >
                        {s}
                      </button>
                    ))}
                  </div>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Building Exterior &amp; Landscape Prompt
                    </span>
                    <textarea
                      rows={3}
                      value={extPrompt}
                      onChange={(e) => setExtPrompt(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Building / Landscape Type
                      <select
                        value={extCategoryId}
                        onChange={(e) => setExtCategoryId(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                      >
                        {ARCH_SPACE_CATEGORIES.filter(
                          (c) => c.segment === 'exterior' || c.segment === 'landscape'
                        ).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.segmentLabel} — {c.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Elevation View / Zone
                      <select
                        value={extElevation}
                        onChange={(e) => setExtElevation(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                      >
                        <option>Front Elevation</option>
                        <option>Side Elevation</option>
                        <option>Rear Elevation</option>
                        <option>Building Façade &amp; Glass Balconies</option>
                        <option>Boundary Wall, Gate &amp; Driveway</option>
                        <option>Rooftop Terrace &amp; Pool Garden</option>
                      </select>
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Architectural Style
                      <input
                        type="text"
                        value={extStyle}
                        onChange={(e) => setExtStyle(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </label>

                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Exterior Cladding &amp; Finishes
                      <input
                        type="text"
                        value={extMaterial}
                        onChange={(e) => setExtMaterial(e.target.value)}
                        className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                      <button
                        type="button"
                        onClick={() => setExtTimeOfDay('Daytime')}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold ${
                          extTimeOfDay === 'Daytime'
                            ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5" />
                        <span>Daytime</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExtTimeOfDay('Evening Warm Lights')}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold ${
                          extTimeOfDay === 'Evening Warm Lights'
                            ? 'bg-slate-900 dark:bg-sky-700 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5" />
                        <span>Night Lighting</span>
                      </button>
                    </div>

                    <select
                      value={extVariations}
                      onChange={(e) => setExtVariations(Number(e.target.value) as 1 | 2 | 3)}
                      aria-label="Exterior variations count"
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold"
                    >
                      <option value={1}>1 Concept</option>
                      <option value={2}>2 Variations</option>
                      <option value={3}>3 Variations</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={extBusy}
                    onClick={handleGenerateExterior}
                    className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {extBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Building2 className="w-4 h-4" />}
                    <span>{extPhotoDataUrl ? 'Redesign Uploaded Exterior' : 'Generate Exterior Elevation'}</span>
                  </button>
                </div>

                <div className="lg:col-span-6 space-y-4">
                  {extResults.length === 0 ? (
                    <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                      <Building2 className="w-7 h-7 mx-auto text-teal-600" />
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        Ready for Exterior &amp; Façade Concepts
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
                        Visualize daytime sun-shadow façades, evening exterior architectural lights, boundary gates, or upload your existing plot/house photograph for Before-and-After comparison.
                      </p>
                    </div>
                  ) : (
                    extResults.map((res) => (
                      <div
                        key={res.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                      >
                        {res.beforeUrl && res.afterUrl ? (
                          <BeforeAfterComparison
                            beforeUrl={res.beforeUrl}
                            afterUrl={res.afterUrl}
                            altLabel="Exterior elevation redesign"
                          />
                        ) : (
                          res.afterUrl && (
                            <img
                              src={res.afterUrl}
                              alt="AI exterior architecture concept"
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 object-cover max-h-96"
                            />
                          )
                        )}
                        {res.textNote && (
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                            {res.textNote}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 4. AI ARCHITECTURE ASSISTANT */}
          {activeTab === 'ai_assistant' && (
            <div className="max-w-4xl mx-auto p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    AI Architecture &amp; Space-Planning Assistant
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload room photos or floor plan sketches to discuss materials, lighting, storage, and preliminary area budgets.
                  </p>
                </div>
                <span className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                  Advisory Only · Not Structural Approval
                </span>
              </div>

              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-xl text-xs sm:text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'ml-8 bg-sky-700 text-white'
                        : 'mr-8 bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {m.attachmentUrl && (
                      <img
                        src={m.attachmentUrl}
                        alt="Uploaded architectural reference"
                        className="w-40 h-28 object-cover rounded mb-2 border border-white/20"
                      />
                    )}
                    <div className="whitespace-pre-wrap">{m.text}</div>
                  </div>
                ))}
              </div>

              {chatAttachmentUrl && (
                <div className="flex items-center gap-2 text-xs">
                  <img
                    src={chatAttachmentUrl}
                    alt="Attachment preview"
                    className="w-12 h-12 rounded object-cover border border-slate-300"
                  />
                  <span>Reference photo attached</span>
                  <button
                    type="button"
                    onClick={() => setChatAttachmentUrl('')}
                    className="text-red-600 underline"
                  >
                    Remove
                  </button>
                </div>
              )}

              <form onSubmit={handleSendArchitectChat} className="flex flex-wrap items-center gap-2">
                <input
                  ref={chatFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) =>
                    handlePhotoSelect(e.target.files?.[0], setChatAttachmentUrl, setChatAttachmentMime)
                  }
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => chatFileRef.current?.click()}
                  className="p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Attach room photo or plan"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about 2BHK layouts, kitchen triangle spacing, marble vs ceramic tiles, lighting warmth..."
                  className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                />
                <button
                  type="submit"
                  disabled={chatBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {chatBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>Ask</span>
                </button>
              </form>
            </div>
          )}

          {/* 5. 2D FLOOR PLANNER */}
          {activeTab === 'floor_plan_2d' && (
            <Architecture2DFloorPlanner
              unit={prefs.unit}
              onChangeUnit={(u) => setPrefs((p) => ({ ...p, unit: u }))}
              pendingFurniture={pending2DFurniture}
              onClearPendingFurniture={() => setPending2DFurniture(null)}
              onSaveFloorPlan={(d) => setSavedDesigns((prev) => [d, ...prev])}
              onNotify={notify}
            />
          )}

          {/* 6. FURNITURE & MATERIAL LIBRARY */}
          {activeTab === 'libraries' && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLibSubTab('furniture')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                      libSubTab === 'furniture'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Furniture &amp; Decor ({FURNITURE_DECOR_LIBRARY.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibSubTab('materials')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                      libSubTab === 'materials'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Materials &amp; Stones ({ARCHITECTURAL_MATERIALS.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setLibSubTab('palettes')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold ${
                      libSubTab === 'palettes'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Style Palettes
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={libSearch}
                      onChange={(e) => setLibSearch(e.target.value)}
                      placeholder="Filter furniture or materials..."
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs w-56"
                    />
                  </div>
                  <input
                    ref={matFileRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          setCustomMaterials((prev) => [
                            { id: `cmat_${Date.now()}`, name: f.name, dataUrl: reader.result as string },
                            ...prev,
                          ]);
                          notify(`Uploaded custom texture "${f.name}".`);
                        }
                      };
                      reader.readAsDataURL(f);
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => matFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-700 text-white text-xs font-semibold"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Swatch</span>
                  </button>
                </div>
              </div>

              {libSubTab === 'furniture' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredFurniture.map((f) => {
                    const isFav = favFurniture.includes(f.id);
                    return (
                      <div
                        key={f.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400">
                              {f.category} · {f.widthFt} × {f.depthFt} ft
                            </div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                              {f.name}
                            </h3>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                              {f.materialNote}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setFavFurniture((prev) =>
                                prev.includes(f.id) ? prev.filter((x) => x !== f.id) : [...prev, f.id]
                              )
                            }
                            className={`p-1.5 rounded-lg border ${
                              isFav
                                ? 'border-rose-300 text-rose-600 bg-rose-50 dark:bg-rose-950/30'
                                : 'border-slate-200 dark:border-slate-800 text-slate-400'
                            }`}
                          >
                            <Heart className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setPending2DFurniture(f);
                            setActiveTab('floor_plan_2d');
                          }}
                          className="w-full py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold"
                        >
                          Place in 2D Floor Plan
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {libSubTab === 'materials' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 text-xs">
                    <span>Preview Tint Overlay:</span>
                    <input
                      type="color"
                      value={selectedColorTint}
                      onChange={(e) => setSelectedColorTint(e.target.value)}
                      className="w-8 h-8 rounded border border-slate-300 cursor-pointer"
                    />
                  </div>
                  {customMaterials.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                      {customMaterials.map((cm) => (
                        <div
                          key={cm.id}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                        >
                          <img src={cm.dataUrl} alt={cm.name} className="w-full h-16 object-cover rounded" />
                          <div className="text-[11px] font-medium truncate mt-1">{cm.name}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredMaterials.map((m) => {
                      const isFav = favMaterials.includes(m.id);
                      return (
                        <div
                          key={m.id}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-3">
                              <div
                                className="w-11 h-11 rounded-lg border border-slate-300 dark:border-slate-700 relative overflow-hidden shrink-0"
                                style={{ backgroundColor: m.swatchHex }}
                              >
                                <div
                                  className="absolute inset-0 opacity-20"
                                  style={{ backgroundColor: selectedColorTint }}
                                />
                              </div>
                              <div>
                                <div className="text-sm font-bold text-slate-900 dark:text-white">
                                  {m.name}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {m.group} · {m.finish}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setFavMaterials((prev) =>
                                  prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                                )
                              }
                              className={`p-1.5 rounded-lg border ${
                                isFav ? 'border-rose-300 text-rose-600' : 'border-slate-200 dark:border-slate-800 text-slate-400'
                              }`}
                            >
                              <Heart className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            <span className="font-semibold">Use:</span> {m.recommendedFor}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {libSubTab === 'palettes' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {ARCHITECTURAL_PALETTES.map((pal) => (
                    <div
                      key={pal.name}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                    >
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{pal.name}</div>
                      <div className="grid grid-cols-4 gap-2">
                        {[pal.primary, pal.secondary, pal.accent, pal.neutral].map((hex, i) => (
                          <div key={i} className="space-y-1">
                            <div
                              className="h-12 rounded-lg border border-slate-300 dark:border-slate-700"
                              style={{ backgroundColor: hex }}
                            />
                            <div className="text-[11px] font-mono text-center text-slate-600 dark:text-slate-400">
                              {hex}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 7. MY PROJECTS & PORTFOLIO */}
          {activeTab === 'projects' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateProject}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
              >
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Project Name
                  <input
                    type="text"
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="e.g. Sharma Villa Remodel"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Client Name
                  <input
                    type="text"
                    value={newProjClient}
                    onChange={(e) => setNewProjClient(e.target.value)}
                    placeholder="Client / Homeowner"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Location
                  <input
                    type="text"
                    value={newProjLocation}
                    onChange={(e) => setNewProjLocation(e.target.value)}
                    placeholder="City / Site"
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Category &amp; Plot Size
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newProjCat}
                      onChange={(e) => setNewProjCat(e.target.value)}
                      className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="text"
                      value={newProjDim}
                      onChange={(e) => setNewProjDim(e.target.value)}
                      className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono"
                    />
                  </div>
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold h-[36px]"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Project</span>
                </button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projects.map((p) => {
                  const linked = savedDesigns.filter((d) => p.designIds.includes(d.id));
                  return (
                    <div
                      key={p.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white">{p.name}</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {p.clientName} · {p.location} · {p.dimensions} · {linked.length} saved asset(s)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleExportProjectPdf(p)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-700 text-white text-xs font-semibold"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>Proposal PDF</span>
                        </button>
                      </div>

                      {savedDesigns.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const did = e.target.value;
                            if (!did) return;
                            setProjects((prev) =>
                              prev.map((x) =>
                                x.id === p.id && !x.designIds.includes(did)
                                  ? { ...x, designIds: [...x.designIds, did] }
                                  : x
                              )
                            );
                            e.target.value = '';
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                        >
                          <option value="">+ Attach saved floor plan or AI visualization...</option>
                          {savedDesigns.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.title} ({d.type})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Saved Visualizations &amp; 2D Floor Plans ({savedDesigns.length})
                </h3>
                {savedDesigns.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    No saved floor plans or visualizations yet. Save a 2D plan or generate an AI room concept to build your portfolio.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {savedDesigns.map((d) => (
                      <div
                        key={d.id}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
                      >
                        {d.imageDataUrl && (
                          <img
                            src={d.imageDataUrl}
                            alt={d.title}
                            className="w-full h-44 object-contain rounded-lg bg-slate-50 border border-slate-200 dark:border-slate-800"
                          />
                        )}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              {d.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {d.categoryName} · {d.styleName}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSavedDesigns((prev) => prev.filter((x) => x.id !== d.id))}
                            className="p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                            title="Delete"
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

          {/* 8. PLANS, CREDITS & ACCOUNT */}
          {activeTab === 'account' && (
            <div className="space-y-6">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-mono uppercase tracking-wider text-sky-700 dark:text-sky-400">
                    Reused M2M AI Authentication &amp; Credits
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {userProfile?.displayName || firebaseUser?.email || 'Guest Visitor'}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                    {firebaseUser && userProfile
                      ? `Plan: ${userProfile.plan.toUpperCase()} · Daily AI Usage: ${userProfile.requestsToday} / ${userProfile.dailyLimit}`
                      : 'Sign in with M2M AI to access AI generation credits and upcoming Cloud Firestore sync.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!firebaseUser ? (
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold"
                    >
                      Sign In / Sign Up
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'billing' })}
                      className="px-4 py-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold"
                    >
                      Manage Subscription &amp; Credits
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {ARCH_CONFIGURABLE_PLANS.map((plan) => (
                  <div
                    key={plan.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono uppercase text-teal-700 dark:text-teal-400">
                        {plan.audience}
                      </div>
                      <div className="text-base font-bold text-slate-900 dark:text-white">
                        {plan.name}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{plan.summary}</p>
                      <ul className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                      {plan.billingNote} ({prefs.currency})
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Scale className="w-4 h-4 text-sky-600" />
                  <span>Architectural &amp; Structural Engineering Limitations</span>
                </div>
                <p>
                  All AI interior, exterior, and 2D floor plan outputs inside M2M Architecture &amp; Design Studio are visual design concepts only. They must never be used directly for construction, structural load bearing, electrical, plumbing, fire-safety, ventilation, or municipal permitting without independent review and stamping by licensed architects and structural engineers.
                </p>
              </div>

              {isAdmin && (
                <div className="p-5 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-sky-950 dark:text-sky-200 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" />
                      <span>Admin Architecture Studio Status · Stage 1 MVP Live</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => onNavigate({ view: 'admin' })}
                      className="px-3 py-1.5 rounded-lg bg-sky-700 text-white text-xs font-semibold"
                    >
                      Open M2M Admin Dashboard
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    Existing M2M Firebase Authentication &amp; user/subscription databases are reused cleanly. Next stages add Firestore Architecture collections (`design_projects`, `interior_designs`, `exterior_designs`, `floor_plans`, `three_d_projects`), Three.js 3D Walkthrough Studio, Preliminary Material/Cost Estimator, and Admin asset management.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
