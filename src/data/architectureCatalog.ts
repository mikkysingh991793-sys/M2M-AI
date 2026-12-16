export type ArchNavTab =
  | 'home'
  | 'ai_interior'
  | 'ai_exterior'
  | 'ai_assistant'
  | 'floor_plan_2d'
  | 'libraries'
  | 'projects'
  | 'account';

export type ArchSegmentId = 'home_interior' | 'commercial_interior' | 'exterior' | 'landscape';

export type ArchUnit = 'ft' | 'in' | 'm' | 'cm';

export interface ArchSpaceCategory {
  id: string;
  segment: ArchSegmentId;
  segmentLabel: string;
  name: string;
  nameHi: string;
  defaultDimensionsFt: string;
  summary: string;
}

export const ARCH_SPACE_CATEGORIES: ArchSpaceCategory[] = [
  // A. HOME INTERIOR DESIGN
  {
    id: 'home_living_room',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Living Room',
    nameHi: 'लिविंग रूम',
    defaultDimensionsFt: '16 × 20 ft',
    summary: 'Sofa layout, TV media wall, false ceiling cove lighting, and acoustic rugs.',
  },
  {
    id: 'home_bedroom',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Bedroom',
    nameHi: 'बेडरूम',
    defaultDimensionsFt: '12 × 14 ft',
    summary: 'Bed headboard, wardrobe placement, study nook, and soft layered lighting.',
  },
  {
    id: 'home_master_bedroom',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Master Bedroom',
    nameHi: 'मास्टर बेडरूम',
    defaultDimensionsFt: '15 × 18 ft',
    summary: 'King suite with walk-in closet zoning, lounge chair, and warm accent panels.',
  },
  {
    id: 'home_kids_bedroom',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: "Children's Bedroom",
    nameHi: 'बच्चों का बेडरूम',
    defaultDimensionsFt: '11 × 13 ft',
    summary: 'Study desk, twin/bunk zoning, modular toy storage, and bright natural ventilation.',
  },
  {
    id: 'home_guest_room',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Guest Room',
    nameHi: 'गेस्ट रूम',
    defaultDimensionsFt: '11 × 12 ft',
    summary: 'Compact queen bed layout, luggage bench, and serene hotel-grade comfort.',
  },
  {
    id: 'home_modular_kitchen',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Modular Kitchen',
    nameHi: 'मॉड्यूलर किचन',
    defaultDimensionsFt: '10 × 14 ft',
    summary: 'L/U/Island work triangle, wood & matte cabinets, granite/quartz counters, chimney ducting.',
  },
  {
    id: 'home_dining_room',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Dining Room',
    nameHi: 'डाइनिंग रूम',
    defaultDimensionsFt: '12 × 14 ft',
    summary: '6–8 seater stone dining table, crockery unit, and chandelier centerpiece.',
  },
  {
    id: 'home_bathroom',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Bathroom & Toilet',
    nameHi: 'बाथरूम और टॉयलेट',
    defaultDimensionsFt: '7 × 9 ft',
    summary: 'Wet/dry glass partition, floating vanity, anti-skid tiles, and mirror backlight.',
  },
  {
    id: 'home_pooja_room',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Pooja Room',
    nameHi: 'पूजा कक्ष',
    defaultDimensionsFt: '6 × 8 ft',
    summary: 'Carved teak/marble mandir backdrop, brass bell accents, and warm indirect lighting.',
  },
  {
    id: 'home_theatre',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Home Theatre',
    nameHi: 'होम थिएटर',
    defaultDimensionsFt: '14 × 20 ft',
    summary: 'Tiered recliner seating, acoustic wall panels, starlight ceiling, and projection throw.',
  },
  {
    id: 'home_study_library',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Study Room & Library',
    nameHi: 'स्टडी रूम और लाइब्रेरी',
    defaultDimensionsFt: '10 × 12 ft',
    summary: 'Floor-to-ceiling bookshelves, ergonomic workstation, and glare-free task lighting.',
  },
  {
    id: 'home_balcony_wardrobe',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Balcony, Staircase & Walk-in Wardrobe',
    nameHi: 'बालकनी, सीढ़ी और वॉर्डरोब',
    defaultDimensionsFt: '8 × 12 ft',
    summary: 'Swing seating, deck tiles, floating tread stairs, or glass-front wardrobe systems.',
  },
  {
    id: 'home_villa_gym',
    segment: 'home_interior',
    segmentLabel: 'Home Interior',
    name: 'Home Gym, Apartment & Villa Interior',
    nameHi: 'होम जिम, अपार्टमेंट और विला',
    defaultDimensionsFt: '18 × 26 ft',
    summary: 'Open-plan duplex living, mirror gym wall, rubber flooring, and double-height foyers.',
  },

  // B. COMMERCIAL INTERIOR DESIGN
  {
    id: 'comm_office_hq',
    segment: 'commercial_interior',
    segmentLabel: 'Commercial Interior',
    name: 'Offices & Corporate HQ',
    nameHi: 'ऑफिस और कॉर्पोरेट मुख्यालय',
    defaultDimensionsFt: '30 × 50 ft',
    summary: 'Executive cabins, acoustic workstations, ergonomic glazing, and brand reception zones.',
  },
  {
    id: 'comm_meeting_coworking',
    segment: 'commercial_interior',
    segmentLabel: 'Commercial Interior',
    name: 'Meeting Rooms & Coworking',
    nameHi: 'मीटिंग रूम और को-वर्किंग',
    defaultDimensionsFt: '16 × 24 ft',
    summary: 'Modular conference tables, soundproof glass pods, and shared lounge desks.',
  },
  {
    id: 'comm_cafe_bakery',
    segment: 'commercial_interior',
    segmentLabel: 'Commercial Interior',
    name: 'Cafés, Restaurants & Bakeries',
    nameHi: 'कैफे, रेस्तरां और बेकरी',
    defaultDimensionsFt: '20 × 35 ft',
    summary: 'Espresso counter display, warm oak booth seating, pendant lights, and kitchen flow.',
  },
  {
    id: 'comm_retail_showroom',
    segment: 'commercial_interior',
    segmentLabel: 'Commercial Interior',
    name: 'Shops, Showrooms & Malls',
    nameHi: 'दुकान, शोरूम और मॉल',
    defaultDimensionsFt: '22 × 40 ft',
    summary: 'Spotlit product islands, mirror trial bays, and sleek cash-wrap counters.',
  },
  {
    id: 'comm_hotel_spa',
    segment: 'commercial_interior',
    segmentLabel: 'Commercial Interior',
    name: 'Hotels, Resorts, Spas & Salons',
    nameHi: 'होटल, रिसॉर्ट, स्पा और सैलून',
    defaultDimensionsFt: '25 × 45 ft',
    summary: 'Double-height lobby lounge, calming timber & stone spa suites, and vanity mirrors.',
  },
  {
    id: 'comm_clinic_edu',
    segment: 'commercial_interior',
    segmentLabel: 'Commercial Interior',
    name: 'Clinics, Hospitals, Gyms & Schools',
    nameHi: 'क्लिनिक, अस्पताल, जिम और स्कूल',
    defaultDimensionsFt: '24 × 38 ft',
    summary: 'Hygienic seamless finishes, ergonomic classroom/clinic flow, and crisp daylighting.',
  },

  // C. EXTERIOR AND ARCHITECTURAL DESIGN
  {
    id: 'ext_modern_villa',
    segment: 'exterior',
    segmentLabel: 'Exterior & Architecture',
    name: 'Modern House & Luxury Villa',
    nameHi: 'मॉडर्न हाउस और लक्ज़री विला',
    defaultDimensionsFt: '40 × 60 ft Plot',
    summary: 'Cantilevered slabs, travertine cladding, glass railings, and warm façade uplights.',
  },
  {
    id: 'ext_indian_duplex',
    segment: 'exterior',
    segmentLabel: 'Exterior & Architecture',
    name: 'Indian-Style House & Duplex',
    nameHi: 'भारतीय शैली घर और डुप्लेक्स',
    defaultDimensionsFt: '30 × 50 ft Plot',
    summary: 'Jaali screens, teak louvers, shaded sit-out verandah, car porch, and parapet lighting.',
  },
  {
    id: 'ext_bungalow_farmhouse',
    segment: 'exterior',
    segmentLabel: 'Exterior & Architecture',
    name: 'Bungalow & Farmhouse',
    nameHi: 'बंगला और फार्महाउस',
    defaultDimensionsFt: '60 × 90 ft Plot',
    summary: 'Pitched stone roof, wrap-around deck, courtyard pool, and natural timber pergolas.',
  },
  {
    id: 'ext_apartments_commercial',
    segment: 'exterior',
    segmentLabel: 'Exterior & Architecture',
    name: 'Apartments, Commercial & Office Buildings',
    nameHi: 'अपार्टमेंट और कमर्शियल बिल्डिंग',
    defaultDimensionsFt: '50 × 80 ft Elevation',
    summary: 'Curtain wall glazing, retail podium, basement driveway, and rhythmic balcony bays.',
  },
  {
    id: 'ext_industrial_hotel',
    segment: 'exterior',
    segmentLabel: 'Exterior & Architecture',
    name: 'Hotels, Complexes & Industrial Warehouses',
    nameHi: 'होटल, कॉम्प्लेक्स और वेयरहाउस',
    defaultDimensionsFt: '80 × 120 ft Site',
    summary: 'Grand porte-cochère entrance, louver sun-breakers, and functional loading/parking bays.',
  },

  // D. LANDSCAPE AND OUTDOOR DESIGN
  {
    id: 'land_front_backyard',
    segment: 'landscape',
    segmentLabel: 'Landscape & Outdoor',
    name: 'Front Garden & Backyard',
    nameHi: 'फ्रंट गार्डन और बैकयार्ड',
    defaultDimensionsFt: '25 × 40 ft Lawn',
    summary: 'Stepping stone pathways, native shade trees, lawn edging, and pergola lounge.',
  },
  {
    id: 'land_rooftop_terrace',
    segment: 'landscape',
    segmentLabel: 'Landscape & Outdoor',
    name: 'Rooftop & Terrace Garden',
    nameHi: 'रूफटॉप और टेरेस गार्डन',
    defaultDimensionsFt: '20 × 30 ft Deck',
    summary: 'Composite wood decking, planter boxes, outdoor bar, and weatherproof festoon lights.',
  },
  {
    id: 'land_pool_water',
    segment: 'landscape',
    segmentLabel: 'Landscape & Outdoor',
    name: 'Swimming Pool, Water Feature & Outdoor Dining',
    nameHi: 'स्विमिंग पूल, फाउंटेन और आउटडोर डाइनिंग',
    defaultDimensionsFt: '30 × 45 ft Courtyard',
    summary: 'Infinity edge pool deck, stone cascading fountain, outdoor BBQ kitchen, and palms.',
  },
];

