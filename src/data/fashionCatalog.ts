export type FashionNavTab =
  | 'home'
  | 'ai_designer'
  | 'studio_2d'
  | 'studio_3d'
  | 'pattern_maker'
  | 'fabric_library'
  | 'academy'
  | 'collections'
  | 'account';

export type FashionSegmentId = 'mens' | 'womens' | 'other';

export interface FashionCategoryItem {
  id: string;
  segment: FashionSegmentId;
  segmentLabel: string;
  name: string;
  nameHi: string;
  summary: string;
  defaultFabricId: string;
  defaultStyle: string;
  garmentBaseShape: 'top' | 'dress' | 'bottom' | 'outerwear' | 'ethnic' | 'footwear' | 'accessory';
}

export const FASHION_CATEGORIES: FashionCategoryItem[] = [
  // MEN'S FASHION (7)
  {
    id: 'mens_tees_shirts',
    segment: 'mens',
    segmentLabel: "Men's Fashion",
    name: 'T-Shirts & Shirts',
    nameHi: 'टी-शर्ट और शर्ट',
    summary: 'Crewneck tees, Cuban collars, Oxford button-downs, and structured overshirts.',
    defaultFabricId: 'cotton',
    defaultStyle: 'Minimalist Tailored',
    garmentBaseShape: 'top',
  },
  {
    id: 'mens_jeans_trousers',
    segment: 'mens',
    segmentLabel: "Men's Fashion",
    name: 'Jeans & Trousers',
    nameHi: 'जींस और ट्राउज़र',
    summary: 'Selvedge denim, pleated wool trousers, cargo silhouettes, and relaxed chinos.',
    defaultFabricId: 'denim',
    defaultStyle: 'Urban Contemporary',
    garmentBaseShape: 'bottom',
  },
  {
    id: 'mens_suits_blazers',
    segment: 'mens',
    segmentLabel: "Men's Fashion",
    name: 'Suits & Blazers',
    nameHi: 'सूट और ब्लेज़र',
    summary: 'Double-breasted tuxedo cuts, peak-lapel blazers, and structured formal suiting.',
    defaultFabricId: 'wool',
    defaultStyle: 'Savile Bespoke',
    garmentBaseShape: 'outerwear',
  },
  {
    id: 'mens_jackets_hoodies',
    segment: 'mens',
    segmentLabel: "Men's Fashion",
    name: 'Jackets & Hoodies',
    nameHi: 'जैकेट और हुडी',
    summary: 'Boxy heavyweight hoodies, moto leather jackets, and technical bombers.',
    defaultFabricId: 'leather',
    defaultStyle: 'Futuristic Streetwear',
    garmentBaseShape: 'outerwear',
  },
  {
    id: 'mens_indian_wear',
    segment: 'mens',
    segmentLabel: "Men's Fashion",
    name: 'Traditional Indian Wear',
    nameHi: 'पारंपरिक भारतीय परिधान',
    summary: 'Bandhgala achkans, embroidered kurtas, Nehru jackets, and dhoti drapes.',
    defaultFabricId: 'silk',
    defaultStyle: 'Royal Heritage',
    garmentBaseShape: 'ethnic',
  },
  {
    id: 'mens_wedding_party',
    segment: 'mens',
    segmentLabel: "Men's Fashion",
    name: 'Wedding & Party Wear',
    nameHi: 'शादी और पार्टी वियर',
    summary: 'Zari-detailed sherwanis, velvet dinner jackets, and metallic-accent eveningwear.',
    defaultFabricId: 'velvet',
    defaultStyle: 'Couture Festive',
    garmentBaseShape: 'ethnic',
  },
  {
    id: 'mens_sportswear',
    segment: 'mens',
    segmentLabel: "Men's Fashion",
    name: 'Sportswear',
    nameHi: 'स्पोर्ट्सवियर',
    summary: 'Breathable compression tops, ergonomic track pants, and performance shells.',
    defaultFabricId: 'polyester',
    defaultStyle: 'Technical Athletic',
    garmentBaseShape: 'top',
  },

  // WOMEN'S FASHION (7)
  {
    id: 'womens_dresses_gowns',
    segment: 'womens',
    segmentLabel: "Women's Fashion",
    name: 'Dresses & Gowns',
    nameHi: 'ड्रेस और गाउन',
    summary: 'Bias-cut evening gowns, A-line midi silhouettes, and draped cocktail dresses.',
    defaultFabricId: 'satin',
    defaultStyle: 'Editorial Luxury',
    garmentBaseShape: 'dress',
  },
  {
    id: 'womens_sarees_lehengas',
    segment: 'womens',
    segmentLabel: "Women's Fashion",
    name: 'Sarees & Lehengas',
    nameHi: 'साड़ी और लहंगा',
    summary: 'Bridal zardozi lehengas, organza concept sarees, and sculpted choli blouses.',
    defaultFabricId: 'silk',
    defaultStyle: 'Modern Indian Bridal',
    garmentBaseShape: 'ethnic',
  },
  {
    id: 'womens_kurtis_suits',
    segment: 'womens',
    segmentLabel: "Women's Fashion",
    name: 'Kurtis & Salwar Suits',
    nameHi: 'कुर्ती और सलवार सूट',
    summary: 'Anarkali flares, straight chanderi kurtis, sharara sets, and dupatta pairings.',
    defaultFabricId: 'georgette',
    defaultStyle: 'Contemporary Ethnic',
    garmentBaseShape: 'ethnic',
  },
  {
    id: 'womens_tops_skirts',
    segment: 'womens',
    segmentLabel: "Women's Fashion",
    name: 'Tops & Skirts',
    nameHi: 'टॉप और स्कर्ट',
    summary: 'Corset bodices, tiered chiffon skirts, wrap blouses, and pleated midis.',
    defaultFabricId: 'chiffon',
    defaultStyle: 'Chic Studio',
    garmentBaseShape: 'top',
  },
  {
    id: 'womens_jeans_trousers',
    segment: 'womens',
    segmentLabel: "Women's Fashion",
    name: 'Jeans & Trousers',
    nameHi: 'जींस और ट्राउज़र',
    summary: 'High-waist wide-leg trousers, flared denim, and tailored cigarette pants.',
    defaultFabricId: 'denim',
    defaultStyle: 'Modern Classic',
    garmentBaseShape: 'bottom',
  },
  {
    id: 'womens_jackets_coats',
    segment: 'womens',
    segmentLabel: "Women's Fashion",
    name: 'Jackets & Coats',
    nameHi: 'जैकेट और कोट',
    summary: 'Belted trench coats, cropped tweed jackets, and sculptural wool overcoats.',
    defaultFabricId: 'wool',
    defaultStyle: 'Runway Tailored',
    garmentBaseShape: 'outerwear',
  },
  {
    id: 'womens_wedding_luxury',
    segment: 'womens',
    segmentLabel: "Women's Fashion",
    name: 'Wedding & Luxury Wear',
    nameHi: 'वेडिंग और लक्ज़री वियर',
    summary: 'Couture bridal silhouettes, sheer net overlays, and crystal-beaded capes.',
    defaultFabricId: 'organza',
    defaultStyle: 'Haute Couture',
    garmentBaseShape: 'dress',
  },

  // OTHER FASHION (6)
  {
    id: 'other_childrens',
    segment: 'other',
    segmentLabel: 'Other Fashion',
    name: "Children's Clothing",
    nameHi: 'बच्चों के कपड़े',
    summary: 'Soft breathable playwear, festive kids sets, and comfort-first dresses.',
    defaultFabricId: 'cotton',
    defaultStyle: 'Comfort Craft',
    garmentBaseShape: 'top',
  },
  {
    id: 'other_shoes_sneakers',
    segment: 'other',
    segmentLabel: 'Other Fashion',
    name: 'Shoes & Sneakers',
    nameHi: 'जूते और स्नीकर्स',
    summary: 'Sculpted sole sneakers, Oxford dress shoes, and panelled street runners.',
    defaultFabricId: 'leather',
    defaultStyle: 'Footwear Concept',
    garmentBaseShape: 'footwear',
  },
  {
    id: 'other_sandals_boots',
    segment: 'other',
    segmentLabel: 'Other Fashion',
    name: 'Sandals & Boots',
    nameHi: 'सैंडल और बूट्स',
    summary: 'Chelsea leather boots, strappy evening heels, and handcrafted kolhapuri flats.',
    defaultFabricId: 'leather',
    defaultStyle: 'Artisanal Footwear',
    garmentBaseShape: 'footwear',
  },
  {
    id: 'other_handbags_purses',
    segment: 'other',
    segmentLabel: 'Other Fashion',
    name: 'Handbags & Purses',
    nameHi: 'हैंडबैग और पर्स',
    summary: 'Structured totes, embroidered potli clutches, and metallic hardware crossbodies.',
    defaultFabricId: 'leather',
    defaultStyle: 'Luxury Leathercraft',
    garmentBaseShape: 'accessory',
  },
  {
    id: 'other_jewellery',
    segment: 'other',
    segmentLabel: 'Other Fashion',
    name: 'Jewellery',
    nameHi: 'आभूषण (ज्वेलरी)',
    summary: 'Sculptural chokers, kundan bridal sets, layered chains, and statement earrings.',
    defaultFabricId: 'satin',
    defaultStyle: 'Fine Adornment',
    garmentBaseShape: 'accessory',
  },
  {
    id: 'other_accessories',
    segment: 'other',
    segmentLabel: 'Other Fashion',
    name: 'Belts, Hats & Accessories',
    nameHi: 'बेल्ट, टोपी और एक्सेसरीज़',
    summary: 'Buckle waist belts, structured fedoras, silk scarves, and signature eyewear frames.',
    defaultFabricId: 'linen',
    defaultStyle: 'Studio Finishing',
    garmentBaseShape: 'accessory',
  },
];

