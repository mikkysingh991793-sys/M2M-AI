import { KNOWN_TRANSLATION_LANGUAGES } from './languages';

export type ToolCategory = 'productivity' | 'engineering' | 'creative';

export interface ToolOptionField {
  key: string;
  label: string;
  choices: string[];
}

export interface AiToolDefinition {
  id:
    | 'chat'
    | 'writing'
    | 'image'
    | 'video'
    | 'music'
    | 'business'
    | 'excel'
    | 'study'
    | 'translation'
    | 'social'
    | 'voice'
    | 'ultron'
    | 'browser'
    | 'pdf'
    | 'm2mtube'
    | 'studio'
    | 'fashion'
    | 'architecture'
    | 'storyverse'
    | 'accountant';
  index: string;
  name: string;
  shortName: string;
  category: ToolCategory;
  categoryLabel: string;
  engineStatus: 'active' | 'integration_pending';
  engineLabel: string;
  description: string;
  placeholder: string;
  starterPrompts: string[];
  options: ToolOptionField[];
}

export const AI_TOOLS: AiToolDefinition[] = [
  {
    id: 'chat',
    index: '01',
    name: 'AI Chat Assistant',
    shortName: 'Chat',
    category: 'productivity',
    categoryLabel: 'Productivity',
    engineStatus: 'active',
    engineLabel: 'Live Research & Chat Active',
    description:
      'Advanced AI knowledge & live web research assistant with automatic up-to-date 2026 answers, verified citations, plus inline word & sentence editing.',
    placeholder: 'Ask any current research question, news, tech topic, or paste text to edit...',
    starterPrompts: [
      'Give me the latest 2026 breakthroughs and current research in AI models, robotics, and chips with verified sources.',
      'What are the newest real-time developments in electric vehicles, renewable energy, and global markets right now?',
      'Edit these sentences for clearer wording and natural flow: "Me and my team is working on launch new app next week and we wants feedback."',
    ],
    options: [
      {
        key: 'mode',
        label: 'Mode',
        choices: [
          'Live Current Research & Chat',
          'General Chat',
          'Edit Words & Sentences',
          'Fix Grammar & Spelling',
          'Rewrite & Polish',
        ],
      },
    ],
  },
  {
    id: 'writing',
    index: '02',
    name: 'AI Writing Assistant',
    shortName: 'Writing',
    category: 'productivity',
    categoryLabel: 'Productivity',
    engineStatus: 'active',
    engineLabel: 'Text AI Active',
    description:
      'Draft articles, executive emails, product briefs, and polished copy with explicit tone and format controls.',
    placeholder: 'Describe the article, email, or document you want to draft or edit...',
    starterPrompts: [
      'Write a clear product launch announcement email for existing customers.',
      'Draft a 600-word article on practical AI workflows for small businesses.',
      'Rewrite this paragraph to be sharper, shorter, and more persuasive.',
    ],
    options: [
      {
        key: 'tone',
        label: 'Tone',
        choices: ['Professional', 'Editorial', 'Conversational', 'Executive Brief', 'Persuasive'],
      },
      {
        key: 'format',
        label: 'Format',
        choices: ['Article / Essay', 'Email', 'Landing Copy', 'Report Summary', 'Proofread & Edit'],
      },
    ],
  },
  {
    id: 'image',
    index: '03',
    name: 'AI Image Assistant',
    shortName: 'Image',
    category: 'creative',
    categoryLabel: 'Creative & Media',
    engineStatus: 'active',
    engineLabel: 'HD Photo, xAI & Free Vector Active',
    description:
      'Generate photorealistic scenes, cinematic wallpapers, watercolor paintings, die-cut transparent stickers, and editable SVG illustrations via Gemini Image, xAI Grok Image, and M2M Free Vector Studio.',
    placeholder: 'Describe the photo, wallpaper, character scene, or sticker you want to generate...',
    starterPrompts: [
      'Two superheroes climbing the exterior glass facade of a dark skyscraper beneath a bright full moon and blue night clouds, ultra-detailed photorealistic cinema wallpaper',
      'Astronaut standing on a red Martian ridge gazing at a luminous orbital station rising above dramatic canyons, cinematic 8K concept art.',
      'Futuristic glass architectural studio at golden sunset with warm amber reflections and pine mountains.',
    ],
    options: [
      {
        key: 'aspectRatio',
        label: 'Aspect Ratio',
        choices: ['16:9', '4:3', '1:1', '3:4', '9:16'],
      },
      {
        key: 'style',
        label: 'Visual Style',
        choices: [
          'Photorealistic Cinema',
          'Watercolor & Ink Wash',
          'Editorial Illustration',
          'Architectural Blueprint',
          'Minimalist Poster',
          '3D Isometric Art',
        ],
      },
    ],
  },
  {
    id: 'video',
    index: '04',
    name: 'AI Video & YouTube Player',
    shortName: 'YouTube & Video AI',
    category: 'creative',
    categoryLabel: 'Video & YouTube',
    engineStatus: 'active',
    engineLabel: 'Free Motion Video & YouTube AI',
    description:
      'Generate 8–15 second AI videos for free (Free Motion Video Engine + optional Omni 1.2 Flash) OR watch YouTube inside M2M AI with full summaries, chapters, captions, Q&A & MCQs.',
    placeholder:
      'Describe an 8–15s AI video scene, paste a YouTube link, or search YouTube...',
    starterPrompts: [
      'Search YouTube for clear beginner-to-advanced Machine Learning full courses with direct watch links.',
      'Summarize the loaded YouTube video with timestamped [MM:SS] chapters, key facts, and final conclusion.',
      'Turn this YouTube lecture into exam study notes, 5 important Q&As, and 5 MCQs with answers.',
    ],
    options: [
      {
        key: 'mode',
        label: 'Mode',
        choices: [
          'All Video Data & Full Breakdown',
          'Summary & Key Points',
          'Timestamps & Chapters',
          'Transcript & Spoken Notes',
          'Study Notes, Q&A & MCQs',
          'Find & Watch YouTube Videos',
          'Video Storyboard & Script',
        ],
      },
      {
        key: 'language',
        label: 'Language',
        choices: [
          'English',
          'Hindi',
          'Spanish',
          'French',
          'German',
          'Arabic',
          'Japanese',
          'Portuguese',
          'Bengali',
          'Tamil',
          'Telugu',
          'Urdu',
          'Korean',
          'Mandarin Chinese',
        ],
      },
    ],
  },
  {
    id: 'music',
    index: '05',
    name: 'AI Music & Beats Assistant',
    shortName: 'Music & Beats',
    category: 'creative',
    categoryLabel: 'Orchestra, Beats & DJ DAW',
    engineStatus: 'active',
    engineLabel: 'Full Orchestra & DAW Active',
    description:
      'Paid-subscriber pro music studio: Unlimited 100% original zero-copyright beats & multi-genre fusion beats generated from your AI prompts, AutoTuner & AutoBeats for singers/rappers/musicians, full orchestra, dual-deck DJ mixing, stem splitter & 10-minute WAV exports.',
    placeholder:
      'Tell AI what kind of beat or fusion beat to make (e.g. "Punjabi Dhol x UK Drill 140 BPM" or "Orchestral Strings x Trap 808 in D minor")...',
    starterPrompts: [
      'Make a 100% copyright-free Fusion Beat mixing Punjabi Dhol + Hard UK Drill 808s + Dark Violin Strings at 140 BPM in F minor.',
      'Compose an unlimited original Fusion Beat blending Epic Cinematic Brass, Grand Piano, Choir & Festival Techno 909 Kick at 128 BPM in D minor.',
      'Build a warm zero-copyright Neo-Soul Lo-Fi x Afrobeats Amapiano Log-Drum fusion beat with Acoustic Guitar plucks at 104 BPM in C minor.',
    ],
    options: [
      {
        key: 'style',
        label: 'Style / Fusion',
        choices: [
          'Trap x Orchestral Cinematic Fusion',
          'Desi Dhol x Trap 808 Fusion',
          'Afrobeats x Synthwave Pop Fusion',
          'Lo-Fi Jazz x Acoustic Guitar Fusion',
          'Trap / Hip-Hop (Serato 808 Style)',
          'EDM / House / DJ Festival Mix',
          'Techno / Acid 909 Rave',
          'Drum & Bass / Liquid Jungle (174 BPM)',
          'Punjabi / Bollywood & Dhol Pop',
          'Afrobeats & Amapiano Log-Drum',
          'Phonk / Memphis Cowbell Drift',
          'Reggaeton & Latin DemBow',
          'Rock / Pop Ballad & Acoustic Guitar',
          'Classical & Ambient Piano Suite',
        ],
      },
      {
        key: 'key',
        label: 'Key',
        choices: [
          'D minor',
          'F minor',
          'A minor',
          'C minor',
          'E minor',
          'G minor',
          'C major',
          'G major',
        ],
      },
      {
        key: 'bpm',
        label: 'BPM',
        choices: ['76', '84', '96', '108', '114', '120', '128', '132', '140', '155', '174'],
      },
      {
        key: 'duration',
        label: 'Arrangement',
        choices: [
          '10:00 Full Orchestral / Song Suite',
          '∞ Infinite Endless DJ / Producer Loop',
          '05:00 Extended Club / Remix Track',
          '03:30 Radio Full Song Arrangement',
        ],
      },
    ],
  },
  {
    id: 'business',
    index: '06',
    name: 'AI Business Assistant',
    shortName: 'Business',
    category: 'productivity',
    categoryLabel: 'Productivity',
    engineStatus: 'active',
    engineLabel: 'Text AI Active',
    description:
      'Build market positioning memos, SWOT matrices, investor pitch outlines, pricing hypotheses, and operational checklists.',
    placeholder: 'Describe your business challenge, product, or strategic decision...',
    starterPrompts: [
      'Build a go-to-market launch checklist for a B2B SaaS entering Europe.',
      'Analyze pricing tier psychology for a $19 vs $49 SaaS subscription.',
      'Draft a crisp 1-page executive memo for a Q1 operational review.',
    ],
    options: [
      {
        key: 'focus',
        label: 'Focus Area',
        choices: ['Growth & Strategy', 'Financial Framing', 'Go-to-Market', 'Operations & KPIs'],
      },
    ],
  },
  {
    id: 'excel',
    index: '07',
    name: 'AI Excel Assistant',
    shortName: 'Excel',
    category: 'engineering',
    categoryLabel: 'Engineering & Data',
    engineStatus: 'active',
    engineLabel: 'Text AI Active',
    description:
      'Generate exact Excel and Google Sheets formulas, array lookups, pivot logic, and Apps Script / VBA automations with clear breakdowns.',
    placeholder: 'Describe your spreadsheet columns and the calculation you need...',
    starterPrompts: [
      'Write an XLOOKUP formula that returns "Missing" if an SKU is not found.',
      'Create a Google Sheets QUERY formula to sum revenue by region and month.',
      'How do I highlight duplicate email addresses across two sheets?',
    ],
    options: [
      {
        key: 'platform',
        label: 'Spreadsheet',
        choices: ['Microsoft Excel', 'Google Sheets', 'Excel VBA / Macro', 'Apps Script'],
      },
    ],
  },
  {
    id: 'study',
    index: '08',
    name: 'AI Educating Assistant',
    shortName: 'Study',
    category: 'productivity',
    categoryLabel: 'Education & Learning',
    engineStatus: 'active',
    engineLabel: 'All Streams · 3D & Audio Active',
    description:
      'Complete learning studio for every subject, class, and academic stream: notes, Q&A, MCQs, A-to-Z roadmaps, summaries & conclusions, exam tricks, multilingual audio, and interactive 3D & animated lessons.',
    placeholder:
      'Enter any subject, chapter, class, or exam topic (e.g. "Class 12 Organic Chemistry mechanisms" or "BSc Computer Science OS scheduling")...',
    starterPrompts: [
      'Create a Complete Study Pack with Notes, Q&A, 5 MCQs, A-Z Roadmap, Exam Tricks, and Conclusion on Human Circulatory System.',
      'Build an interactive 3D Concept Visual Note explaining Atomic Orbitals (s, p, d) for Class 11-12 Science.',
      'Build a step-by-step Animated Visual Explainer on Photosynthesis Light & Dark Reactions with Play/Pause controls.',
    ],
    options: [
      {
        key: 'stream',
        label: 'Stream',
        choices: [
          'All Streams & Subjects',
          'Science (Physics / Chemistry / Bio)',
          'Mathematics & Statistics',
          'Computer Science & Engineering',
          'Commerce, Accounting & Finance',
          'Arts, History & Humanities',
          'Medical & Health Sciences',
          'Law & Competitive Exams',
        ],
      },
      {
        key: 'level',
        label: 'Class',
        choices: [
          'High School (Class 9-12)',
          'Primary & Middle (Class 1-8)',
          'Undergraduate / College',
          'Postgraduate / Research',
          'Competitive & Entrance Exams',
        ],
      },
      {
        key: 'mode',
        label: 'Format',
        choices: [
          'Complete Study Pack',
          'Notes, Summary & Conclusion',
          'Questions & Answers',
          'MCQs & Practice Test',
          'A to Z Learning Roadmap',
          'Easiest Exam-Wise Tricks',
          'Animated Visual Explainer',
          '3D Concept Visual Notes',
        ],
      },
      {
        key: 'language',
        label: 'Language',
        choices: [
          'English',
          'Hindi',
          'Spanish',
          'French',
          'German',
          'Arabic',
          'Japanese',
          'Portuguese',
          'Bengali',
          'Tamil',
          'Telugu',
          'Urdu',
          'Korean',
          'Mandarin Chinese',
        ],
      },
    ],
  },
  {
    id: 'translation',
    index: '09',
    name: 'AI Translation Assistant',
    shortName: 'Translate',
    category: 'productivity',
    categoryLabel: 'Productivity',
    engineStatus: 'active',
    engineLabel: 'Text AI Active',
    description:
      'Accurate, natural-sounding translation across 140+ known world languages, Indian & regional scripts, and custom dialects with cultural phrasing notes.',
    placeholder: 'Paste or type text in any language to translate (or specify a dialect)...',
    starterPrompts: [
      'Translate our onboarding welcome message into natural Hindi, Spanish, and Japanese.',
      'Localize this customer support message into polite Arabic and French phrasing.',
      'Translate this paragraph into Punjabi, Tamil, and German with pronunciation guide.',
    ],
    options: [
      {
        key: 'sourceLanguage',
        label: 'From',
        choices: ['Auto-detect', ...KNOWN_TRANSLATION_LANGUAGES],
      },
      {
        key: 'targetLanguage',
        label: 'To',
        choices: KNOWN_TRANSLATION_LANGUAGES,
      },
      {
        key: 'tone',
        label: 'Register',
        choices: [
          'Natural & Idiomatic',
          'Formal Business',
          'Friendly Casual',
          'Technical Precise',
          'Literary & Poetic',
          'Simple & Clear',
        ],
      },
    ],
  },
  {
    id: 'social',
    index: '10',
    name: 'AI Social Media Assistant',
    shortName: 'Social Media',
    category: 'creative',
    categoryLabel: 'Creative & Media',
    engineStatus: 'active',
    engineLabel: 'Text AI Active',
    description:
      'Create platform-native posts, LinkedIn carousels, X threads, YouTube hooks, and weekly content calendars built for engagement.',
    placeholder: 'Share your topic, product update, or audience to generate social posts...',
    starterPrompts: [
      'Write a 5-post X thread announcing a free productivity tool launch.',
      'Draft a thoughtful LinkedIn post sharing 3 lessons from shipping our MVP.',
      'Create a 5-day Instagram caption & reel hook calendar for a fitness brand.',
    ],
    options: [
      {
        key: 'platform',
        label: 'Platform',
        choices: ['LinkedIn', 'X / Twitter Thread', 'Instagram', 'YouTube Script Hook', 'TikTok'],
      },
      {
        key: 'goal',
        label: 'Goal',
        choices: ['Audience Engagement', 'Product Launch', 'Educational Value', 'Lead Generation'],
      },
    ],
  },
  {
    id: 'voice',
    index: '11',
    name: 'AI Voice & Language Assistant',
    shortName: 'Voice',
    category: 'productivity',
    categoryLabel: 'Voice & Languages',
    engineStatus: 'active',
    engineLabel: 'Live Voice Active',
    description:
      'Talk live with M2M AI like a real person, practice speaking and learning any language with a patient voice coach, or run live speech-to-speech translation.',
    placeholder: 'Type or speak in any language to start a real-time voice conversation...',
    starterPrompts: [
      'Greet me naturally and ask about my day.',
      'Help me practice ordering food and asking for directions in Spanish.',
      'Teach me 5 useful everyday phrases in Japanese and listen to my pronunciation.',
    ],
    options: [
      {
        key: 'voiceName',
        label: 'Voice',
        choices: ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'],
      },
    ],
  },
  {
    id: 'ultron',
    index: '12',
    name: 'ULTRON Personal Assistant',
    shortName: 'ULTRON',
    category: 'productivity',
    categoryLabel: 'Voice & Device AI',
    engineStatus: 'active',
    engineLabel: 'Hey ULTRON Active',
    description:
      'Personal "Hey ULTRON" voice-first assistant with Boss voice identity, background YouTube playback, document preparation, and Desktop, Android & Smart Home automation bridges.',
    placeholder: 'Say or type a command for ULTRON (e.g. "Hey ULTRON, open YouTube and play...")',
    starterPrompts: [
      'Hey ULTRON, open YouTube and play relaxing focus music.',
      'ULTRON, open my desktop and type a professional project proposal document.',
      'ULTRON, turn on living room lights.',
    ],
    options: [],
  },
  {
    id: 'browser',
    index: '13',
    name: 'M2M Browser · Split-Screen & Player',
    shortName: 'M2M Browser',
    category: 'creative',
    categoryLabel: 'Browser & Media',
    engineStatus: 'active',
    engineLabel: 'Chrome-Style Tabs, Copilot & Split Windows',
    description:
      'Chrome-inspired multi-window split-screen browser with Incognito mode, Google/Bing/DuckDuckGo search, Microsoft Copilot & 365 apps, AI Page Assistant (Hindi & English), ad-tracker shield, Firebase cloud sync, and an integrated HTML5 video player.',
    placeholder: 'Search Google, Bing, DuckDuckGo or enter URL (copilot.microsoft.com, youtube.com...)...',
    starterPrompts: [],
    options: [],
  },
  {
    id: 'pdf',
    index: '14',
    name: 'AI PDF Software Studio',
    shortName: 'PDF Studio',
    category: 'productivity',
    categoryLabel: 'PDF & Documents',
    engineStatus: 'active',
    engineLabel: 'AI Reader, PDF Maker, Merge & Split',
    description:
      'All-in-one PDF software: upload & chat with PDFs, extract tables, generate formatted PDFs from prompts, merge, split, rotate, watermark, and convert images to PDF.',
    placeholder: 'Upload a PDF or describe the PDF document you want to build...',
    starterPrompts: [],
    options: [],
  },
  {
    id: 'm2mtube',
    index: '15',
    name: 'M2Mtube Videos & Downloads',
    shortName: 'M2Mtube',
    category: 'creative',
    categoryLabel: 'Video & Audio Downloads',
    engineStatus: 'active',
    engineLabel: 'Stream, Save & Offline Player Active',
    description:
      'Stream and save YouTube, music, and public media links for offline playback with built-in audio equalizer, background queue, and format selector.',
    placeholder: 'Search YouTube or paste any public video/audio URL...',
    starterPrompts: [],
    options: [],
  },
  {
    id: 'studio',
    index: '16',
    name: 'M2M Studio · Photo, Video & Design',
    shortName: 'M2M Studio',
    category: 'creative',
    categoryLabel: 'Photo, Video & AI Multimedia',
    engineStatus: 'active',
    engineLabel: '12 Workspaces · Konva, NLE & FFmpeg Worker',
    description:
      'Complete multimedia creative workstation: multi-layer Photo Editor, multitrack NLE Video Editor, AI Photo/Video tools, 3D LUT Color Grading, Thumbnail & Logo Designer, Audio Studio, 17-category Effects Marketplace & local FFmpeg.wasm Export.',
    placeholder: 'Open M2M Studio...',
    starterPrompts: [],
    options: [],
  },
  {
    id: 'fashion',
    index: '17',
    name: 'M2M Fashion Studio',
    shortName: 'Fashion Studio',
    category: 'creative',
    categoryLabel: 'Apparel, Patterns & Atelier',
    engineStatus: 'active',
    engineLabel: 'AI Designer · 2D Konva · 3D Turntable · Patterns · EN/HI Academy',
    description:
      'Original AI-powered fashion designing suite: Men’s, Women’s & Accessory concepts, 2D Konva studio with trims & fabrics, 360° mannequin inspection, cm/inch Pattern Maker, 13-fabric library & bilingual Fashion Academy.',
    placeholder: 'Open M2M Fashion Studio...',
    starterPrompts: [],
    options: [],
  },
  {
    id: 'architecture',
    index: '18',
    name: 'M2M Architecture & Design Studio',
    shortName: 'Architecture Studio',
    category: 'creative',
    categoryLabel: 'Interior, Exterior & Floor Plans',
    engineStatus: 'active',
    engineLabel: 'AI Interior/Exterior · Room Redesign · 2D Floor Planner · Materials',
    description:
      'Complete architectural visualization & planning suite: AI Interior & Exterior generators, existing room photo redesign with Before/After slider, AI Architect assistant, multi-unit 2D Floor Planner, Furniture & Materials libraries.',
    placeholder: 'Open M2M Architecture & Design Studio...',
    starterPrompts: [],
    options: [],
  },
  {
    id: 'storyverse',
    index: '19',
    name: 'M2M StoryVerse AI',
    shortName: 'StoryVerse AI',
    category: 'creative',
    categoryLabel: 'Stories, Screenplays & Audiobooks',
    engineStatus: 'active',
    engineLabel: '3 Story Engines · 30 Languages · Multi-Speaker WAV Studio · QC',
    description:
      'Production-ready episodic storytelling and audiobook studio: upload previous episodes (MP3/WAV/M4A/PDF/DOCX/TXT), lock continuity, generate 3 independent 20–30 min versions (Romantic, Dark & Passionate, Creative Twist), edit scenes, localize into 30 languages, and produce multi-speaker audiobooks with music & SFX.',
    placeholder: 'Open M2M StoryVerse AI...',
    starterPrompts: [],
    options: [],
  },
  {
    id: 'accountant',
    index: '20',
    name: 'M2M AI Accountant',
    shortName: 'AI Accountant',
    category: 'productivity',
    categoryLabel: 'Accounting, GST & CFO',
    engineStatus: 'active',
    engineLabel: 'Double-Entry Engine · AI OCR · GST/TDS · Dual Depreciation · Board PPTX',
    description:
      'Enterprise AI accounting, bookkeeping, Indian GST/TDS compliance, and CFO workspace: scan bills (PDF/image/CSV), generate balanced double-entry vouchers, Trial Balance, P&L, Balance Sheet, Cash Flow, Fixed Assets (Companies Act vs Income Tax), Bank Reconciliation, and Board Meeting Decks.',
    placeholder: 'Open M2M AI Accountant...',
    starterPrompts: [],
    options: [],
  },
];