export const INTERIOR_DESIGN_STYLES = [
  'Modern',
  'Minimalist',
  'Contemporary',
  'Luxury',
  'Classic',
  'Traditional Indian',
  'Scandinavian',
  'Industrial',
  'Rustic',
  'Bohemian',
  'Japandi',
  'Mediterranean',
  'Victorian',
  'Art Deco',
  'Futuristic',
  'Eco-friendly',
  'Sustainable',
] as const;

export interface FurnitureCatalogItem {
  id: string;
  name: string;
  category: 'Furniture' | 'Decoration' | 'Lighting';
  widthFt: number;
  depthFt: number;
  defaultColor: string;
  materialNote: string;
  planSymbol: 'sofa' | 'bed' | 'table' | 'chair' | 'wardrobe' | 'kitchen' | 'bath' | 'decor' | 'light';
}

export const FURNITURE_DECOR_LIBRARY: FurnitureCatalogItem[] = [
  { id: 'furn_l_sofa', name: 'L-Shape Modular Sofa', category: 'Furniture', widthFt: 9.0, depthFt: 6.0, defaultColor: '#334155', materialNote: 'Bouclé fabric & walnut plinth', planSymbol: 'sofa' },
  { id: 'furn_king_bed', name: 'King Platform Bed', category: 'Furniture', widthFt: 6.5, depthFt: 7.0, defaultColor: '#475569', materialNote: 'Teak frame & upholstered headboard', planSymbol: 'bed' },
  { id: 'furn_wardrobe', name: 'Sliding Glass Wardrobe', category: 'Furniture', widthFt: 7.0, depthFt: 2.0, defaultColor: '#1e293b', materialNote: 'Fluted bronze glass & aluminium', planSymbol: 'wardrobe' },
  { id: 'furn_dining_6', name: '6-Seater Marble Dining Set', category: 'Furniture', widthFt: 6.5, depthFt: 3.5, defaultColor: '#e2e8f0', materialNote: 'Statuario top & brass base', planSymbol: 'table' },
  { id: 'furn_kitchen_island', name: 'Kitchen Island & Hob Unit', category: 'Furniture', widthFt: 7.5, depthFt: 3.0, defaultColor: '#0f172a', materialNote: 'Quartz waterfall counter', planSymbol: 'kitchen' },
  { id: 'furn_office_desk', name: 'Executive Desk & Chair', category: 'Furniture', widthFt: 5.5, depthFt: 2.8, defaultColor: '#78350f', materialNote: 'Veneer oak & leather task chair', planSymbol: 'chair' },
  { id: 'furn_tv_unit', name: 'Floating TV & Console Shelf', category: 'Furniture', widthFt: 8.0, depthFt: 1.5, defaultColor: '#1f2937', materialNote: 'Fluted walnut & travertine ledge', planSymbol: 'wardrobe' },
  { id: 'furn_vanity_wc', name: 'Vanity Sink & Shower Partition', category: 'Furniture', widthFt: 5.0, depthFt: 2.5, defaultColor: '#cbd5e1', materialNote: 'Ceramic basin & toughened glass', planSymbol: 'bath' },
  { id: 'decor_rug', name: 'Hand-Tufted Wool Rug', category: 'Decoration', widthFt: 8.0, depthFt: 5.5, defaultColor: '#d6d3d1', materialNote: 'Low-pile geometric weave', planSymbol: 'decor' },
  { id: 'decor_plant', name: 'Fiddle Leaf Indoor Planter', category: 'Decoration', widthFt: 2.0, depthFt: 2.0, defaultColor: '#15803d', materialNote: 'Terrazzo pot & botanical specimen', planSymbol: 'decor' },
  { id: 'decor_chandelier', name: 'Architectural Brass Chandelier', category: 'Lighting', widthFt: 3.5, depthFt: 3.5, defaultColor: '#d4af37', materialNote: 'Warm 2700K LED ring diffuser', planSymbol: 'light' },
  { id: 'decor_wall_panel', name: 'Fluted Timber Wall Panelling', category: 'Decoration', widthFt: 6.0, depthFt: 0.4, defaultColor: '#92400e', materialNote: 'Acoustic oak slat cladding', planSymbol: 'decor' },
];