export interface FabricItem {
  id: string;
  name: string;
  nameHi: string;
  category: 'Natural' | 'Luxury & Evening' | 'Structured' | 'Sheer & Festive' | 'Technical';
  gsmRange: string;
  drape: string;
  bestFor: string;
  weavePattern: 'plain' | 'twill' | 'satin' | 'pile' | 'mesh' | 'grain';
  defaultHex: string;
  accentHex: string;
  careNote: string;
}

export const FABRIC_LIBRARY_ITEMS: FabricItem[] = [
  {
    id: 'cotton',
    name: 'Cotton',
    nameHi: 'सूती (कॉटन)',
    category: 'Natural',
    gsmRange: '120–240 GSM',
    drape: 'Crisp & breathable',
    bestFor: 'Shirts, tees, kurtis, summer dresses, kidswear',
    weavePattern: 'plain',
    defaultHex: '#f1f5f9',
    accentHex: '#cbd5e1',
    careNote: 'Machine washable; pre-shrink before pattern cutting.',
  },
  {
    id: 'denim',
    name: 'Denim',
    nameHi: 'डेनिम',
    category: 'Structured',
    gsmRange: '280–460 GSM',
    drape: 'Rigid & structured',
    bestFor: 'Jeans, trucker jackets, utility skirts',
    weavePattern: 'twill',
    defaultHex: '#1e3a5f',
    accentHex: '#64748b',
    careNote: 'Cold wash inside out; diagonal 3x1 twill seam reinforcement.',
  },
  {
    id: 'silk',
    name: 'Silk',
    nameHi: 'रेशम (सिल्क)',
    category: 'Luxury & Evening',
    gsmRange: '60–160 GSM',
    drape: 'Fluid & lustrous',
    bestFor: 'Sarees, achkans, evening blouses, scarves',
    weavePattern: 'satin',
    defaultHex: '#7c2d12',
    accentHex: '#fbbf24',
    careNote: 'Dry clean recommended; use fine microtex needles.',
  },
  {
    id: 'satin',
    name: 'Satin',
    nameHi: 'साटन',
    category: 'Luxury & Evening',
    gsmRange: '90–190 GSM',
    drape: 'Liquid glossy fall',
    bestFor: 'Bias-cut gowns, bridal linings, lapels',
    weavePattern: 'satin',
    defaultHex: '#4c1d95',
    accentHex: '#c4b5fd',
    careNote: 'Low heat steam only; prevent snagging during pinning.',
  },
  {
    id: 'wool',
    name: 'Wool',
    nameHi: 'ऊन (वूल)',
    category: 'Structured',
    gsmRange: '240–520 GSM',
    drape: 'Tailored & insulating',
    bestFor: 'Suits, blazers, winter overcoats, pleated trousers',
    weavePattern: 'twill',
    defaultHex: '#1e293b',
    accentHex: '#94a3b8',
    careNote: 'Dry clean; canvas interlining preserves lapel roll.',
  },
  {
    id: 'linen',
    name: 'Linen',
    nameHi: 'लिनन',
    category: 'Natural',
    gsmRange: '130–230 GSM',
    drape: 'Relaxed & airy',
    bestFor: 'Resort shirts, relaxed suits, summer hats',
    weavePattern: 'plain',
    defaultHex: '#e7e5e4',
    accentHex: '#a8a29e',
    careNote: 'Gentle wash; natural slub texture softens with wear.',
  },
  {
    id: 'leather',
    name: 'Leather',
    nameHi: 'चमड़ा (लेदर)',
    category: 'Structured',
    gsmRange: '0.8–1.6 mm',
    drape: 'Architectural hold',
    bestFor: 'Jackets, sneakers, boots, handbags, belts',
    weavePattern: 'grain',
    defaultHex: '#18181b',
    accentHex: '#71717a',
    careNote: 'Use Teflon presser foot and leather glue instead of pins.',
  },
  {
    id: 'polyester',
    name: 'Polyester',
    nameHi: 'पॉलिएस्टर',
    category: 'Technical',
    gsmRange: '110–260 GSM',
    drape: 'Resilient & moisture-wicking',
    bestFor: 'Sportswear, pleated skirts, performance outerwear',
    weavePattern: 'plain',
    defaultHex: '#0f172a',
    accentHex: '#38bdf8',
    careNote: 'Low iron; resists creasing and holds sublimation prints.',
  },
  {
    id: 'velvet',
    name: 'Velvet',
    nameHi: 'मखमल (वेलवेट)',
    category: 'Luxury & Evening',
    gsmRange: '240–380 GSM',
    drape: 'Plush & light-absorbing',
    bestFor: 'Wedding sherwanis, winter lehengas, dinner blazers',
    weavePattern: 'pile',
    defaultHex: '#3b0764',
    accentHex: '#e879f9',
    careNote: 'Cut all pattern pieces in one nap direction.',
  },
  {
    id: 'chiffon',
    name: 'Chiffon',
    nameHi: 'शिफॉन',
    category: 'Sheer & Festive',
    gsmRange: '35–75 GSM',
    drape: 'Weightless & floating',
    bestFor: 'Dupattas, layered skirts, draped sleeves',
    weavePattern: 'mesh',
    defaultHex: '#fda4af',
    accentHex: '#ffe4e6',
    careNote: 'French seams and tissue-paper cutting stabilization.',
  },
  {
    id: 'georgette',
    name: 'Georgette',
    nameHi: 'जॉर्जेट',
    category: 'Sheer & Festive',
    gsmRange: '60–115 GSM',
    drape: 'Springy & matte crepe',
    bestFor: 'Sarees, flowing kurtis, ruffled gowns',
    weavePattern: 'plain',
    defaultHex: '#9f1239',
    accentHex: '#fb7185',
    careNote: 'Rolled hems keep edge drape clean without bulk.',
  },
  {
    id: 'net',
    name: 'Net',
    nameHi: 'नेट (जालीदार)',
    category: 'Sheer & Festive',
    gsmRange: '25–90 GSM',
    drape: 'Sheer structural mesh',
    bestFor: 'Bridal veils, embroidered overlays, voluminous flares',
    weavePattern: 'mesh',
    defaultHex: '#f8fafc',
    accentHex: '#cbd5e1',
    careNote: 'Support heavy beadwork with an inner satin/taffeta base.',
  },
  {
    id: 'organza',
    name: 'Organza',
    nameHi: 'ऑर्गेंज़ा',
    category: 'Sheer & Festive',
    gsmRange: '30–70 GSM',
    drape: 'Sheer with crisp volume',
    bestFor: 'Sculptural ruffles, modern sarees, couture collars',
    weavePattern: 'mesh',
    defaultHex: '#ddd6fe',
    accentHex: '#8b5cf6',
    careNote: 'Delicate pressing with silk cloth barrier.',
  },
];