export interface SubscriptionPlanSpec {
  id: 'free' | 'basic' | 'pro' | 'enterprise';
  audience: string;
  name: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  dailyLimit: number;
  summary: string;
  specs: string[];
  cta: string;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanSpec[] = [
  {
    id: 'free',
    audience: 'For individuals',
    name: 'Free Starter',
    monthlyUsd: 0,
    annualMonthlyUsd: 0,
    dailyLimit: 25,
    summary: 'Try core AI tools, Web Browser, YouTube AI Player, and ULTRON Voice.',
    specs: [
      '25 AI requests per day',
      'Core AI tools + Web Browser & Video Player',
      'Live Research Chat & YouTube Player',
      'Saved cloud conversation history',
      'Standard response speed',
    ],
    cta: 'Start Free',
  },
  {
    id: 'basic',
    audience: '1st-Time Public Deal',
    name: 'M2M Basic',
    monthlyUsd: 3,
    annualMonthlyUsd: 2.5,
    dailyLimit: 150,
    summary: 'Essential AI daily plan with limited features. First-time public coupon M2Mfamily99 gives Month 1 at ₹99.',
    specs: [
      '150 AI requests per day + Paid Music & Beats Studio access',
      'Unlimited zero-copyright all-genre & fusion beats + AI beat prompts',
      'Coupon M2Mfamily99: ₹99 for Month 1 (1st-time single use)',
      'Or start 30 days at ₹29 (Non-refundable · Auto-renews ₹199/mo)',
      'Autopay ready · Cancel anytime',
    ],
    cta: 'Select Basic (₹199)',
  },
  {
    id: 'pro',
    audience: 'For professionals',
    name: 'M2M Pro',
    monthlyUsd: 9,
    annualMonthlyUsd: 7.5,
    dailyLimit: 500,
    summary: 'Full AI tools, Think Harder reasoning, and unlimited Zero-Copyright Music & Fusion Beats DAW.',
    specs: [
      '500 AI requests per day across all tools',
      'Full AI Music & Beats Studio: Unlimited Fusion Beats, AutoTuner & WAV export',
      '₹499/mo or ₹4,999/yr (Save ₹989) · $9/mo USD',
      'Priority streaming throughput & Live Research',
      'Verified Razorpay / Stripe billing · Cancel anytime',
    ],
    cta: 'Upgrade to Pro (₹499)',
  },
  {
    id: 'enterprise',
    audience: 'For power users & teams',
    name: 'M2M Ultimate',
    monthlyUsd: 19,
    annualMonthlyUsd: 16,
    dailyLimit: 5000,
    summary: 'Maximum daily quotas, full suite access, role governance, and unlimited commercial music.',
    specs: [
      '5,000 AI requests per day across all tools',
      'Unlimited Zero-Copyright Fusion Beats, AutoTuner, Voice & ULTRON',
      '₹999/mo or ₹9,999/yr (Save ₹1,989) · $19/mo USD',
      'Role-based access, audit logs & SLA support',
      'GST invoicing & verified recurring billing · Cancel anytime',
    ],
    cta: 'Choose Ultimate (₹999)',
  },
];