export interface ArchMaterialItem {
  id: string;
  name: string;
  group: 'Stone & Tile' | 'Wood & Wall' | 'Structural & Glass' | 'Textiles';
  finish: string;
  recommendedFor: string;
  swatchHex: string;
  accentHex: string;
}

export const ARCHITECTURAL_MATERIALS: ArchMaterialItem[] = [
  { id: 'mat_marble', name: 'Italian Statuario Marble', group: 'Stone & Tile', finish: 'Polished / Honed', recommendedFor: 'Living floors, kitchen islands, foyer walls', swatchHex: '#f8fafc', accentHex: '#94a3b8' },
  { id: 'mat_granite', name: 'Black Galaxy Granite', group: 'Stone & Tile', finish: 'Flamed / Mirror Gloss', recommendedFor: 'Kitchen countertops, stair treads, plinths', swatchHex: '#0f172a', accentHex: '#d4af37' },
  { id: 'mat_ceramic', name: 'Porcelain Ceramic Tiles', group: 'Stone & Tile', finish: 'Matte Anti-Skid / Gloss', recommendedFor: 'Bathrooms, balconies, commercial lobbies', swatchHex: '#e2e8f0', accentHex: '#64748b' },
  { id: 'mat_wood_floor', name: 'Engineered White Oak Flooring', group: 'Wood & Wall', finish: 'Brushed Matte UV', recommendedFor: 'Bedrooms, living rooms, boutique cafés', swatchHex: '#b48a60', accentHex: '#78350f' },
  { id: 'mat_laminate', name: 'Architectural Timber Laminate', group: 'Wood & Wall', finish: 'Suede Grain', recommendedFor: 'Wardrobes, modular kitchens, study desks', swatchHex: '#8c6239', accentHex: '#d6c3a5' },
  { id: 'mat_concrete', name: 'Exposed Architectural Concrete', group: 'Structural & Glass', finish: 'Raw Board-Formed Matte', recommendedFor: 'Industrial lofts, exterior façades, pillars', swatchHex: '#64748b', accentHex: '#334155' },
  { id: 'mat_glass', name: 'Double-Glazed Low-E Glass', group: 'Structural & Glass', finish: 'Clear / Fluted / Tinted', recommendedFor: 'Balconies, curtain walls, shower partitions', swatchHex: '#bae6fd', accentHex: '#0284c7' },
  { id: 'mat_natural_stone', name: 'Split-Face Sandstone & Travertine', group: 'Stone & Tile', finish: 'Tactile Natural Cleft', recommendedFor: 'Villa façades, boundary walls, water features', swatchHex: '#d6c5ab', accentHex: '#78716c' },
  { id: 'mat_wallpaper', name: 'Textured Linen Wallpaper', group: 'Wood & Wall', finish: 'Washable Vinyl Weave', recommendedFor: 'Master bed feature wall, dining accents', swatchHex: '#e7e5e4', accentHex: '#a8a29e' },
  { id: 'mat_paint', name: 'Low-VOC Velvet Matte Paint', group: 'Wood & Wall', finish: 'Washable Eggshell Matte', recommendedFor: 'Interior ceilings and feature walls', swatchHex: '#f5f4ff', accentHex: '#0e7490' },
  { id: 'mat_metal', name: 'Brushed Champagne Brass & Steel', group: 'Structural & Glass', finish: 'Anodized / PVD Brushed', recommendedFor: 'Gate trims, door frames, chandeliers, legs', swatchHex: '#c8a45c', accentHex: '#1e293b' },
  { id: 'mat_brick', name: 'Wire-Cut Terracotta Brick', group: 'Structural & Glass', finish: 'Natural Kiln Matte', recommendedFor: 'Cafés, farmhouse exteriors, jaali walls', swatchHex: '#9a3412', accentHex: '#fed7aa' },
  { id: 'mat_lime_plaster', name: 'Microcement & Lime Texture Plaster', group: 'Wood & Wall', finish: 'Hand-Troweled Mineral', recommendedFor: 'Japandi & Mediterranean seamless walls', swatchHex: '#cbd5e1', accentHex: '#475569' },
  { id: 'mat_fabric', name: 'Bouclé & Heavy Linen Drapery', group: 'Textiles', finish: 'Soft Tactile Weave', recommendedFor: 'Sofas, headboards, motorized curtains', swatchHex: '#f1f5f9', accentHex: '#0f766e' },
  { id: 'mat_leather', name: 'Full-Grain Saddle Leather', group: 'Textiles', finish: 'Semi-Aniline Matte', recommendedFor: 'Study lounge chairs, bar stools, handles', swatchHex: '#451a03', accentHex: '#d97706' },
];