export interface AcademyLesson {
  id: string;
  level: 1 | 2 | 3;
  levelLabel: string;
  levelLabelHi: string;
  title: string;
  titleHi: string;
  durationMin: number;
  summary: string;
  summaryHi: string;
  steps: string[];
  stepsHi: string[];
  practiceTask: string;
  practiceTaskHi: string;
}

export interface AcademyQuizQuestion {
  id: string;
  level: 1 | 2 | 3;
  question: string;
  questionHi: string;
  options: string[];
  optionsHi: string[];
  correctIndex: number;
  explanation: string;
  explanationHi: string;
}

export const FASHION_ACADEMY_LESSONS: AcademyLesson[] = [
  // LEVEL 1: Beginner (5 topics)
  {
    id: 'l1_intro',
    level: 1,
    levelLabel: 'Level 1: Beginner',
    levelLabelHi: 'स्तर 1: शुरुआती',
    title: 'Fashion Designing Introduction',
    titleHi: 'फैशन डिजाइनिंग परिचय',
    durationMin: 12,
    summary: 'Understand silhouettes, seasonal calendars, design briefs, and original concept creation.',
    summaryHi: 'सिलुएट, सीजनल कलेक्शन, डिज़ाइन ब्रीफ और मौलिक विचार बनाना सीखें।',
    steps: [
      'Define wearer, occasion, climate, and budget before sketching.',
      'Study silhouette balance (A-line, tailored, oversized, draped).',
      'Translate inspiration photos into original seams and proportions without copying brands.',
    ],
    stepsHi: [
      'स्केच शुरू करने से पहले पहनने वाले, अवसर, मौसम और बजट को तय करें।',
      'सिलुएट संतुलन (ए-लाइन, टेलर्ड, ओवरसाइज़्ड, ड्रेप्ड) को समझें।',
      'किसी ब्रांड की नकल किए बिना प्रेरणा से मौलिक कट और अनुपात तैयार करें।',
    ],
    practiceTask: 'Pick 1 Men’s or Women’s category and write a 3-line occasion & fabric brief.',
    practiceTaskHi: 'पुरुष या महिला वर्ग से 1 परिधान चुनकर 3 पंक्तियों का डिज़ाइन ब्रीफ लिखें।',
  },
  {
    id: 'l1_drawing',
    level: 1,
    levelLabel: 'Level 1: Beginner',
    levelLabelHi: 'स्तर 1: शुरुआती',
    title: 'Drawing Basics & Line Control',
    titleHi: 'ड्राइंग बेसिक्स और लाइन कंट्रोल',
    durationMin: 15,
    summary: 'Master garment fold curves, symmetry axes, and seam thickness hierarchy.',
    summaryHi: 'कपड़े की सिलवटें, सेंटर लाइन संतुलन और सीम लाइन की मोटाई का अभ्यास करें।',
    steps: [
      'Draw a vertical center-front axis before placing necklines and hems.',
      'Use heavier line weight for outer garment contours and lighter dashed lines for topstitching.',
      'Practice S-curves to represent natural drape around elbows and waistbands.',
    ],
    stepsHi: [
      'नेकलाइन और हेम बनाने से पहले सीधी सेंटर-फ्रंट लाइन खींचें।',
      'बाहरी किनारों के लिए गहरी लाइन और सिलाई के लिए हल्की डैश लाइन उपयोग करें।',
      'कमर और बांहों के पास कपड़े की प्राकृतिक लचक दिखाने के लिए S-कर्व बनाएं।',
    ],
    practiceTask: 'Open the 2D Design Studio and sketch a symmetrical front bodice using center guidelines.',
    practiceTaskHi: '2D डिज़ाइन स्टूडियो खोलें और सेंटर गाइड की मदद से फ्रंट बॉडीज़ स्केच करें।',
  },
  {
    id: 'l1_proportions',
    level: 1,
    levelLabel: 'Level 1: Beginner',
    levelLabelHi: 'स्तर 1: शुरुआती',
    title: 'Human Body Proportions (Croquis)',
    titleHi: 'मानव शरीर अनुपात (क्रोकी)',
    durationMin: 18,
    summary: 'Learn standard 8-head technical proportions and 9-head fashion croquis landmarks.',
    summaryHi: 'स्टैंडर्ड 8-हेड और 9-हेड फैशन क्रोकी अनुपात के मुख्य बिंदु समझें।',
    steps: [
      'Map shoulder line at head 1.5, bust/chest at 2.2, natural waist at 3.0, and hip at 4.0.',
      'Align elbow joints with the natural waistline for natural arm poses.',
      'Keep technical flat sketches true to real garment measurements rather than elongated poses.',
    ],
    stepsHi: [
      'कंधे 1.5 हेड पर, चेस्ट 2.2 पर, कमर 3.0 पर और हिप 4.0 हेड पर चिह्नित करें।',
      'हाथों की कोहनी को प्राकृतिक कमर रेखा के समानांतर रखें।',
      'टेक्निकल फ्लैट स्केच में वास्तविक माप का ध्यान रखें।',
    ],
    practiceTask: 'Test Chest, Waist, and Hip ratios inside the Pattern Maker in cm and inches.',
    practiceTaskHi: 'पैटर्न मेकर में सेमी और इंच में चेस्ट, वेस्ट और हिप अनुपात जांचें।',
  },
  {
    id: 'l1_sketches',
    level: 1,
    levelLabel: 'Level 1: Beginner',
    levelLabelHi: 'स्तर 1: शुरुआती',
    title: 'Clothing Sketches & Details',
    titleHi: 'परिधान स्केच और विवरण',
    durationMin: 14,
    summary: 'Represent collars, pockets, pleats, buttons, and embroidery placements clearly.',
    summaryHi: 'कॉलर, पॉकेट, प्लीट्स, बटन और कढ़ाई की जगह को स्पष्ट रूप से दर्शाएं।',
    steps: [
      'Always sketch both Front and Back views so tailors see closures and back darts.',
      'Label pocket dimensions, button spacing, and zipper lengths clearly.',
    ],
    stepsHi: [
      'हमेशा फ्रंट और बैक दोनों व्यू बनाएं ताकि ज़िप, बटन और डार्ट स्पष्ट दिखें।',
      'पॉकेट साइज, बटन दूरी और ज़िप की लंबाई साफ लिखें।',
    ],
    practiceTask: 'Add buttons, zipper, and text callouts to a design in the 2D Design Studio.',
    practiceTaskHi: '2D स्टूडियो में एक डिज़ाइन पर बटन, ज़िप और लेबल जोड़ें।',
  },
  {
    id: 'l1_colour',
    level: 1,
    levelLabel: 'Level 1: Beginner',
    levelLabelHi: 'स्तर 1: शुरुआती',
    title: 'Colour Theory for Apparel',
    titleHi: 'परिधानों के लिए रंग सिद्धांत',
    durationMin: 12,
    summary: 'Apply the 60-30-10 apparel palette rule across base fabric, trims, and embroidery accents.',
    summaryHi: 'बेस फैब्रिक, ट्रिम और कढ़ाई में 60-30-10 रंग नियम का उपयोग सीखें।',
    steps: [
      'Use 60% primary body shade, 30% secondary panel or lining, and 10% metallic/contrast accent.',
      'Verify dye contrast under warm indoor lighting vs cool daylight.',
    ],
    stepsHi: [
      '60% मुख्य रंग, 30% सेकेंडरी पैनल या लाइनिंग, और 10% कढ़ाई/एक्सेसरी रंग रखें।',
      'दिन की रोशनी और इंडोर लाइट दोनों में रंगों का तालमेल परखें।',
    ],
    practiceTask: 'Build a 3-color palette in My Collections and save a seasonal theme.',
    practiceTaskHi: 'माई कलेक्शन्स में 3 रंगों की थीम बनाएं और सेव करें।',
  },

  // LEVEL 2: Intermediate (5 topics)
  {
    id: 'l2_mens',
    level: 2,
    levelLabel: 'Level 2: Intermediate',
    levelLabelHi: 'स्तर 2: मध्यम',
    title: "Men's Fashion Designing",
    titleHi: 'पुरुष फैशन डिजाइनिंग',
    durationMin: 20,
    summary: 'Master shoulder pitch, chest canvas structure, bandhgala collars, and trouser drape.',
    summaryHi: 'कंधे की फिटिंग, ब्लेज़र लैपल, बंदगला कॉलर और ट्राउज़र ड्रेप में दक्षता प्राप्त करें।',
    steps: [
      'Balance chest ease (8–12 cm in jackets, 4–6 cm in slim shirts) with armhole mobility.',
      'Pair rigid worsted wool or raw silk with structured shoulder pads.',
    ],
    stepsHi: [
      'जैकेट में 8–12 सेमी और शर्ट में 4–6 सेमी ईज़ के साथ आर्महोल आराम संतुलित करें।',
      'बंदगला और सूट के लिए रॉ सिल्क या ऊनी कपड़े के साथ मजबूत कैनवास लगाएं।',
    ],
    practiceTask: 'Design a black men’s bandhgala or tuxedo with gold trim in the AI or 2D Studio.',
    practiceTaskHi: 'AI या 2D स्टूडियो में गोल्डन कढ़ाई वाला ब्लैक मेंस सूट या बंदगला डिजाइन करें।',
  },
  {
    id: 'l2_womens',
    level: 2,
    levelLabel: 'Level 2: Intermediate',
    levelLabelHi: 'स्तर 2: मध्यम',
    title: "Women's Fashion Designing",
    titleHi: 'महिला फैशन डिजाइनिंग',
    durationMin: 22,
    summary: 'Shape bust darts, princess seams, flared kalidar lehengas, and bias evening drapes.',
    summaryHi: 'बस्ट डार्ट, प्रिंसेस सीम, कलीदार लहंगा और बायस-कट गाउन बनाना सीखें।',
    steps: [
      'Use princess seams or bust darts to contour flat woven fabrics around curves.',
      'Calculate kali panel widths cleanly from waist circumference divided by panel count.',
    ],
    stepsHi: [
      'सपाट कपड़े को सही आकार देने के लिए बस्ट डार्ट या प्रिंसेस सीम का उपयोग करें।',
      'कलीदार लहंगे के लिए कमर की गोलाई को कलियों की संख्या से भाग देकर चौड़ाई निकालें।',
    ],
    practiceTask: 'Preview Silk vs Organza drapes on the women’s form in the 3D Preview tab.',
    practiceTaskHi: '3D प्रीव्यू टैब में महिला मॉडल पर सिल्क और ऑर्गेंज़ा का अंतर देखें।',
  },
  {
    id: 'l2_fabric',
    level: 2,
    levelLabel: 'Level 2: Intermediate',
    levelLabelHi: 'स्तर 2: मध्यम',
    title: 'Fabric Knowledge & GSM Selection',
    titleHi: 'फैब्रिक ज्ञान और GSM चयन',
    durationMin: 16,
    summary: 'Match GSM weight, warp/weft grainline, and shrink rates to garment construction.',
    summaryHi: 'GSM वजन, ग्रेनलाइन और सिकुड़न के अनुसार सही कपड़े का चुनाव करना सीखें।',
    steps: [
      'Select light 35–80 GSM (Chiffon, Organza) for flowy layers and 260+ GSM (Denim, Wool) for structure.',
      'Always align main garment pieces along the straight lengthwise grain.',
    ],
    stepsHi: [
      'हल्के ड्रेप के लिए 35–80 GSM (शिफॉन, ऑर्गेंज़ा) और स्ट्रक्चर के लिए 260+ GSM चुनें।',
      'पैटर्न पीस हमेशा कपड़े की सीधी ग्रेनलाइन (सेल्वाज के समानांतर) पर रखें।',
    ],
    practiceTask: 'Bookmark 3 fabrics in the Fabric Library for a bridal or streetwear capsule.',
    practiceTaskHi: 'फैब्रिक लाइब्रेरी में किसी कलेक्शन के लिए 3 पसंदीदा कपड़े सेव करें।',
  },
  {
    id: 'l2_construction',
    level: 2,
    levelLabel: 'Level 2: Intermediate',
    levelLabelHi: 'स्तर 2: मध्यम',
    title: 'Garment Construction & Seam Finishes',
    titleHi: 'परिधान निर्माण और सिलाई फिनिश',
    durationMin: 18,
    summary: 'Choose French seams, flat-felled denim seams, facings, and concealed zippers.',
    summaryHi: 'फ्रेंच सीम, फ्लैट-फेल्ड डेनिम सिलाई, फेसिंग और छिपी ज़िप लगाना सीखें।',
    steps: [
      'Use French seams on sheer chiffon/organza so no raw threads show inside.',
      'Use double-needle flat-felled seams on denim jeans and outerwear stress zones.',
    ],
    stepsHi: [
      'शिफॉन और ऑर्गेंज़ा जैसे पारदर्शी कपड़ों में फ्रेंच सीम का उपयोग करें।',
      'डेनिम और जैकेट के मज़बूत जोड़ों के लिए फ्लैट-फेल्ड सिलाई करें।',
    ],
    practiceTask: 'Adjust seam allowance from 1.0 cm to 1.5 cm inside the Pattern Maker.',
    practiceTaskHi: 'पैटर्न मेकर में सीम अलाउंस को 1.0 सेमी से 1.5 सेमी पर जांचें।',
  },
  {
    id: 'l2_illustration',
    level: 2,
    levelLabel: 'Level 2: Intermediate',
    levelLabelHi: 'स्तर 2: मध्यम',
    title: 'Fashion Illustration & Rendering',
    titleHi: 'फैशन इलस्ट्रेशन और टेक्सचर रेंडरिंग',
    durationMin: 20,
    summary: 'Render velvet depth, metallic zari highlights, and denim washes digitally.',
    summaryHi: 'डिजिटल कैनवास पर वेलवेट गहराई, ज़री चमक और डेनिम टेक्सचर उभारना सीखें।',
    steps: [
      'Paint midtone fabric first, then glaze shadows in folds and crisp rim highlights.',
      'Use fine dotted strokes to indicate beadwork, sequins, or zardozi.',
    ],
    stepsHi: [
      'पहले मिडटोन बेस रंग भरें, फिर सिलवटों में शेड और किनारों पर हल्की चमक दें।',
      'ज़रदोज़ी और मोती के काम को दिखाने के लिए बारीक डॉटेड ब्रश उपयोग करें।',
    ],
    practiceTask: 'Export a rendered PNG and PDF spec sheet from the 2D Design Studio.',
    practiceTaskHi: '2D डिज़ाइन स्टूडियो से अपना इलस्ट्रेशन PNG और PDF में एक्सपोर्ट करें।',
  },

  // LEVEL 3: Professional (6 topics)
  {
    id: 'l3_flats',
    level: 3,
    levelLabel: 'Level 3: Professional',
    levelLabelHi: 'स्तर 3: प्रोफेशनल',
    title: '2D Technical Drawings (Tech Packs)',
    titleHi: '2D टेक्निकल ड्रॉइंग (टेक पैक)',
    durationMin: 24,
    summary: 'Build factory-ready black-and-white technical flats with POM callouts and BOM tables.',
    summaryHi: 'फैक्ट्री प्रोडक्शन के लिए पॉइंट-ऑफ़-मेज़र (POM) कॉलआउट के साथ फ्लैट ड्रॉइंग बनाएं।',
    steps: [
      'Eliminate shading and pose distortion; draw strict symmetrical production flats.',
      'Include stitch type codes (single needle, 4-thread overlock) and trim specs.',
    ],
    stepsHi: [
      'शेडिंग हटाकर बिल्कुल सटीक और सममित टेक्निकल फ्लैट तैयार करें।',
      'सिलाई कोड, बटन, ज़िप और फैब्रिक वज़न की स्पष्ट सूची जोड़ें।',
    ],
    practiceTask: 'Create a front + back flat with text callouts and download the PDF spec.',
    practiceTaskHi: 'टेक्स्ट कॉलआउट के साथ फ्रंट और बैक फ्लैट बनाकर PDF डाउनलोड करें।',
  },
  {
    id: 'l3_3d_design',
    level: 3,
    levelLabel: 'Level 3: Professional',
    levelLabelHi: 'स्तर 3: प्रोफेशनल',
    title: '3D Fashion Designing Workflows',
    titleHi: '3D फैशन डिजाइनिंग वर्कफ़्लो',
    durationMin: 20,
    summary: 'Evaluate silhouette proportions in 360° digital review before physical sample cutting.',
    summaryHi: 'असली सैंपल काटने से पहले 360° डिजिटल मॉडल पर फिटिंग और रंग जांचें।',
    steps: [
      'Inspect neckline clearance, hem balance, and color blocking from 360° angles.',
      'Remember static/turntable 3D previews visualize placement; physical muslin tests confirm drape.',
    ],
    stepsHi: [
      '360° कोण से नेकलाइन, हेम और कलर ब्लॉकिंग की जांच करें।',
      'ध्यान रखें कि 3D प्रीव्यू आकार दिखाता है; अंतिम फिटिंग असली कपड़े के सैंपल से पक्की होती है।',
    ],
    practiceTask: 'Rotate both Men’s and Women’s preview models across 360° in the 3D Studio.',
    practiceTaskHi: '3D स्टूडियो में पुरुष और महिला दोनों मॉडल को 360° घुमाकर जांचें।',
  },
  {
    id: 'l3_patterns',
    level: 3,
    levelLabel: 'Level 3: Professional',
    levelLabelHi: 'स्तर 3: प्रोफेशनल',
    title: 'Sewing Patterns & Grading',
    titleHi: 'सीविंग पैटर्न और साइज ग्रेडिंग',
    durationMin: 26,
    summary: 'Draft sloper blocks with ease allowances, grainlines, notches, and size increments.',
    summaryHi: 'ईज़ अलाउंस, ग्रेनलाइन, नॉच और साइज ग्रेडिंग के साथ स्लोपर ब्लॉक तैयार करें।',
    steps: [
      'Keep back armscye slightly higher/wider than front curve for natural forward arm movement.',
      'Mark waist, hip, and notch reference ticks clearly on every draft sheet.',
    ],
    stepsHi: [
      'बांहों की आसान हरकत के लिए बैक आर्महोल को फ्रंट से थोड़ा चौड़ा रखें।',
      'हर ड्राफ्ट पैटर्न शीट पर कमर, हिप और मिलान के निशान (नॉच) जरूर लगाएं।',
    ],
    practiceTask: 'Generate Front & Back draft pattern PDFs for Size M and XL.',
    practiceTaskHi: 'साइज M और XL के लिए फ्रंट और बैक ड्राफ्ट पैटर्न PDF जनरेट करें।',
  },
  {
    id: 'l3_measurements',
    level: 3,
    levelLabel: 'Level 3: Professional',
    levelLabelHi: 'स्तर 3: प्रोफेशनल',
    title: 'Precision Clothing Measurements',
    titleHi: 'सटीक परिधान माप प्रणाली',
    durationMin: 18,
    summary: 'Convert seamlessly between metric (cm) and imperial (inches) and set fit ease.',
    summaryHi: 'सेंटीमीटर और इंच के बीच सटीक रूपांतरण और फिटिंग ईज़ तय करना सीखें।',
    steps: [
      'Measure chest at fullest circumference, waist at natural crease, hip 20 cm below waist.',
      'Add 2–4 cm ease for fitted garments and 10–16 cm ease for boxy streetwear hoodies.',
    ],
    stepsHi: [
      'चेस्ट को सबसे उभरे भाग पर, कमर को प्राकृतिक मोड़ पर और हिप को कमर से 20 सेमी नीचे मापें।',
      'फिटेड कपड़ों में 2–4 सेमी और ओवरसाइज़्ड हुडी में 10–16 सेमी ईज़ जोड़ें।',
    ],
    practiceTask: 'Switch units between cm and in inside the Pattern Maker and compare blocks.',
    practiceTaskHi: 'पैटर्न मेकर में cm और in बदलकर दोनों पैटर्न की तुलना करें।',
  },
  {
    id: 'l3_collection',
    level: 3,
    levelLabel: 'Level 3: Professional',
    levelLabelHi: 'स्तर 3: प्रोफेशनल',
    title: 'Fashion Collection Development',
    titleHi: 'फैशन कलेक्शन विकास',
    durationMin: 22,
    summary: 'Curate cohesive Spring/Summer & Autumn/Winter capsule lines (6–12 coordinated looks).',
    summaryHi: 'स्प्रिंग/समर और ऑटम/विंटर के लिए 6–12 समन्वित परिधानों का कलेक्शन बनाएं।',
    steps: [
      'Unify disparate garments via recurring fabric textures, hardware, and color ratios.',
      'Mix statement hero pieces (30%) with wearable commercial staples (70%).',
    ],
    stepsHi: [
      'सभी कपड़ों को समान फैब्रिक टेक्सचर, ट्रिम और रंग अनुपात से जोड़ें।',
      'कलेक्शन में 30% शो-स्टॉपर पीस और 70% रोज़मर्रा के पहनने योग्य डिज़ाइन रखें।',
    ],
    practiceTask: 'Create a named seasonal collection in My Collections with at least 2 designs.',
    practiceTaskHi: 'माई कलेक्शन्स में कम से कम 2 डिज़ाइनों के साथ एक सीज़नल कलेक्शन बनाएं।',
  },
  {
    id: 'l3_portfolio',
    level: 3,
    levelLabel: 'Level 3: Professional',
    levelLabelHi: 'स्तर 3: प्रोफेशनल',
    title: 'Fashion Portfolio Creation',
    titleHi: 'प्रोफेशनल फैशन पोर्टफोलियो निर्माण',
    durationMin: 20,
    summary: 'Present moodboards, swatches, technical flats, and final lineups cleanly for buyers.',
    summaryHi: 'खरीदारों और क्लाइंट्स के लिए मूडबोर्ड, फैब्रिक स्वैच और पोर्टफोलियो PDF तैयार करें।',
    steps: [
      'Lead every project page with clear garment purpose, fabric GSM, and front/back views.',
      'Respect copyright: showcase strictly original designs and credit material sources honestly.',
    ],
    stepsHi: [
      'हर प्रोजेक्ट पेज पर परिधान का उद्देश्य, फैब्रिक GSM और फ्रंट/बैक व्यू साफ दिखाएं।',
      'कॉपीराइट का पालन करें: केवल अपने मौलिक डिज़ाइन और सही सामग्री विवरण दिखाएं।',
    ],
    practiceTask: 'Export a complete Collection Portfolio PDF from My Collections.',
    practiceTaskHi: 'माई कलेक्शन्स से अपना पूरा पोर्टफोलियो PDF एक्सपोर्ट करें।',
  },
];