export const ARCHITECTURAL_PALETTES = [
  { name: 'Electric Azure & Champagne', primary: '#11152B', secondary: '#0EA5E9', accent: '#D4AF37', neutral: '#F8FAFC' },
  { name: 'Teal Sanctuary & Travertine', primary: '#0F766E', secondary: '#E7E5E4', accent: '#B48A60', neutral: '#FFFFFF' },
  { name: 'Indian Heritage Teak & Sandstone', primary: '#78350F', secondary: '#F5EFE6', accent: '#C8A45C', neutral: '#1E293B' },
  { name: 'Japandi Ash & Charcoal', primary: '#D6D3D1', secondary: '#334155', accent: '#15803D', neutral: '#FAFAF9' },
];

export interface ArchPlanTier {
  id: 'free' | 'basic' | 'pro' | 'enterprise';
  name: string;
  audience: string;
  summary: string;
  features: string[];
  billingNote: string;
}

export const ARCH_CONFIGURABLE_PLANS: ArchPlanTier[] = [
  {
    id: 'free',
    name: 'Free Studio',
    audience: 'Homeowners & Beginners',
    summary: 'Basic AI concepts · Standard 2D floor planner · Limited saved projects',
    features: [
      'Basic AI Interior & Exterior visual concepts',
      'Browser 2D Floor Planner (walls, doors, furniture, PNG export)',
      'Furniture & Material reference library access',
      'Reuse M2M AI free daily AI credits',
    ],
    billingNote: 'Free tier · AI credits controlled per plan rules',
  },
  {
    id: 'basic',
    name: 'Basic Designer',
    audience: 'Boutique Stylists & Shop Owners',
    summary: 'Higher AI credits · More saved projects · JPG & PDF floor plan sheets',
    features: [
      'Expanded daily AI interior & exterior redesigns',
      'Room photo before-and-after generation history',
      'Expanded Furniture, Lighting & Material swatches',
      'Client-ready PDF floor plan & mood board exports',
    ],
    billingNote: 'Monthly / Annual · Pricing controlled in M2M Admin Billing',
  },
  {
    id: 'pro',
    name: 'Pro Architect',
    audience: 'Interior Designers & Architects',
    summary: 'Full 2D suite · Client portfolio exports · Upcoming Stage 6 Three.js 3D',
    features: [
      'Priority AI interior, exterior & façade generation credits',
      'Full 2D Floor Planner with multi-unit CAD-style callouts',
      'Client Project Vault & Presentation PDF generator',
      'Early access to Stage 6 Three.js 3D walkthrough workspace',
    ],
    billingNote: 'Monthly / Annual · Configurable regional INR / USD pricing',
  },
  {
    id: 'enterprise',
    name: 'Ultimate Firm',
    audience: 'Builders, Agencies & Real Estate',
    summary: 'Highest credit pools · Large asset storage · Priority processing',
    features: [
      'Highest verified AI generation & storage quota pool',
      'Multi-project client tracking & revision history',
      'White-label presentation PDF proposals',
      'Team sharing controls (upcoming Stage 8/9)',
    ],
    billingNote: 'Custom / Enterprise · Configurable via M2M Billing',
  },
];

export interface SavedArchDesign {
  id: string;
  title: string;
  type: 'interior_ai' | 'exterior_ai' | 'floor_plan_2d';
  categoryName: string;
  styleName: string;
  dimensionsText: string;
  promptText?: string;
  imageDataUrl?: string;
  beforeImageDataUrl?: string;
  updatedAtIso: string;
}

export interface SavedArchProject {
  id: string;
  name: string;
  category: string;
  clientName: string;
  location: string;
  dimensions: string;
  status: 'Concept' | 'In Review' | 'Proposal Ready';
  notes: string;
  designIds: string[];
  updatedAtIso: string;
}