export const FASHION_ACADEMY_QUIZZES: AcademyQuizQuestion[] = [
  {
    id: 'q1_color',
    level: 1,
    question: 'What is the balanced 60-30-10 color rule in apparel styling?',
    questionHi: 'परिधान डिजाइनिंग में 60-30-10 रंग नियम का सही अर्थ क्या है?',
    options: [
      '60% primary fabric, 30% secondary contrast/lining, 10% accent trim',
      '60% metallic embroidery, 30% zippers, 10% base cotton',
      'Always use 60 colors per collection',
    ],
    optionsHi: [
      '60% मुख्य कपड़ा, 30% सेकेंडरी पैनल/लाइनिंग, 10% एक्सेसरी या कढ़ाई रंग',
      '60% मेटैलिक कढ़ाई, 30% ज़िप, 10% कॉटन',
      'हर कलेक्शन में 60 अलग रंग रखना',
    ],
    correctIndex: 0,
    explanation: 'Using 60% main shade, 30% supporting shade, and 10% accent creates visual harmony.',
    explanationHi: '60% मुख्य रंग, 30% सहायक रंग और 10% एक्सेंट रंग संतुलित लुक देता है।',
  },
  {
    id: 'q1_frontback',
    level: 1,
    question: 'Why must technical garment sketches show both Front and Back views?',
    questionHi: 'टेक्निकल परिधान स्केच में फ्रंट और बैक दोनों व्यू क्यों जरूरी होते हैं?',
    options: [
      'So tailors see back zippers, darts, vents, and seam placements clearly',
      'Only for social media decoration',
      'To double the fabric cost automatically',
    ],
    optionsHi: [
      'ताकि टेलर बैक ज़िप, डार्ट, स्लिट और सिलाई की जगह साफ देख सकें',
      'केवल सजावट के लिए',
      'कपड़े की लागत दोगुनी करने के लिए',
    ],
    correctIndex: 0,
    explanation: 'Back closures, neck drops, and darts cannot be stitched accurately from a front sketch alone.',
    explanationHi: 'सिर्फ फ्रंट स्केच से बैक ज़िप और डार्ट की सही सिलाई संभव नहीं होती।',
  },
  {
    id: 'q2_sheer',
    level: 2,
    question: 'Which seam finish keeps sheer Chiffon or Organza interiors neat without raw fraying?',
    questionHi: 'शिफॉन या ऑर्गेंज़ा जैसे पारदर्शी कपड़ों के अंदरूनी किनारों को साफ रखने के लिए कौन-सी सिलाई श्रेष्ठ है?',
    options: ['French seam', 'Exposed raw zig-zag only', 'Heavy rivet seam'],
    optionsHi: ['फ्रेंच सीम (French Seam)', 'बिना फिनिश कच्चा किनारा', 'भारी धातु की रिवेट सिलाई'],
    correctIndex: 0,
    explanation: 'French seams enclose raw allowances cleanly inside a double fold.',
    explanationHi: 'फ्रेंच सीम कच्चे किनारों को दोहरी सिलाई के भीतर पूरी तरह ढक देती है।',
  },
  {
    id: 'q2_velvet',
    level: 2,
    question: 'When cutting Velvet pattern pieces, what rule prevents uneven light shading?',
    questionHi: 'वेलवेट (मखमल) काटते समय रंग और चमक एक जैसी रखने का क्या नियम है?',
    options: [
      'Cut every pattern piece facing the exact same nap/pile direction',
      'Flip alternate panels upside down',
      'Pre-bleach before cutting',
    ],
    optionsHi: [
      'सभी पैटर्न पीस को एक ही नैप (रोएं) की दिशा में काटें',
      'आधे पीस उल्टे रखकर काटें',
      'काटने से पहले ब्लीच करें',
    ],
    correctIndex: 0,
    explanation: 'Velvet pile reflects light differently upward vs downward, so unidirectional layout is mandatory.',
    explanationHi: 'मखमल का रोआं दिशा बदलने पर अलग शेड दिखाता है, इसलिए एक ही दिशा में कटिंग जरूरी है।',
  },
  {
    id: 'q3_pattern',
    level: 3,
    question: 'How should digital measurement-based sewing patterns be treated before bulk cutting?',
    questionHi: 'डिजिटल माप से बने सीविंग पैटर्न को बल्क कटिंग से पहले कैसे उपयोग करना चाहिए?',
    options: [
      'Treat as a draft block and test on a sample muslin / toile first',
      'Cut expensive bridal silk immediately without fitting checks',
      'Ignore seam allowances altogether',
    ],
    optionsHi: [
      'इसे ड्राफ्ट मानकर पहले टेस्ट माप और सैंपल कपड़े (मसलिन) पर जांचें',
      'बिना जांच सीधे महंगे सिल्क पर काट दें',
      'सीम अलाउंस को बिल्कुल छोड़ दें',
    ],
    correctIndex: 0,
    explanation: 'Posture and fabric stretch vary widely; a toile sample verifies real-world fit safely.',
    explanationHi: 'शरीर की बनावट और कपड़े की स्ट्रेच के अनुसार सैंपल टेस्टिंग से फिटिंग पक्की होती है।',
  },
  {
    id: 'q3_legal',
    level: 3,
    question: 'What is the rule regarding luxury brand logos and copyrighted silhouettes in M2M Fashion Studio?',
    questionHi: 'M2M फैशन स्टूडियो में ब्रांड लोगो और कॉपीराइट डिज़ाइनों के संबंध में क्या नियम है?',
    options: [
      'Create original concepts and never copy protected brand marks or logos',
      'Duplicate registered trademarks freely',
      'Claim third-party stock fabrics as your patent',
    ],
    optionsHi: [
      'हमेशा मौलिक डिज़ाइन बनाएं और किसी पंजीकृत ब्रांड लोगो की नकल न करें',
      'रजिस्टर्ड ट्रेडमार्क को सीधे कॉपी करें',
      'दूसरों की फैब्रिक फोटो को अपना पेटेंट बताएं',
    ],
    correctIndex: 0,
    explanation: 'Professional fashion brands build original intellectual property cleanly.',
    explanationHi: 'प्रोफेशनल फैशन डिज़ाइन हमेशा मौलिक और कॉपीराइट-सुरक्षित होता है।',
  },
];

export interface ConfigurablePlanDefinition {
  id: 'free' | 'basic' | 'pro' | 'enterprise';
  name: string;
  audience: string;
  limitsSummary: string;
  features: string[];
  adminNote: string;
}

// Note: Final prices in INR/USD and exact AI credit caps are admin-configurable in Admin Settings (Stage 7/8).
export const FASHION_CONFIGURABLE_PLAN_SPECS: ConfigurablePlanDefinition[] = [
  {
    id: 'free',
    name: 'Free Studio',
    audience: 'Beginners & Students',
    limitsSummary: 'Basic 2D canvas · Beginner lessons · Limited AI credits & storage',
    features: [
      'Basic 2D garment design tools & canvas',
      'Beginner Fashion Academy (Level 1 + Quizzes)',
      'Limited AI design generation credits',
      'Basic measurement pattern drafts (cm/in)',
    ],
    adminNote: 'Default Free tier · Caps configurable via Admin Settings',
  },
  {
    id: 'basic',
    name: 'Basic Creator',
    audience: 'Boutique Designers',
    limitsSummary: 'Expanded AI credits · More saved projects & PNG/JPG exports',
    features: [
      'More AI fashion credits per day',
      'Additional garment blocks & fabric combinations',
      'More saved projects & collection folders',
      'Standard PNG, JPG & draft PDF exports',
    ],
    adminNote: 'Price (INR / Global) set via Admin Dashboard (Stage 7)',
  },
  {
    id: 'pro',
    name: 'Pro Designer',
    audience: 'Fashion Labels & Studios',
    limitsSummary: 'Full 2D tools · 3D Studio access · Extended Cloud Storage',
    features: [
      'Advanced AI fashion variations & outfit collections',
      'Full 2D Tech-Pack Studio with custom trims & layers',
      '3D Fashion Studio garment inspection',
      'Seasonal collection portfolio PDF exports',
    ],
    adminNote: 'Monthly/Annual pricing configurable via Admin Dashboard',
  },
  {
    id: 'enterprise',
    name: 'Ultimate Atelier',
    audience: 'Apparel Brands & Institutes',
    limitsSummary: 'Highest credits & storage · Pro Pattern Suite · Priority queue',
    features: [
      'Highest available AI usage & cloud storage limits',
      'Complete Pattern Maker grading & multi-view exports',
      'Premium fabric & asset library access',
      'Priority AI processing where configured',
    ],
    adminNote: 'Admin-configurable pricing & optional free trial',
  },
];

export interface SavedFashionDesign {
  id: string;
  title: string;
  categoryId: string;
  categoryName: string;
  genderAge: string;
  style: string;
  fabricId: string;
  primaryColor: string;
  accentColor: string;
  viewMode: 'front' | 'back' | 'side';
  visibility: 'private' | 'public';
  source: 'manual_2d' | 'ai_concept';
  promptText?: string;
  previewDataUrl?: string;
  updatedAtIso: string;
}

export interface SavedFashionCollection {
  id: string;
  name: string;
  category: string;
  season: 'Spring / Summer' | 'Autumn / Winter' | 'Resort / Festive';
  themeColors: [string, string, string];
  fabricSummary: string;
  designIds: string[];
  updatedAtIso: string;
}
